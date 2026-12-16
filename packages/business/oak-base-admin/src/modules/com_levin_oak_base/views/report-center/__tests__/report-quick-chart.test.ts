import { describe, expect, it } from 'vitest';
import { bindStarts, buildQuickDataset, emptyQuickChart } from '../report-quick-chart';
import { addComponent, newReportDesign } from '../report-design';
import type { ReportSourceCatalog } from '../../../api/report-definition-management-service';

const catalog: ReportSourceCatalog = { relations: [], sources: [{ id: 'orders', title: '订单',
  scopeCapabilities: { tenant: true, organization: true },
  fields: [{ id: 'id', title: '订单标识', type: 'STRING' }, { id: 'name', title: '客户', type: 'STRING' },
    { id: 'amount', title: '金额', type: 'DECIMAL' }, { id: 'created', title: '创建日期', type: 'DATE' }] }] };
const design = newReportDesign('订单');
describe('从图表选择数据', () => {
  it('按月统计，不改变原设计，保留默认范围和精确金额条件', () => {
    const dataset = buildQuickDataset(design, catalog, 'LINE', { ...emptyQuickChart(), source: 'orders',
      group: 'created', grain: 'MONTH', operation: 'SUM', metric: 'amount', filter: 'amount', literal: '0.001' });
    expect(dataset.fields.map(f => [f.name, f.grain, f.aggregation])).toEqual([['created','MONTH','NONE'], ['amount',undefined,'SUM']]);
    expect(dataset.filters[0]?.literal).toBe('0.001');
    expect(dataset.scopeConditions?.filter(c => c.enabled)).toHaveLength(2);
    expect(design.datasets).toHaveLength(0);
  });
  it('拒绝过期选择、未授权字段、指标类型错误、未填写条件和无分组图表', () => {
    const valid = { ...emptyQuickChart(), source: 'orders', group: 'name', metric: 'amount', operation: 'SUM' as const };
    for (const change of [{ source: 'gone' }, { group: '' }, { metric: 'hidden' }, { metric: 'name' }, { filter: 'name' }])
      expect(() => buildQuickDataset(design, catalog, 'BAR', { ...valid, ...change })).toThrow();
  });
  it('明细字段按选择顺序输出，指标卡按标识计数', () => {
    const draft = { ...emptyQuickChart(), source: 'orders', columns: ['amount', 'name'] };
    expect(buildQuickDataset(design, catalog, 'TABLE', draft).fields.map(f => f.name)).toEqual(draft.columns);
    expect(buildQuickDataset(design, catalog, 'METRIC', { ...draft, operation: 'COUNT', metric: 'id' }).fields[0])
      .toMatchObject({ name: 'id', aggregation: 'COUNT' });
  });
});

it('关联明细沿可信路径合并，计数保留未匹配，筛选与不同路径不能造成重复汇总', () => {
  const linked: ReportSourceCatalog = { sources: [...catalog.sources,
    { id: 'lines', title: '明细', fields: [{ id: 'id', title: '编号', type: 'STRING' }] },
    { id: 'goods', title: '商品', fields: [{ id: 'name', title: '名称', type: 'STRING' }] }],
    relations: [
      { id: 'children', leftSource: 'orders', leftField: 'id', rightSource: 'lines', rightField: 'order', multipliesLeft: true, leftPrimaryKey: true },
      { id: 'product', leftSource: 'lines', leftField: 'product', rightSource: 'goods', rightField: 'id', multipliesLeft: false },
    ] };
  const choice = { ...emptyQuickChart('orders'), group: 'children/product/name', metric: 'children/id' };
  const data = buildQuickDataset(design, linked, 'BAR', choice);
  expect(data.relations).toEqual(['children', 'product']);
  expect(data.leftRelations).toEqual(data.relations);
  expect(data.fields.map(f => f.source)).toEqual(['goods', 'lines']);
  expect(buildQuickDataset(design, linked, 'BAR', { ...choice, required: ['children'] }).leftRelations).toEqual(['product']);
  expect(() => buildQuickDataset(design, linked, 'BAR', { ...choice, metric: 'product/name' })).toThrow();
  expect(() => buildQuickDataset(design, linked, 'BAR', { ...choice, metric: 'amount', operation: 'SUM' })).toThrow(/重复/);
  expect(buildQuickDataset(design, linked, 'TABLE', { ...choice, columns: ['name', 'children/id'],
    filter: 'children/product/name', literal: '样品' }).filters[0]).toMatchObject({ source: 'goods', name: 'name' });
});

