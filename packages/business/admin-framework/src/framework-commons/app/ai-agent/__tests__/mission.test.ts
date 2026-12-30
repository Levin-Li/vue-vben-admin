import { afterEach, expect, it, vi } from 'vitest';
import { emitApiRequestEvent } from '../../api/request-events';
import { executionGoal, observeReceipts } from '../mission';
import { taskJournal } from '../action-task';

const goal =
  '从零创建《样例》，设计两张图表，保存预览，生成菜单并送审，审核通过并发布，再从正式菜单进入核验';
const nav = { path: '/design', viewKey: '/design?itemId=7' };
const record = {
  name: '样例',
  itemId: '7',
  definitionVersion: 2,
  optimisticLock: 4,
  draftReviewStatus: 'Draft',
  draft: {
    components: [
      { id: 'a', title: '甲' },
      { id: 'b', title: '乙' },
    ],
  },
};
function event(data: unknown, config = {}) {
  emitApiRequestEvent({
    config: { url: '/internal', ...config },
    data,
    response: { status: 200 },
  });
}
afterEach(() => sessionStorage.clear());
it('隔离无关记录和敏感响应，不让页面变化替代保存回读', () => {
  const state = executionGoal(goal, vi.fn());
  const receipt = observeReceipts(() => nav);
  try {
    event(record, { __sensitiveResponse: true });
    event({ ...record, itemId: '9', name: '错误对象' });
    expect(
      state.evaluate('保存设计', receipt.read(), { title: '已变化' }).verified,
    ).toBe(false);
    expect(state.summary().verified).not.toContain('保存');
    expect(JSON.stringify(state.summary())).not.toContain('错误对象');
  } finally {
    receipt.close();
  }
});
it('不同版本、部分组件和空白预览不通过，合法空结果与错误分开', () => {
  const state = executionGoal(goal, vi.fn());
  const receipt = observeReceipts(() => nav);
  try {
    event({ ...record, definitionVersion: 1, draft: { components: [] } });
    expect(
      state.evaluate('保存', receipt.read(), { title: '编辑' }).verified,
    ).toBe(true);
    event(record);
    state.evaluate('保存设计', receipt.read(), { title: '编辑' });
    expect(state.summary().verified).toContain('保存');
    event(
      { title: '样例', snapshotId: '2', components: record.draft.components },
      { data: { itemId: '7' } },
    );
    const preview = {
      title: '预览',
      sections: [
        { title: '甲', rows: 2 },
        { title: '乙', rows: 0 },
      ],
    };
    expect(
      state.evaluate('预览', receipt.read(), {
        ...preview,
        errors: ['加载失败'],
      }).verified,
    ).toBe(false);
    expect(
      state.evaluate('预览', receipt.read(), {
        ...preview,
        sections: preview.sections.slice(0, 1),
      }).verified,
    ).toBe(false);
    expect(state.evaluate('预览', receipt.read(), preview).verified).toBe(true);
    expect(state.summary().verified).not.toContain('发布');
    expect(state.summary().verified).not.toContain('正式访问');
    expect(state.pending()).toEqual([]);
  } finally {
    receipt.close();
  }
});
it('写入中断只记录不可重放标志，拒绝跨调用重复执行', () => {
  const j = taskJournal();
  j.begin('隐私字段');
  expect(taskJournal().pending()).toBe(true);
  expect(JSON.stringify(sessionStorage)).not.toContain('隐私字段');
  expect(() => j.check('隐私字段')).toThrow();
  j.unknown();
});

