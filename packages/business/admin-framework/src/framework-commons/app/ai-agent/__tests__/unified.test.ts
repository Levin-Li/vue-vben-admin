import { expect, it, vi } from 'vitest';
import {
  operationSession,
  registerOperationSurface,
} from '../../../shared/page-operations';
import { operationTools } from '../operation-tools';

it('无可区分记录的同名操作跨页拒绝，确认期间范围变化拒绝', async () => {
  let scope = '甲';
  const run = vi.fn();
  const actions = Array.from({ length: 34 }, (_, i) => ({
    key: String(i),
    label: i === 33 ? '保存' : i === 32 ? '删除' : i === 0 ? '删除' : String(i),
    run,
  }));
  const off = registerOperationSurface(() => ({
    title: '用户',
    path: '/u',
    revision: '1',
    actions,
  }));
  try {
    const s = operationSession(
      () => ({
        path: '/u',
        scope: () => scope,
        captureSessionGuard: () => async () => {},
      }),
      async () => {
        scope = '乙';
        return true;
      },
    );
    expect(s.inspect().actions.some((a) => a.label === '删除')).toBe(false);
    await expect(
      s.execute(s.inspect().actions.find((a) => a.label === '保存')!.id),
    ).rejects.toThrow();
    expect(run).not.toHaveBeenCalled();
  } finally {
    off();
  }
});
it('只暴露统一操作语义', () => {
  const tools = operationTools({
    navigate: () => undefined,
    signal: () => undefined,

    checkpoint: async () => true,
    trace: vi.fn(),
    stop: vi.fn(),
    redact: (s) => s,
  });
  expect(tools.map((t) => t.name).sort()).toEqual([
    'act',
    'batch',
    'context',
    'local_operations',
    'lookup_many',
    'navigate',
    'observe',
    'verify',
  ]);
});

