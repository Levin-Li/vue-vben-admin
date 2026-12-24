import { expect, it } from 'vitest';

import { planReport } from '../agent-report-design';

const catalog = {
  sources: [
    {
      id: 'users',
      title: '用户',
      fields: [
        { id: 'id', title: '用户ID', type: 'STRING' as const },
        { id: 'date', title: '日期', type: 'DATE' as const },
      ],
    },
  ],
  relations: [],
};
const args = {
  name: '用户数',
  fields: 'id:COUNT',
  source: 'users',
  chart: 'METRIC',
};
it('生成统计卡片并定向修改，不改变原始草稿', () => {
  const { design } = planReport(args, catalog);
  expect(design.components[0]).not.toHaveProperty('titleFontScale');
  Object.assign(design.components[0] ?? {}, { titleFontScale: 1.25 });
  const next = planReport(
    { componentId: 'component1', title: '新标题' },
    catalog,
    {
      name: '用户数',
      reportId: '1',
      definitionVersion: 1,
      optimisticLock: 1,
      draft: design,
    },
  );
  expect(next.component?.title).toBe('新标题');
  expect(next.component?.titleFontScale).toBe(1.25);
  expect(design.components[0]?.title).toBe('用户数');
  expect(next.design.datasets).toEqual(design.datasets);
});
it('支持按日汇总和可选日期范围', () => {
  const { design } = planReport(
    {
      ...args,
      fields: 'date:NONE:DAY:ASC,id:COUNT',
      chart: 'LINE',
      dateField: 'date',
    },
    catalog,
  );
  expect(design.datasets[0]?.filters).toHaveLength(2);
});
it.each(['x', 'id:SQL', 'id:SUM', 'id:COUNT:DAY'])(
  '拒绝错误字段 %s',
  (fields) => expect(() => planReport({ ...args, fields }, catalog)).toThrow(),
);

// 双向修改只作用在指定字段，原页面的其他图表、筛选和样式保持不变。
it('助手按月配置两个图表，人工改样式后助手接续修改窗口', () => {
  const batch = [
    {
      dataset: 'monthly',
      set: {
        root: 'users',
        fields: [
          {
            fieldId: 'period',
            name: 'date',
            source: 'users',
            aggregation: 'NONE',
            grain: 'MONTH',
          },
          {
            fieldId: 'people',
            name: 'id',
            source: 'users',
            aggregation: 'COUNT',
            analysis: { kind: 'MOVING_SUM', span: 3, orderId: 'period' },
          },
        ],
      },
    },
    {
      component: 'summary',
      set: { type: 'TABLE', dataset: 'monthly', title: '汇总' },
    },
    {
      component: 'trend',
      set: { type: 'LINE', dataset: 'monthly', title: '趋势' },
    },
  ];
  const { design } = planReport(
    { name: '月报', operations: JSON.stringify(batch) },
    catalog,
  );
  design.components[1]!.titleFontScale = 1.25;
  const patch = [
    {
      dataset: 'monthly',
      field: 'people',
      set: { analysis: { kind: 'RUNNING_SHARE', orderId: 'period' } },
    },
  ];
  const current = {
    name: '月报',
    reportId: '1',
    definitionVersion: 1,
    optimisticLock: 1,
    draft: design,
  };
  const next = planReport(
    { operations: JSON.stringify(patch) },
    catalog,
    current,
  );
  expect(next.design.datasets[0]?.fields[1]?.analysis).toEqual({
    kind: 'RUNNING_SHARE',
    orderId: 'period',
  });
  expect(next.design.components).toEqual(design.components);
  expect(design.datasets[0]?.fields[1]?.analysis?.span).toBe(3);
  for (const set of [
    { analysis: { kind: 'MOVING_SUM', span: 366, orderId: 'period' } },
    { sql: 'x' },
    { fieldId: 'other' },
    { scopeConditions: [] },
  ]) {
    expect(() =>
      planReport(
        {
          operations: JSON.stringify([
            { dataset: 'monthly', field: 'people', set },
          ]),
        },
        catalog,
        current,
      ),
    ).toThrow();
  }
});