it('逐版本走完创建、保存、预览、送审、发布、正式访问，跨对象空数据不能代替', () => {
  const state = executionGoal(goal, vi.fn());
  const confirm = (label: string, row: unknown) => {
    const r = observeReceipts(() => nav);
    try {
      event(row);
      return state.evaluate(label, r.read(), { title: '列表' }).verified;
    } finally {
      r.close();
    }
  };
  const render = (stage: string, key: string, v: number, opened?: string) => {
    const r = observeReceipts(() => nav);
    try {
      const data = { itemId: key, expectedDefinitionVersion: v };
      event(
        {
          title: '样例',
          snapshotId: String(v),
          components: record.draft.components,
        },
        { data },
      );
      for (const componentId of ['a', 'b'])
        event(
          { result: { rows: [], snapshotId: String(v) } },
          { data: JSON.stringify({ ...data, componentId }) },
        );
      return state.evaluate(stage, r.read(), { title: stage }, opened).verified;
    } finally {
      r.close();
    }
  };
  expect(
    confirm('保存', {
      ...record,
      definitionVersion: 1,
      draft: { components: [] },
    }),
  ).toBe(true);
  expect(confirm('保存设计', record)).toBe(true);
  expect(render('预览', '8', 2)).toBe(false);
  expect(render('预览', '7', 1)).toBe(false);
  expect(() => state.before('生成菜单')).not.toThrow();
  expect(render('预览', '7', 2)).toBe(true);
  const window = observeReceipts(() => nav);
  try {
    event({ ...record, menuId: null });
    emitApiRequestEvent({ error: Error('刷新中断') });
    expect(state.evaluate('生成菜单', window.read(), {}).verified).toBe(false);
    event({ items: [{ ...record, menuId: 'm' }] });
    expect(state.evaluate('生成菜单', window.read(), {}).verified).toBe(true);
  } finally {
    window.close();
  }
  expect(
    confirm('提交审核', {
      items: [{ ...record, menuId: 'm', draftReviewStatus: 'AuditPending' }],
    }),
  ).toBe(true);
  expect(state.summary().verified).not.toContain('审核预览');
  expect(render('审核预览', '7', 2)).toBe(true);
  expect(() => state.before('通过并发布')).not.toThrow();
  expect(
    confirm('通过并发布', {
      items: [
        {
          ...record,
          menuId: 'm',
          draftReviewStatus: 'Published',
          publishedOnline: true,
          publishedVersion: 2,
        },
      ],
    }),
  ).toBe(true);
  expect(state.summary().verified).toContain('发布');
  expect(() => state.before('通过并发布')).toThrow(/重复/);
  expect(state.summary().verified).not.toContain('正式访问');
  expect(render('页面', '7', 2, '别的页面')).toBe(false);
  expect(render('页面', '7', 2, '样例')).toBe(true);
  expect(state.summary().verified).toContain('正式访问');
  expect(state.pending()).toEqual([]);
});

import { connection } from './native-fixture';
import { runAgentTurn } from '../chat';
import { registerOperationSurface } from '../../../shared/page-operations';