import { afterEach } from 'vitest';
import { exclusive, taskJournal } from '../action-task';
import { connection } from './native-fixture';
import { runAgentTurn } from '../chat';
afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('中断状态跨任务生效，复核后原任务仍不能重放，参数不进存储', () => {
  const journal = taskJournal();
  journal.check('私有参数');
  expect(journal.pending()).toBe(false);
  journal.begin('私有参数');
  expect(JSON.stringify(sessionStorage)).not.toContain('私有参数');
  window.dispatchEvent(new Event('offline'));
  expect(journal.interrupted()).toBe(true);
  expect(journal.unknown()).toBe(true);
  const next = taskJournal();
  expect(() => next.begin('另一次写入')).toThrow();
  next.finish();
  expect(() => journal.check('私有参数')).toThrow(/禁止重放/);
  expect(() => journal.begin('私有参数')).toThrow();
});
it('并发轮次互斥且失败后释放', async () => {
  await expect(
    exclusive(async () => {
      await expect(exclusive(async () => 1)).rejects.toThrow();
      throw Error('stop');
    }),
  ).rejects.toThrow('stop');
  expect(await exclusive(async () => 2)).toBe(2);
});
it('实际管理端的模型请求只含通用入口，读取当前可见授权菜单', async () => {
  const requests = connection([['context', { keyword: '' }]], '查完了');
  const nav = {
    path: '/home',
    menus: [
      { path: '/one', name: '授权菜单' },
      { path: '/two', name: '禁止菜单', disabled: true },
    ],
    open: vi.fn(),
    selectSidebar: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  await runAgentTurn(
    [{ role: 'User', content: '查看可用菜单' }],
    '/home',
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { navigation: () => nav },
  );
  expect(requests[0].tools.map((t: any) => t.function.name).sort()).toEqual([
    'act',
    'batch',
    'context',
    'local_operations',
    'lookup_many',
    'navigate',
    'observe',
    'verify',
  ]);
  expect(JSON.stringify(requests[1].messages)).toContain('授权菜单');
  expect(JSON.stringify(requests[1].messages)).not.toContain('禁止菜单');
});

it('批量复用最新控件，增量核验无变化只返回新引用，旧编号不能重放', async () => {
  const values = ['', ''];
  const apply = vi.fn((i: number, value?: string) => {
    values[i] = value!;
  });
  const off = registerOperationSurface(() => ({
    title: '填表',
    path: '/form',
    revision: JSON.stringify(values),
    actions: values.map((display, i) => ({
      key: String(i),
      kind: '输入' as const,
      label: '字段' + i,
      display,
      readOnly: true,
      run: (value?: string) => apply(i, value),
    })),
  }));
  const nav = {
    path: '/form',
    viewKey: 'form',
    menus: [{ name: '填表', path: '/form' }],
    open: vi.fn(),
    selectSidebar: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  try {
    const last = () =>
      JSON.parse(
        requests
          .at(-1)
          .messages.filter((m: any) => m.role === 'tool')
          .at(-1).content,
      );
    let first = '';
    const requests: any[] = connection(
      [['observe', { offset: 0 }]],
      () => {
        const data = last();
        first = data.actions[0].id;
        return [
          [
            'batch',
            {
              items: data.actions.map((item: any, i: number) => ({
                id: item.id,
                value: '值' + i,
              })),
            },
          ],
        ];
      },
      [['verify', {}]],
      () => [['act', { id: first, value: '不应执行' }]],
      '完成',
    );
    await runAgentTurn(
      [{ role: 'User', content: '填入两个值' }],
      '/form',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    expect(values).toEqual(['值0', '值1']);
    expect(apply).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(requests.at(-1).messages)).toContain('unchanged');
    expect(JSON.stringify(requests.at(-1).messages)).toContain('引用失效');
  } finally {
    off();
  }
});

it('业务确认关闭未批准不会误判成功', async () => {
  const { watchDecision } = await import('../action-task');
  const state = watchDecision();
  const el = document.createElement('div');
  el.className = 'ant-modal-confirm';
  el.getClientRects = () =>
    [new DOMRect(0, 0, 20, 20)] as unknown as DOMRectList;
  document.body.append(el);
  try {
    expect(state.waiting()).toBe(true);
    el.remove();
    expect(state.waiting()).toBe(false);
    expect(state.cancelled()).toBe(true);
  } finally {
    state.close();
    el.remove();
  }
});

it('侧栏刷新期间用户改口后不能再打开原目标', async () => {
  const { openSidebar } = await import('../page');
  const nav = {
    path: '/home',
    menus: [{ path: '/one', name: '第一项' }],
    open: vi.fn(),
    selectSidebar: vi.fn(),
    refreshMenus: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  await expect(
    openSidebar(
      () => nav,
      '第一项',
      undefined,
      async () => {
        throw Error('改口');
      },
    ),
  ).rejects.toThrow('改口');
  expect(nav.refreshMenus).toHaveBeenCalledOnce();
  expect(nav.selectSidebar).not.toHaveBeenCalled();
});

it('列表未就绪期间不把空 DOM 当成空结果，等首屏完成', async () => {
  const { registerPage } = await import('../page');
  let ready = false;
  const nav = {
    path: '/cold',
    menus: [{ name: '慢列表', path: '/cold' }],
    open: vi.fn(),
    selectSidebar: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  const detach = registerPage('/cold', '', {
    active: () => true,
    ready: () => ready,
    context: () => ({}),
    act: vi.fn(),
  });
  const off = registerOperationSurface(() =>
    ready
      ? { title: '已加载的记录', path: '/cold', revision: '1', actions: [] }
      : undefined,
  );
  const calls = connection([['observe', { offset: 0 }]], '核实完成');
  const timer = setTimeout(() => {
    ready = true;
  }, 200);
  try {
    await runAgentTurn(
      [{ role: 'User', content: '核实名单' }],
      '/cold',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    expect(JSON.stringify(calls[1].messages)).toContain('已加载的记录');
  } finally {
    clearTimeout(timer);
    off();
    detach();
  }
});

it.each(['我先观察当前页面。', '已进入，当前页记录数为 10 条。'])(
  '无本轮操作证据的答复自动复核 %s',
  async (answer) => {
    const calls = connection(
      answer,
      [['observe', { offset: 0 }]],
      '实际已核实',
    );
    const nav = {
      path: '/cold',
      menus: [{ name: '列表', path: '/cold' }],
      open: vi.fn(),
      selectSidebar: vi.fn(),
      captureSessionGuard: () => async () => {},
    };
    const result = await runAgentTurn(
      [{ role: 'User', content: '请核查当前列表' }],
      '/cold',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    expect(calls).toHaveLength(3);
    expect(result.message.content).toBe('实际已核实');
  },
);

it('隐藏工作页仅能在已授权同一资源的前台观察，不能作为菜单入口', async () => {
  const { canOperateCurrent, directory } = await import('../page');
  const view = {
    path: '/editor',
    title: '明细编辑',
    resource: 'item',
    hidden: true,
  };
  const entry = {
    path: '/list',
    title: '业务列表',
    resource: 'item',
    hidden: false,
  };
  const nav = {
    path: view.path,
    menus: [{ path: entry.path, name: entry.title, disabled: false }],
    open: vi.fn(),
    resolve: (path: string) =>
      path === view.path ? view : path === entry.path ? entry : undefined,
  };
  expect(directory(nav, true).has(view.path)).toBe(false);
  expect(canOperateCurrent(nav)).toBe(true);
  view.resource = 'other';
  expect(canOperateCurrent(nav)).toBe(false);
  view.resource = 'item';
  nav.menus[0]!.disabled = true;
  expect(canOperateCurrent(nav)).toBe(false);
});

it('长任务只精简已经过期的控件快照，保留最新观察、原始指令和历史执行结论', async () => {
  const { compactObservations } = await import('../observation-history');
  const raw = {
    actions: [{ id: 'op-old', label: '重复控件'.repeat(500) }],
    summary: '历史状态',
  };
  const first = {
    type: 'function_call_result' as const,
    callId: 'a',
    name: 'act',
    status: 'completed' as const,
    output: JSON.stringify({ result: '已触发，待核验', page: raw }),
  };
  const last = {
    ...first,
    callId: 'b',
    output: JSON.stringify({ ...raw, actions: [{ id: 'op-new' }] }),
  };
  const entries = [first, last];
  const compact = compactObservations(entries);
  expect(JSON.stringify(compact)).not.toContain('op-old');
  expect(JSON.stringify(compact)).toContain('已触发，待核验');
  expect(compact[1]).toEqual(last);
  expect(first.output).toContain('op-old');
  expect(compact[0]).toMatchObject({ callId: 'a' });
});

it('SDK 发送给模型的历史操作保留调用配对，旧观察不再包含失效引用', async () => {
  const off = registerOperationSurface(() => ({
    path: '/edit',
    title: '编辑',
    revision: '1',
    actions: [{ key: 'edit', label: '当前按钮', readOnly: true, run: vi.fn() }],
  }));
  try {
    const nav = {
      path: '/edit',
      menus: [{ path: '/edit', name: '编辑' }],
      selectSidebar: vi.fn(),
      open: vi.fn(),
      captureSessionGuard: () => async () => {},
    };
    const calls = connection(
      [['observe', { offset: 0 }]],
      [['observe', { offset: 0 }]],
      '核实完成',
    );
    await runAgentTurn(
      [{ role: 'User', content: '核对页面' }],
      '/edit',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    const replies = calls.at(-1).messages.filter((m: any) => m.role === 'tool');
    expect(replies).toHaveLength(2);
    expect(replies[0].content).toContain('previousControlIdsOmitted');
    expect(replies[0].content).not.toContain('当前按钮');
    expect(replies[1].content).toContain('当前按钮');
  } finally {
    off();
  }
});

it.each([
  ['业务对象', 1],
  ['错误文案', 0],
])('准确编号的按钮只兼容自身文案 %s', async (value, count) => {
  const run = vi.fn();
  const off = registerOperationSurface(() => ({
    path: '/items',
    title: '对象目录',
    revision: '1',
    actions: [{ key: 'target', label: '业务对象', readOnly: true, run }],
  }));
  try {
    const nav = {
      path: '/items',
      menus: [{ path: '/items', name: '目录' }],
      open: vi.fn(),
      selectSidebar: vi.fn(),
      captureSessionGuard: () => async () => {},
    };
    const requests: any[] = connection(
      [['observe', { offset: 0 }]],
      () => {
        const answer = JSON.parse(requests.at(-1).messages.at(-1).content);
        return [['act', { id: answer.actions[0].id, value }]];
      },
      '检查结束',
    );
    await runAgentTurn(
      [{ role: 'User', content: '选中业务对象' }],
      '/items',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    expect(run).toHaveBeenCalledTimes(count);
  } finally {
    off();
  }
});

it('局部错误优先于没有证据的整页成功结论', async () => {
  document.body.innerHTML = '<main><div role="alert">组件加载失败</div></main>';
  const alert = document.querySelector('[role=alert]') as HTMLElement;
  vi.spyOn(document, 'elementFromPoint').mockReturnValue(alert);
  vi.spyOn(alert, 'getClientRects').mockReturnValue([
    new DOMRect(0, 0, 100, 40),
  ] as unknown as DOMRectList);
  vi.spyOn(alert, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 100, 40),
  );
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({
    visibility: 'visible',
    display: 'block',
    opacity: '1',
    pointerEvents: 'auto',
  } as CSSStyleDeclaration);
  const nav = {
    path: '/preview',
    menus: [{ path: '/preview', name: '预览' }],
    open: vi.fn(),
    selectSidebar: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  try {
    connection([['observe', { offset: 0 }]], '已成功');
    const result = await runAgentTurn(
      [{ role: 'User', content: '预览并核对' }],
      '/preview',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    expect(result.message.content).toContain('组件加载失败');
    expect(result.message.content).not.toContain('已成功');
  } finally {
    document.body.replaceChildren();
  }
});

it('返回工作页后的再次返回可执行，轨迹保留操作前页面和弹窗', async () => {
  const { Modal } = await import('ant-design-vue');
  vi.spyOn(Modal, 'confirm').mockImplementation((config: any) => {
    queueMicrotask(() => {
      config.onOk();
      config.afterClose();
    });
    return { destroy: vi.fn(), update: vi.fn() };
  });
  const nav = {
    path: '/work',
    viewKey: '/work',
    menus: [
      { name: '工作页', path: '/work' },
      { name: '列表', path: '/list' },
    ],
    open: vi.fn(),
    selectSidebar: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  const back = vi.fn(() => {
    nav.path = nav.viewKey = '/list';
  });
  const off = registerOperationSurface(() => ({
    title: '详细设置',
    dialog: true,
    path: nav.path,
    revision: nav.path,
    actions:
      nav.path === '/work'
        ? [{ key: 'back', label: '返回列表', run: back }]
        : [
            {
              key: 'open',
              label: '进入',
              readOnly: true,
              run: () => {
                nav.path = nav.viewKey = '/work';
              },
            },
          ],
  }));
  try {
    const step = (name: string) =>
      [['act', { id: '@' + name, value: '' }]] as [
        string,
        Record<string, string>,
      ][];
    connection(
      [['observe', { offset: 0 }]],
      step('返回列表'),
      step('进入'),
      step('返回列表'),
      '完成',
    );
    const trace = vi.fn();
    await runAgentTurn(
      [{ role: 'User', content: '返回两次' }],
      '/work',
      false,
      'test',
      vi.fn(),
      undefined,
      trace,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    expect(back).toHaveBeenCalledTimes(2);
    expect(trace.mock.calls.map(([entry]) => entry.source)).toContain(
      '工作页 · 详细设置 · 返回列表',
    );
  } finally {
    off();
  }
});

it('请求的字段和动作进入首屏，不以同名按钮猜选', () => {
  const off = registerOperationSurface(() => ({
    title: '字段',
    dialog: true,
    path: '/work',
    revision: '1',
    actions: Array.from({ length: 60 }, (_, i) => ({
      label: '分组',
      key: String(i),
      target: i === 56 ? '⠿ 负责人 文本' : '字段' + i,
      run: vi.fn(),
    })),
  }));
  try {
    const s = operationSession(
      () => ({ path: '/work', captureSessionGuard: () => async () => {} }),
      async () => true,
    );
    expect(s.inspect(0, '按负责人分组').actions[0]?.target).toBe(
      '⠿ 负责人 文本',
    );
    expect(s.uniqueLabel('分组')).toBe(false);
  } finally {
    off();
  }
});

it('过期控件历史保留仍有用的字段和结果，重复值只发送最近一份', async () => {
  const { compactObservations } = await import('../observation-history');
  const record = (i: number, feedback: string) => ({
    type: 'function_call_result' as const,
    name: 'act',
    status: 'completed' as const,
    callId: String(i),
    output: JSON.stringify({
      page: { actions: [{ id: i }], summary: '摘要'.repeat(300), feedback },
    }),
  });
  const data = compactObservations([
    record(1, '目录值'),
    record(2, '目录值'),
    record(3, '试算值'),
  ]);
  expect(JSON.stringify(data).match(/目录值/g)).toHaveLength(1);
  expect(JSON.stringify(data)).toContain('试算值');
});

it('模型可按控件格式填写结构化数据，普通输入框拒绝该能力', async () => {
  const fill = vi.fn();
  const plain = vi.fn();
  const off = registerOperationSurface(() => ({
    title: '演示',
    path: '/form',
    revision: 'a',
    actions: [
      {
        key: 'sample',
        label: '配置',
        structured: true,
        kind: '输入' as const,
        format: '对象数组',
        readOnly: true,
        run: fill,
      },
      {
        key: 'text',
        label: '备注',
        kind: '输入' as const,
        readOnly: true,
        run: plain,
      },
    ],
  }));
  try {
    const requests = connection(
      [['observe', { offset: 0 }]],
      [['structured_input', { id: '@配置', items: [{ count: 2 }] }]],
      [['structured_input', { id: '@备注', items: [{ ignored: true }] }]],
      '完成观察',
    );
    const nav = {
      path: '/form',
      menus: [{ name: '演示', path: '/form' }],
      captureSessionGuard: () => async () => {},
      open: vi.fn(),
      selectSidebar: vi.fn(),
    };
    await runAgentTurn(
      [{ role: 'User', content: '填写示例' }],
      '/form',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    expect(fill.mock.calls[0]?.[0]).toBe('[{"count":2}]');
    expect(plain).not.toHaveBeenCalled();
    expect(JSON.stringify(requests.at(-1).messages)).toContain(
      '不接受结构化输入',
    );
  } finally {
    off();
  }
});
