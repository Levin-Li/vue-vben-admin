import { expect, it } from 'vitest';

import { chartHeight, gridHeight } from '../report-size';

it('表格按原行数布局，图表至少容纳标题和最小绘图区', () => {
  expect(gridHeight(4, 'TABLE')).toBe('12.25rem');
  expect(gridHeight(4, 'LINE')).toBe('13.75rem');
  expect(gridHeight(8, 'BAR')).toBe('25.25rem');
});
it('绘图区对自动、固定网格和画布分别处理', () => {
  expect(chartHeight('GRID', 4, false)).toBe('16.25rem');
  expect(chartHeight('GRID', 8, true)).toContain('25.25rem');
  expect(chartHeight('CANVAS', 320, false)).toContain('320px');
  expect(chartHeight('GRID', 12, true)).toMatch(/^clamp\(7.5rem,.*22.5rem\)$/);
});