// 目录搜索不截断首批之后的候选。
it('目录支持分页、关系、枚举和设计摘要脱敏', async () => {
  const { reportDirectory, reportSummary } =
    await import('../agent-report-directory');
  const large = {
    sources: Array.from({ length: 81 }, (_, i) => ({
      ...catalog.sources[0]!,
      id: 's' + i,
    })),
    relations: [],
  };
  expect(reportDirectory(large, { page: 2, pageSize: 80 })).toMatchObject([
    { id: 's80' },
  ]);
  expect(reportDirectory(large, { keyword: 'S80' })).toHaveLength(1);
  expect(() => reportDirectory(large, { source: 'unknown' })).toThrow();
  const { design } = planReport(args, catalog);
  design.datasets[0]!.filters.push({
    operator: 'EQ',
    source: 'users',
    name: 'id',
    literal: 'local-secret',
  });
  expect(JSON.stringify(reportSummary(design, 'dataset1'))).not.toContain(
    'local-secret',
  );
});

// 人工未保存的编辑优先，过期确认不能覆盖最新画布或进入另一会话。
it('正在使用的设计器复用本页历史，拒绝过期和卸载后的替换', async () => {
  const { bindReportEditor, openReportSession } =
    await import('../agent-report-session');
  const { design } = planReport(args, catalog);
  const state = {
    id: '1',
    version: 2,
    lock: 4,
    revision: 'a',
    design,
    editable: true,
  };
  const close = bindReportEditor({
    current: () => state,
    replace: (next) => {
      state.design = next;
    },
  });
  const old = openReportSession('1', 2, 4)!;
  state.design.title = '人工更新';
  expect(() => old.apply(old.design)).toThrow();
  expect(() => openReportSession('1', 1, 4)).toThrow();
  const session = openReportSession('1', 2, 4)!;
  expect(session.design.title).toBe('人工更新');
  session.design.title = '助手更新';
  session.apply(session.design);
  expect(state.design.title).toBe('助手更新');
  const pending = openReportSession('1', 2, 4)!;
  close();
  expect(() => pending.apply(pending.design)).toThrow();
});

// 共享引用绑定已发布版本，模型不能替换授权定义或直接指定连接。
it('按已核验共享版本添加图表，禁止改写引用数据集', () => {
  const definition = planReport(args, catalog).design.datasets[0]!;
  const input = {
    name: '共享分析',
    operations: JSON.stringify([
      { component: 'c', set: { dataset: 'sales', type: 'TABLE' } },
    ]),
  };
  const resources = {
    metadata: {},
    imports: [
      {
        ...definition,
        id: 'sales',
        sharedDatasetId: '10',
        sharedDatasetVersion: 2,
      },
    ],
  };
  const plan = planReport(input, catalog, undefined, resources);
  expect(plan.design.datasets[0]?.sharedDatasetVersion).toBe(2);
  expect(() =>
    planReport(
      {
        ...input,
        operations: JSON.stringify([{ dataset: 'sales', set: { limit: 2 } }]),
      },
      catalog,
      undefined,
      resources,
    ),
  ).toThrow();
  expect(() =>
    planReport(
      {
        ...input,
        operations: JSON.stringify([
          { dataset: 'sales', set: { dataSourceId: 'fake' } },
        ]),
      },
      catalog,
    ),
  ).toThrow();
});

// 真实预览只给出当前组件的查询摘要。切换身份时丢弃旧请求。
it('验证组件时不泄露明细，权限变化后拒绝继续', async () => {
  const { verifyReportDesign } = await import('../agent-report-verify');
  const { design } = planReport(args, catalog);
  const viewer = {
    workingPage: async () => ({
      components: [{ type: 'METRIC', id: 'c', title: '总数' }],
      parameters: [],
    }),
    workingQuery: async () => ({ rows: [['private']] }),
  } as any;
  const v = { reportId: '1', expectedDefinitionVersion: 1, expectedLock: 1 };
  const text = await verifyReportDesign(viewer, v, design, () => {});
  expect(text).toContain('1 行');
  expect(text).not.toContain('private');
  let calls = 0;
  await expect(
    verifyReportDesign(viewer, v, design, () => {
      if (++calls === 2) throw Error('已切换');
    }),
  ).rejects.toThrow('已切换');
});

