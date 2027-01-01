import { applySeriesTheme, seriesPalette } from './visuals/series-theme';
import type { VisualStyle } from './visuals/options';
import type { EChartsOption } from 'echarts';
import { isExtendedPlot } from '../report-center/report-plot-modes';
import { extendedOption, referenceMark } from './report-extended-chart';
import type { ReportPieStyle } from '../../api/report-definition-management-service';
import {
  chartDensity,
  horizontalGeometry,
  pieGeometry,
  separateComboAxes,
} from './report-chart-geometry';
import type { ReportNumberFormat } from './report-number-format';
import type { MultidimensionalChartResult } from './report-multidimensional-chart';

import { categoryLabel } from './report-chart';

import { formatReportAxis, formatReportNumber } from './report-number-format';

export type ChartProps = {
  visual?: VisualStyle;
  paints?: import('../report-center/report-formats').Paint[][];
  columns: string[];
  dimensionCount: number;
  formats?: ReportNumberFormat[];
  referenceLine?: number;
  plotMode?: import('../../api/report-definition-management-service').ReportComponent['plotMode'];
  pieStyle?: ReportPieStyle;
  rows: unknown[][];
  cells?: Record<string, string>[];
  type: 'BAR' | 'LINE' | 'PIE';
};
export function safeLabel(value: unknown, limit = 128) {
  return String(value ?? '')
    .replaceAll(/[{}|\r\n]/g, ' ')
    .slice(0, limit);
}

