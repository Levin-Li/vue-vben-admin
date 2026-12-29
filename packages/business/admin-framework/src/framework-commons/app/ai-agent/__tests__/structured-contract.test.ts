import { afterEach, expect, it, vi } from 'vitest';
import { registerOperationSurface } from '../../../shared/page-operations';
import { runAgentTurn } from '../chat';
import { connection } from './native-fixture';
import { operationTools } from '../operation-tools';
import { executionGoal } from '../mission';

const nav = {
  path: '/work',
  viewKey: 'work',
  menus: [{ name: '编辑器', path: '/work' }],
  captureSessionGuard: () => async () => {},
  open: vi.fn(),
  selectSidebar: vi.fn(),
};
const off: Array<() => void> = [];
afterEach(() => {
  while (off.length) off.pop()!();
  sessionStorage.clear();
  vi.restoreAllMocks();
});
const fixture = (fill = vi.fn()) => {
  const plain = vi.fn(),
    save = vi.fn(),
    events: unknown[] = [];
  off.push(
    registerOperationSurface(() => ({
      title: '编辑器',
      path: '/work',
      revision: 'v1',
      actions: [
        {
          key: 'spec',
          label: '坐标序列',
          kind: '输入',
          readOnly: true,
          structured: true,
          format: '每项含 x 和 y 两个数值',
          structuredScope: 'scope',
          maxLength: 150,
          run: fill,
        },
        {
          key: 'plain',
          label: '备注',
          kind: '输入',
          readOnly: true,
          run: plain,
        },
        {
          key: 'requiresDecision',
          label: '确认项',
          kind: '输入',
          structured: true,
          confirm: '继续前须确认',
          run: save,
        },
      ],
    })),
  );
  const tools = operationTools({
    navigate: () => nav,
    checkpoint: async () => true,
    signal: () => undefined,
    trace: vi.fn(),
    measure: (e) => events.push(e),
    stop: vi.fn(),
    redact: (s) => s,
    goal: executionGoal('检查当前配置', vi.fn()),
  });
  const call = async (name: string, args: object) => {
    const target = tools.find((t) => t.name === name)!;
    if (target.type !== 'function') throw Error('expected native tool');
    return target.invoke({} as any, JSON.stringify(args)) as Promise<string>;
  };
  return { call, fill, save, plain, events, tools };
};

it('仅依据当前前景结构化输入契约动态提供可选目标与格式，排除普通与待确认字段', async () => {
  fixture();
  const calls = connection([['observe', { offset: 0 }]], '已核对');
  await runAgentTurn(
    [{ role: 'User', content: '查看当前编辑器' }],
    nav.path,
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { navigation: () => nav },
  );
  const schema = (i: number) =>
    calls[i].tools.find((t: any) => t.function.name === 'execute')?.function;
  expect(JSON.stringify(schema(0))).not.toContain('坐标序列');
  const current = schema(1);
  expect(JSON.stringify(current)).toContain('@坐标序列');
  expect(JSON.stringify(current)).toContain('每项含 x 和 y 两个数值');
  expect(JSON.stringify(current)).toContain('150');
  expect(JSON.stringify(current)).not.toMatch(/确认项|备注/);
});

it('显式结构化目标接受单对象和 JSON 文本，普通字段保留原值', async () => {
  const { call, fill, plain } = fixture();
  await call('observe', { offset: 0 });
  for (const items of [{ x: 1, y: 2 }, '[{"x":1,"y":2}]', '{"x":1,"y":2}']) {
    await call('structured_input', { id: '@坐标序列', items });
  }
  expect(fill.mock.calls.map((args) => args[0])).toEqual(
    Array(3).fill('[{"x":1,"y":2}]'),
  );
  await call('act', { id: '@备注', value: '{"x":1}' });
  expect(plain).toHaveBeenCalledWith('{"x":1}', expect.any(Function));
});

