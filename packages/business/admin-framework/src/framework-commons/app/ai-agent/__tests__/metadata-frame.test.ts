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