it('按顺序布局多源统计，筛选仅收窄趋势的滚动窗口', () => {
  const summary = {
    source: 'users',
    title: '人数',
    chart: 'METRIC',
    fields: 'id:COUNT',
    width: 4,
  };
  const trend = {
    source: 'events',
    title: '趋势',
    chart: 'LINE',
    fields: 'date:NONE:DAY:ASC,id:COUNT',
    width: 12,
    dateField: 'date',
    recentDays: 30,
  };
  const sources = [
    catalog.sources[0]!,
    { ...catalog.sources[0]!, id: 'events', title: '事件' },
  ];
  const build = (last: unknown) =>
    planReport(
      {
        name: '分析',
        charts: JSON.stringify([summary, summary, summary, last]),
      },
      { sources, relations: [] },
    ).design;
  const design = build(trend);
  expect(design.components.map((c) => c.position.x)).toEqual([0, 4, 8, 0]);
  expect(design.components[3]!.position.y).toBeGreaterThan(0);
  expect(design.datasets[3]!.filters).toContainEqual({
    source: 'events',
    name: 'date',
    operator: 'EQ',
    period: 'RECENT',
    days: 30,
  });
  expect(design.parameters).toHaveLength(1);
  expect(
    design.components.slice(0, 3).every((c) => !Object.keys(c.bindings).length),
  ).toBe(true);
  for (const invalid of [
    { source: 'hidden' },
    { recentDays: 0 },
    { recentDays: 1.5 },
    { dateField: 'id' },
    { width: 15 },
    { sql: 'unsafe' },
  ])
    expect(() => build({ ...trend, ...invalid })).toThrow();
});

it('一次只查询授权目录中指定来源的标识、状态与日期', async () => {
  const { reportDirectory } = await import('../agent-report-directory');
  const source = catalog.sources[0]!;
  const rows = reportDirectory(
    {
      sources: [
        {
          ...source,
          fields: [
            ...source.fields,
            { id: 'name', title: '姓名', type: 'STRING' },
            { id: 'state', title: '状态', type: 'ENUM' },
          ],
        },
        { ...source, id: 'other', title: '其他' },
      ],
      relations: [],
    },
    { section: 'statistics', keyword: '用户、未知' },
  );
  expect(rows).toEqual([
    {
      source: 'users',
      title: '用户',
      fieldCount: 4,
      fields: [
        ...source.fields,
        { id: 'name', title: '姓名', type: 'STRING' },
        { id: 'state', title: '状态', type: 'ENUM' },
      ],
    },
  ]);
});

it('统计卡和按期折线图缺失度量时拒绝生成误导预览', () => {
  expect(() => planReport({ ...args, fields: 'id' }, catalog)).toThrow(
    '统计度量',
  );
  expect(() =>
    planReport(
      {
        ...args,
        fields: 'date',
        chart: 'LINE',
        dateField: 'date',
        recentDays: 7,
      },
      catalog,
    ),
  ).toThrow('时间粒度');
});

it('按天和 IP 汇总访问次数、耗时和错误率，缺少依赖字段拒绝生成', () => {
  const log = {
    id: 'accessLogs',
    title: '访问日志',
    fields: [
      { id: 'createTime', title: '创建时间', type: 'DATETIME' as const },
      { id: 'remoteAddr', title: 'IP', type: 'STRING' as const },
      { id: 'id', title: '标识', type: 'STRING' as const },
      { id: 'executeTime', title: '耗时', type: 'INTEGER' as const },
      { id: 'responseStatus', title: '状态码', type: 'INTEGER' as const },
      { id: 'isException', title: '异常', type: 'BOOLEAN' as const },
    ],
  };
  const input = { name: '访问统计', accessSummary: 'DAY_IP' };
  const catalog = { sources: [log], relations: [] };
  const { design } = planReport(input, catalog);
  expect(design.datasets[0]?.filters[0]).toMatchObject({
    days: 7,
    period: 'RECENT',
  });
  expect(design.datasets[0]?.fields.map((f) => f.aggregation)).toEqual([
    'NONE',
    'NONE',
    'COUNT',
    'AVG',
    'AVG',
  ]);
  expect(design.datasets[0]?.fields[4]?.branches?.[0]?.match).toBe('ANY');
  log.fields.pop();
  expect(() => planReport(input, catalog)).toThrow('异常标志');
});

it('统计目录按账号可见字段分页并给出续查参数', async () => {
  const { reportDirectory } = await import('../agent-report-directory');
  const source = {
    ...catalog.sources[0]!,
    fields: Array.from({ length: 31 }, (_, i) => ({
      id: 'custom' + i,
      title: '业务字段' + i,
      type: 'STRING' as const,
    })),
  };
  const actual = { sources: [source], relations: [] };
  const [row] = reportDirectory(actual, {
    section: 'statistics',
    keyword: '用户',
  }) as { more: Record<string, unknown>; fieldCount: number }[];
  expect(row?.fieldCount).toBe(31);
  expect(reportDirectory(actual, row!.more)[0]).toMatchObject({
    fields: source.fields.slice(20),
  });
});