it('拒绝歧义输入、危险属性、无效补丁及需要审批的目标，错误可定位且不回显输入', async () => {
  const { call, fill, save, plain, events } = fixture();
  await call('observe', { offset: 0 });
  for (const data of [
    { items: '{"private":"never-echo"' },
    { items: [{ x: 1 }], ref: '' },
    { items: JSON.parse('{"nested":{"__proto__":{"x":1}}}') },
    { items: '[1,2]' },
    { items: '[]' },
    { items: 'null' },
    { items: [{ x: 1 }], extra: 1 },
    { items: [{ x: 1 }], overrides: [] },
    { items: [{ x: 1 }], then: ['@'] },
    { items: [{ x: 1 }], id: '@确认项' },
    { items: [{ x: 1 }], id: '@备注' },
  ]) {
    const result = await call('structured_input', { id: '@坐标序列', ...data });
    expect(result).toMatch(/^\[validation:invalid_arguments\]/);
    expect(result).not.toContain('never-echo');
  }
  expect(fill).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(plain).not.toHaveBeenCalled();
  expect(events).toContainEqual({
    kind: 'diagnostic',
    stage: 'validation',
    code: 'invalid_arguments',
    executed: false,
  });
  expect(JSON.stringify(events)).not.toMatch(/never-echo|坐标序列/);
  const first = JSON.parse(
    await call('structured_input', {
      id: '@坐标序列',
      items: [{ x: 1 }, { x: 2 }],
    }),
  );
  const patch = { index: 0, changes: { x: 3 } };
  for (const overrides of [
    [patch, patch],
    [null],
    [{ ...patch, wrong: 'test' }],
    ['wrong'],
  ]) {
    expect(
      await call('structured_input', {
        id: '@坐标序列',
        ref: first.configurationRef,
        overrides,
      }),
    ).toMatch(/^\[validation:invalid_arguments\]/);
  }
  expect(fill).toHaveBeenCalledTimes(1);
});
it('区分目标失效和已派发但未通过的控件，不自动重放', async () => {
  const { call, events, fill } = fixture(vi.fn(() => false));
  await call('observe', { offset: 0 });
  expect(
    await call('structured_input', { id: 'expired', items: [{ x: 1 }] }),
  ).toMatch(/^\[target:stale_target\]/);
  expect(
    await call('structured_input', { id: '@坐标序列', items: [{ x: 1 }] }),
  ).toMatch(/^\[control:control_rejected\]/);
  expect(fill).toHaveBeenCalledTimes(1);
  expect(events).toContainEqual({
    kind: 'diagnostic',
    stage: 'target',
    code: 'stale_target',
    executed: false,
  });
  expect(events).toContainEqual({
    kind: 'diagnostic',
    stage: 'control',
    code: 'control_rejected',
    executed: true,
  });
});

it('页面变更后不再暴露旧结构化工具描述，也不派发旧输入', async () => {
  const { tools, call, fill } = fixture();
  const target = tools.find((t) => t.name === 'structured_input')!;
  if (target.type !== 'function') throw Error('expected native tool');
  await call('observe', { offset: 0 });
  expect(await target.isEnabled({} as any, {} as any)).toBe(true);
  expect(target.description).toContain('坐标序列');
  nav.path = '/another';
  try {
    expect(await target.isEnabled({} as any, {} as any)).toBe(false);
    expect(target.description).not.toContain('坐标序列');
    expect(
      await call('structured_input', { id: '@坐标序列', items: { x: 1 } }),
    ).toContain('stale_target');
    expect(fill).not.toHaveBeenCalled();
  } finally {
    nav.path = '/work';
  }
});

it('工具说明使用的全部示例均能通过自身契约，互斥和无效组合不能执行', async () => {
  const { schemas, examples } = await import('../tool-protocol');
  for (const key of Object.keys(schemas) as (keyof typeof schemas)[])
    for (const example of examples[key])
      expect(schemas[key].safeParse(example).success).toBe(true);
  expect(schemas.observe.parse({ offset: '0' })).toEqual({ offset: 0 });
  expect(schemas.observe.safeParse({ detail: '字段', since: 1 }).success).toBe(
    false,
  );
  expect(
    schemas.execute.safeParse({ target: '列', actions: [{ target: '查询' }] })
      .success,
  ).toBe(false);
  expect(
    schemas.execute.safeParse({ actions: [{ target: '列', value: 123 }] })
      .success,
  ).toBe(false);
});
