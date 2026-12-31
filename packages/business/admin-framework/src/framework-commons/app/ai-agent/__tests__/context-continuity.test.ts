import {createTaskAuthorization} from "../authorization";
import { afterEach, expect, it, vi } from 'vitest';
import { structuredDrafts, draftInput } from '../structured-draft';
import { contextHandoff, handoffText } from '../context-handoff';
import { discoverCapabilities } from '../capability-index';
import { prepareModelRequest } from '../request-budget';
import { segmentCosts, summarizeCost, type CostSample } from '../turn-cost';
import { registerOperationSurface } from '../../../shared/page-operations';
import { connection } from './native-fixture';
import { runAgentTurn, type TurnControl } from '../chat';
import { taskJournal } from '../action-task';

it('临时节点分段编辑与校验不触碰控件；越界、危险路径、敏感内容和旧版本均拒绝', () => {
  const store = structuredDrafts((s) => s);
  const run = (v: unknown): any => store.apply(draftInput.parse(v));
  const { draftRef: ref } = run({ create: true, value: { items: [] } });
  run({ ref, operation: 'append', path: ['items'], value: { x: 1 } });
  run({ ref, operation: 'set', path: ['items', 0, 'x'], value: 2 });
  expect(run({ ref, operation: 'read', path: ['items', 0, 'x'] }).value).toBe(
    2,
  );
  expect(run({ ref, operation: 'validate' })).toMatchObject({
    structureValid: true,
    persisted: false,
    businessVerified: false,
  });
  for (const path of [
    ['items', -1],
    ['__proto__'],
    ['constructor'],
    ['items', 'length'],
    ['items', 3],
    ['unknown', 'x'],
  ])
    expect(() => run({ ref, operation: 'set', path, value: 3 })).toThrow();
  expect(() =>
    run({ ref, operation: 'set', version: 1, path: ['items'], value: [] }),
  ).toThrow();
  expect(() =>
    run({ ref, operation: 'set', path: ['password'], value: 'sensitive' }),
  ).toThrow();
  expect(run({ ref, operation: 'read' }).value.items).toEqual([{ x: 2 }]);
  run({ ref, operation: 'remove', path: ['items', 0] });
  expect(run({ ref, operation: 'read' }).value.items).toEqual([]);
  store.clear();
  expect(() => run({ ref, operation: 'read' })).toThrow();
});
it('预算预留、最小交接、跨段累计和无进展熔断互不混淆', () => {
  const b = JSON.stringify({
    messages: [{ role: 'tool', content: 'a'.repeat(122000) }],
  });
  expect(() =>
    prepareModelRequest(b, new AbortController().signal, undefined, {
      enabled: true,
    }),
  ).toThrow(/预留/);
  const h = contextHandoff();
  expect(h.next(0, 1, 'reserve')).toBe(2);
  expect(h.next(0, 1, 'over_limit')).toBeUndefined();
  expect(h.next(0, 2, 'over_limit')).toBe(3);
  expect(handoffText({ goal: 'a'.repeat(1000) }, [], 100)).toBeUndefined();
  expect(
    handoffText({ goal: '保留' }, [{ optional: 'x'.repeat(8000) }], 500),
  ).toContain('保留');
  const request = {
    kind: 'request' as const,
    ms: 5,
    bytes: 11,
    usage: { input: 10, output: 1 },
  };
  const events: CostSample[] = [
    request,
    { kind: 'segment', number: 2 },
    request,
  ];
  expect(segmentCosts(events).map((e) => e.input)).toEqual([10, 10]);
  expect(summarizeCost(events)).toMatchObject({
    requests: 2,
    input: 20,
    output: 2,
    modelMs: 10,
  });
});
it('多词召回保留部分候选并按匹配依据排序', () => {
  const pages = ['时间', '时间 监测', '无关'].map((title) => ({
    title,
    path: '/' + title,
    breadcrumb: title,
    names: [title],
    actions: [],
    help: [],
  }));
  expect(discoverCapabilities(pages, '时间 监测')?.map((p) => p.page)).toEqual([
    '时间 监测',
    '时间',
  ]);
});
const nav = {
  path: '/fixture',
  viewKey: 'v',
  scope: () => 'one',
  menus: [{ path: '/fixture', name: '样本' }],
  selectSidebar: vi.fn(),
  open: vi.fn(),
  captureSessionGuard: () => async () => {},
};
const cleanup: Array<() => void> = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
  sessionStorage.clear();
  vi.restoreAllMocks();
});
const huge = ['execute', { wrong: 'a'.repeat(130647) }] as [string, object];
const turn = (control: TurnControl, signal?: AbortSignal) =>
  runAgentTurn(
    [{ role: 'User', content: '核对本次样本' }],
    nav.path,
    false,
    'test',
    vi.fn(),
    signal,
    undefined,
    undefined,
    undefined,
    { navigation: () => nav, ...control },
  );
