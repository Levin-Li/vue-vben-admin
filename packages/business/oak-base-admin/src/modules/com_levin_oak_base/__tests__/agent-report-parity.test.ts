import { expect, it } from 'vitest';
import { planReport } from '../agent-report-design';
import { newRule } from '../views/report-center/report-formats';
import { defaults } from '../views/report-view/printing/print-types';
import { layoutRowsForDesign } from '../views/report-center/report-layout';
import { validateReportDesign } from '../views/report-center/report-design';

const catalog = {
  sources: [
    {
      id: 'orders',
      title: '订单',
      fields: [
        { id: 'area', title: '区域', type: 'STRING' as const },
        { id: 'amount', title: '金额', type: 'DECIMAL' as const },
        { id: 'client', title: '客户编号', type: 'STRING' as const },
      ],
    },
    {
      id: 'clients',
      title: '客户',
      fields: [
        { id: 'id', title: '编号', type: 'STRING' as const },
        { id: 'name', title: '客户名', type: 'STRING' as const },
      ],
    },
  ],
  relations: [
    {
      id: 'customer',
      leftSource: 'orders',
      leftField: 'client',
      rightSource: 'clients',
      rightField: 'id',
      multipliesLeft: false,
    },
  ],
};
const ds = {
  root: 'orders',
  relations: ['customer'],
  leftRelations: ['customer'],
  fields: [
    { fieldId: 'area', name: 'area', source: 'orders', aggregation: 'NONE' },
    { fieldId: 'buyer', name: 'name', source: 'clients', aggregation: 'NONE' },
    { fieldId: 'total', name: 'amount', source: 'orders', aggregation: 'SUM' },
  ],
  filters: [{ name: 'amount', source: 'orders', operator: 'GT', literal: '0' }],
};
const pivot = {
  rowIds: ['area'],
  columnIds: ['buyer'],
  metricIds: ['total'],
  interactive: true,
  rowTotal: true,
  columnTotal: true,
  rowSubtotals: false,
  columnSubtotals: false,
  position: 'END',
  subtotalLabel: '小计',
  totalLabel: '总计',
  emptyText: '—',
  rowSort: 'ASC',
  columnSort: 'ASC',
};

// 不使用整页替换。通过目录选择关联、公共与私有绑定，再对人工调整后的组件做局部续编。
it('关联、筛选、透视、钻取、条件样式、打印及多层布局在两种入口之间往返', () => {
  const steps = [
    { dataset: 'summary', set: ds },
    {
      dataset: 'details',
      set: {
        root: 'orders',
        fields: [
          {
            fieldId: 'region',
            name: 'area',
            source: 'orders',
            aggregation: 'NONE',
          },
        ],
        filters: [
          {
            source: 'orders',
            name: 'area',
            operator: 'EQ',
            parameter: 'lookup',
          },
        ],
      },
    },
    {
      parameter: 'picked',
      set: { title: '所选区域', type: 'TEXT', owner: 'list', required: true },
    },
    {
      component: 'list',
      set: {
        type: 'TABLE',
        dataset: 'details',
        title: '订单明细',
        bindings: { lookup: 'picked' },
      },
    },
    {
      component: 'cross',
      set: {
        type: 'TABLE',
        title: '销售交叉表',
        dataset: 'summary',
        selectedFields: ['area', 'buyer', 'total'],
        pivot,
        interactions: [
          { mode: 'DRILL', fieldId: 'area', key: 'picked', target: 'list' },
        ],
        formatRules: [newRule('total', 'NUMBER')],
      },
    },
    {
      page: 'page',
      set: {
        printTemplate: defaults(),
        filterLayout: {
          label: 'TITLE',
          direction: 'HORIZONTAL',
          queryMode: 'MANUAL',
        },
      },
    },
  ];
  const { design } = planReport(
    { name: '经营', operations: JSON.stringify(steps) },
    catalog,
  );
  design.layoutRows = layoutRowsForDesign(design);
  design.components[1]!.title = '人工复核过的交叉表';
  const next = planReport(
    {
      operations: JSON.stringify([
        { component: 'cross', at: ['formatRules', 0], set: { bold: false } },
        { component: 'cross', at: ['pivot'], set: { totalLabel: '全部区域' } },
        { dataset: 'summary', at: ['filters', 0], set: { literal: '20' } },
        { page: 'page', set: { printTemplate: { headerCenter: '经营报表' } } },
      ]),
    },
    catalog,
    {
      reportId: '1',
      draft: design,
      name: '经营',
      definitionVersion: 1,
      optimisticLock: 0,
    },
  ).design;
  expect(validateReportDesign(next, catalog)).toEqual([]);
  expect(next.components[1]).toMatchObject({
    title: '人工复核过的交叉表',
    pivot: { ...pivot, totalLabel: '全部区域' },
    formatRules: [{ bold: false }],
  });
  expect(next.components[1]!.interactions).toEqual(
    design.components[1]!.interactions,
  );
  expect(next.datasets[0]?.filters[0]?.literal).toBe('20');
  expect(next.printTemplate).toEqual({
    ...defaults(),
    headerCenter: '经营报表',
  });
  expect(next.layoutRows).toEqual(design.layoutRows);
  expect(validateReportDesign(next, { ...catalog, relations: [] })).not.toEqual(
    [],
  );
});
