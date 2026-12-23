import { expect, it, vi } from 'vitest';

import { runAgentTurn } from '../chat';
import { loadAssistantModules, registerAssistantLoader } from '../loader';
import { registerAdminAgentSkills } from '../skills';

it('首次加载前不初始化工具，多个打开请求共享一次加载，失败可重试', async () => {
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(undefined);
  registerAssistantLoader('example', load);
  expect(load).not.toHaveBeenCalled();
  await expect(loadAssistantModules()).rejects.toThrow('offline');
  await Promise.all([loadAssistantModules(), loadAssistantModules()]);
  expect(load).toHaveBeenCalledTimes(2);
});

it('Runner 传递计划、纠错及两次工具结果，未通过参数检查的请求不执行', async () => {
  const plan = vi.fn();
  const execute = vi.fn(async ({ id }) => ({
    count: 1,
    data: { label: '记录' + id },
    source: '授权接口',
  }));
  registerAdminAgentSkills('demo', [
    {
      id: 'demo.read',
      permission: 'read',
      description: '读取记录',
      risk: 'read',
      maxRecords: 1,
      inputSchema: {
        required: ['id'],
        properties: { id: { type: 'integer' } },
      },
      execute,
    },
  ]);
  const read = (id: unknown) =>
    JSON.stringify({
      type: 'skill_call',
      skill: 'demo.read',
      arguments: { id },
    });
  const model = vi
    .fn()
    .mockResolvedValueOnce(
      JSON.stringify({ type: 'plan', steps: ['读取两条记录', '汇总'] }),
    )
    .mockResolvedValueOnce(read('bad'))
    .mockResolvedValueOnce(read(1))
    .mockResolvedValueOnce(read(2))
    .mockResolvedValueOnce('两条记录');
  try {
    const result = await runAgentTurn(
      [{ role: 'User', content: '核对两条记录' }],
      '/',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      model,
      { plan },
    );
    expect(plan).toHaveBeenCalledWith(['读取两条记录', '汇总']);
    expect(execute.mock.calls.map(([a]) => a.id)).toEqual([1, 2]);
    expect(JSON.stringify(model.mock.calls[2]?.[0])).toContain('参数校验失败');
    const last = JSON.stringify(model.mock.calls.at(-1)?.[0]);
    expect(last).toContain('记录1');
    expect(last).toContain('记录2');
    expect(result.message.content).toContain('两条记录');
  } finally {
    registerAdminAgentSkills('demo', []);
  }
});

it('用户中途改要求时丢弃旧建议，保留已经核验的只读结果与新指令', async () => {
  const changes: string[] = [];
  const execute = vi.fn(async ({ id }) => ({
    count: 1,
    source: '只读',
    data: { name: '条目' + id },
  }));
  registerAdminAgentSkills('change', [
    {
      id: 'change.read',
      permission: 'read',
      description: '查询',
      risk: 'read',
      maxRecords: 1,
      inputSchema: {
        required: ['id'],
        properties: { id: { type: 'integer' } },
      },
      execute,
    },
  ]);
  const read = (id: number) =>
    JSON.stringify({
      type: 'skill_call',
      skill: 'change.read',
      arguments: { id },
    });
  const model = vi
    .fn()
    .mockResolvedValueOnce(read(1))
    .mockImplementationOnce(async () => {
      changes.push('第二项改查3', '仅输出名称');
      return read(2);
    })
    .mockResolvedValueOnce(read(3))
    .mockResolvedValueOnce('条目1和条目3');
  try {
    const result = await runAgentTurn(
      [{ role: 'User', content: '请查1和2' }],
      '/',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      model,
      { takeAdjustments: () => changes.splice(0) },
    );
    expect(execute.mock.calls.map(([args]) => args.id)).toEqual([1, 3]);
    const revised = JSON.stringify(model.mock.calls[2]?.[0]);
    expect(revised).toContain('条目1');
    expect(revised).toContain('第二项改查3');
    expect(revised).toContain('仅输出名称');
    expect(result.message.content).toContain('条目1和条目3');
  } finally {
    registerAdminAgentSkills('change', []);
  }
});

