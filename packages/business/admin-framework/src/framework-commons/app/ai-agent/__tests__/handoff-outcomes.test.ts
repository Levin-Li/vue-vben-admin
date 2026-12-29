import { afterEach, expect, it, vi } from 'vitest';
import { openSidebar, type Navigation } from '../page';
import { operationTools } from '../operation-tools';
import { executionGoal } from '../mission';
import { registerOperationSurface } from '../../../shared/page-operations';
import { emitApiRequestEvent } from '../../api/request-events';
import { contextHandoff } from '../context-handoff';

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
  sessionStorage.clear();
  vi.restoreAllMocks();
});
function navFixture() {
  const nav: Navigation = {
    path: '/lab',
    viewKey: 'one',
    scope: () => 'user',
    menus: [
      { name: '现场', path: '/lab' },
      { name: '管理', path: '/main', children: [{ name: '配置', path: '/a' }] },
      {
        name: '业务',
        path: '/other',
        children: [{ name: '配置', path: '/b' }],
      },
    ],
    captureSessionGuard: () => async () => {},
    open: vi.fn(),
    selectSidebar: async (path, check) => {
      await check();
      nav.path = path;
    },
  };
  return nav;
}
it('发现时返回的授权完整层级名称可以导航，短标题歧义、部分匹配、重验时改名都拒绝', async () => {
  const nav = navFixture();
  await expect(openSidebar(() => nav, '配置')).rejects.toThrow();
  await expect(openSidebar(() => nav, '管理 → 配')).rejects.toThrow();
  await openSidebar(() => nav, '管理 → 配置');
  expect(nav.path).toBe('/a');
  nav.selectSidebar = async (_, check) => {
    nav.menus[2]!.name = '已变更';
    await check();
  };
  await expect(openSidebar(() => nav, '业务 → 配置')).rejects.toThrow();
});
it('临时输入在交接时可区分，真实反馈可只读核对，切换版本或撤权即失效', async () => {
  const nav = navFixture();
  let canRead = true;
  let version = 1,
    feedback = '',
    epoch = 0,
    read = 0;
  const fill = vi.fn(() => {
    epoch++;
    feedback = '暂存成功';
  });
  const run = () => {
    read++;
    feedback = '当前摘要：已核对两项';
    emitApiRequestEvent({
      config: { url: '/sample', data: { componentId: 'q' } },
      data: { result: { rows: [[1], [2]] } },
      response: { status: 200 },
    });
  };
  cleanup.push(
    registerOperationSurface(() => ({
      path: '/lab',
      title: '实验台',
      revision: String(epoch),
      feedback,
      actions: [
        {
          key: 'config',
          kind: '输入',
          label: '配置',
          readOnly: true,
          structured: true,
          structuredScope: 'v' + version,
          referenceScope: 'r' + epoch,
          run: fill,
        },
        {
          key: 'read',
          label: '核对',
          readOnly: true,
          composable: canRead,
          referenceScope: 'r' + epoch,
          run,
        },
      ],
    })),
  );
  let handoff!: () => any;
  const tools = operationTools({
    navigate: () => nav,
    goal: executionGoal('处理样本', vi.fn()),
    provideContinuity: (fn) => {
      handoff = fn;
    },
    trace: vi.fn(),
    stop: vi.fn(),
    signal: () => undefined,
    checkpoint: async () => true,
    redact: (s) => s,
  });
  async function call(name: string, args: object) {
    const t = tools.find((t) => t.name === name)!;
    if (t.type !== 'function') throw Error();
    const reply = (await t.invoke({} as any, JSON.stringify(args))) as string;
    return reply.startsWith('{') ? JSON.parse(reply) : reply;
  }
  const draft = await call('execute', { draft: { create: true, value: [{ n: 0 }] } });
  expect(draft.draftRef).toBeTruthy();
  const refs = [];
  for (const n of [1, 2, 3]) {
    const r = await call('execute', { target: '配置', value: { n } });
    refs.push(r.configurationRef);
    expect(r.work.references.at(-1).ref).toBe(r.configurationRef);
    expect.soft(r.page.work).toBeUndefined();
    if (n !== 2) await call('execute', { target: '核对' });
  }
  const current = handoff();
  expect(current.work.drafts[0].draftRef).toBe(draft.draftRef);
  expect.soft(JSON.stringify(current).split(draft.draftRef)).toHaveLength(2);
  expect(JSON.stringify(current)).toContain('已核对两项');
  const projection = await call('observe', { refs });
  expect(projection.details.map((d: any) => d.items[0].n)).toEqual([1, 2, 3]);
  expect(projection.details[0].historical).toBe(true);
  expect(projection.details[1].feedback).toBeUndefined();
  expect(read).toBe(2);
  expect(fill).toHaveBeenCalledTimes(3);
  canRead = false;
  const restricted = await call('observe', { refs });
  expect(restricted.details.every((d: any) => d.feedback === undefined)).toBe(
    true,
  );
  expect(JSON.stringify(handoff())).not.toContain('已核对两项');
  version++;
  await call('observe', {});
  expect(JSON.stringify(handoff())).not.toContain('已核对两项');
  expect(
    (await call('observe', { refs })).details.every((d: any) => d.error),
  ).toBe(true);
  nav.menus = [];
  expect(JSON.stringify(await call('observe', { refs }))).not.toContain(
    '已核对两项',
  );
});