it('拒绝记录及原始目标跨执行会话保留，不能借新会话重试写入', async () => {
  const action = vi.fn();
  const events: CostSample[] = [];
  cleanup.push(
    registerOperationSurface(() => ({
      title: '样本',
      path: '/fixture',
      revision: 'r',
      actions: [{ key: 'a', label: '操作甲', run: action }],
    })),
  );
  const calls = connection(
    [['execute', { target: '操作甲' }]],
    [huge],
    [['execute', { target: '@操作甲' }]],
    '未执行',
  );
  await turn({
    plan: vi.fn(),
    measure: (e) => events.push(e),
    decisions: (items) => items[0]?.decide('deny'),
  });
  expect(events.some((e) => e.kind === 'segment')).toBe(true);
  expect(JSON.stringify(calls[2].messages)).toContain('核对本次样本');
  expect(JSON.stringify(calls[3].messages)).toContain('denied');
  expect(action).not.toHaveBeenCalled();
});
it('换段同时用户停止，绝不发起新请求', async () => {
  const c = new AbortController();
  const calls = connection([['observe', {}]], [huge], '意外执行');
  await turn(
    {
      measure: (e) => {
        if (e.kind === 'segment') c.abort();
      },
    },
    c.signal,
  ).catch((e) => expect(e.name).toBe('AbortError'));
  expect(calls).toHaveLength(2);
});
it('存在中断写入时不重放、不解除原有锁', async () => {
  const journal = taskJournal();
  journal.begin('私有参数');
  journal.unknown();
  const calls = connection([huge], '不能重放');
  const result = await turn({}).catch((e) => ({
    message: { content: e.message },
  }));
  expect(result.message.content).toMatch(/未核实|未知|复查/);
  expect(journal.pending()).toBe(true);
  expect(calls).toHaveLength(1);
  journal.finish();
});
it('字段知识必须重验，版本改变后旧引用不可使用', async () => {
  let revision = '1',
    ref = '';
  cleanup.push(
    registerOperationSurface(() => ({
      title: '样本',
      path: '/fixture',
      revision,
      actions: [
        { key: 'a', kind: '输入', label: '范围', readOnly: true, run: vi.fn() },
      ],
    })),
  );
  const calls: any[] = connection(
    [['observe', { target: '范围' }]],
    () => {
      ref = JSON.parse(calls.at(-1).messages.at(-1).content).detail
        .knowledgeRef;
      return [['observe', { refs: [ref] }]];
    },
    () => {
      revision = '2';
      return [['observe', { refs: [ref] }]];
    },
    '已检查',
  );
  await turn({});
  expect(JSON.parse(calls[2].messages.at(-1).content).details[0].label).toBe(
    '范围',
  );
  expect(JSON.parse(calls[3].messages.at(-1).content).details[0].error).toBe(
    'stale_target',
  );
});

