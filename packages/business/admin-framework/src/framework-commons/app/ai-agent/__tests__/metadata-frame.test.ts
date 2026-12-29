import { afterEach, expect, it, vi } from 'vitest';
import { registerOperationSurface } from '../../../shared/page-operations';
import { runAgentTurn } from '../chat';
import { connection } from './native-fixture';

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});
const nav = {
  path: '/lab',
  viewKey: '1',
  menus: [{ name: '实验室', path: '/lab' }],
  open: vi.fn(),
  selectSidebar: vi.fn(),
  captureSessionGuard: () => async () => {},
  directory: () => [
    {
      title: '实验室',
      path: '/lab',
      breadcrumb: '设备 → 实验室',
      names: ['实验室'],
      actions: ['刷新'],
      help: ['观测手册'],
      operations: [{ label: '刷新', description: '只读当前传感器' }],
    },
  ],
};
const run = () =>
  runAgentTurn(
    [{ role: 'User', content: '查看实验室状态' }],
    '/lab',
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { navigation: () => nav },
  );

it('目录可通过动作说明发现入口，详情只投影当前目标及关联信息', async () => {
  const execute = vi.fn();
  const off = registerOperationSurface(() => ({
    path: '/lab',
    revision: '1',
    title: '实验室',
    actions: [
      {
        key: 'a',
        label: '刷新',
        readOnly: true,
        composable: true,
        resultRegion: '测量值',
        formFields: ['温度'],
        run: execute,
      },
      { key: 'b', label: '另一个操作', run: execute },
    ],
  }));
  try {
    const calls = connection(
      [['context', { keyword: '传感器' }]],
      [['observe', { offset: 0, detail: '@刷新' }]],
      '已查看',
    );
    await run();
    const replies = calls
      .at(-1)
      .messages.filter((m: any) => m.role === 'tool')
      .map((m: any) => JSON.parse(m.content));
    expect(replies[0].capabilities[0].page).toBe('设备 → 实验室');
    expect(replies[1].detail).toMatchObject({
      label: '刷新',
      resultRegion: '测量值',
      formFields: ['温度'],
      description: '只读当前传感器',
      composable: true,
    });
    expect(JSON.stringify(replies[1])).not.toContain('另一个操作');
    expect(execute).not.toHaveBeenCalled();
  } finally {
    off();
  }
});

it('增量只发变化和当前编号，跨页面或错误基线恢复全量', async () => {
  let v = '低';
  const off = registerOperationSurface(() => ({
    path: '/lab',
    title: '实验室',
    revision: v,
    actions: Array.from({ length: 16 }, (_, i) => ({
      key: String(i),
      label: '温度' + i,
      kind: '输入' as const,
      display: i === 1 ? v : '稳定',
      format: '仅支持数值',
      readOnly: true,
      run: vi.fn(),
    })),
  }));
  try {
    const replies: any[] = [];
    function take() {
      replies.push(JSON.parse(calls.at(-1).messages.at(-1).content));
    }
    const calls: any[] = connection(
      [['observe', { offset: 0 }]],
      () => {
        take();
        v = '高';
        return [['observe', { offset: 0, since: replies[0].revision }]];
      },
      () => {
        take();
        return [['observe', { offset: 0, since: 99999 }]];
      },
      () => {
        take();
        nav.viewKey = '2';
        return [['observe', { offset: 0, since: replies[2].revision }]];
      },
      () => {
        take();
        return '已查看';
      },
    );
    await run();
    expect(replies[1].changed).toHaveLength(1);
    expect(replies[1].changed[0]).toMatchObject({
      index: 1,
      action: { display: '高' },
    });
    expect(replies[1].ids).toHaveLength(16);
    expect(replies[2].actions).toHaveLength(16);
    expect(replies[3].actions).toHaveLength(16);
    expect(JSON.stringify(replies[1]).length).toBeLessThan(
      JSON.stringify(replies[2]).length,
    );
  } finally {
    nav.viewKey = '1';
    off();
  }
});

