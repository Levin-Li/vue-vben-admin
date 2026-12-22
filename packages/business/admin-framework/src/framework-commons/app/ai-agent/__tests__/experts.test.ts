import { it, expect, vi } from 'vitest';
import { snapshotSession } from '../history';
import { runAgentTurn, type AgentMessage } from '../chat';
import { registerAdminAgentSkills } from '../skills';
import { chooseExpert, rankExperts } from '../experts';
import catalog from '../experts/catalog.json';

const analytics = 'support-analytics-reporter';
const call = (skill: string, args: object) =>
  JSON.stringify({ type: 'skill_call', skill, arguments: args });
const run = (
  content: string,
  model: ReturnType<typeof vi.fn>,
  history: AgentMessage[] = [],
) =>
  runAgentTurn(
    [...history, { role: 'User', content }],
    '/new',
    false,
    'test',
    vi.fn(),
    undefined,
    vi.fn(),
    undefined,
    model,
  );
it('新业务沿用任务语义，新专家从摘要识别，不需写路由', () => {
  expect(
    rankExperts('请对新门店车队排班提出建议', [
      { id: 'fleet', name: '调度', description: '车队排班', keywords: [] },
    ])[0]?.id,
  ).toBe('fleet');
  for (const [text, id] of [
    ['分析新门店的库存周转', 'supply-chain-inventory-forecaster'],
    ['帮我制作统计报表', analytics],
    ['分析接口超时', 'engineering-sre'],
    ['分析新业务的销售漏斗', 'sales-pipeline-analyst'],
    ['给员工分配权限', 'business-authorization'],
  ]) {
    expect(chooseExpert(text!, undefined)?.id).toBe(id);
  }
});
it('简单查询和直接界面操作保持单轮，不注入角色', async () => {
  for (const text of [
    '查询用户数量',
    '打开报表页面',
    '查询库存周转率',
    '你好',
  ]) {
    const model = vi.fn().mockResolvedValue('答复');
    await run(text, model);
    expect(model).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(model.mock.calls[0]?.[0])).not.toMatch(
      /专家指引|expert\.search/,
    );
  }
});
it('自动加载只有当前指引，追问沿用，换题和新会话不串用', async () => {
  const model = vi.fn().mockResolvedValue('答复');
  const result = await run('请分析客户增长趋势', model);
  expect(result.message.expertId).toBe(analytics);
  expect(model).toHaveBeenCalledTimes(1);
  const input = JSON.stringify(model.mock.calls[0]?.[0]);
  expect(input).toContain('基期为零');
  expect(input).not.toContain('采购提前期');
  expect(
    (await run('那去年同期呢？', model, [result.message])).message.expertId,
  ).toBe(analytics);
  expect(
    (await run('分析库存积压', model, [result.message])).message.expertId,
  ).toBe('supply-chain-inventory-forecaster');
  expect((await run('那去年同期呢？', model)).message.expertId).toBeUndefined();
});
it('内部搜索和加载不算业务数据，不能取代确认或页面权限', async () => {
  const model = vi
    .fn()
    .mockResolvedValueOnce(call('expert.search', { query: '现金流' }))
    .mockResolvedValueOnce(
      call('expert.load', { id: 'support-finance-tracker' }),
    )
    .mockResolvedValue('答复');
  const { message } = await run('分析下月资金压力，给出建议', model);
  expect(model).toHaveBeenCalledTimes(3);
  expect(message.expertId).toBe('support-finance-tracker');
  expect(message.source).toBeUndefined();
  expect(message.content).toContain('未调用系统技能');
  const input = JSON.stringify(model.mock.calls[2]?.[0]);
  expect(input).toContain('账面利润');
  expect(input).not.toContain('可选专家，仅作工作方法参考');
  expect(input).not.toContain('复杂任务缺少专业方法');
});
it('越界、额外字段及重复搜索不能读取文件或循环', async () => {
  for (const input of [
    call('expert.load', { id: '../secret' }),
    call('expert.load', { id: analytics }),
    call('expert.search', { query: '库存', other: true }),
    call('expert.search', { query: '库存' }),
  ]) {
    const model = vi.fn().mockResolvedValue(input);
    const r = await run('分析下月资金压力，给出建议', model);
    expect(model.mock.calls.length).toBeLessThanOrEqual(2);
    expect(r.message.expertId).toBeUndefined();
    expect(r.pendingWrite).toBeUndefined();
  }
});
it('匹配后仍优先调用既有技能，使用真实来源', async () => {
  const execute = vi
    .fn()
    .mockResolvedValue({ data: [1], count: 1, source: '新业务' });
  registerAdminAgentSkills('demo', [
    {
      id: 'demo.list',
      permission: 'query',
      description: '新业务',
      risk: 'read',
      maxRecords: 1,
      inputSchema: { properties: {}, required: [] },
      execute,
    },
  ]);
  try {
    const model = vi
      .fn()
      .mockResolvedValueOnce(call('demo.list', {}))
      .mockResolvedValue('结果');
    const r = await run('分析新业务的增长趋势', model);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(r.message.source).toContain('新业务');
    expect(model).toHaveBeenCalledTimes(2);
  } finally {
    registerAdminAgentSkills('demo', []);
  }
});
it('每个目录项有对应的独立正文', async () => {
  for (const card of catalog) {
    const result = await run(
      '请使用' + card.name + '给出建议',
      vi.fn().mockResolvedValue('答复'),
    );
    expect(result.message.expertId).toBe(card.id);
  }
});
it('专家建议不构成写入意图，用户明确请求后仍停在确认', async () => {
  const execute = vi.fn();
  const preview = vi.fn().mockResolvedValue({
    source: '测试',
    description: '待确认',
    execute,
    recheck: async () => true,
  });
  registerAdminAgentSkills('demo', [
    {
      id: 'demo.save',
      description: '保存',
      permission: 'write',
      inputSchema: { properties: {}, required: [] },
      risk: 'confirm',
      writeIntent: ['保存'],
      maxRecords: 1,
      preview,
    },
  ]);
  try {
    const model = vi.fn().mockResolvedValue(call('demo.save', {}));
    await run('分析库存积压', model).catch(() => {});
    expect(preview).not.toHaveBeenCalled();
    const result = await run('分析库存积压并保存', model);
    expect(result.pendingWrite).toBeDefined();
    expect(execute).not.toHaveBeenCalled();
  } finally {
    registerAdminAgentSkills('demo', []);
  }
});
it('同分不猜测，跨轮不能使用上一轮的检索候选', async () => {
  expect(chooseExpert('评估现金流和库存积压', undefined)).toBeUndefined();
  const r = await run(
    '请评估风险',
    vi
      .fn()
      .mockResolvedValue(
        call('expert.load', { id: 'support-finance-tracker' }),
      ),
  );
  expect(r.message.expertId).toBeUndefined();
});
it('停止后不发出模型请求，也不恢复无效角色', async () => {
  const controller = new AbortController();
  const model = vi.fn();
  await runAgentTurn(
    [{ role: 'User', content: '分析增长趋势' }],
    '/new',
    false,
    'test',
    () => controller.abort(),
    controller.signal,
    undefined,
    undefined,
    model,
  );
  expect(model).not.toHaveBeenCalled();
  expect(chooseExpert('那去年同期呢', '../invalid')).toBeUndefined();
});

it('专家身份不允许冒充业务技能', () => {
  expect(() =>
    registerAdminAgentSkills('expert', [
      {
        id: 'expert.load',
        description: '重复',
        risk: 'read',
        permission: 'read',
        inputSchema: { properties: {}, required: [] },
        maxRecords: 1,
        execute: vi.fn(),
      },
    ]),
  ).toThrow();
});

it('本地历史只保留专家标识，不保存工作指引', async () => {
  const { message } = await run(
    '分析客户增长趋势',
    vi.fn().mockResolvedValue('答复'),
  );
  const snapshot = snapshotSession({
    messages: [message],
    id: 'local',
    traces: [],
    title: '示例',
    pinned: false,
  });
  expect(snapshot.messages[0]?.expertId).toBe(analytics);
  expect(JSON.stringify(snapshot)).not.toContain('基期为零');
});
