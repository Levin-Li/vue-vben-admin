import { expect, it, vi } from 'vitest';
import { decisionQueue, type DecisionCard } from '../decision-queue';

function fixture() {
  const signal = new AbortController();
  let cards: DecisionCard[] = [];
  const queue = decisionQueue((items) => {
    cards = items;
  }, signal.signal);
  const target = {
    resource: 's',
    label: '动作',
    binding: '1',
    description: '操作',
    scope: 'obj',
    ordinary: false,
  };
  return { signal, queue, target, first: () => cards[0]! };
}
it('待确认不占用执行链，用户决定后才可消费一次，变更失效', async () => {
  const { queue, target, first } = fixture();
  const pending = queue.check(target, false);
  expect(pending.status).toBe('confirmation_required');
  expect(queue.check(target, true)).toEqual(pending);
  expect(
    queue.check({ ...target, label: '独立读取', binding: '2' }, true).status,
  ).toBe('automatic');
  const ready = vi.fn();
  const wait = queue.wait().then(ready);
  await Promise.resolve();
  expect(ready).not.toHaveBeenCalled();
  first().decide('allow');
  await wait;
  expect(ready).toHaveBeenCalledOnce();
  expect(queue.check({ ...target, scope: 'new' }, false).status).toBe(
    'expired',
  );
  expect(queue.check(target, false).status).toBe('confirmation_required');
  first().decide('allow');
  expect(queue.check(target, false).status).toBe('approved');
  expect(queue.check(target, false).status).toBe('confirmation_required');
});
it('拒绝跨编号、授权开关仍有效，停止和调整使迟到决定失效', async () => {
  const { queue, target, first, signal } = fixture();
  queue.check(target, false);
  first().decide('deny');
  expect(queue.check({ ...target, binding: 'other' }, true).status).toBe(
    'denied',
  );
  const next = { ...target, label: '乙', binding: '2' };
  queue.check(next, false);
  const card = first();
  queue.invalidate();
  card.decide('allow');
  expect(queue.check(next, false).status).toBe('confirmation_required');
  const waiting = queue.wait();
  signal.abort();
  await waiting;
  expect(first()).toBeUndefined();
  expect(() => queue.check(next, true)).toThrow();
});

import { afterEach } from 'vitest';
import { connection } from './native-fixture';
import { runAgentTurn } from '../chat';
import { registerOperationSurface } from '../../../shared/page-operations';
import { createTaskAuthorization } from '../authorization';
import { outcomeEvidence } from '../outcome-evidence';

