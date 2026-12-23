import { describe, expect, it, vi } from 'vitest';
import { runAgentTurn } from '../chat';
import { registerAdminAgentSkills } from '../skills';

const prefix = 'com.levin.oak.base.report.';
const request = '我要做一个用户统计的报表';
const catalog = JSON.stringify({
  type: 'skill_call',
  skill: prefix + 'catalog',
  arguments: { section: 'statistics', keyword: '用户' },
});
const mixed = '我先看一下统计来源。\n```json\n' + catalog + '\n```';
const create = JSON.stringify({
  type: 'skill_call',
  skill: prefix + 'create',
  arguments: { name: '用户统计' },
});
function fixture() {
  const chat = vi.fn();
  const execute = vi.fn(async () => ({
    source: '报表字段目录',
    count: 1,
    data: [{ source: 'User', title: '用户' }],
  }));
  const save = vi.fn();
  const present = vi.fn();
  const preview = vi.fn(async () => ({
    source: '设计预览',
    description: '用户统计',
    execute: save,
    recheck: vi.fn(),
    present,
  }));
  const common = { permission: 'test', maxRecords: 1, description: '统计' };
  const text = { type: 'string' as const };
  registerAdminAgentSkills('com.levin.oak.base.report', [
    {
      ...common,
      id: prefix + 'catalog',
      risk: 'read',
      execute,
      inputSchema: {
        required: [],
        properties: { section: text, keyword: text },
      },
    },
    {
      ...common,
      id: prefix + 'create',
      risk: 'confirm',
      preview,
      writeIntent: ['做一个'],
      inputSchema: { required: ['name'], properties: { name: text } },
    },
  ]);
  const turn = (text = request) =>
    runAgentTurn(
      [{ role: 'User', content: text }],
      '/',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      chat,
    );
  return { turn, chat, execute, present, save, preview };
}

describe('现场对话回归', () => {
  it('说明夹调用必须重新取得独立协议，目录后实际展示预览，不执行保存', async () => {
    const { chat, execute, turn, present, save } = fixture();
    chat
      .mockResolvedValueOnce(mixed)
      .mockResolvedValueOnce(catalog)
      .mockResolvedValueOnce(create);
    const result = await turn();
    expect(chat).toHaveBeenCalledTimes(3);
    expect(execute).toHaveBeenCalledOnce();
    expect(present).toHaveBeenCalledOnce();
    expect(result.pendingWrite).toBeDefined();
    expect(save).not.toHaveBeenCalled();
  });
  it('不能执行示例或多调用，不在界面输出协议', async () => {
    const { chat, execute, turn } = fixture();
    chat.mockResolvedValue(mixed + '\n' + create);
    const result = await turn();
    expect(execute).not.toHaveBeenCalled();
    expect(result.message.content).not.toContain('skill_call');
    expect(chat.mock.calls.length).toBeLessThanOrEqual(2);
  });
  it('目录错误按阶段与状态说明，不回显响应正文', async () => {
    const { chat, execute, turn } = fixture();
    chat.mockResolvedValue(catalog);
    execute.mockRejectedValue({ response: { status: 403, data: 'secret' } });
    const result = await turn();
    expect(result.message.content).toMatch(/报表.*权限/);
    expect(result.message.content).not.toContain('secret');
  });
  it('非 HTTP 状态不伪装为 HTTP 错误，也不会循环查目录', async () => {
    const { chat, execute, turn } = fixture();
    chat.mockResolvedValue(catalog);
    execute.mockRejectedValue({ status: -1 });
    const result = await turn();
    expect(result.message.content).not.toContain('HTTP -1');
    expect(result.message.content).toContain('未取得有效 HTTP 状态');
    expect(execute).toHaveBeenCalledOnce();
  });
  it('不能把角色数量、收入或订单统计的无依据回答当真', async () => {
    const { chat, turn } = fixture();
    for (const q of [
      '系统中有几个角色',
      '上个月订单收入多少',
      '昨天订单总数',
    ]) {
      chat.mockResolvedValue('总共 12345');
      expect((await turn(q)).message.content).not.toContain('12345');
    }
  });
  it('不会停留在目录就声称完成报表', async () => {
    const { chat, turn } = fixture();
    chat.mockResolvedValueOnce(catalog).mockResolvedValue('已生成报表');
    const result = await turn();
    expect(result.message.content).not.toContain('已生成报表');
    expect(result.message.content).toContain('预览');
  });
  it('继续原需求须重新查询目录，只进入预览', async () => {
    const { chat, execute, present, save } = fixture();
    chat.mockResolvedValueOnce(catalog).mockResolvedValueOnce(create);
    await runAgentTurn(
      [
        { role: 'User', content: request },
        { role: 'Assistant', content: mixed },
        { role: 'User', content: '是' },
      ],
      '/',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      chat,
    );
    expect(execute).toHaveBeenCalledOnce();
    expect(present).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
  });
});

it.each([
  ['系统中有几个角色', 'role', 0],
  ['现在系统中总共有多少个用户', 'user', 177],
  ['系统中有几个角色', 'role', undefined],
] as const)(
  '只按对应列表的有效 total 回答 %s',
  async (text, resource, total) => {
    const execute = vi.fn(async () => ({
      source: '列表',
      count: 1,
      data: { total, items: [{ name: '保密样本' }] },
    }));
    const model = vi
      .fn()
      .mockResolvedValueOnce(
        JSON.stringify({
          type: 'skill_call',
          skill: 'com.levin.oak.base.' + resource + '.list',
          arguments: { limit: 1, pageIndex: 1 },
        }),
      )
      .mockImplementation(
        async (messages) =>
          '核实总数 ' +
          JSON.parse(
            messages
              .at(-1)
              .content.split('<skill-result>')[1]
              .split('</skill-result>')[0],
          ).data.total,
      );
    const moduleId = 'com.levin.oak.base.' + resource;
    registerAdminAgentSkills(moduleId, [
      {
        id: moduleId + '.list',
        subject: resource === 'role' ? '系统角色状态' : '系统用户状态',
        risk: 'read',
        permission: 'read',
        description: '查询',
        maxRecords: 1,
        inputSchema: {
          required: [],
          properties: {
            limit: { type: 'integer' },
            pageIndex: { type: 'integer' },
          },
        },
        execute,
      },
    ]);
    try {
      const result = await runAgentTurn(
        [{ role: 'User', content: text }],
        '/',
        false,
        'test',
        vi.fn(),
        undefined,
        undefined,
        undefined,
        model,
      );
      expect(model).toHaveBeenCalledTimes(total === undefined ? 1 : 2);
      expect(JSON.stringify(model.mock.calls)).not.toContain('保密样本');
      expect(execute).toHaveBeenCalledWith({ limit: 1, pageIndex: 1 }, false);
      expect(result.message.content).toContain(
        total === undefined ? '未返回有效总数' : String(total),
      );
      expect(result.message.content).not.toMatch(/保密样本|12/);
    } finally {
      registerAdminAgentSkills(moduleId, []);
    }
  },
);
