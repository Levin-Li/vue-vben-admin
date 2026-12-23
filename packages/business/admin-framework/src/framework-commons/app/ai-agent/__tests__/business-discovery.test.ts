import { describe, expect, it, vi } from 'vitest';
import { runAgentTurn } from '../chat';
import { registerAdminAgentSkills, type AgentSkill } from '../skills';
import { localBusinessPages } from '../business-discovery';
import type { Navigation } from '../page';

const page = { path: '/gauge', name: '水位观测' };
const menus: Navigation['menus'] = [
  { name: '水务', path: '/group', children: [page] },
];
const nav: Navigation = {
  menus,
  path: '/',
  open: vi.fn(),
  resolve: (path) =>
    path === '/group' ? undefined : { path, title: '水位观测' },
};
const service: AgentSkill = {
  id: 'newModule.gauge.list',
  risk: 'read',
  permission: '水位观测查询权限',
  description: '授权水位观测列表',
  maxRecords: 1,
  inputSchema: {
    required: [],
    properties: { pageIndex: { type: 'integer' }, limit: { type: 'integer' } },
  },
  execute: vi.fn(async () => ({
    count: 1,
    data: { total: 79 },
    source: '水位观测列表',
  })),
};
const proposal = (skill: string, args: Record<string, unknown>) =>
  JSON.stringify({ type: 'skill_call', skill, arguments: args });
const list = proposal(service.id, { limit: 1, pageIndex: 1 });
const chat = vi.fn(async () => '本轮未调用');
function turn(content: string, source = nav) {
  return runAgentTurn(
    [{ role: 'User', content }],
    '/',
    false,
    'demo',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    chat,
    { directory: () => localBusinessPages(source, [], () => false) },
  );
}

describe('新增业务按模块声明发现，不依赖专用问句', () => {
  it('不共享页面也能在本机定位，未授权菜单、按钮、帮助不返回', async () => {
    const mapping = {
      ...page,
      title: '水位观测',
      resource: 'Gauge',
      operations: [
        { label: '核查水位', requireAuthorizations: ['read'] },
        { label: '密级调整', requireAuthorizations: ['admin'] },
      ],
    };
    const pages = localBusinessPages(
      nav,
      [
        {
          backendRouteMappings: [mapping],
          agentHelp: [{ title: '水位观测手册', pages: [page] }],
        },
      ] as any,
      (permissions) => permissions.includes('read'),
    );
    expect(pages[0]).toMatchObject({
      actions: ['核查水位'],
      help: ['水位观测手册'],
    });
    const result = await turn('我要配置水位观测');
    expect(result.message.content).toContain('水务 → 水位观测');
    expect(nav.open).not.toHaveBeenCalled();
    expect(chat).not.toHaveBeenCalled();
    expect(
      localBusinessPages(
        {
          ...nav,
          menus: [
            { ...page, show: false },
            { ...page, disabled: true },
          ],
        },
        [],
        () => true,
      ),
    ).toEqual([]);
  });
  it('同名业务先选分组，不能自动选第一项', async () => {
    const second = {
      name: '气象',
      path: '/other',
      children: [{ ...page, path: '/weather' }],
    };
    const result = await turn('打开水位观测', {
      ...nav,
      menus: [...menus, second],
      resolve: (path) =>
        ['/weather', '/gauge'].includes(path)
          ? { path, title: page.name }
          : undefined,
    });
    expect(result.message.questions?.[0]?.options).toEqual([
      '水务 → 水位观测',
      '气象 → 水位观测',
    ]);
    expect(nav.open).not.toHaveBeenCalled();
  });
  it('只使用已授权业务总数，撤权后不再查询', async () => {
    chat.mockResolvedValueOnce(list).mockResolvedValueOnce('总数为79');
    let allowed = true;
    registerAdminAgentSkills('newModule', [
      { ...service, available: () => allowed },
    ]);
    try {
      expect(
        (await turn('现在系统中总共有多少个水位观测')).message.content,
      ).toContain('79');
      allowed = false;
      expect((await turn('水位观测总数')).message.content).not.toContain('79');
      expect(service.execute).toHaveBeenCalledOnce();
    } finally {
      registerAdminAgentSkills('newModule', []);
    }
  });
});

