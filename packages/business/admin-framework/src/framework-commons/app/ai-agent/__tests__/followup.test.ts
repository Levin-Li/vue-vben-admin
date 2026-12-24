import { expect, it, vi } from 'vitest';
import { runAgentTurn, type AgentMessage } from '../chat';
import { registerPage } from '../page';
import { connection } from './native-fixture';

const original =
  '你帮我做个报表，我要统计一下这个访问日志，嗯，G, IP的维度，统计一下访问的平均时长，还有就是错误率，还有就是从访问次数  an天汇总';
const clarification = '按天和IP来汇总';
const nav = () => ({
  path: '/channel',
  menus: [
    { path: '/logs', name: '访问日志' },
    { path: '/channel', name: '渠道伙伴' },
  ],
  async open(path: string) {
    this.path = path;
  },
});
function run(
  n: ReturnType<typeof nav>,
  first = original,
  last = clarification,
) {
  const history: AgentMessage[] = [
    { role: 'User', content: first },
    { role: 'Assistant', content: '请确认分组维度，是否查询渠道伙伴？' },
    { role: 'User', content: last },
  ];
  return runAgentTurn(
    history,
    '/channel',
    false,
    'test',
    vi.fn(),
    undefined,
    vi.fn(),
    undefined,
    undefined,
    { navigation: () => n, mode: 'fast' },
  );
}
it('访问日志原话澄清后在授权页面读取字段，不继承其他页面或提交权限', async () => {
  const n = nav();
  const remove = registerPage('/logs', '', {
    active: () => n.path === '/logs',
    context: () => ({ fields: ['executeTime'] }),
    act: vi.fn(),
  });
  try {
    const calls = connection(
      [['page_assist', { action: 'open', target: '访问日志' }]],
      [['page_assist', { action: 'describe' }]],
      '已核对',
    );
    await run(n);
    expect(n.path).toBe('/logs');
    expect(calls[2].messages.at(-1).content).toContain('executeTime');
    expect(JSON.stringify(calls[0].tools)).not.toContain('page_commit');
  } finally {
    remove();
  }
});
it.each([
  [original, '取消'],
  ['保存访问日志并删除', '按天汇总'],
  ['不要查询访问日志', '按天汇总'],
  [original, '按渠道伙伴汇总'],
])('不复用已变更或不安全的目标 %s %s', async (first, last) => {
  const n = nav();
  connection(
    [['page_assist', { action: 'open', target: '访问日志' }]],
    '未执行',
  );
  await run(n, first, last);
  expect(n.path).toBe('/channel');
});
it('同一错误不重复执行，保留安全原因', async () => {
  const n = nav();
  const calls = connection(
    [['page_assist', { action: 'open', target: '其他' }]],
    [['page_assist', { action: 'open', target: '其他' }]],
    '停止',
  );
  const r = await run(n);
  expect(calls[1].messages.at(-1).content).toContain('授权菜单');
  expect(r.message.content).toContain('授权菜单');
});

it('超过十六轮仍能完成正常页面任务', async () => {
  const calls = connection(
    ...Array.from({ length: 20 }, (_, i): [string, object][] => [
      ['page_assist', { action: 'search', target: '菜单' + i }],
    ]),
    '完成检索',
  );
  expect((await run(nav())).message.content).toContain('完成检索');
  expect(calls).toHaveLength(21);
});

it('页面共享开启也隔离独立业务注册表及接口目录', async () => {
  const { registerAdminAgentSkills } = await import('../skills');
  const execute = vi.fn(async () => ({
    count: 1,
    data: { region: '华南' },
    source: '销售明细',
  }));
  let allowed = true;
  registerAdminAgentSkills('sales', [
    {
      id: 'sales.orders',
      subject: '销售',
      description: '销售明细',
      permission: 'read',
      available: () => allowed,
      risk: 'read',
      maxRecords: 1,
      inputSchema: { properties: {}, required: [] },
      execute,
    },
  ]);
  try {
    const first = connection(
      [['find_tools', { query: '销售' }]],
      '没有可用工具',
    );
    await run(nav(), '查看销售', '查询销售明细');
    expect(execute).not.toHaveBeenCalled();
    for(const request of first){
      expect(request.tools.map((t:any)=>t.function.name).join(',')).not.toMatch(/sales_orders|swagger_|^report_|,report_/);
      expect(request.messages[0].content).not.toContain('report_create');
    }
    allowed = false;
    const next = connection([['find_tools', { query: '销售' }]], '无权限');
    await run(nav(), '查看销售', '查询销售明细');
    expect(JSON.stringify(next.at(-1).tools)).not.toContain('sales_orders');
  } finally {
    registerAdminAgentSkills('sales', []);
  }
});