it('旧写入预览完成时出现新要求，丢弃旧预览且不提交', async () => {
  const updates: string[] = [];
  const dismiss = vi.fn();
  const execute = vi.fn();
  const present = vi.fn();
  registerAdminAgentSkills('revision', [
    {
      id: 'revision.prepare',
      permission: 'write',
      description: '准备草稿',
      risk: 'confirm',
      maxRecords: 1,
      inputSchema: { required: [], properties: {} },
      writeIntent: ['创建'],
      preview: async () => {
        updates.push('不用创建了，只解释含义');
        return {
          source: '测试',
          description: '准备草稿',
          dismiss,
          present,
          execute,
          recheck: async () => true,
        };
      },
    },
  ]);
  const model = vi
    .fn()
    .mockResolvedValueOnce(
      JSON.stringify({
        type: 'skill_call',
        skill: 'revision.prepare',
        arguments: {},
      }),
    )
    .mockResolvedValueOnce('只作解释');
  try {
    const result = await runAgentTurn(
      [{ role: 'User', content: '创建一个草稿' }],
      '/',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      model,
      { takeAdjustments: () => updates.splice(0) },
    );
    expect(model).toHaveBeenCalledTimes(2);
    expect(dismiss).toHaveBeenCalledOnce();
    expect(present).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(result.pendingWrite).toBeUndefined();
  } finally {
    registerAdminAgentSkills('revision', []);
  }
});

it('并发建议被整体拒绝后只请求一次单项纠正，不执行旧调用', async () => {
  const error = Object.assign(new Error('模型调用不唯一'), {
    code: 'MULTIPLE_AGENT_CALLS',
  });
  const model = vi
    .fn()
    .mockRejectedValueOnce(error)
    .mockResolvedValueOnce('还需要更多信息');
  const result = await runAgentTurn(
    [{ role: 'User', content: '帮我看看' }],
    '/',
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    model,
  );
  expect(model).toHaveBeenCalledTimes(2);
  expect(model.mock.calls[1]?.[0].at(-1).content).toContain('均未执行');
  expect(result.message.content).toContain('还需要更多信息');
  expect(result.pendingWrite).toBeUndefined();
});

it('已完成的工具结果和后续参数说明可用于调整，不提供无权访问的写技能', async () => {
  const adjustments: string[] = [];
  const rows = vi.fn(async () => {
    adjustments.push('只展示授权目录');
    return { source: '授权对象', count: 1, data: { title: '样本甲' } };
  });
  registerAdminAgentSkills('guide', [
    {
      id: 'guide.find',
      risk: 'read',
      description: '查授权对象',
      permission: 'read',
      maxRecords: 1,
      inputSchema: { properties: {}, required: [] },
      nextSkill: 'guide.write',
      execute: rows,
    },
    {
      id: 'guide.write',
      risk: 'confirm',
      description: '仅后台可见的内部说明',
      permission: 'superAdmin',
      maxRecords: 1,
      inputSchema: { properties: {}, required: [] },
    },
  ]);
  try {
    const model = vi
      .fn()
      .mockResolvedValueOnce(
        JSON.stringify({
          type: 'skill_call',
          skill: 'guide.find',
          arguments: {},
        }),
      )
      .mockResolvedValueOnce('已找到样本甲');
    await runAgentTurn(
      [{ role: 'User', content: '先找对象' }],
      '/',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      model,
      { takeAdjustments: () => adjustments.splice(0) },
    );
    expect(rows).toHaveBeenCalledOnce();
    expect(model).toHaveBeenCalledTimes(2);
    const prompt = JSON.stringify(model.mock.calls[1]?.[0]);
    expect(prompt).toContain('样本甲');
    expect(prompt).toContain('只展示授权目录');
    expect(prompt).not.toMatch(/guide.write|仅后台可见的内部说明/);
  } finally {
    registerAdminAgentSkills('guide', []);
  }
});
