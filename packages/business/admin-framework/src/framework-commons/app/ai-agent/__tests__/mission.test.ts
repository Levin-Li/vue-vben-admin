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
    expect(state.pending()).toContain('保存');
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
    expect(state.pending()).not.toContain('保存');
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
    expect(state.pending()).toContain('发布');
    expect(state.pending()).toContain('正式访问');
    expect(() => state.before('通过并发布')).toThrow();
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
  expect(() => state.before('生成菜单')).toThrow();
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
  expect(() => state.before('通过并发布')).toThrow();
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
  expect(state.pending()).toEqual(['正式访问']);
  expect(render('页面', '7', 2, '别的页面')).toBe(false);
  expect(render('页面', '7', 2, '样例')).toBe(true);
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
  const calls = connection('全部已完成', '全部已完成');
  const show = vi.fn();
  const result = await turn(goal, show);
  expect(show).toHaveBeenCalled();
  expect(calls.length).toBe(2);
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

it('填写阶段主动核对显式命名，默认标题不能通过送审闸门', () => {
  const state = executionGoal(goal + '，分别名为“成本”和“收入”', vi.fn());
  const events = observeReceipts(() => nav);
  try {
    event({ ...record, definitionVersion: 1, draft: { components: [] } });
    state.evaluate('保存', events.read(), { title: '编辑' });
    const form = [
      { kind: '输入', label: '标题', target: '组件 2', display: '新建' },
    ];
    expect(() => state.before('完成', '', form)).toThrow(/收入/);
    form[0]!.display = '收入';
    expect(() => state.before('完成', '', form)).not.toThrow();
    event(record);
    state.evaluate('保存设计', events.read(), {});
    expect(state.pending()).toContain('保存');
    expect(() => state.before('提交审核')).toThrow();
  } finally {
    events.close();
  }
});

it('普通审核任务不附加组件、菜单或预览要求', () => {
  expect(executionGoal('新建通知，提交审核并发布', vi.fn()).enabled).toBe(
    false,
  );
});