const cleanup: Array<() => void> = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
  sessionStorage.clear();
  vi.restoreAllMocks();
});
const nav = {
  path: '/unit',
  viewKey: '1',
  menus: [{ path: '/unit', name: '实验台' }],
  scope: () => 'user',
  open: vi.fn(),
  selectSidebar: vi.fn(),
  captureSessionGuard: () => async () => {},
};
it.each(['allow', 'deny', 'stale', 'stop'] as const)(
  'B26 协议回放：待确认期间继续独立工作并停止计费，决定 %s',
  async (mode) => {
    let revision = '1',
      waiting = false;
    const signal = new AbortController();
    const write = vi.fn(() => {
        revision = '3';
      }),
      read = vi.fn();
    const auth = createTaskAuthorization({
      global: () => false,
      signal: signal.signal,
      scope: nav.scope,
    });
    let card: DecisionCard | undefined;
    cleanup.push(
      registerOperationSurface(() => ({
        path: '/unit',
        title: '陌生模块',
        summary: revision,
        revision,
        actions: [
          { key: 'a', label: '动作甲', run: write },
          { key: 'b', label: '动作乙', readOnly: true, run: read },
        ],
      })),
    );
    const calls = connection(
      [['execute', { target: '动作甲' }]],
      [['execute', { target: '动作乙' }]],
      [['plan', { waitForConfirmation: true }]],
      [['execute', { target: '@动作甲' }]],
      '结束',
    );
    const turn = runAgentTurn(
      [{ role: 'User', content: '处理并核实' }],
      nav.path,
      false,
      'test',
      vi.fn(),
      signal.signal,
      undefined,
      undefined,
      undefined,
      {
        navigation: () => nav,
        authorization: auth,
        plan: vi.fn(),
        decisions: (cards, sleeping) => {
          card = cards[0];
          waiting = sleeping;
        },
      },
    );
    await vi.waitFor(() => expect(waiting).toBe(true), { timeout: 5500 });
    expect(JSON.stringify(calls[1].messages)).toContain(
      'confirmation_required',
    );
    expect(read).toHaveBeenCalledOnce();
    expect(write).not.toHaveBeenCalled();
    expect(calls.length).toBe(3);
    if (mode === 'stale') revision = '2';
    if (mode === 'stop') signal.abort();
    else card!.decide(mode === 'deny' ? 'deny' : 'allow');
    await turn.catch((e) => {
      if (mode !== 'stop') throw e;
    });
    expect(write).toHaveBeenCalledTimes(mode === 'allow' ? 1 : 0);
    expect(calls.length).toBe(mode === 'stop' ? 3 : 5);
    if (mode === 'deny' || mode === 'stale')
      expect(JSON.stringify(calls[4].messages)).toContain(
        mode === 'deny' ? 'denied' : 'stale_target',
      );
  },
  12000,
);
it('目标不能随计划清空，工作副本使旧保存回执失效', () => {
  const ledger = outcomeEvidence();
  const target = {
    id: 'g',
    description: '保留成果',
    needs: 'persisted' as const,
  };
  ledger.requireGoals([target]);
  ledger.requireGoals([]);
  ledger.requireGoals([{ ...target, receipt: 'fake' }]);
  expect(ledger.missing()).toEqual(['保留成果']);
  const receipt = ledger.verified('a', '1', 1, 'persisted');
  ledger.requireGoals([{ ...target, receipt }]);
  expect(ledger.missing()).toEqual([]);
  ledger.edit('a', '设置', 1);
  expect(ledger.missing()).toEqual(['保留成果']);
  expect(ledger.hasDraft()).toBe(true);
});

