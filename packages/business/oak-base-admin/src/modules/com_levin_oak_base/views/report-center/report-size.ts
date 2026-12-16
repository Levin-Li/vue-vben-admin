import type { ReportComponent } from '../../api/report-definition-management-service';

import {
  toDesignRem,
  toFixedPx,
} from '@levin/admin-framework/framework-commons/shared/design-scale';

// 与 .report-grid 的 2.5rem 行高、0.75rem 间距对应。末行不追加间距。
const row = 40;
const gap = 12;
const minPlot = 120;
const maxPlot = 360;
const reserve = 100;

function rowsHeight(rows: number, minimum: number) {
  return toDesignRem(Math.max(minimum, rows * (row + gap) - gap));
}

export function gridHeight(rows: number, type: ReportComponent['type']) {
  const isPlot = ['BAR', 'LINE', 'PIE'].includes(type);
  return rowsHeight(rows, isPlot ? minPlot + reserve : row);
}

export function chartHeight(
  layout: 'CANVAS' | 'GRID',
  height: number,
  fixed: boolean,
) {
  if (layout === 'GRID' && !fixed) return '16.25rem';
  // 自由画布保存的是坐标，不得把画布高度当作网格行数或设计尺寸。
  const total =
    layout === 'GRID'
      ? rowsHeight(height, minPlot + reserve)
      : toFixedPx(height);
  const reserved = `max(${toDesignRem(reserve)}, var(--report-chart-reserve, 0rem))`;
  return `clamp(${toDesignRem(minPlot)}, calc(${total} - ${reserved}), ${toDesignRem(maxPlot)})`;
}
