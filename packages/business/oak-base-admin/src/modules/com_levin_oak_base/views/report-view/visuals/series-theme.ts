import type { EChartsOption } from 'echarts';
import type { VisualStyle } from './options';
import { chartInk, themeColors, type SeriesKind } from './official-themes';
import { chartPalette, piePalette } from './theme';

// 旧版显式单色仍按原规则展开。新方案按官方顺序循环，单图自选色不改写报表色板。
export function seriesPalette(v: VisualStyle, pie = false) {
  if (!v.chartTheme) return (pie ? piePalette : chartPalette)(v.themeColor);
  const colors = [...themeColors(v.chartTheme)];
  if (v.color) {
    const other = colors.findIndex(
      (c) => c.toLowerCase() === v.color!.toLowerCase(),
    );
    if (other > 0) colors[other] = colors[0]!;
    colors[0] = v.color;
  }
  return colors.map((color, i) => ({
    color,
    endColor: colors[(i + 1) % colors.length]!,
  }));
}

// 仅处理本地构造的绘图参数。用户输入不展开成任意 ECharts 配置。
export function applySeriesTheme(
  option: EChartsOption,
  v: VisualStyle,
  root = 16,
): EChartsOption {
  const t = v.chartTheme;
  if (!t) return option;
  const ink = chartInk(t, v.surfaceColor);
  if (ink) {
    option.textStyle = { ...option.textStyle, color: ink };
    for (const axis of [option.xAxis, option.yAxis]) {
      for (const a of Array.isArray(axis) ? axis : [axis])
        if (a) {
          a.axisLabel = { ...a.axisLabel, color: ink };
          a.nameTextStyle = { ...a.nameTextStyle, color: ink };
        }
    }
    for (const a of Array.isArray(option.radar)
      ? option.radar
      : [option.radar]) {
      if (a) a.axisName = { ...a.axisName, color: ink };
    }
    for (const a of Array.isArray(option.visualMap)
      ? option.visualMap
      : [option.visualMap]) {
      if (a) a.textStyle = { ...a.textStyle, color: ink };
    }
  }
  for (const legend of Array.isArray(option.legend)
    ? option.legend
    : [option.legend]) {
    if (!legend) continue;
    if (ink) legend.textStyle = { ...legend.textStyle, color: ink };
    if (t.legend) {
      legend.show = t.legend !== 'none';
      legend.top = t.legend === 'top' ? 0 : 'auto';
      legend.bottom = t.legend === 'bottom' ? 0 : 'auto';
      if (t.legend === 'bottom' && option.grid && !Array.isArray(option.grid)) {
        const grid = option.grid;
        grid.bottom = Math.max(
          root * 3,
          typeof grid.bottom === 'number' ? grid.bottom : 0,
        );
      }
    }
  }
  for (const item of Array.isArray(option.series)
    ? option.series
    : [option.series]) {
    if (!item?.type) continue;
    const cfg = t.settings?.[item.type as SeriesKind];
    if ('label' in item || cfg?.labels != null) {
      // 数据点的条件高亮在系列样式之上，保留已有 formatter。
      const series = item as { label?: { show?: boolean; color?: string }; labelLayout?: {hideOverlap?:boolean} };
      if(cfg?.labels && !series.labelLayout)series.labelLayout={hideOverlap:true};
      series.label = {
        ...series.label,
        ...(ink && item.type !== 'treemap' ? { color: ink } : {}),
        ...(cfg?.labels == null ? {} : { show: cfg.labels }),
      };
    }
    if (item.type === 'gauge' && cfg?.labels != null)
      item.title = { ...item.title, show: cfg.labels };
    if (item.type === 'gauge' && ink) {
      item.detail = { ...item.detail, color: ink };
      item.title = { ...item.title, color: ink };
    }
    if (
      item.type === 'radar' &&
      t.legend === 'top' &&
      option.radar &&
      !Array.isArray(option.radar)
    )
      option.radar.center = ['50%', '56%'];
    if (cfg?.size == null) continue;
    const size = ['pie', 'sunburst', 'radar'].includes(item.type)
      ? cfg.size
      : (cfg.size * root) / 16;
    switch (item.type) {
      case 'bar':
        item.barWidth = item.barMaxWidth = v.barWidth ?? size;
        break;
      case 'line':
        item.lineStyle = { ...item.lineStyle, width: v.lineWidth ?? size };
        break;
      case 'scatter':
        if (typeof item.symbolSize !== 'function')
          item.symbolSize = v.pointSize ?? size;
        break;
      case 'radar':
        item.areaStyle = { ...item.areaStyle, opacity: size / 100 };
        break;
      case 'funnel':
        item.gap = size;
        break;
      case 'treemap':
        item.itemStyle = { ...item.itemStyle, gapWidth: size };
        break;
      case 'sunburst':
        item.radius = [size + '%', '90%'];
        break;
      case 'graph':
        item.symbolSize = v.pointSize ?? size;
        break;
      case 'boxplot':
        item.itemStyle = { ...item.itemStyle, borderWidth: size };
        break;
      case 'gauge':
        item.progress = { ...item.progress, width: size };
        item.axisLine = {
          ...item.axisLine,
          lineStyle: { ...item.axisLine?.lineStyle, width: size },
        };
        break;
      case 'sankey':
        item.nodeWidth = size;
        break;
    }
  }
  return option;
}
