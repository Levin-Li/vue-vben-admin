import { expect, it } from 'vitest';
import { runSteps, type BusinessStep } from '../report-business';
import { combineRows } from '../report-combinations';
const step = (op: BusinessStep['op'], n = 7, a = 0, b = 1) => ({
  op,
  n,
  a,
  b,
  name: '业务分析',
});
const result = (rows: unknown[][]) => ({ rows, hasMore: false });
it('按客户排除和保留，不重复计算来源', () => {
  const left = result([[1], [2]]),
    right = result([[2], [2]]);
  const config = { source: 'B', keys: [{ left: 0, right: 0 }], columns: [] };
  expect(
    combineRows(left, right, { ...config, mode: 'EXCLUDE' }, 1, 1),
  ).toEqual([[1]]);
  expect(
    combineRows(left, right, { ...config, mode: 'INTERSECT' }, 1, 1),
  ).toEqual([[2]]);
  expect(() =>
    combineRows(
      { ...left, hasMore: true },
      right,
      { ...config, mode: 'EXCLUDE' },
      1,
      1,
    ),
  ).toThrow();
});
it('复购按首次时间排序，注册转化含第七天', () => {
  const rows = [
    ['甲', '2024-03-07'],
    ['甲', '2024-02-29'],
    ['乙', '2024-01-01'],
  ];
  expect(runSteps(rows, [step('REPEAT', 30)])).toEqual([rows[0]]);
  expect(
    runSteps(
      [
        ['2024-02-29', '2024-03-07'],
        ['2024-03-01', null],
      ],
      [step('CONVERSION')],
    ),
  ).toEqual([[null, '50.00']]);
});
it('日均比较、净额、分层再统计不改原表', () => {
  const rows = [
    ['31', '300'],
    ['30', '300'],
  ];
  expect(runSteps(rows, [step('AVERAGE', 30, 1), step('MULTIPLE', 3)])).toEqual(
    [['31', '10.00']],
  );
  expect(runSteps([['0.30', '0.10']], [step('DIFF')])).toEqual([
    ['0.2', '0.10'],
  ]);
  expect(runSteps(rows, [step('BAND', 31), step('COUNT')])).toEqual([
    ['至少31', 1],
    ['低于31', 1],
  ]);
  expect(rows[0]?.[0]).toBe('31');
});
it('多人多笔按人计算，重复时间不虚增复购', () => {
  const rows = [
    ['甲', '2024-01-01'],
    ['甲', '2024-01-02'],
    ['甲', '2024-01-03'],
    ['乙', '2024-01-01'],
    ['乙', '2024-01-01'],
  ];
  expect(runSteps(rows, [step('REPURCHASE', 30)])).toEqual([['50.00', null]]);
  expect(runSteps(rows, [step('LAST')])[0]).toEqual(rows[2]);
  expect(runSteps(rows, [step('FIRST')])[0]).toEqual(rows[0]);
});
it('净额、占比和人数在零分母和无输入时保持口径', () => {
  expect(runSteps([['1', '0']], [step('RATE')])).toEqual([[null, '0']]);
  expect(
    runSteps(
      [
        ['地区', '甲'],
        ['地区', '甲'],
      ],
      [step('PEOPLE')],
    ),
  ).toEqual([['地区', 1]]);
  expect(runSteps([], [step('TOTAL')], 2)).toEqual([[0, null]]);
  expect(() => runSteps([['***', '0']], [step('DIFF')])).toThrow('第 1 步');
  expect(() => runSteps([[1, 2]], Array(17).fill(step('TOTAL')))).toThrow('16');
});
