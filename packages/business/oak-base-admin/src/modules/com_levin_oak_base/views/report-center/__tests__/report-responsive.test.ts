import { expect, it } from 'vitest';
import {
  cellStyle,
  flowStyle,
  validSizing,
  type Group,
} from '../report-responsive';
import { cardSize } from '../report-size';
import {
  chartDensity,
  pieGeometry,
} from '../../report-view/report-chart-geometry';

const row: Group = {
  id: 'row',
  type: 'HORIZONTAL',
  layoutMode: 'AUTO',
  children: [
    { type: 'CHART', componentId: 'a' },
    { type: 'CHART', componentId: 'b' },
  ],
};
it('旧权重和按内容宽度自动分列可并存，百分比先扣间距', () => {
  expect(flowStyle({ ...row, layoutMode: undefined }).display).toBeUndefined();
  expect(flowStyle(row).gridTemplateColumns).toContain('24rem');
  expect(
    cellStyle(
      { ...row.children[0]!, widthMode: 'PERCENT', widthPercent: 30 },
      row,
    ).width,
  ).toContain('0.75rem');
  expect(validSizing({ ...row, widthMode: 'PERCENT', widthPercent: 101 })).toBe(
    false,
  );
  expect(validSizing({ ...row, maxColumns: 13 })).toBe(false);
  expect(validSizing({ ...row, minWidthRem: 20, maxWidthRem: 10 })).toBe(false);
  expect(
    cardSize({ heightMode: 'PERCENT', heightPercent: 65 }, false).height,
  ).toBeUndefined();
  expect(
    cardSize({ heightMode: 'PERCENT', heightPercent: 65 }, true).height,
  ).toBe('65%');
});
it('图形半径考虑图例、标签和空心比例，密集横轴可缩放', () => {
  const large = pieGeometry(900, 500, 16, 30, 4, 60);
  expect(large.outer).toBeGreaterThanOrEqual(175);
  expect(large.outer).toBeLessThanOrEqual(200);
  expect(large.inner).toBeCloseTo(large.outer * 0.6);
  expect(pieGeometry(320, 500, 16, 130, 25, 0).inner).toBe(0);
  expect(chartDensity(340, 250, 16, 100, 48, 2).zoom).toBe(true);
  expect(chartDensity(900, 420, 16, 6, 28, 1).rotate).toBe(0);
});
