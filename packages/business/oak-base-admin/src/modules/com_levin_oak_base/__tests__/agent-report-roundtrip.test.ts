import type {
  ReportSourceCatalog,
  ReportPageDesign,
} from '../api/report-definition-management-service';
import { expect, it } from 'vitest';
import { planReport } from '../agent-report-design';
import { reportDirectory, reportSummary } from '../agent-report-directory';
import { bindReportEditor, openReportSession } from '../agent-report-session';
import { validateReportDesign } from '../views/report-center/report-design';
import { reportDatasetCatalog } from '../views/report-center/report-dataset-catalog';
import { defaults } from '../views/report-view/printing/print-types';

const fields = [
  { id: 'period', name: '日期', type: 'DATE' as const },
  { id: 'category', name: '分类', type: 'STRING' as const },
  { id: 'amount', name: '发生额', type: 'DECIMAL' as const },
  { id: 'cost', name: '成本', type: 'DECIMAL' as const },
];
const catalog: ReportSourceCatalog = {
  sources: [
    {
      id: 'facts',
      title: '业务事实',
      fields: fields.map((f) => ({ ...f, title: f.name })),
    },
  ],
  relations: [],
};
const metadata = {
  warehouse: {
    dataSourceId: 'warehouse',
    tables: [{ id: 'facts', name: '外部事实表', fields }],
  },
};
const profit = {
  formulaType: 'DECIMAL',
  formula: { op: 'SUB', args: [{ op: 'BASE' }, { op: 'FIELD', name: 'cost' }] },
};
const cases = [
  {
    name: '集团经营',
    group: 'period',
    metric: { analysis: { kind: 'YOY', mode: 'GROWTH', orderId: 'group' } },
    type: 'LINE',
  },
  {
    name: '销售排名',
    group: 'category',
    metric: { analysis: { kind: 'DENSE_RANK', direction: 'DESC' } },
    type: 'BAR',
    plotMode: 'HORIZONTAL',
  },
  {
    name: '客户价值',
    group: 'category',
    metric: { analysis: { kind: 'SHARE' } },
    type: 'PIE',
  },
  {
    name: '订单利润',
    group: 'category',
    metric: profit,
    type: 'BAR',
    plotMode: 'WATERFALL',
  },
  {
    name: '财务利润',
    group: 'period',
    metric: profit,
    type: 'TABLE',
    print: true,
  },
  {
    name: '年度预算',
    group: 'period',
    metric: { analysis: { kind: 'RUNNING', orderId: 'group' } },
    type: 'LINE',
    plotMode: 'AREA',
  },
  { name: '账龄', group: 'category', metric: {}, type: 'TABLE', filter: true },
  {
    name: '库存',
    group: 'period',
    metric: { analysis: { kind: 'MOVING_SUM', orderId: 'group', span: 3 } },
    type: 'LINE',
  },
  {
    name: '留存',
    group: 'period',
    metric: { analysis: { kind: 'LAG', orderId: 'group', span: 1 } },
    type: 'TABLE',
  },
  {
    name: '流程效率',
    group: 'category',
    metric: { aggregation: 'AVG' },
    type: 'BAR',
    referenceLine: 30,
  },
  {
    name: '驾驶舱',
    group: 'period',
    metric: {},
    type: 'LINE',
    dashboard: true,
  },
  {
    name: '外部数据库',
    group: 'category',
    metric: {},
    type: 'TABLE',
    external: true,
  },
];
// 双向检查复用设计器验证器和编辑会话，不用截图或伪 SQL 断言真实经营数据。
it.each(cases)(
  '$name · 助手创建、人工调整、助手接受局部修改后仍可编辑',
  (scenario) => {
    const { name, group, metric, type, plotMode, referenceLine } = scenario;
    const operations: unknown[] = [
      {
        dataset: 'summary',
        set: {
          ...(!scenario.external ? { root: 'facts' } : {}),
          fields: [
            {
              fieldId: 'group',
              source: 'facts',
              name: group,
              aggregation: 'NONE',
              ...(group === 'period' ? { grain: 'MONTH' } : {}),
            },
            {
              fieldId: 'metric',
              source: 'facts',
              name: 'amount',
              aggregation: 'SUM',
              ...metric,
            },
          ],
          filters: scenario.filter
            ? [
                {
                  source: 'facts',
                  name: 'amount',
                  operator: 'GT',
                  literal: '30',
                },
              ]
            : [],
        },
      },
      {
        component: 'main',
        set: { type, dataset: 'summary', title: name, plotMode, referenceLine },
      },
      {
        component: 'detail',
        set: { type: 'TABLE', dataset: 'summary', title: '核对表' },
      },
    ];
    if (scenario.print)
      operations.push({ page: 'page', set: { printTemplate: defaults() } });
    if (scenario.dashboard)
      operations.push({
        page: 'page',
        set: {
          dashboard: {
            theme: 'NIGHT',
            refreshSeconds: 60,
            rotateSeconds: 15,
            tabs: [
              { title: '趋势', componentIds: ['main'] },
              { title: '明细', componentIds: ['detail'] },
            ],
          },
        },
      });
    const resources = {
      metadata,
      imports: scenario.external
        ? [
            {
              root: 'facts',
              id: 'summary',
              dataSourceId: 'warehouse',
              fields: [],
              filters: [],
              relations: [],
            },
          ]
        : [],
    };
    const plan = planReport(
      { name, operations: JSON.stringify(operations) },
      catalog,
      undefined,
      resources,
    );
    const validate = (design: ReportPageDesign) =>
      validateReportDesign(design, catalog, (d) =>
        reportDatasetCatalog(d, catalog, metadata),
      );
    expect(validate(plan.design)).toEqual([]);
    const state = {
      id: 'r',
      version: 3,
      lock: 4,
      revision: 'lease',
      editable: true,
      selectedComponentId: 'main',
      design: plan.design,
    };
    state.design.components[0]!.spacing = {
      radius: 8,
      padding: { top: 2, left: 3, right: 4, bottom: 5 },
    };
    state.design.components[1]!.title = '人工核对';
    const history: ReportPageDesign[] = [];
    const unbind = bindReportEditor({
      current: () => state,
      replace(next) {
        history.push(state.design);
        state.design = next;
      },
    });
    try {
      const editor = openReportSession('r', 3, 4)!;
      const update = planReport(
        {
          accept: '1,3',
          operations: JSON.stringify([
            {
              component: editor.selectedComponentId,
              set: { title: '修订' + name },
            },
            { component: 'detail', set: { title: '不应接受' } },
            { component: 'main', set: { spacing: { radius: 16 } } },
          ]),
        },
        catalog,
        {
          reportId: 'r',
          name,
          definitionVersion: 3,
          optimisticLock: 4,
          draft: editor.design,
        },
        { metadata, imports: [] },
      );
      editor.apply(update.design);
      expect(validate(state.design)).toEqual([]);
      expect(state.design.components[0]?.title).toBe('修订' + name);
      expect(state.design.components[0]?.spacing).toEqual({
        ...plan.design.components[0]!.spacing,
        radius: 16,
      });
      expect(state.design.components[1]?.title).toBe('人工核对');
      expect(state.design.datasets).toEqual(plan.design.datasets);
      expect(state.design.printTemplate).toEqual(plan.design.printTemplate);
      expect(history[0]?.components[0]?.title).toBe(name);
      expect(() => editor.apply(update.design)).toThrow();
      // 连续三轮局部续编后，按传输格式序列化再打开，保留人工对照页和口径。
      for (const round of [2, 3]) {
        const session = openReportSession('r', 3, 4)!;
        const next = planReport(
          {
            operations: JSON.stringify([
              { component: 'main', set: { title: name + '第' + round + '轮' } },
            ]),
          },
          catalog,
          {
            reportId: 'r',
            name,
            definitionVersion: 3,
            optimisticLock: 4,
            draft: session.design,
          },
          { metadata, imports: [] },
        );
        session.apply(next.design);
      }
      const reopened = JSON.parse(
        JSON.stringify(state.design),
      ) as ReportPageDesign;
      expect(validate(reopened)).toEqual([]);
      expect(reopened.components[0]?.title).toBe(name + '第3轮');
      expect(reopened.components[1]?.title).toBe('人工核对');
      expect(reopened.datasets).toEqual(plan.design.datasets);
      expect(history).toHaveLength(3);
      const stale = openReportSession('r', 3, 4)!;
      state.selectedComponentId = 'detail';
      expect(() => stale.check()).toThrow();
    } finally {
      unbind();
    }
  },
);
it('按组件和字段翻页，不暴露固定筛选值、图片和装饰正文', () => {
  const design = planReport(
    {
      name: '分页',
      source: 'facts',
      fields: 'category:NONE,amount:SUM',
      chart: 'TABLE',
    },
    catalog,
  ).design;
  const ds = design.datasets[0]!;
  ds.filters.push({
    source: 'facts',
    name: 'category',
    operator: 'EQ',
    literal: 'secret-value',
  });
  expect(reportSummary(design, ds.id, { page: 2, pageSize: 1 })).toMatchObject({
    fields: [{ name: 'amount' }],
  });
  expect(JSON.stringify(reportSummary(design, ds.id))).not.toContain(
    'secret-value',
  );
  design.components[0]!.decoration = {
    items: [{ type: 'TEXT', value: 'secret-value' }],
  } as any;
  expect(
    JSON.stringify(
      reportSummary(design, undefined, {
        componentId: design.components[0]!.id,
      }),
    ),
  ).not.toContain('secret-value');
  expect(reportDirectory(catalog, { section: 'operations' })[0]).toHaveProperty(
    'plotModes.extendedPlots',
  );
});

