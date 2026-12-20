import { expect, it } from 'vitest';
import { planReport } from '../agent-report-design';
import { reportTemplateDirectory } from '../agent-report-templates';

const source = {
  id: 'orders',
  title: '订单',
  fields: [
    { id: 'id', title: '订单编号', type: 'INTEGER' as const },
    { id: 'created', title: '日期', type: 'DATE' as const },
    { id: 'amount', title: '订单金额', type: 'DECIMAL' as const },
    { id: 'state', title: '状态', type: 'ENUM' as const },
  ],
};
const catalog = { sources: [source], relations: [] };
it('授权指标与维度生成的每个模板均可通过设计器校验', () => {
  const rows = reportTemplateDirectory(catalog, { pageSize: 80 });
  expect(rows.length).toBeGreaterThan(10);
  expect(rows.some((r) => r.fields.includes('id:SUM'))).toBe(false);
  for (const row of rows)
    expect(
      planReport({ ...row, name: row.title }, catalog).component?.type,
    ).toBe(row.chart);
  expect(reportTemplateDirectory(catalog, { page: 2, pageSize: 2 })).toEqual(
    rows.slice(2, 4),
  );
  expect(
    reportTemplateDirectory(catalog, { keyword: '金额 趋势' }).length,
  ).toBeGreaterThan(0);
});
it('样表同义词按标题唯一匹配，拒绝歧义或越权', () => {
  const sample = { keyword: '时间，金额' };
  const row = reportTemplateDirectory(catalog, sample)[0]!;
  expect(row.fields).toBe('created:NONE,amount:NONE');
  expect(planReport({ ...row, name: row.title }, catalog).component?.type).toBe(
    'TABLE',
  );
  const duplicate = {
    ...source,
    fields: [
      ...source.fields,
      { id: 'cost', title: '总金额', type: 'DECIMAL' as const },
    ],
  };
  expect(
    reportTemplateDirectory({ sources: [duplicate], relations: [] }, sample),
  ).toEqual([]);
  expect(
    reportTemplateDirectory({ sources: [], relations: [] }, sample),
  ).toEqual([]);
  expect(() =>
    reportTemplateDirectory(catalog, { source: 'unknown' }),
  ).toThrow();
  expect(() =>
    reportTemplateDirectory(catalog, { keyword: '时间,金额\n敏感行' }),
  ).toThrow();
});
