import { expect, it } from 'vitest';
import { checkAccessRows } from '../report-check';
const rows = [
  ['2026-12-23T00:01:02', 'a', 50, true, 500],
  ['2026-12-23T00:03:02', 'a', 30, false, 200],
  ['2026-12-23T00:01:02', 'b', 11, false, 400],
  ['2026-12-24T00:01:02', 'a', null, true, 200],
];
const result = [
  ['2026-12-23', 'a', 2, 40, 50],
  ['2026-12-24', 'a', 1, null, 100],
  ['2026-12-23', 'b', 1, 11, 100],
];
it('逐日逐 IP 对照明细，重复错误只算一次，空耗时不参与平均', () => {
  expect(checkAccessRows(rows, result)).toContain('错误 3 次');
  for (const wrong of [
    [],
    result.slice(1),
    [...result, result[0]!],
    result.map((r) => [...r.slice(0, 4), 0]),
    result.map((r) => [...r.slice(0, 3), null, 100]),
  ])
    expect(() => checkAccessRows(rows, wrong)).toThrow();
});