it('确认前限制到单个预览，拒绝错列或混用其他快照', async () => {
  const { verifyReportDesign } = await import('../agent-report-verify');
  const design = planReport(
    {
      name: '校验',
      source: 'facts',
      fields: 'category:NONE,amount:SUM',
      chart: 'TABLE',
    },
    catalog,
  ).design;
  const version = {
    reportId: 'r',
    expectedLock: 4,
    expectedDefinitionVersion: 3,
  };
  let calls = 0;
  const viewer = {
    workingPage: async () => ({
      snapshotId: 'current',
      components: [
        {
          type: 'TABLE',
          id: 'main',
          title: '汇总',
          columns: ['分类', '发生额'],
          outputFieldIds: ['group', 'metric'],
        },
      ],
      parameters: [],
    }),
    workingQuery: async () => {
      calls++;
      return {
        snapshotId: 'old',
        rows: [['x', 5]],
        outputFieldIds: ['metric', 'group'],
      };
    },
  } as any;
  await expect(
    verifyReportDesign(viewer, version, design, () => {}, 'main'),
  ).rejects.toThrow();
  expect(calls).toBe(1);
  await expect(
    verifyReportDesign(viewer, version, design, () => {}, 'unavailable'),
  ).rejects.toThrow();
  expect(calls).toBe(1);
});