export function chartOption(
  props: ChartProps,
  value: { categories: string[]; series: (number | null)[][] },
  multi: MultidimensionalChartResult | undefined,
  pieMetric: number,
  width: number,
  height: number,
  root: number,
  probe?: HTMLElement,
  tooltip?: (input: unknown) => string,
  saved?: { start: number; end: number },
): EChartsOption {
  const interactive = !!tooltip;
  // 单图优先，后备色按报表主题展开。静态打印和交互共用同一套颜色。
  const visual = props.visual ?? {};
  const palette = seriesPalette(visual, props.type === 'PIE');
  if (visual.color && !visual.chartTheme) {
    const custom = seriesPalette(
      { themeColor: visual.color },
      props.type === 'PIE',
    );
    if (
      palette
        .slice(1)
        .some(
          (entry) => entry.color.toLowerCase() === visual.color!.toLowerCase(),
        )
    )
      palette.splice(0, palette.length, ...custom);
    else palette[0] = custom[0]!;
  }
  if (visual.endColor) palette[0]!.endColor = visual.endColor;
  const colors = palette.map((entry) => entry.color);
  const variant = props.type === 'LINE' ? visual.lineVariant : undefined;
  const stackedLine =
    variant === 'line-stack' ||
    variant === 'area-stack' ||
    variant === 'area-stack-gradient';
  const categories = value.categories;

  const byGroup = new Map<string, number>();
  if (multi && !('error' in multi) && props.paints?.some((row) => row.length))
    props.rows.forEach((row, i) =>
      byGroup.set(
        JSON.stringify([
          categoryLabel(row[0]),
          row.slice(1, props.dimensionCount),
        ]),
        i,
      ),
    );
  const legendSize = {
    itemWidth: width < root * 23 ? root * .75 : root * 1.5,
    itemHeight: width < root * 23 ? root * .625 : root * .875,
    itemGap: width < root * 23 ? root * .4 : root * .625,
  };
  // 渲染和画布测量统一使用同一个相对字号。
  const labelRem = 0.75;
  const textStyle = { fontSize: root * labelRem };
  const tooltipStyle = { fontSize: root * 0.875 };
  function pointStyle(index: number, metric: number) {
    if (!props.paints?.length) return;
    const series =
      multi && !('error' in multi) ? multi.series[metric] : undefined;
    const r = series
      ? (byGroup.get(
          JSON.stringify([categories[index], JSON.parse(series.key)[0]]),
        ) ?? -1)
      : index;
    const column =
      props.type === 'PIE'
        ? pieMetric
        : props.dimensionCount + (series?.metricIndex ?? metric);
    const paint = props.paints?.[r]?.[column] ?? props.paints?.[r]?.[0];
    if (!paint) return;
    const color = paint.fill || paint.background || paint.color;
    return {
      itemStyle: { color },
      label: {
        ...textStyle,
        show: true,
        color: paint.color || undefined,
        fontWeight: paint.bold ? 700 : 400,
        formatter: (point: { value?: unknown; name?: string }) =>
          (paint.icon || '') +
          (props.type === 'PIE' ? safeLabel(point.name) + ' ' : '') +
          safeLabel(point.value),
      },
    };
  }

  const availableHeight = height || root * 16.25;

  const horizontal = props.plotMode === 'HORIZONTAL';
  const view = probe?.ownerDocument.defaultView;
  const context =
    view?.CanvasRenderingContext2D &&
    probe?.ownerDocument.createElement('canvas').getContext('2d');
  if (context && probe) context.font = `${labelRem}rem sans-serif`;
  const label = categories.reduce(
    (max, name) =>
      Math.max(
        max,
        context?.measureText(safeLabel(name, horizontal ? 256 : 20)).width ??
          String(name).length * textStyle.fontSize,
      ),
    0,
  );
  const pie = pieGeometry(
    width,
    availableHeight,
    root,
    label,
    categories.length,
    visual.chartTheme?.settings?.pie?.size ??
      (props.pieStyle?.type === 'PIE'
        ? 0
        : (props.pieStyle?.holePercent ??
          (props.pieStyle?.type === 'ROSE' ? 12 : 60))),
  );
  const density = chartDensity(
    width,
    availableHeight,
    root,
    categories.length,
    label,
    value.series.length,
  );
  const bars = horizontal
    ? horizontalGeometry(
        width,
        availableHeight,
        root,
        categories.length,
        label,
        value.series.length,
        interactive,
      )
    : undefined;
  const layout = bars ?? density;
  const zoomHeight = Math.min(1.35 * root, availableHeight * 0.14);
  const showZoom = interactive && (layout.zoom || !!saved);
  // 多维系列按指标序号选轴，避免分组顺序改变后错轴。
  const line = (i: number) =>
    props.type === 'LINE' ||
    ((props.plotMode === 'DUAL' || props.plotMode === 'COMBO') &&
      (multi && !('error' in multi) ? (multi.series[i]?.metricIndex ?? 0) : i) >
        0);
  const dual =
    props.plotMode === 'DUAL' ||
    (props.plotMode === 'COMBO' && separateComboAxes(value.series, line));
  const seriesName = (index: number) =>
    multi && !('error' in multi)
      ? multi.series[index]?.name
      : props.columns[index + 1];
  // 图例说明轴归属，原系列名仍用于图例开关、悬停和点击。
  const legendLabel = (name: string) => {
    const index = value.series.findIndex((_, i) => seriesName(i) === name);
    return name + (line(index) ? '（右轴）' : '（左轴）');
  };
  const categoryAxis = {
    type: 'category' as const,
    data: value.categories,
    // 按数据集顺序从上往下读取，不重排数据，保证点击、提示和条件色索引一致。
    ...(horizontal ? { inverse: true } : {}),
    boundaryGap: props.type === 'BAR',
    axisLabel: bars?.axisLabel ?? {
      ...textStyle,
      hideOverlap: true,
      rotate: density.rotate,
      interval: density.interval,
      width: density.textWidth,
      overflow: 'truncate' as const,
    },
  };
  const numericAxis = {
    type: 'value' as const,
    splitNumber: horizontal
      ? Math.max(
          2,
          Math.min(
            5,
            Math.floor((width - (bars?.axisLabel.width ?? 0)) / (root * 5)),
          ),
        )
      : height < root * 12
        ? 3
        : 5,
    ...(props.plotMode === 'PERCENT' ? { min: 0, max: 100 } : {}),
    axisLabel: {
      ...textStyle,
      hideOverlap: true,
      formatter: props.plotMode === 'PERCENT' ? ' {value}%' : formatReportAxis,
    },
  };
  const option: EChartsOption = isExtendedPlot(props.plotMode)
    ? {
        color: colors,
        tooltip: {
          trigger: 'item' as const,
          renderMode: 'richText' as const,
          textStyle: tooltipStyle,
          formatter: (event: unknown) => {
            const item = event as {
              data?: {
                categoryIndex?: number;
                metricIndex?: number;
                rowIndex?: number;
              };
              dataIndex: number;
            };
            const n =
              item.data?.categoryIndex ?? item.data?.rowIndex ?? item.dataIndex;
            if (props.plotMode === 'HEATMAP')
              return tooltip!({
                axisValueLabel: categories[n],
                seriesName:
                  multi && !('error' in multi)
                    ? multi.series[item.data?.metricIndex ?? 0]?.name
                    : props.columns[1],
                dataIndex: n,
                seriesIndex: item.data?.metricIndex ?? 0,
              });
            const row = props.rows[n] ?? [];
            return [
              safeLabel(categories[n]),
              ...row
                .slice(1)
                .map(
                  (v, i) =>
                    safeLabel(props.columns[i + 1]) +
                    ': ' +
                    safeLabel(
                      formatReportNumber(v, props.formats?.[i + 1]).text,
                    ),
                ),
            ].join('\n');
          },
        },
        ...extendedOption(
          props.plotMode,
          value,
          multi && !('error' in multi)
            ? multi.series.map((s) => s.name)
            : props.columns.slice(1),
          props.referenceLine,
          root,
          palette,
          visual.endColor,
          {
            width,
            height: availableHeight,
            pointSize:
              visual.pointSize ?? visual.chartTheme?.settings?.scatter?.size,
            interactive,
            formats: props.formats?.slice(props.dimensionCount),
          },
        ),
      }
    : props.type === 'PIE'
      ? {
          color: colors,
          tooltip: {
            trigger: 'item' as const,
            renderMode: 'richText' as const,
            textStyle: tooltipStyle,
            formatter: tooltip,
          },
          legend: {
            ...legendSize,
            textStyle,
            type: interactive ? ('scroll' as const) : ('plain' as const),
            bottom: 0,
            left: 'center',
            width: '94%',
          },
          series: [
            {
              type: 'pie' as const,
              ...(props.pieStyle?.type === 'ROSE'
                ? { roseType: 'radius' as const }
                : {}),
              stillShowZeroSum: false,
              radius: [pie.inner, pie.outer],
              center: [
                '50%',
                visual.chartTheme?.legend === 'top'
                  ? availableHeight - pie.center
                  : pie.center,
              ],
              avoidLabelOverlap: true,
              itemStyle: {
                borderRadius: visual.radius ?? root * 0.35,
                borderWidth: visual.radius === 0 ? 0 : 2,
              },
              // 标签只使用清理后的纯文本，长名称和拥挤标签保持可读。
              label: {
                ...textStyle,
                show: true,
                position: 'outside' as const,
                width: pie.labelWidth,
                overflow: 'truncate' as const,
                formatter: (item: { name?: unknown; dataIndex: number }) => {
                  const percent =
                    props.cells?.[item.dataIndex]?.['percent' + pieMetric];
                  const label = safeLabel(item.name, 20);
                  return percent &&
                    /^\d+(?:\.\d+)?$/.test(percent) &&
                    Number(percent) <= 100
                    ? label + '\n' + percent + '%'
                    : label;
                },
              },
              labelLine: { length: root / 2, length2: root / 2 },
              labelLayout: { hideOverlap: true },
              data: value.categories.map((name, index) => ({
                name,
                ...pointStyle(index, 0),
                value: value.series[0]?.[index] ?? undefined,
              })),
            },
          ],
        }
      : {
          color: colors,
          tooltip: {
            trigger: 'axis' as const,
            renderMode: 'richText' as const,
            textStyle: tooltipStyle,
            formatter: tooltip,
          },
          legend: {
            ...legendSize,
            textStyle,
            top: 0,
            left: 0,
            ...(dual ? { formatter: legendLabel } : {}),
            type: interactive ? ('scroll' as const) : ('plain' as const),
          },
          dataZoom: !interactive
            ? []
            : [
                {
                  type: 'inside' as const,
                  ...(horizontal ? { yAxisIndex: 0 } : {}),
                  disabled: !showZoom,
                  zoomOnMouseWheel: 'ctrl' as const,
                  moveOnMouseMove: true,
                  ...(saved
                    ? { start: saved.start, end: saved.end }
                    : {
                        startValue: 0,
                        endValue: Math.max(0, layout.visible - 1),
                      }),
                },
                {
                  type: 'slider' as const,
                  ...(horizontal
                    ? {
                        yAxisIndex: 0,
                        orient: 'vertical' as const,
                        right: 0,
                        width: zoomHeight,
                      }
                    : { bottom: 0, height: zoomHeight }),
                  show: showZoom,
                  showDetail: false,
                  brushSelect: false,
                },
              ],
          grid: {
            left: '3%',
            right: horizontal && showZoom ? zoomHeight + root * 0.6 : '3%',
            top: bars?.top ?? Math.max(2 * root, height * 0.16),
            bottom: !horizontal && showZoom ? zoomHeight + root * 0.5 : '6%',
            containLabel: true,
          },
          xAxis: horizontal ? numericAxis : categoryAxis,
          yAxis: horizontal
            ? categoryAxis
            : dual
              ? [
                  numericAxis,
                  {
                    ...numericAxis,
                    position: 'right' as const,
                    splitLine: { show: false },
                  },
                ]
              : numericAxis,
          series: value.series.map((values, index) => ({
            name: seriesName(index),
            type: line(index) ? ('line' as const) : ('bar' as const),
            ...(index === 0
              ? referenceMark(props.referenceLine, horizontal)
              : {}),
            ...(dual ? { yAxisIndex: line(index) ? 1 : 0 } : {}),
            ...(props.plotMode === 'AREA'
              ? { areaStyle: { opacity: 0.25 } }
              : {}),
            ...(stackedLine ||
            props.plotMode === 'STACK' ||
            props.plotMode === 'PERCENT'
              ? { stack: 'total' }
              : {}),
            ...(line(index)
              ? {
                  smooth: variant
                    ? variant === 'line-smooth' ||
                      variant === 'area-stack-gradient'
                    : true,
                  symbolSize: density.symbol,
                }
              : { barMaxWidth: layout.barWidth }),
            data: values.map((v, i) => {
              const paint = pointStyle(i, index);
              return paint && v != null ? { value: v, ...paint } : v;
            }),
          })),
        };

  // 打印与交互共用图形样式，条件格式仍能逐点覆盖系列颜色。
  const series = Array.isArray(option.series) ? option.series : [option.series];
  for (const [index, item] of series.entries()) {
    if (!item) continue;
    if (item.type === 'line' && variant === 'area-stack-gradient') {
      const entry = palette[index % palette.length]!;
      item.areaStyle = {
        opacity: 0.8,
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: entry.color },
            { offset: 1, color: entry.endColor },
          ],
        },
      };
    }
    if (item.type === 'pie') item.animationType = 'expansion';
    if (item.type === 'bar') {
      if (visual.barWidth) item.barWidth = item.barMaxWidth = visual.barWidth;
      if (visual.barGap != null) {
        item.barGap = visual.barGap + '%';
        // 组内间距相对柱宽，组间间距相对整个分类；即使设为 200% 也要留出柱宽。
        item.barCategoryGap =
          (100 * visual.barGap) / (100 + visual.barGap) + '%';
      }
      // 圆角只放在柱形外端，堆叠系列保持连续的分段边界。
      if (visual.radius != null || !item.stack)
        item.itemStyle = {
          ...item.itemStyle,
          borderRadius:
            visual.radius ??
            (horizontal
              ? [0, root * 0.3, root * 0.3, 0]
              : [root * 0.3, root * 0.3, 0, 0]),
        };
    }
    if (item.type !== 'bar' && item.type !== 'line' && item.type !== 'scatter')
      continue;
    if (visual.color || visual.gradient) {
      const { color: start, endColor } = palette[index % palette.length]!;
      const color = visual.gradient
        ? {
            type: 'linear' as const,
            x: 0,
            y: 0,
            x2: horizontal ? 1 : 0,
            y2: horizontal ? 0 : 1,
            colorStops: [
              { offset: 0, color: start },
              { offset: 1, color: visual.endColor || endColor },
            ],
          }
        : start;
      item.itemStyle = { ...item.itemStyle, color };
      if (item.type === 'line') item.lineStyle = { ...item.lineStyle, color };
    }
  }
  if (!interactive) option.animation = false;
  return applySeriesTheme(option, visual, root);
}
