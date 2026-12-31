import type { ExtendedPlot } from '../../report-center/report-plot-modes';
export const samples: Record<ExtendedPlot, number[][]> = {
  SCATTER: [
    [10, 20],
    [20, 10],
  ],
  BUBBLE: [
    [10, 20],
    [20, 10],
    [5, 9],
  ],
  MAP: [
    [115, 110],
    [20, 24],
  ],
  HEATMAP: [
    [5, 0],
    [3, 2],
  ],
  RADAR: [
    [1, 2],
    [3, 4],
    [4, 3],
  ],
  GAUGE: [[70]],
  FUNNEL: [[5, 3]],
  TREEMAP: [[3, 5]],
  WATERFALL: [[5, -8]],
};
