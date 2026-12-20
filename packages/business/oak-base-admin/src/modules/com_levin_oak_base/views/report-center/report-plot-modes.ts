export const extendedPlots = {
  SCATTER: ['散点图', '一个分类和两个数值指标，依次表示横、纵坐标'],
  BUBBLE: ['气泡图', '一个分类和三个指标，依次表示横、纵坐标及非负气泡面积'],
  RADAR: ['雷达图', '一个分类及至少三个非负指标，每个分类绘制一组轮廓'],
  FUNNEL: ['漏斗图', '一个分类和一个非负指标，按数据行顺序展示阶段'],
  GAUGE: ['仪表盘', '单行单指标，数值范围 0 至 100'],
  HEATMAP: ['热力图', '一个或两个分类及一个指标，首维为横轴'],
  WATERFALL: ['瀑布图', '一个分类和一个有正负的增量指标，按数据行顺序累计'],
  TREEMAP: ['矩形树图', '一个分类和一个非负面积指标'],
  MAP: [
    '地理点位图',
    '一个分类及经度、纬度两个指标。使用离线陆地示意轮廓，不表示行政区划',
  ],
} as const;
export type ExtendedPlot = keyof typeof extendedPlots;
export const isExtendedPlot = (mode?: string): mode is ExtendedPlot =>
  !!mode && Object.hasOwn(extendedPlots, mode);
export const barPlotModes = [
  'STACK',
  'PERCENT',
  'HORIZONTAL',
  'DUAL',
  'COMBO',
  ...Object.keys(extendedPlots),
] as const;
export const allowsReference = (mode?: string) =>
  mode === 'WATERFALL' || !isExtendedPlot(mode);
