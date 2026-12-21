import { expect, it } from 'vitest';
import { planReport } from '../agent-report-design';
import { reconcileMetrics } from '../agent-report-reconcile';
import { reportSummary } from '../agent-report-directory';
const source = {
  id: 'sales',
  title: '销售',
  fields: ['revenue', 'cost', 'date'].map((id) => ({
    id,
    title: id,
    type: id === 'date' ? ('DATE' as const) : ('DECIMAL' as const),
  })),
};
const catalog = { sources: [source], relations: [] };
const build = (scenario: string) =>
  planReport(
    {
      name: '核算',
      source: 'sales',
      recipe: JSON.stringify({
        scenario,
        year: 2026,
        startMonth: 1,
        fields:
          scenario === '集团经营'
            ? { date: 'date', amount: 'revenue' }
            : { date: 'date', amount: 'revenue', area: 'date', cost: 'cost' },
      }),
    },
    catalog,
  ).design;
it('仅改指定单元格和筛选值，保留样式与其他分支，并拒绝越界和原型路径', () => {
  const d = build('集团经营');
  const current = {
    name: '核算',
    reportId: '1',
    optimisticLock: 0,
    definitionVersion: 1,
    draft: d,
  };
  const operations = [
    {
      component: 'analysis1Chart',
      at: ['sheet', 0, 0],
      set: { text: '年度对比' },
    },
    {
      dataset: 'analysis1',
      at: ['filters', 0],
      set: { literal: '2024-01-01' },
    },
  ];
  const result = planReport(
    { operations: JSON.stringify(operations) },
    catalog,
    current,
  );
  expect(result.design.components[0]?.sheet?.[0]?.[0]).toMatchObject({
    text: '年度对比',
    style: 'TITLE',
    span: 3,
  });
  expect(result.design.datasets[0]?.filters[1]).toEqual(
    d.datasets[0]?.filters[1],
  );
  expect(d.components[0]?.sheet?.[0]?.[0]?.text).not.toBe('年度对比');
  expect(
    JSON.stringify(
      reportSummary(result.design, undefined, {
        componentId: 'analysis1Chart',
      }),
    ),
  ).not.toContain('年度对比');
  for (const at of [
    ['sheet', 99, 0],
    ['sheet', '__proto__'],
    ['constructor'],
    ['sheet', 0, '0'],
    ['dataset'],
    ['sheet', 0, 0, 'text'],
  ]) {
    expect(() =>
      planReport(
        {
          operations: JSON.stringify([
            { component: 'analysis1Chart', at, set: { text: 'x' } },
          ]),
        },
        catalog,
        current,
      ),
    ).toThrow();
  }
});
it('用独立十进制核对派生值，不回传实际数值或未授权列', () => {
  const d = build('财务利润');
  const ids = Array.from({ length: 5 }, (_, i) => 'field-' + i);
  const component = { ...d.components[0]!, columns: ids, outputFieldIds: ids };
  const result = {
    rows: [['a', '1000.00', '860.00', '140.00', '14.00']],
    hasMore: false,
    outputFieldIds: ids,
  };
  const out = reconcileMetrics(d, component, result);
  expect(out).toContain('已核对 2 项');
  expect(out).not.toContain('1000');
  expect(
    reconcileMetrics(d, component, { ...result, hasMore: true }),
  ).toContain('未进行全量核对');
  expect(
    reconcileMetrics(d, component, { ...result, outputFieldIds: ids.slice(1) }),
  ).toContain('无法核对');
  result.rows[0]![4] = '30';
  expect(() => reconcileMetrics(d, component, result)).toThrow('不符');
});
