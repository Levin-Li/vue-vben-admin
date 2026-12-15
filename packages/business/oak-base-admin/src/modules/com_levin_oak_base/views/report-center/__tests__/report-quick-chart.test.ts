import { describe, expect, it } from 'vitest';
import { buildQuickDataset, emptyQuickChart } from '../report-quick-chart';
import { newReportDesign } from '../report-design';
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
