import { expect, it, vi } from 'vitest';
import { checkAccessRows, checkSavedReport } from '../report-check';
import { addDataset, addComponent, newReportDesign } from '../report-design';
vi.mock('@levin/admin-framework', () => ({
  matchesPinyinFuzzySearch: () => false,
}));
const result = [
  ['2026-12-23', 'a', 2, 40, 50],
  ['2026-12-24', 'a', 1, null, 100],
  ['2026-12-23', 'b', 1, 11, 100],
];
it('对照数据库返回的日、IP 统计，缺行重复行及空金额均不可混淆', () => {
  expect(checkAccessRows([...result].reverse(), result)).toContain('3 组');
  for (const wrong of [
    [],
    result.slice(1),
    [...result, result[0]!],
    result.map((r) => [...r.slice(0, 4), 0]),
    result.map((r) => [...r.slice(0, 3), null, 100]),
  ])
    expect(() => checkAccessRows(result, wrong)).toThrow();
});
it('核对只请求数据库统计，无明细对照或分页补查', async () => {
  const draft = newReportDesign('访问统计');
  const ds = addDataset(draft, 'accessLogs');
  ds.fields = [
    'createTime',
    'remoteAddr',
    'id',
    'executeTime',
    'responseStatus',
  ].map((name, i) => ({
    source: ds.root,
    name,
    aggregation: i < 2 ? 'NONE' : i === 2 ? 'COUNT' : 'AVG',
  }));
  ds.fields[0]!.grain = 'DAY';
  ds.filters = [
    {
      name: 'createTime',
      source: ds.root,
      operator: 'GE',
      parameter: 'start',
      boundary: 'START',
    },
    {
      name: 'createTime',
      source: ds.root,
      operator: 'LE',
      parameter: 'end',
      boundary: 'END',
    },
  ];
  draft.parameters = [
    {
      type: 'DATETIME_RANGE',
      key: 'range',
      required: true,
      requiredForAll: false,
    },
  ];
  addComponent(draft, ds.id).bindings = { start: 'range', end: 'range' };
  const preview = {
    workingQuery: vi.fn(async (_input: any) => ({
      rows: result,
      hasMore: false,
    })),
    query: vi.fn(async () => ({ rows: result, hasMore: false })),
  };
  const info = {
    reportId: 'report',
    draft,
    optimisticLock: 1,
    definitionVersion: 2,
  };
  const verify = () =>
    checkSavedReport(
      info as any,
      { reportId: 'report', expectedLock: 1, expectedDefinitionVersion: 2 },
      preview as any,
      () => {},
    );
  await expect(verify()).resolves.toContain('3 组');
  const fields =
    preview.workingQuery.mock.calls[0]![0].design.datasets[0].fields;
  expect(fields.map((f: any) => f.aggregation)).toEqual([
    'NONE',
    'NONE',
    'COUNT',
    'AVG',
    'AVG',
  ]);
  expect(fields[4].branches[0].match).toBe('ANY');
  preview.workingQuery.mockResolvedValueOnce({ rows: result, hasMore: true });
  await expect(verify()).rejects.toThrow();
  expect(preview.workingQuery).toHaveBeenCalledTimes(2);
});