it('真实拒绝后不走其他接口或页面，权限撤销后不显示旧入口', async () => {
  const execute = vi.fn().mockRejectedValue({ response: { status: 403 } });
  const other = vi.fn();
  registerAdminAgentSkills('newModule', [{ ...service, execute }]);
  registerAdminAgentSkills('com.levin.oak.base.generatedApi', [
    {
      ...service,
      id: 'com.levin.oak.base.generatedApi.search',
      execute: other,
    },
  ]);
  try {
    chat.mockResolvedValueOnce(list);
    const result = await turn('水位观测总数');
    expect(result.message.content).toContain('未能核实');
    expect(execute).toHaveBeenCalledOnce();
    expect(other).not.toHaveBeenCalled();
    expect(nav.open).not.toHaveBeenCalled();
  } finally {
    registerAdminAgentSkills('newModule', []);
    registerAdminAgentSkills('com.levin.oak.base.generatedApi', []);
  }
});

it('只读通用接口必须唯一且无必填条件，只相信服务端总数', async () => {
  const base = 'com.levin.oak.base.generatedApi';
  const execute = vi.fn(async () => ({
    source: '入口',
    data: {
      items: [
        {
          method: 'list',
          risk: 'read',
          service: 'GaugeService',
          title: '水位观测',
        },
      ],
    },
    count: 1,
  }));
  const read = vi.fn(async () => ({
    source: '仪表',
    data: { total: 19, items: [] },
    count: 0,
  }));
  const str = { type: 'string' as const };
  registerAdminAgentSkills(base, [
    {
      ...service,
      id: base + '.search',
      inputSchema: { properties: { query: str }, required: ['query'] },
      execute,
    },
    {
      ...service,
      id: base + '.read',
      inputSchema: {
        properties: { data: str, service: str, method: str },
        required: ['data', 'service', 'method'],
      },
      execute: read,
    },
  ]);
  try {
    chat
      .mockResolvedValueOnce(proposal(base + '.search', { query: '水位观测' }))
      .mockResolvedValueOnce(
        proposal(base + '.read', {
          service: 'GaugeService',
          method: 'list',
          data: '{}',
        }),
      )
      .mockResolvedValueOnce('总数为19');
    expect((await turn('水位观测总数')).message.content).toContain('19');
    expect(read).toHaveBeenCalledWith(
      { service: 'GaugeService', method: 'list', data: '{}' },
      false,
    );
  } finally {
    registerAdminAgentSkills(base, []);
  }
});

it('用户明确打开并且已共享页面时才允许导航，未共享时仅给路径', async () => {
  const { registerPage } = await import('../page');
  const live = {
    ...nav,
    open: vi.fn(async (path: string) => {
      live.path = path;
    }),
  };
  const remove = registerPage('/gauge', '/Gauge', {
    active: () => true,
    context: () => ({}),
    act: vi.fn(),
    title: '水位观测',
  });
  try {
    expect((await turn('打开水位观测', live)).message.content).toContain(
      '水务 → 水位观测',
    );
    expect(live.open).not.toHaveBeenCalled();
    chat.mockResolvedValueOnce(
      proposal('page.assist', { action: 'open', target: '水位观测' }),
    );
    const result = await runAgentTurn(
      [{ role: 'User', content: '打开水位观测' }],
      '/',
      false,
      'demo',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      chat,
      {
        directory: () => localBusinessPages(live, [], () => false),
        navigation: () => live,
      },
    );
    expect(live.open).toHaveBeenCalledWith('/gauge');
    expect(result.message.content).toContain('已打开');
  } finally {
    remove();
  }
});

it('筛选查询保留模型根据用户要求提供的参数，不自行改为无条件计数', async () => {
  const execute = vi.fn(async () => ({
    count: 0,
    data: { total: 0 },
    source: '已停用水位观测',
  }));
  registerAdminAgentSkills('newModule', [
    {
      ...service,
      execute,
      inputSchema: {
        required: [],
        properties: { enabled: { type: 'boolean' } },
      },
    },
  ]);
  try {
    chat
      .mockResolvedValueOnce(proposal(service.id, { enabled: false }))
      .mockResolvedValueOnce('已停用 0 个');
    const result = await turn('有多少个已停用水位观测');
    expect(execute).toHaveBeenCalledWith({ enabled: false }, false);
    expect(result.message.content).toContain('已停用 0 个');
  } finally {
    registerAdminAgentSkills('newModule', []);
  }
});

it('名字后缀相同也不自动调用其他范围的列表', async () => {
  const execute = vi.fn();
  registerAdminAgentSkills('newModule', [
    { ...service, subject: '社交用户', execute },
  ]);
  try {
    const result = await turn('用户总数');
    expect(execute).not.toHaveBeenCalled();
    expect(result.message.content).toContain('无法核实');
  } finally {
    registerAdminAgentSkills('newModule', []);
  }
});
