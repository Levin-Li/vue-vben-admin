import { expect, it, vi } from 'vitest';
import { connection } from './native-fixture';
import { runAgentTurn } from '../chat';
import { registerAdminAgentSkills } from '../skills';
const base = {
  description: '查询授权记录',
  permission: 'read',
  maxRecords: 1,
  inputSchema: {
    required: ['id'],
    properties: { id: { type: 'integer' as const } },
  },
};
const turn = () =>
  runAgentTurn(
    [{ role: 'User', content: '查询后准备草稿' }],
    '/',
    false,
    'test',
    vi.fn(),
  );
it('原生 Runner 将并行调用和真实结果按 callId 交回模型', async () => {
  const execute = vi.fn(async ({ id }) => ({
    count: 1,
    source: 'demo',
    data: { value: id + 100 },
  }));
  registerAdminAgentSkills('fixture', [
    { ...base, id: 'fixture.read', risk: 'read', execute },
  ]);
  const requests = connection(
    [['find_tools', { query: 'fixture' }]],

    [
      ['fixture_read', { id: 1 }],
      ['fixture_read', { id: 2 }],
    ],
    '101和102',
  );
  const reply = await turn();
  expect(reply.message.content).toBe('101和102');
  expect(
    requests[2].messages
      .filter((m: any) => m.role === 'tool')
      .map((m: any) => m.tool_call_id),
  ).toEqual(['c1_0', 'c2_0', 'c2_1']);
  expect(execute).toHaveBeenCalledTimes(2);
});
it('原生 RunState 必须逐次批准，写后由 SDK 继续核对', async () => {
  const execute = vi.fn(async () => '已读回第 1 版草稿');
  registerAdminAgentSkills('fixture', [
    {
      ...base,
      id: 'fixture.create',
      risk: 'confirm',
      preview: async () => ({
        source: 'demo',
        description: '预览',
        execute,
        recheck: async () => true,
      }),
    },
  ]);
  const requests = connection(
    [['find_tools', { query: 'fixture' }]],
    [['fixture_create', { id: 1 }]],
    '已核对',
  );
  const reply = await turn();
  expect(execute).not.toHaveBeenCalled();
  expect(reply.approve).toBeDefined();
  const done = await reply.approve!(new AbortController().signal);
  expect(execute).toHaveBeenCalledOnce();
  expect(requests[2].messages.at(-1).content).toContain('已读回');
  expect(done.message.content).toContain('已核对');
  await expect(reply.approve!(new AbortController().signal)).rejects.toThrow();
});

it('任务写入与敏感动作并存时仅提交普通草稿，审批与后续任务隔离', async () => {
  const draft = vi.fn(async () => '已读回草稿');
  const remove = vi.fn(async () => '删除已核验');
  const common = { ...base, risk: 'confirm' as const };
  registerAdminAgentSkills('fixture', [
    {
      ...common,
      id: 'fixture.save',
      taskWrite: () => true,
      preview: async () => ({
        description: '保存草稿',
        source: '测试',
        execute: draft,
        recheck: async () => true,
      }),
    },
    {
      ...common,
      id: 'fixture.remove',
      preview: async () => ({
        description: '删除旧记录',
        source: '测试',
        execute: remove,
        recheck: async () => true,
      }),
    },
  ]);
  const asks = connection(
    [['find_tools', { query: 'fixture' }]],

    [
      ['fixture_save', { id: 1 }],
      ['fixture_remove', { id: 2 }],
    ],
    '已完成',
  );
  const first = await runAgentTurn(
    [{ role: 'User', content: '保存草稿并清理旧记录' }],
    '/',
    false,
    'test',
    vi.fn(),
  );
  expect(first.pendingWrite?.description).toContain('删除旧记录');
  expect(remove).not.toHaveBeenCalled();
  await first.approve!(new AbortController().signal);
  expect(draft).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledOnce();
  expect(asks).toHaveLength(3);
  connection(
    [['find_tools', { query: 'fixture' }]],
    [['fixture_remove', { id: 2 }]],
  );
  const other = await turn();
  expect(other.pendingWrite).toBeDefined();
  expect(remove).toHaveBeenCalledOnce();
  other.reject?.();
});
it('原生工具拒绝未声明参数，授权服务不会收到额外字段', async () => {
  const execute = vi.fn();
  registerAdminAgentSkills('fixture', [
    { ...base, id: 'fixture.read', risk: 'read', execute },
  ]);
  connection(
    [['find_tools', { query: 'fixture' }]],
    [['fixture_read', { id: 1, url: '/delete' }]],
    '入参无效',
  );
  await turn();
  expect(execute).not.toHaveBeenCalled();
});

it('并行检索后只暴露命中工具，撤权、重复检索与下一次运行不泄漏权限', async () => {
  let active = true;
  const execute = vi.fn(async () => ({
    count: 1,
    source: '验收',
    data: { id: 1 },
  }));
  registerAdminAgentSkills(
    'fixture',
    ['one', 'two', 'other'].map((name) => ({
      ...base,
      id: 'fixture.' + name,
      risk: 'read' as const,
      execute,
      available: () => name !== 'one' || active,
    })),
  );
  const requests = connection(
    [
      ['find_tools', { query: 'fixture_one' }],
      ['find_tools', { query: 'fixture_two' }],
    ],
    () => {
      active = false;
      return [['find_tools', { query: 'fixture_two' }]];
    },
    [['fixture_two', { id: 2 }]],
    '完成',
  );
  await turn();
  const selected = (r: any) =>
    r.tools
      .map((t: any) => t.function.name)
      .filter((name: string) => name.startsWith('fixture_'))
      .sort();
  expect(selected(requests[0])).toEqual([]);
  expect(selected(requests[1])).toEqual(['fixture_one', 'fixture_two']);
  expect(selected(requests[2])).toEqual(['fixture_two']);
  expect(execute).toHaveBeenCalledOnce();
  const next = connection('新任务');
  await turn();
  expect(selected(next[0])).toEqual([]);
});