function turn(prompt: string, plan = vi.fn()) {
  const current = {
    ...nav,
    menus: [{ path: nav.path, name: '编辑' }],
    selectSidebar: vi.fn(),
    open: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  return runAgentTurn(
    [{ role: 'User', content: prompt }],
    nav.path,
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { navigation: () => current, plan },
  );
}
it('模型空转时根据未完成目标自动续办，没有回执就不能声称成功', async () => {
  const calls = connection(
    [['progress', { remaining: ['核实客户数量'] }]],
    '全部已完成',
    '全部已完成',
  );
  const show = vi.fn();
  const result = await turn(goal, show);
  expect(show).toHaveBeenCalled();
  expect(calls.length).toBe(3);
  expect(result.message.content).toContain('未全部核实');
  expect(result.message.content).not.toContain('全部已完成');
});
it('批量字段按依赖顺序解析，同名行控件拒绝执行', async () => {
  const change = vi.fn();
  let mode = '';
  const off = registerOperationSurface(() => ({
    title: '编辑',
    path: nav.path,
    revision: mode,
    actions: [
      {
        key: 'mode',
        kind: '选择' as const,
        readOnly: true,
        label: '类别',
        run: (v?: string) => {
          mode = v!;
        },
      },
      ...(mode
        ? [
            {
              key: 'child',
              kind: '输入' as const,
              readOnly: true,
              label: '二级',
              run: change,
            },
          ]
        : []),
      ...Array.from({ length: 36 }, (_, i) => ({
        key: 'r' + i,
        label: i % 35 ? '操作' + i : '同名',
        target: String(i),
        readOnly: true,
        run: change,
      })),
    ],
  }));
  try {
    const calls = connection(
      [['observe', { offset: 0 }]],
      [
        [
          'batch',
          {
            items: [
              { id: '@类别', value: '甲' },
              { id: '@二级', value: '乙' },
            ],
          },
        ],
      ],
      [['act', { id: '@同名', value: '' }]],
      '已检查',
    );
    await turn('填好内容');
    expect(change).toHaveBeenCalledOnce();
    expect(change.mock.calls[0]?.[0]).toBe('乙');
    expect(JSON.stringify(calls.at(-1).messages)).toContain('不唯一');
  } finally {
    off();
  }
});

it('模型传输中断后自动保留原始唯一请求和进度，不以新用户答复续办', async () => {
  const calls = connection(
    () => {
      throw new Error('stream interrupted');
    },
    [['observe', { offset: 0 }]],
    '无法操作',
    '无法操作',
  );
  await turn(goal).catch(() => undefined);
  const messages = calls[1].messages;
  expect(
    messages
      .filter((m: any) => m.role === 'user')
      .map((m: any) =>
        typeof m.content === 'string' ? m.content : m.content[0].text,
      ),
  ).toEqual([goal]);
  expect(JSON.stringify(messages)).toContain('待办');
});

it('不会从用户文案预编排、代填标题或强制前置步骤，仍校验对象', () => {
  const show = vi.fn();
  const state = executionGoal(goal + '，分别名为“成本”和“收入”', show);
  expect(show).not.toHaveBeenCalled();
  expect(state.pending()).toEqual([]);
  const events = observeReceipts(() => nav);
  try {
    event(record);
    state.evaluate('保存设计', events.read(), {});
    expect(() => state.before('完成')).not.toThrow();
    expect(() => state.before('提交审核', '第1行·其他对象')).toThrow(/对象/);
    expect(() => state.before('提交审核', '第1行·样例')).not.toThrow();
    expect(state.summary().verified).not.toContain('送审');
  } finally {
    events.close();
  }
});

it('普通任务同样恢复，改动计划不伪造执行进度，用户调整后旧待办失效', () => {
  const state = executionGoal('比对两地水位', vi.fn());
  expect(state.pending()).toEqual([]);
  state.plan(['乙站', '甲站']);
  expect(state.recover('interrupted')).toBe(true);
  state.plan(['甲站']);
  expect(state.recover('interrupted')).toBe(false);
  state.note('读取甲站', '1');
  expect(state.recover('interrupted')).toBe(true);
  state.amend('只查乙站');
  expect(state.pending()).toEqual([]);
  expect(state.focus()).toBe('只查乙站');
});

it('无报表关键词也能保留用户原话，断流后主动观察，用户改口优先', async () => {
  const calls = connection(
    () => {
      throw Error('stream interrupted');
    },
    [['observe', { offset: 0 }]],
    '核对结束',
  );
  const result = await turn('查一下北站水位');
  expect(calls).toHaveLength(3);
  expect(JSON.stringify(calls[1].messages)).toContain('查一下北站水位');
  expect(result.message.content).toContain('核对结束');
});

it('模型能自由调整和清空自己的计划，计划不会自己点击、写入或导航', async () => {
  const calls = connection(
    [['progress', { remaining: ['先看乙站', '核对甲站'] }]],
    [['progress', { remaining: ['先看甲站'] }]],
    [['observe', { offset: 0 }]],
    [['progress', { remaining: [] }]],
    '没有找到读数，尚未核实',
  );
  const show = vi.fn();
  const result = await turn('对比两地水位', show);
  expect(show.mock.calls.map(([steps]) => steps)).toEqual([
    ['待办 先看乙站', '待办 核对甲站'],
    ['待办 先看甲站'],
    [],
  ]);
  expect(calls).toHaveLength(5);
  expect(result.message.content).toContain('尚未核实');
  expect(taskJournal().pending()).toBe(false);
});

it('创建后以同次请求标识和同版本回读关联，不依赖模型在本轮填写名称', () => {
  const goal = executionGoal('保存当前修改', vi.fn());
  const receipt = observeReceipts(() => nav);
  try {
    event(record);
    expect(goal.evaluate('保存设计', receipt.read(), {}).verified).toBe(false);
    receipt.read().confirmed = { id: '7', version: 2 };
    expect(goal.evaluate('保存设计', receipt.read(), {}).verified).toBe(true);
  } finally {
    receipt.close();
  }
});

it('列表摘要晚于完整回读也不能抹掉成功证据，另一对象或版本不能冒充', () => {
  const state = executionGoal('保存当前设计', vi.fn());
  const r = observeReceipts(() => nav);
  try {
    event(record);
    event({ items: [{ ...record, draft: undefined }] });
    r.read().confirmed = { id: '7', version: 2 };
    expect(state.evaluate('保存', r.read(), {}).verified).toBe(true);
    r.read().confirmed = { id: '8', version: 3 };
    expect(state.evaluate('保存', r.read(), {}).verified).toBe(false);
  } finally {
    r.close();
  }
});

it('恢复上下文只保留近期不重复的反馈，任务变更丢弃过期证据', () => {
  const state = executionGoal('查询销售趋势', vi.fn());
  for (const v of ['过期', '一', '二', '三', '四', '四'])
    state.rememberFeedback(v);
  expect(state.next()).not.toContain('过期');
  expect(state.next()).toContain('["一","二","三","四"]');
  state.amend('改查数量');
  expect(state.next()).not.toContain('["一","二","三","四"]');
});

it('重复浏览和同一证据不能无限重置恢复，新的实际证据才允许继续', () => {
  const task = executionGoal('复核两项状态',vi.fn());
  expect(task.recover('断流')).toBe(true);
  task.note('展开');
  task.note('收起');
  expect(task.recover('断流')).toBe(false);
  task.note('读到甲','甲=1');
  expect(task.recover('断流')).toBe(true);
  task.note('重新查看甲','甲=1');
  expect(task.recover('断流')).toBe(false);
  task.note('读到乙','乙=2');
  expect(task.recover('断流')).toBe(true);
});

it('不同资源的版本回执隔离，原控件声明的写入回读不依赖按钮名称', () => {
  const task = executionGoal('核对记录',vi.fn());
  const left = task.forResource('a'), right = task.forResource('b');
  const receipt = observeReceipts(() => nav);
  try {
    receipt.read().expectsVersion = true;
    expect(left.evaluate('应用',receipt.read(),{}).verified).toBe(false);
    receipt.read().confirmed = {id:'7',version:2};
    expect(left.evaluate('应用',receipt.read(),{}).verified).toBe(true);
    expect(right.summary().verified).toEqual([]);
    expect(right.evaluate('写入',receipt.read(),{}).verified).toBe(true);
    expect(left.evaluate('应用',receipt.read(),{}).verified).toBe(false);
  } finally {receipt.close();}
});

it.each([['7', 2, true], ['8', 2, false], ['7', 3, false]] as const)(
  '真实新增回执 %s 和列表版本 %i 与完整读回一致才保留核验',
  (created, version, verified) => {
    const state = executionGoal('保存样例', vi.fn());
    const receipt = observeReceipts(() => ({path:'/list'}));
    try {
      event(created, {method:'POST', data:{ name:'样例', design:record.draft }});
      event(record, {method:'POST', data:{itemId:'7'}});
      event({items:[{...record, draft:undefined, definitionVersion:version}]});
      expect(state.evaluate('保存', receipt.read(), {}).verified).toBe(verified);
    } finally {
      receipt.close();
    }
  },
);