it('清空计划和提前总结无法把空白回读当作工作成果已经保存', async () => {
  const fill = vi.fn();
  cleanup.push(
    registerOperationSurface(() => ({
      path: '/unit',
      title: '编辑台',
      revision: 'r1',
      actions: [
        {
          key: 'x',
          label: '输入项',
          kind: '输入',
          structured: true,
          structuredScope: 'v',
          readOnly: true,
          run: fill,
        },
      ],
    })),
  );
  const calls = connection(
    [
      [
        'plan',
        {
          remaining: ['编辑'],
          outcomes: [
            { id: 'save', needs: 'persisted', description: '持久化本次修改' },
          ],
        },
      ],
    ],
    [['execute', { target: '输入项', value: [{ name: '样例' }] }]],
    [['plan', { remaining: [] }]],
    '已经完成',
    '已完成',
  );
  const turn = await runAgentTurn(
    [{ role: 'User', content: '保存本次修改' }],
    nav.path,
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { navigation: () => nav, plan: vi.fn(), decisions: vi.fn() },
  );
  expect(fill).toHaveBeenCalledOnce();
  expect(turn.message.content).toContain('未全部核实');
  expect(turn.message.content).toContain('持久化本次修改');
  expect(calls).toHaveLength(5);
  expect(JSON.stringify(calls.at(-1).messages)).toContain('workingCopies');
});
it('跨页后仅在原作用域和版本复用已校验配置，不自动写入', async () => {
  const { operationTools } = await import('../operation-tools');
  const { executionGoal } = await import('../mission');
  const fill = vi.fn();
  const route = {
    ...nav,
    menus: [...nav.menus, { path: '/second', name: '现场二' }],
  };
  let version = '1';
  cleanup.push(
    registerOperationSurface(() => ({
      path: '/unit',
      title: '编辑台',
      revision: version,
      actions: [
        {
          key: 'x',
          label: '配置',
          kind: '输入',
          structured: true,
          structuredScope: version,
          readOnly: true,
          run: fill,
        },
      ],
    })),
  );
  const tools = operationTools({
    navigate: () => route,
    goal: executionGoal('处理', vi.fn()),
    redact: (v) => v,
    signal: () => undefined,
    trace: vi.fn(),
    stop: vi.fn(),
    checkpoint: async () => true,
  });
  async function invoke(name: string, data: object) {
    const tool = tools.find((t) => t.name === name)!;
    if (tool.type !== 'function') throw Error();
    const reply = (await tool.invoke(
      {} as any,
      JSON.stringify(data),
    )) as string;
    return reply.startsWith('{') ? JSON.parse(reply) : reply;
  }
  const first = await invoke('execute', { target: '配置', value: { x: 1 } });
  const ref = first.configurationRef;
  expect(ref).toMatch(/^cfg-/);
  route.path = '/second';
  route.viewKey = '2';
  expect((await invoke('observe', {})).work.references[0].availableHere).toBe(
    false,
  );
  route.path = '/unit';
  route.viewKey = '1';
  expect((await invoke('observe', {})).work.references[0].availableHere).toBe(
    true,
  );
  expect(fill).toHaveBeenCalledOnce();
  await invoke('execute', { target: '配置', ref });
  expect(fill).toHaveBeenCalledTimes(2);
  version = '2';
  await invoke('observe', {});
  expect(await invoke('execute', { target: '配置', ref })).toContain('过期');
  expect(fill).toHaveBeenCalledTimes(2);
  const sensitive = await invoke('execute', {
    target: '配置',
    value: { password: 'never-cache' },
  });
  expect(sensitive.configurationRef).toBeUndefined();
});
it('业务分页与控件续读分离，目标缺失时仍可获得现场线索', async () => {
  const list = {
    mode: 'cursor' as const,
    page: 2,
    pageSize: 12,
    total: null,
    records: 7,
    sample: 3,
    hasNext: true,
  };
  cleanup.push(
    registerOperationSurface(() => ({
      path: '/unit',
      title: '列表',
      revision: 'r',
      list,
      actions: [
        {
          key: 'a',
          label: '入口',
          readOnly: true,
          run: vi.fn(),
          formFields: ['区间'],
        },
        { key: 'b', label: '标签', readOnly: true, run: vi.fn() },
      ],
    })),
  );
  const calls = connection(
    [['observe', { targets: ['入口', '标签', '不存在'] }]],
    [['observe', { target: '未找到' }]],
    '未确定总数',
  );
  await runAgentTurn(
    [{ role: 'User', content: '查看列表' }],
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
  const reply = (i: number) => JSON.parse(calls[i].messages.at(-1).content);
  expect(reply(1).details).toMatchObject([
    { formFields: ['区间'] },
    { label: '标签' },
    { error: 'MISSING_TARGET' },
  ]);
  expect(reply(2).context).toMatchObject({ list, moreControls: false });
});

it('撤回不是授权，已经拒绝的事项不能通过撤回和改参数放行', () => {
  const { queue, first, target } = fixture();
  queue.check(target, false);
  const card = first();
  expect(queue.withdraw([card.id])).toEqual([card.id]);
  card.decide('allow');
  expect(queue.check(target, false).status).toBe('confirmation_required');
  const denied = first();
  denied.decide('deny');
  expect(queue.withdraw([denied.id])).toEqual([]);
  expect(queue.check({ ...target, scope: 'changed' }, true).status).toBe(
    'denied',
  );
});
it('原授权撤销后，旧面板回调和未消费的批准同时过期', () => {
  const { queue, first, target, signal } = fixture();
  const auth = createTaskAuthorization({
    global: () => false,
    scope: nav.scope,
    signal: signal.signal,
  });
  auth.onInvalidated!(queue.invalidate);
  queue.check(target, false);
  const old = first();
  auth.revoke();
  old.decide('allow');
  expect(queue.check(target, false).status).toBe('confirmation_required');
  first().decide('allow');
  auth.revoke();
  expect(queue.check(target, false).status).toBe('confirmation_required');
});
it('即使开启总授权，敏感资源同名按钮也不能只凭刷新文案放行', async () => {
  const auth = createTaskAuthorization({
    global: () => true,
    scope: nav.scope,
    signal: new AbortController().signal,
  });
  expect(auth.automatic('Invoice', '刷新')).toBe(false);
  expect(auth.automatic('WorkArea', '刷新')).toBe(true);
});

it('偏好等待满 180 秒仅通知模型，不能放行同轮审批', async () => {
  vi.useFakeTimers();
  const {queue,first,target}=fixture();
  try {
    const inquiry=queue.ask('希望哪种呈现？',['图形','文字']);
    const stale=first();
    const approval=queue.check(target,false);
    const resumed=vi.fn();
    const waiting=queue.wait().then(resumed);
    await vi.advanceTimersByTimeAsync(179999);
    expect(resumed).not.toHaveBeenCalled();
    expect(queue.ask('希望哪种呈现？',['图形','文字'])).toEqual(inquiry);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    stale.preference!.choose('文字');
    expect(queue.updates()).toEqual([expect.objectContaining({status:'unanswered',question:'希望哪种呈现？',options:['图形','文字']})]);
    expect(queue.userDecided()).toBe(false);
    expect(queue.check(target,false)).toEqual(approval);
    expect(queue.hasPending()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  } finally {queue.close();vi.useRealTimers()}
});
it('独立导航不丢偏好，过期回调与重复点击不能改变结果', async ()=>{
  const {queue,first,signal}=fixture();
  try {
    queue.ask('哪种？',['甲','乙']);
    const choose=first().preference!.choose;
    queue.invalidateApprovals();
    choose('无效');
    expect(queue.changed()).toBe(false);
    const wait=queue.wait();
    choose('乙'); choose('甲');
    await wait;
    expect(queue.updates()).toEqual([expect.objectContaining({status:'selected',selection:'乙'})]);
    queue.ask('第二次',['丙','丁']);
    const item=first();
    queue.withdraw([item.id]);
    item.preference!.choose('丙');
    expect(queue.changed()).toBe(false);
    queue.ask('第三次',['丙','丁']);
    const last=first();
    signal.abort();
    last.preference!.choose('丙');
    expect(queue.hasPending()).toBe(false);
    expect(queue.changed()).toBe(false);
  } finally {queue.close()}
});

it('偏好只作数据，模型可先执行独立操作，选择保留到后续轮次', async () => {
  const read=vi.fn();
  cleanup.push(registerOperationSurface(()=>({
    path:'/unit',title:'陌生模块',summary:'可查询',revision:'1',
    actions:[{key:'lookup',label:'预览库存',readOnly:true,run:read}],
  })));
  const calls=connection(
    [['plan',{question:'想看哪种视图？',options:['汇总视图','逐项视图']}]],
    [['execute',{target:'预览库存'}]],
    [['plan',{waitForConfirmation:true}]],
    [['observe',{}]],
    '已查看',
  );
  const turn=runAgentTurn([{role:'User',content:'查看当前库存并征询视图偏好'}],nav.path,
    false,'test',vi.fn(),new AbortController().signal,undefined,undefined,undefined,
    {navigation:()=>nav,plan:vi.fn(),decisions:(cards,waiting)=>{
      if(waiting) queueMicrotask(()=>cards[0]?.preference?.choose('逐项视图'));
    }});
  await turn;
  expect(read).toHaveBeenCalledOnce();
  for(const index of [3,4]) {
    expect(JSON.stringify(calls[index].messages)).toContain('selected');
    expect(JSON.stringify(calls[index].messages)).not.toContain('approved_once');
  }
});