it('连续换段后仍在反复试算相同内容，不因检索或配置描述变化放行另一次空转', () => {
  const h = contextHandoff();
  expect(h.next(0, 3, 'reserve', { results: 3, repeats: 0, verified: 0 })).toBe(
    2,
  );
  expect(
    h.next(0, 23, 'reserve', { results: 3, repeats: 3, verified: 0 }),
  ).toBeUndefined();
  expect(
    h.next(0, 31, 'reserve', { results: 4, repeats: 3, verified: 0 }),
  ).toBe(3);
  expect(
    h.next(0, 41, 'reserve', { results: 4, repeats: 7, verified: 1 }),
  ).toBe(4);
  expect(h.next(1, 0, 'reserve', { results: 0, repeats: 0, verified: 0 })).toBe(
    5,
  );
});

it('只有同对象、同版本、非临时、完整分片才能形成保存后的核验回执，不依赖按钮名称', async () => {
  const { observeReceipts } = await import('../mission');
  const goal = executionGoal('核对《样本》', vi.fn());
  const route = () => ({ path: '/test', viewKey: 'test?itemId=7' });
  const emit = (data: unknown, params: object) =>
    emitApiRequestEvent({
      config: { url: '/test', data: params },
      data,
      response: { status: 200 },
    });
  const created = observeReceipts(route);
  emit(
    {
      name: '样本',
      itemId: '7',
      definitionVersion: 2,
      draft: {
        components: [
          { id: 'f1', title: '样本一' },
          { id: 'f2', title: '样本二' },
        ],
      },
    },
    { itemId: '7' },
  );
  expect(goal.evaluate('保存', created.read(), {}).verified).toBe(true);
  created.close();
  for (const mode of [
    'partial',
    'restricted',
    'inline',
    'wrongVersion',
    'wrongObject',
    'noSnapshot',
    'ok',
  ]) {
    const window = observeReceipts(route);
    const params = {
      itemId: mode === 'wrongObject' ? '8' : '7',
      expectedDefinitionVersion: 2,
      ...(mode === 'inline' ? { design: {} } : {}),
    };
    emit(
      {
        title: '样本',
        agentRestricted: mode === 'restricted',
        components: [
          { id: 'f1', title: '样本一' },
          { id: 'f2', title: '样本二' },
        ],
      },
      params,
    );
    for (const componentId of mode === 'partial' ? ['f1'] : ['f1', 'f2'])
      emit(
        {
          result: {
            rows: [[1]],
            snapshotId:
              mode === 'noSnapshot'
                ? undefined
                : mode === 'wrongVersion'
                  ? '1'
                  : '2',
          },
        },
        { ...params, componentId },
      );
    expect(
      goal.evaluate('任意合法说明', window.read(), {}).verified,
      mode,
    ).toBe(mode === 'ok');
    window.close();
  }
});
it('独立试算后重验已存版本可恢复原保存依据，错误版本和回执种类不能替代核验', async () => {
  const { outcomeEvidence } = await import('../outcome-evidence');
  const ledger = outcomeEvidence(),
    v1 = ledger.verified('r', 'x', 1, 'persisted'),
    v2 = ledger.verified('r', 'x', 2, 'persisted');
  const saved = {
    id: 'a',
    needs: 'persisted' as const,
    description: '版本二',
    receipt: v2,
  };
  const check = {
    id: 'b',
    needs: 'verified' as const,
    description: '核对',
    receipt: v1,
  };
  ledger.edit('r', '临时条件', 2, 'x');
  ledger.requireGoals([saved, check]);
  expect(ledger.missing()).toHaveLength(2);
  const proof = ledger.verified('r', 'x', 2, 'verified', true);
  ledger.requireGoals([saved, check]);
  expect(ledger.missing()).toEqual(['核对']);
  ledger.requireGoals([{ ...check, receipt: proof }]);
  expect(ledger.missing()).toEqual([]);
  expect(ledger.hasDraft()).toBe(true);
});

it('B30 只有匹配的回读可用于交付，未完成目标不被清空，撤权后摘要失效',async()=>{
  const { outcomeEvidence } = await import('../outcome-evidence');
  const ledger = outcomeEvidence();
  const check = vi.fn(async () => {});
  ledger.requireGoals([{id:'later',needs:'verified',description:'仍需核对的另一项'}]);
  ledger.verified('a','x',2,'persisted');
  for (const [resource, id] of [['b','x'],['a','y']] as const) {
    ledger.verified(resource,id,2,'verified',true,'错配',check);
    expect(await ledger.readback()).toBeUndefined();
  }
  ledger.verified('a','x',2,'verified',true,'原结果',check);
  expect(await ledger.readback()).toBe('原结果');
  expect(ledger.missing()).toEqual(['仍需核对的另一项']);
  check.mockRejectedValueOnce(Error('授权失效'));
  expect(await ledger.readback()).toBeUndefined();
  expect(await ledger.readback()).toBeUndefined();
  ledger.verified('a','x',2,'verified',true,'旧结果',check);
  ledger.verified('a','x',3,'persisted');
  expect(await ledger.readback()).toBeUndefined();
});