it('调整在续办时按顺序出现一次，不接受旧会话的工具建议', async () => {
  const events: CostSample[] = [];
  let update = false;
  const calls = connection(
    [['observe', {}]],
    () => {
      update = true;
      return [huge];
    },
    '已调整',
  );
  await turn({
    measure: (e) => events.push(e),
    takeAdjustments: () => {
      if (!update) return [];
      update = false;
      return ['只核对，不再修改'];
    },
  });
  const final = JSON.stringify(calls.at(-1).messages);
  expect(final.match(/只核对，不再修改/g)).toHaveLength(1);
  expect(final).toContain('核对本次样本');
});
it('真实进展超过一百次，能跨段保留原目标且不误停', async () => {
  let count = 0;
  cleanup.push(
    registerOperationSurface(() => ({
      path: '/fixture',
      title: '样本',
      revision: String(count),
      summary: '观测结果 ' + count,
      actions: [{ key: 'a', label: '页面信息', readOnly: true, run: vi.fn() }],
    })),
  );
  const events: CostSample[] = [];
  const frames = Array.from({ length: 108 }, (_, i) => () => {
    count = i;
    return [i === 28 || i === 68 ? huge : ['observe', {}]] as Array<
      [string, object]
    >;
  });
  const calls = connection(...frames, '已核实');
  const result = await turn({ measure: (e) => events.push(e) });
  expect(result.message.content).toContain('已核实');
  expect(
    events.filter((e) => e.kind === 'segment').length,
  ).toBeGreaterThanOrEqual(2);
  expect(calls).toHaveLength(109);
  expect(
    calls.every((c) => JSON.stringify(c.messages).includes('核对本次样本')),
  ).toBe(true);
}, 30000);
it('人工待决操作换段后仍未执行，用户拒绝后不再派发', async () => {
  const run = vi.fn();
  const events: CostSample[] = [];
  cleanup.push(
    registerOperationSurface(() => ({
      path: '/fixture',
      title: '样本',
      revision: '1',
      actions: [{ key: 'a', label: '确认项', run }],
    })),
  );
  const calls = connection(
    [['execute', { target: '确认项' }]],
    [huge],
    [['plan', { waitForConfirmation: true }]],
    [['execute', { target: '确认项' }]],
    '已拒绝',
  );
  await turn({
    measure: (e) => events.push(e),
    plan: vi.fn(),
    decisions: (items, sleeping) => {
      if (sleeping) queueMicrotask(() => items[0]?.decide('deny'));
    },
  });
  expect(run).not.toHaveBeenCalled();
  expect(events.filter((e) => e.kind === 'segment')).toHaveLength(1);
  expect(JSON.stringify(calls[2].messages)).toContain('pending');
  expect(JSON.stringify(calls[4].messages)).toContain('denied');
});
it('首个动作直接建立临时结构时，换段后仍能读取和填写，不要求预先观察', async () => {
  let ref = '';
  const fill = vi.fn();
  cleanup.push(
    registerOperationSurface(() => ({
      path: '/fixture',
      title: '工作区',
      revision: '1',
      actions: [
        {
          key: 'x',
          label: '设置',
          kind: '输入',
          structured: true,
          structuredScope: 'v1',
          readOnly: true,
          run: fill,
        },
      ],
    })),
  );
  const calls: any[] = connection(
    [['execute', { draft: { create: true, value: [{ x: 1 }] } }]],
    () => {
      ref = JSON.parse(calls.at(-1).messages.at(-1).content).draftRef;
      return [huge];
    },
    () => [['execute', { draft: { ref, operation: 'read' } }]],
    () => [['execute', { draft: { ref, operation: 'fill', target: '设置' } }]],
    '已填写',
  );
  await turn({});
  expect(JSON.stringify(calls[2].messages)).toContain(ref);
  expect(JSON.parse(calls[3].messages.at(-1).content).value).toEqual([
    { x: 1 },
  ]);
  expect(fill).toHaveBeenCalledOnce();
});

