import { expect, it, vi } from 'vitest';
import { runAgentTurn } from '../chat';
import { registerAdminAgentSkills } from '../skills';
import { connection } from './native-fixture';
import { registerPage } from '../page';

it('直接打开唯一菜单，核对路由，不调用模型或业务工具', async () => {
  const path = '/customers';
  const nav = {
    path: '/home',
    menus: [{ path, name: '客户管理' }],
    open: vi.fn(async () => {
      nav.path = path;
    }),
  };
  const remove = registerPage(path, '', {
    active: () => nav.path === path,
    context: () => ({}),
    act: vi.fn(),
  });
  try {
    const requests = connection('不应调用');
    const result = await runAgentTurn(
      [{ role: 'User', content: '请帮我打开客户页面' }],
      '/',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    expect(nav.open).toHaveBeenCalledWith(path);
    expect(result.message.content).toContain('客户管理');
    expect(requests).toEqual([]);
  } finally {
    remove();
  }
});

it('面板关闭页面操作后也不开放业务接口', async () => {
  registerAdminAgentSkills('hidden', [
    {
      id: 'hidden.read',
      risk: 'read',
      description: '业务查询',
      permission: 'read',
      maxRecords: 1,
      inputSchema: { properties: {}, required: [] },
      execute: vi.fn(),
    },
  ]);
  try {
    const requests = connection(
      [['find_tools', { query: 'hidden' }]],
      '无法执行',
    );
    await runAgentTurn(
      [{ role: 'User', content: '查询库存' }],
      '/',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { directory: () => [] },
    );
    expect(JSON.stringify(requests.at(-1).tools)).not.toContain('hidden_read');
  } finally {
    registerAdminAgentSkills('hidden', []);
  }
});

it('截图仅随本轮发送，不开放页面执行工具', async () => {
  const images = ['data:image/png;base64,YQ==', 'data:image/png;base64,Yg=='];
  const calls = connection('已分析');
  await runAgentTurn(
    [{ role: 'User', content: '看图' }],
    '/',
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { mode: 'fast', image: images[0], images },
  );
  const input = JSON.stringify(calls[0].messages);
  for (const url of images) expect(input).toContain(url);
  expect(JSON.stringify(calls[0].tools)).not.toContain('page_assist');
});

it('响应脱敏，超时、部分成功和含糊指令不能触发修正', async () => {
  const { submissionIssue, explicitCorrection } =
    await import('../crud/feedback');
  for (const msg of ['已创建但校验失败', '超时', '部分成功，重复']) {
    expect(
      submissionIssue({ response: { data: { code: 10001, msg } } }, [])
        .rejected,
    ).toBe(false);
  }
  expect(explicitCorrection('名称为甲，名称为乙', '名称')).toBeUndefined();
  expect(explicitCorrection('名称为「西仓」', '名称')).toBe('西仓');
});

it('剪贴板仅含 items 时也能取得截图，纯文本不拦截', async () => {
  const { clipboardImages } = await import('../screenshots');
  const file = new File(['a'], 'test.png', { type: 'image/png' });
  expect(
    clipboardImages({
      items: [{ kind: 'file', type: file.type, getAsFile: () => file }],
    } as unknown as DataTransfer),
  ).toEqual([file]);
  expect(clipboardImages(null)).toEqual([]);
});

it('重名菜单只接受唯一分组路径，跳转被拦截不报成功', async () => {
  const { openRequestedPage } = await import('../page');
  const nav = {
    menus: ['甲', '乙'].map((name) => ({
      path: '/group' + name,
      name,
      children: [{ path: '/page' + name, name: '客户管理' }],
    })),
    path: '/home',
    open: vi.fn(),
  };
  expect(await openRequestedPage(() => nav, '打开客户管理')).toContain(
    '多个菜单',
  );
  expect(nav.open).not.toHaveBeenCalled();
  expect(await openRequestedPage(() => nav, '打开甲 → 客户管理')).toContain(
    '未能核实',
  );
  expect(nav.open).toHaveBeenCalledWith('/page甲');
});

it('网页模型首轮可直接操作页面，查询使用页面结果', async () => {
  const path = '/stock';
  const nav = { path, menus: [{ path, name: '库存' }], open: vi.fn() };
  const act = vi.fn(async () => '已按当前条件查询');
  const clear = registerPage(path, '', {
    active: () => true,
    context: () => ({ total: 52 }),
    act,
  });
  try {
    const calls = connection([['page_assist', { action: 'query' }]], '52 条');
    await runAgentTurn(
      [{ role: 'User', content: '统计库存数量' }],
      path,
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { mode: 'fast', navigation: () => nav },
    );
    expect(act).toHaveBeenCalledOnce();
    expect(JSON.stringify(calls[1].messages)).toContain('52');
  } finally {
    clear();
  }
});

it('页面保存拒绝后不接受模型的成功声明或同轮重试', async () => {
  const { PageSubmissionStopped } = await import('../crud/feedback');
  const path = '/stock';
  const nav = { path, menus: [{ path, name: '库存' }], open: vi.fn() };
  const commit = vi.fn(async () => {
    throw new PageSubmissionStopped('名称重复，未保存');
  });
  const clear = registerPage(path, '', {
    active: () => true,
    context: () => ({ view: 'create' }),
    act: vi.fn(),
    commit,
  });
  try {
    connection([['page_commit', { action: 'save' }]], '已保存');
    const turn = await runAgentTurn(
      [{ role: 'User', content: '保存当前表单' }],
      path,
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { mode: 'fast', navigation: () => nav },
    );
    expect(commit).not.toHaveBeenCalled();
    const result = await turn.approve!(new AbortController().signal);
    expect(commit).toHaveBeenCalledOnce();
    expect(result.message.content).toBe('名称重复，未保存');
  } finally {
    clear();
  }
});

it('无模型导航目标不存在时保留在本地，不连接供应商', async () => {
  const requests = connection('不应连接');
  const open = vi.fn();
  const result = await runAgentTurn(
    [{ role: 'User', content: '打开角色管理' }],
    '/',
    false,
    '',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    {
      navigationOnly: true,
      navigation: () => ({ path: '/', menus: [], open }),
    },
  );
  expect(requests).toHaveLength(0);
  expect(open).not.toHaveBeenCalled();
  expect(result.message.content).toContain('未找到');
});

it('真实授权首页与非标准菜单跳转均无需登记列表', async () => {
  const { openRequestedPage } = await import('../page');
  const nav = {
    home: '/index',
    path: '/other',
    captureSessionGuard: () => async () => {},
    menus: [{ path: '/help', name: '文档中心' }],
    resolve: (path: string) => ({ path, title: '文档中心' }),
    resolveView: (path: string) => ({ path, title: '文档中心' }),
    open: async (path: string) => {
      nav.path = path;
    },
  };
  expect(await openRequestedPage(() => nav, '打开首页')).toBe(
    '已打开「首页」。',
  );
  expect(nav.path).toBe('/index');
  expect(await openRequestedPage(() => nav, '打开文档中心')).toBe(
    '已打开「文档中心」。',
  );
  expect(nav.path).toBe('/help');
});

it('Codex 仅接受结构化且本轮已登记的页面操作，关闭共享后普通文本不能操作', async () => {
  const path = '/staff';
  const nav = { path, menus: [{ path, name: '用户管理' }], open: vi.fn() };
  const act = vi.fn(async () => '已查询');
  const clear = registerPage(path, '', {
    active: () => true,
    context: () => ({ total: 3 }),
    act,
  });
  const plan = vi
    .fn()
    .mockResolvedValueOnce({
      tool: 'page_assist',
      args: '{"action":"query"}',
      text: '',
    })
    .mockResolvedValueOnce({ tool: 'final', args: '{}', text: '3 条' });
  const transport = vi.fn(async () => '{"tool":"page_assist","args":"{}"}');
  const run = (enabled: boolean) =>
    runAgentTurn(
      [{ role: 'User', content: '查询用户数量' }],
      path,
      false,
      'local-codex',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      transport,
      {
        mode: 'fast',
        navigation: () => (enabled ? nav : undefined),
        planPage: plan,
      },
    );
  try {
    expect((await run(true)).message.content).toContain('3 条');
    expect(act).toHaveBeenCalledOnce();
    expect(plan.mock.calls[0]![0]).not.toContain('swagger_search');
    await run(false);
    expect(transport).toHaveBeenCalledOnce();
    expect(act).toHaveBeenCalledOnce();
    plan.mockResolvedValueOnce({
      tool: 'page_commit',
      args: '{"action":"save"}',
      text: '',
    });
    await expect(run(true)).rejects.toThrow();
    expect(act).toHaveBeenCalledOnce();
  } finally {
    clear();
  }
});