it('每个起点独立绑定，空判无值、多选保留不同值、整数只用单个比较符', () => {
  const choice = { ...emptyQuickChart('orders'), columns: ['id'], starts: [{ key: 'created', value: '2026-01-01' }] };
  const data = buildQuickDataset(design, catalog, 'TABLE', { ...choice, filter: 'name', operator: 'IS_NULL' });
  expect(data.filters).toEqual([{ source: 'orders', name: 'name', operator: 'IS_NULL' },
    { source: 'orders', name: 'created', operator: 'GE', parameter: 'start1' }]);
  expect(buildQuickDataset(design, catalog, 'TABLE', { ...choice, filter: 'name', operator: 'ONE_OF', literals: ['a,b','张三'] }).filters[0]?.literals).toEqual(['a,b','张三']);
  expect(buildQuickDataset(design, catalog, 'TABLE', { ...choice, filter: 'amount', operator: 'GT', literal: '1' }).filters[0]?.operator).toBe('GT');
  expect(() => buildQuickDataset(design, catalog, 'TABLE', { ...choice, filter: 'name', operator: 'GT', literal: '1' })).toThrow();
});

it('关联起点与主表起点保留独立的私有参数，不改变关联筛选', () => {
  const page = newReportDesign('时间');
  const linked: ReportSourceCatalog = { sources: [...catalog.sources,
    { id: 'shop', title: '门店', fields: [{ id: 'created', title: '创建时间', type: 'DATETIME' }] }],
    relations: [{ id: 'store', leftSource: 'orders', leftField: 'store', rightSource: 'shop', rightField: 'id', multipliesLeft: false }] };
  const choice = { ...emptyQuickChart('orders'), columns: ['id'], starts: [
    { key: 'created', value: '2026-01-01' }, { key: 'store/created', value: '2026-01-01T09:10' }] };
  const dataset = buildQuickDataset(page, linked, 'TABLE', choice);
  page.datasets.push(dataset);
  const chart = addComponent(page, dataset.id);
  bindStarts(page, dataset, chart, linked, choice);
  expect(chart.bindings).toEqual({ start1: 'parameter1', start2: 'parameter2' });
  expect(page.parameters.map(item => item.defaultValue)).toEqual(['2026-01-01','2026-01-01T09:10:00']);
  expect(page.parameters.every(item => item.owner === chart.id)).toBe(true);
  expect(dataset.filters.map(item => item.source)).toEqual(['orders','shop']);
});

it('快捷统计将条件保存在指标上，不把它变成整表筛选',()=>{
  const choice={...emptyQuickChart('orders'),metric:'amount',operation:'SUM' as const,
    metricRule:{source:'orders',name:'amount',aggregation:'SUM' as const,otherwise:{mode:'NULL' as const},
      branches:[{match:'ALL' as const,result:{mode:'FIELD' as const},conditions:[
        {name:'amount',source:'orders',operator:'GT' as const,literal:'100'}]}]}};
  const data=buildQuickDataset(design,catalog,'METRIC',choice);
  expect(data.filters).toEqual([]);
  expect(data.fields[0]?.branches?.[0]?.conditions[0]?.literal).toBe('100');
  choice.metricRule.branches[0]!.conditions[0]!.literal='abc';
  expect(()=>buildQuickDataset(design,catalog,'METRIC',choice)).toThrow('统计条件');
  expect(data.fields[0]?.branches?.[0]?.conditions[0]?.literal).toBe('100');
});