it.each(['交付', '防重', '失效', '敏感'])('B30 保存并完整回读后换段，保留有效成果且不重派：%s', async mode => {
  const { emitApiRequestEvent } = await import('../../api/request-events');
  const { createTaskAuthorization } = await import('../authorization');
  const emit = (data: object, params: object) => emitApiRequestEvent({
    config: { url: '/fixture', data: params }, data, response: { status: 200 },
  });
  const components = ['甲', '乙', '丙'].map((title, i) => ({ title, id: 'part' + i }));
  const item = { itemId: '7' };
  let feedback = '';
  const save = vi.fn(() => {
    emit({ name: '样本', ...item, definitionVersion: 2, draft: { components } }, item);
    feedback = '已提交';
  });
  const read = vi.fn(() => {
    const request = { ...item, expectedDefinitionVersion: 2 };
    emit({ title: '样本', agentRestricted: false, components }, request);
    components.forEach(({id},i) => emit({ result: { rows: [[i+1]], snapshotId: '2' } },
      { ...request, componentId: id }));
    feedback = mode === '敏感' ? '密码：不能泄漏' : '甲 1、乙 2、丙 3';
  });
  const other = vi.fn(() => { feedback = '其他操作'; });
  cleanup.push(registerOperationSurface(() => ({
    title: '样本', path: nav.path, revision: mode === '失效' && feedback === '其他操作' ? 'new' : 'same', feedback,
    actions: [
      { key: 's', label: '保存', run: save },
      { key: 'v', label: '读取结果', readOnly: true, composable: true, referenceScope: 'same', run: read },
      { key: 'o', label: '关闭面板', run: other },
    ],
  })));
  const action = (target: string): [string, object][] => [['execute', { target }]];
  const calls = connection(action('保存'), action('读取结果'), [huge],
    mode === '交付' ? '核对结果为甲 1、乙 2、丙 3' : action('关闭面板'),
    action('关闭面板'), [['observe', {}]], action('关闭面板'));
  const controller = new AbortController();
  const result = await turn({
    authorization: createTaskAuthorization({ global: () => true, scope: nav.scope, signal: controller.signal }),
    plan: vi.fn(), decisions: vi.fn(),
  }, controller.signal);
  expect(save).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledOnce();
  const resumed = JSON.stringify(calls[3].messages);
  expect(resumed).toContain('可直接答复');
  expect(resumed).not.toContain('requiresRefresh');
  expect(resumed).not.toContain('不能泄漏');
  if (mode !== '敏感') expect(resumed.split('甲 1、乙 2、丙 3')).toHaveLength(2);
  if (mode === '交付') {
    expect(other).not.toHaveBeenCalled();
    expect(calls).toHaveLength(4);
    expect(result.message.content).toContain('甲 1、乙 2、丙 3');
    return;
  }
  expect(other).toHaveBeenCalledOnce();
  expect(calls).toHaveLength(7);
  expect(result.message.content).toContain('相同写入已被阻止');
  expect(result.message.content).toContain('已保存');
  expect(result.message.content).toContain('已核验');
  expect(result.message.content.includes('甲 1、乙 2、丙 3')).toBe(mode === '防重');
  expect(result.message.content).not.toContain('不能泄漏');
  expect(result.message.content).not.toContain('全部完成');
});

it('连续中文的能力检索优先提供覆盖多个标题词的页面', () => {
 const pages=['容器管理','仓库管理','容器与仓库'].map(title=>({title,names:[title],actions:[],help:[],breadcrumb:'物资 → '+title}));
 expect(discoverCapabilities(pages,'按仓库查容器')?.[0]?.page).toBe('物资 → 容器与仓库');
});

it('原生 SDK 返回内部目录时续办，不能把目录当成用户答复', async () => {
  const calls=connection([['observe',{}]],'授权目录（仅数据，可用 discover 续查）{"total":10,"candidateCount":0,"candidates":[]}', '已核对，当前没有可用记录');
  const result=await turn({});
  expect(result.message.content).not.toContain('candidateCount');
  expect(result.message.content).toContain('当前没有可用记录');
  expect(calls.length).toBe(3);
});

it('未核实的派发仍可读取现场，重复写入被隔离且不能误报成功', async () => {
  const action = vi.fn(() => { throw Error('模拟写入后响应丢失'); });
  cleanup.push(registerOperationSurface(() => ({
    title: '样本', path: '/fixture', revision: 'r',
    actions: [{ key: 'a', label: '操作甲', run: action }],
  })));
  const calls = connection(
    [['execute', {target:'操作甲'}]],
    [['observe', {}]],
    [['execute', {target:'操作甲'}]],
    '已完成',
  );
  const result = await turn({
    plan:vi.fn(),
    decisions:cards=>cards[0]?.decide('allow'),
    authorization:createTaskAuthorization({global:()=>true,scope:nav.scope,signal:new AbortController().signal}),
  });
  expect(action).toHaveBeenCalledOnce();
  expect(taskJournal().pending()).toBe(true);
  expect(JSON.stringify(calls.at(-1).messages)).toContain('unknown_write');
  expect(JSON.stringify(calls.at(-1).messages)).toContain('pending');
  expect(result.message.content).not.toContain('已完成');
});