it('单项填写可按基线接收增量，原始参数与核对回执保留，后续可完整观察', async () => {
  let value = '';
  const off = registerOperationSurface(() => ({
    path: '/lab',
    title: '实验室',
    revision: value,
    actions: Array.from({ length: 12 }, (_, i) => ({
      key: String(i),
      label: '读数' + i,
      kind: '输入' as const,
      display: i === 0 ? value : '稳定',
      readOnly: true,
      run: (v?: string) => {
        value = v!;
      },
    })),
  }));
  try {
    let result: any;
    const calls: any[] = connection(
      [['observe', { offset: 0 }]],
      () => [
        [
          'act',
          {
            id: '@读数0',
            value: '22',
            since: JSON.parse(calls.at(-1).messages.at(-1).content).revision,
          },
        ],
      ],
      () => {
        result = JSON.parse(calls.at(-1).messages.at(-1).content);
        return [['observe', { offset: 0 }]];
      },
      '已核对',
    );
    await run();
    expect(result).toMatchObject({
      effect: 'field',
      page: { changed: [{ index: 0, action: { display: '22' } }] },
    });
    expect(
      JSON.parse(calls.at(-1).messages.at(-1).content).actions,
    ).toHaveLength(12);
    expect(
      calls
        .at(-1)
        .messages.find((m: any) => m.tool_calls?.[0].function.name === 'act')
        .tool_calls[0].function.arguments,
    ).toContain('"value":"22"');
  } finally {
    off();
  }
});

it('最小协议保留局部读取之外的有效引用，版本改变后不能再用', async () => {
  const fill = vi.fn(),
    click = vi.fn();
  let version = '1',
    id = '',
    stale = '';
  const off = registerOperationSurface(() => ({
    path: '/lab',
    title: '实验室',
    revision: version,
    actions: [
      { key: 'a', label: '读数', kind: '输入', readOnly: true, run: fill },
      {
        key: 'b',
        label: '配置',
        kind: '输入',
        readOnly: true,
        structured: true,
        run: fill,
      },
      { key: 'c', label: '刷新', readOnly: true, composable: true, run: click },
      ...['筛选', '编辑'].map((target) => ({
        key: target,
        label: '金额',
        target,
        kind: '输入' as const,
        readOnly: true,
        run: fill,
      })),
    ],
  }));
  try {
    const last = () => JSON.parse(calls.at(-1).messages.at(-1).content);
    const calls: any[] = connection(
      [['observe', {}]],
      () => {
        id = last().actions[0].id;
        return [['observe', { target: '配置', offset: '0' }]];
      },
      [['verify', { target: '@配置' }]],
      [['execute', { target: '读数' }]],
      () => [['execute', { target: id, value: '12' }]],
      [['execute', { target: '金额', value: '3' }]],
      [
        [
          'execute',
          {
            actions: [{ target: '配置', value: { n: 1 } }, { target: '刷新' }],
          },
        ],
      ],
      () => {
        stale = last().page.actions[0].id;
        version = '2';
        return [['observe', { target: '配置' }]];
      },
      () => [['execute', { target: stale, value: '禁止' }]],
      '结束',
    );
    await run();
    expect(calls[0].tools.map((x: any) => x.function.name).sort()).toEqual([
      'discover',
      'execute',
      'observe',
      'verify',
    ]);
    expect(JSON.parse(calls[2].messages.at(-1).content).detail.label).toBe(
      '配置',
    );
    expect(JSON.parse(calls[4].messages.at(-1).content)).toMatchObject({
      executed: false,
      field: 'value',
    });
    expect(JSON.parse(calls[6].messages.at(-1).content)).toMatchObject({
      status: 'ambiguous',
      candidates: [{ group: '筛选' }, { group: '编辑' }],
    });
    expect(fill.mock.calls.map((x) => x[0])).toEqual(['12', '[{"n":1}]']);
    expect(click).toHaveBeenCalledTimes(1);
  } finally {
    off();
  }
});

it('按引用续读当前控件，支持计划并允许从无效参数恢复', async () => {
  const off = registerOperationSurface(() => ({
    path: '/lab',
    title: '实验室',
    revision: '1',
    actions: Array.from({ length: 34 }, (_, i) => ({
      key: String(i),
      label: '字段' + i,
      kind: '输入' as const,
      readOnly: true,
      run: vi.fn(),
    })),
  }));
  try {
    const calls: any[] = connection(
      [['observe', { since: -1 }]],
      [['observe', {}]],
      () => [
        [
          'observe',
          { cursor: JSON.parse(calls.at(-1).messages.at(-1).content).cursor },
        ],
      ],
      [['plan', { remaining: ['核对结果'] }]],
      [['plan', { remaining: [] }]],
      '完成',
    );
    await runAgentTurn(
      [{ role: 'User', content: '查看实验室' }],
      '/lab',
      false,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav, plan: vi.fn() },
    );
    expect(calls[0].tools.map((t: any) => t.function.name).sort()).toEqual([
      'discover',
      'execute',
      'observe',
      'plan',
      'verify',
    ]);
    expect(JSON.parse(calls[1].messages.at(-1).content)).toMatchObject({
      field: 'since',
      executed: false,
    });
    expect(
      JSON.parse(calls[3].messages.at(-1).content).actions.map(
        (x: any) => x.label,
      ),
    ).toEqual(['字段32', '字段33']);
  } finally {
    off();
  }
});
