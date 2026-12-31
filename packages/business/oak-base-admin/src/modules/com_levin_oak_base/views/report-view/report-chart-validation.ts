import {
  extendedPlots,
  type ExtendedPlot,
} from '../report-center/report-plot-modes';
type Values = { categories: string[]; series: (number | null)[][] };
export function extendedError(
  mode: ExtendedPlot,
  data: Values,
  dimensions: number,
) {
  const count = data.series.length;
  if (mode === 'HEATMAP')
    return dimensions > 2 ? '热力图最多支持两个维度' : undefined;
  if (dimensions !== 1) return '该系列需要一个分类维度';
  const valid =
    mode === 'RADAR'
      ? count >= 3
      : count ===
        (mode === 'BUBBLE' ? 3 : mode === 'SCATTER' || mode === 'MAP' ? 2 : 1);
  if (!valid) return extendedPlots[mode][1];
  if (
    mode === 'MAP' &&
    data.series.some((values, i) =>
      values.some((v) => Math.abs(v!) > (i ? 90 : 180)),
    )
  )
    return '经度须在 ±180 内，纬度须在 ±90 内';
  if (
    mode === 'GAUGE' &&
    (data.categories.length !== 1 ||
      data.series[0]![0]! < 0 ||
      data.series[0]![0]! > 100)
  )
    return extendedPlots.GAUGE[1];
  if (
    ['FUNNEL', 'TREEMAP', 'RADAR'].includes(mode) &&
    data.series.some((values) => values.some((v) => v! < 0))
  )
    return '该系列仅支持非负指标';
  if (mode === 'BUBBLE' && data.series[2]!.some((v) => v! < 0))
    return '气泡面积不能为负';
  if (
    mode === 'WATERFALL' &&
    !Number.isFinite(data.series[0]!.reduce<number>((s, v) => s + v!, 0))
  )
    return '累计值超出图表范围';
}
