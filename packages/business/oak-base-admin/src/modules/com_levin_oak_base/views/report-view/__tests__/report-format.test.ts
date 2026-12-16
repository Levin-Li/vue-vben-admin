import { expect, it } from 'vitest';
import { evaluateFormats, newRule } from '../../report-center/report-formats';
it('按原值比较大数，字段缺失使整个规则失效，首条命中优先', () => {
  const r = newRule('x', 'NUMBER');
  r.match = 'ANY';
  r.tests = [
    { op: 'GT', other: 'y', values: [] },
    { op: 'NE', values: ['0'] },
  ];
  const row = ['9999999999999999.001', '9999999999999999.002'];
  expect(evaluateFormats([r], ['x'], row)[0]).toBeUndefined();
  r.match = 'ALL';
  expect(evaluateFormats([r], ['x', 'y'], row)[0]).toBeUndefined();
  const next = { ...r, color: '#00aacc' };
  expect(evaluateFormats([next, r], ['x', 'y'], row.reverse())[0]?.color).toBe(
    '#00aacc',
  );
});
it('交叉表总计与明细分开，区间包含边界，整行高亮', () => {
  const r = newRule('x', 'NUMBER');
  r.scopes = ['TOTAL'];
  r.row = true;
  r.effect = 'BAR';
  r.tests = [{ op: 'BETWEEN', values: ['5', '50'] }];
  expect(evaluateFormats([r], ['x', 'y'], ['50', 'a'])[0]).toBeUndefined();
  const styles = evaluateFormats([r], ['x', 'y'], ['50', 'a'], 'TOTAL');
  expect(styles[0]?.bar).toBe(50);
  expect(styles[1]?.background).toBe(r.background);
});

it('区分空字符串和空值，匹配文本、布尔、枚举及日期', () => {
  const r = newRule('x', 'TEXT');
  const matches = (value: unknown, op: string, ...values: string[]) => {
    r.tests = [{ op, values }];
    return !!evaluateFormats(
      [r],
      ['x'],
      [value],
      'DETAIL',
      new Date(2026, 11, 16, 10),
    )[0];
  };
  expect(matches('', 'NULL')).toBe(false);
  expect(matches(null, 'NULL')).toBe(true);
  expect(matches('华南', 'PREFIX', '华')).toBe(true);
  expect(matches('a_b%', 'CONTAINS', '_%')).toBe(false);
  expect(matches('XYZ', 'SUFFIX', 'YZ')).toBe(true);
  r.type = 'ENUM';
  expect(matches('停用', 'NOT_IN', '正常')).toBe(true);
  r.type = 'BOOLEAN';
  expect(matches(false, 'IN', 'false')).toBe(true);
  r.type = 'DATE';
  expect(matches('2026-12-16', 'EXPIRED')).toBe(false);
  expect(matches('2026-12-15', 'PAST', '1')).toBe(true);
  expect(matches('2026-12-23', 'NEXT', '7')).toBe(true);
  r.type = 'DATETIME';
  expect(matches('2026-12-16T09:30:00', 'EXPIRED')).toBe(true);
});
it('同列多个条件任一命中、渐变区间与图标', () => {
  const r = newRule('x', 'NUMBER');
  r.effect = 'GRADIENT';
  r.from = '#000000';
  r.to = '#ffffff';
  r.icon = '▲';
  r.match = 'ANY';
  r.tests = [
    { op: 'LE', values: ['10'] },
    { op: 'GE', values: ['50'] },
  ];
  expect(evaluateFormats([r], ['x'], ['40'])[0]).toBeUndefined();
  expect(evaluateFormats([r], ['x'], ['50'])[0]).toMatchObject({
    background: '#808080',
    icon: '▲',
  });
});
