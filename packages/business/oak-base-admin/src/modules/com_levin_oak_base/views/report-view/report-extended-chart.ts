import { provinceData } from './visuals/china-geo';
import {
  formatReportAxis,
  type ReportNumberFormat,
} from './report-number-format';
import { chartPalette, mixChartColor } from './visuals/theme';
import type { EChartsOption } from 'echarts';
import type { ExtendedPlot } from '../report-center/report-plot-modes';
import {
  ScatterChart,
  FunnelChart,
  GaugeChart,
  HeatmapChart,
  TreemapChart,
  CustomChart,
  RadarChart,
} from 'echarts/charts';
import {
  LegendComponent,
  GeoComponent,
  MarkLineComponent,
  VisualMapComponent,
  RadarComponent,
} from 'echarts/components';
import { color as chartColor, use, registerMap } from 'echarts/core';
export { extendedError } from './report-chart-validation';

use([
  ScatterChart,
  FunnelChart,
  GaugeChart,
  HeatmapChart,
  TreemapChart,
  CustomChart,
  RadarChart,
  LegendComponent,
  GeoComponent,
  MarkLineComponent,
  VisualMapComponent,
  RadarComponent,
]);

// 自绘的离线陆地轮廓仅供相对位置参考，不包含国界或行政区划。
const coasts = [
  [
    [-168, 66],
    [-153, 71],
    [-125, 70],
    [-102, 73],
    [-80, 72],
    [-56, 52],
    [-74, 41],
    [-80, 26],
    [-87, 30],
    [-97, 27],
    [-90, 16],
    [-78, 9],
    [-83, 8],
    [-105, 20],
    [-124, 41],
    [-127, 54],
    [-150, 60],
    [-164, 54],
    [-168, 66],
  ],
  [
    [-82, 9],
    [-72, 12],
    [-57, 6],
    [-49, -1],
    [-35, -6],
    [-42, -23],
    [-54, -34],
    [-68, -55],
    [-75, -49],
    [-70, -19],
    [-81, -5],
    [-82, 9],
  ],
  [
    [-17, 15],
    [-10, 30],
    [9, 37],
    [32, 31],
    [43, 12],
    [51, 12],
    [42, -2],
    [40, -17],
    [30, -34],
    [18, -35],
    [12, -15],
    [8, 4],
    [-9, 5],
    [-17, 15],
  ],
  [
    [-10, 36],
    [-6, 44],
    [4, 51],
    [24, 55],
    [5, 59],
    [19, 70],
    [40, 68],
    [65, 72],
    [100, 77],
    [130, 71],
    [169, 68],
    [179, 65],
    [163, 56],
    [160, 50],
    [142, 54],
    [131, 41],
    [121, 31],
    [108, 19],
    [104, 4],
    [96, 16],
    [88, 22],
    [77, 8],
    [66, 24],
    [56, 27],
    [50, 16],
    [42, 13],
    [35, 31],
    [25, 40],
    [13, 38],
    [8, 44],
    [-10, 36],
  ],
  [
    [113, -22],
    [122, -15],
    [134, -12],
    [140, -17],
    [143, -10],
    [154, -26],
    [148, -38],
    [133, -32],
    [115, -35],
    [113, -22],
  ],
  [
    [-54, 59],
    [-72, 78],
    [-25, 83],
    [-19, 72],
    [-43, 60],
    [-54, 59],
  ],
  [
    [47, -13],
    [50, -17],
    [45, -26],
    [43, -22],
    [47, -13],
  ],
  [
    [131, 32],
    [142, 45],
    [145, 44],
    [139, 35],
    [131, 32],
  ],
  [
    [97, 5],
    [118, -4],
    [138, -4],
    [142, -10],
    [113, -8],
    [97, 5],
  ],
];
let mapReady = false;
function registerCoasts() {
  if (mapReady) return;
  registerMap('oak-offline-land', {
    type: 'FeatureCollection',
    features: coasts.map((ring, i) => ({
      type: 'Feature' as const,
      properties: { name: 'land_' + i },
      geometry: { type: 'Polygon' as const, coordinates: [ring] },
    })),
  });
  registerMap('oak-offline-regions', provinceData);
  mapReady = true;
}

type Values = { categories: string[]; series: (number | null)[][] };
export function referenceMark(value?: number, horizontal = false) {
  return value == null
    ? {}
    : {
        markLine: {
          silent: true,
          symbol: 'none',
          label: { position: 'insideEndTop' as const },
          lineStyle: { color: '#d97706', type: 'dashed' as const },
          data: [horizontal ? { xAxis: value } : { yAxis: value }],
        },
      };
}
// 世界示意轮廓在局部放大后缺少参照。仅当所有点都落在离线省界内时使用详细底图。
function insideProvince([lng, lat]: number[]) {
  if (lng == null || lat == null) return false;
  const inRing = (ring: number[][]) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x, y] = ring[i]!,
        [x0, y0] = ring[j]!;
      if (
        y! > lat !== y0! > lat &&
        lng < ((x0! - x!) * (lat - y!)) / (y0! - y!) + x!
      )
        inside = !inside;
    }
    return inside;
  };
  return provinceData.features.some(
    ({ geometry }: { geometry: { type: string; coordinates: unknown } }) => {
      const polygons =
        geometry.type === 'Polygon'
          ? [geometry.coordinates]
          : geometry.coordinates;
      return (polygons as number[][][][]).some(
        ([ring, ...holes]) => !!ring && inRing(ring) && !holes.some(inRing),
      );
    },
  );
}

type ChartSpace = {
  width?: number;
  height?: number;
  pointSize?: number;
  interactive?: boolean;
  formats?: ReportNumberFormat[];
};

// 等比例扩展原始数据范围，不移动点。只有一个位置时仍保留周边地理参照。
function mapExtent(values: (number | null)[], limit: number) {
  const valid = values.filter(
    (v): v is number => v != null && Number.isFinite(v),
  );
  if (!valid.length) return [-limit, limit];
  const low = Math.min(...valid),
    high = Math.max(...valid);
  const pad = high === low ? 4 : (high - low) * 0.19;
  return [Math.max(-limit, low - pad), Math.min(limit, high + pad)];
}

export function extendedOption(
  mode: ExtendedPlot,
  { categories, series }: Values,
  metrics: string[],
  reference?: number,
  root = 16,
  palette = chartPalette(),
  endColor?: string,
  {
    width = 600,
    height = 300,
    pointSize,
    interactive = true,
    formats,
  }: ChartSpace = {},
): EChartsOption {
  // 仅用主题色渲染数据，底图和低值区留浅色衬底。
  const primary = palette[0]!.color;
  const pale = (weight: number) => mixChartColor(primary, '#ffffff', weight);
  const first = series[0]!;
  const fontSize = root * 0.75;
  const tick = (index: number) => (value: number) =>
    formatReportAxis(value) + (formats?.[index]?.unit === '%' ? '%' : '');
  const valueLabels = (index: number) => ({
    fontSize,
    hideOverlap: true,
    formatter: tick(index),
  });

  const one = categories.map((name, i) => ({
    name,
    value: first[i]!,
    rowIndex: i,
  }));
  const points = categories.map((name, i) => ({
    name,
    value: series.map((s) => s[i]!),
    rowIndex: i,
  }));
  const grid = {
    left: '4%',
    right: '6%',
    bottom: '6%',
    top: '12%',
    outerBoundsMode: 'same' as const,
  };
  const max = (values: (number | null)[]) =>
    values.reduce<number>((a, b) => Math.max(a, b ?? 0), 0);
  switch (mode) {
    case 'SCATTER':
    case 'BUBBLE': {
      const scale = max(series[2] ?? []) || 1;
      const labelWidth = (index: number) => {
        const label = tick(index);
        const maxChars = series[index]!.reduce<number>(
          (n, v) => (v == null ? n : Math.max(n, label(v).length)),
          4,
        );
        return (maxChars + 1) * fontSize * 0.65;
      };
      const left = Math.min(
        width * 0.34,
        Math.max(root * 3, labelWidth(1) + 12),
      );
      const right = Math.min(
        width * 0.2,
        Math.max(root * 1.5, labelWidth(0) / 2 + 5),
      );
      const top = root * 2;
      const bottom = root * 2.8;
      const plotWidth = Math.max(1, width - left - right);
      const plotHeight = Math.max(1, height - top - bottom);
      const diameter = Math.min(
        pointSize || (mode === 'BUBBLE' ? 40 : 10),
        Math.max(3, Math.min(plotWidth, plotHeight) * 0.48),
      );
      // 数值轴的 boundaryGap 相对原始数据跨度计算。两端各预留半径与描边，气泡面积比例不变。
      const gap = (size: number): [string, string] => {
        const margin = diameter / 2 + 3;
        const percent =
          Math.ceil((100 * margin) / Math.max(1, size - 2 * margin)) + '%';
        return [percent, percent];
      };
      return {
        grid: { left, right, top, bottom, outerBoundsMode: 'none' },
        xAxis: {
          type: 'value',
          name: metrics[0],
          nameLocation: 'middle',
          nameTextStyle: { width: plotWidth, overflow: 'truncate', fontSize },
          nameGap: root * 1.65,
          scale: true,
          boundaryGap: gap(plotWidth),
          axisLabel: valueLabels(0),
          splitNumber: width < 420 ? 3 : 5,
        },
        yAxis: {
          type: 'value',
          name: metrics[1],
          scale: true,
          nameTextStyle: {
            align: 'left',
            width: plotWidth,
            overflow: 'truncate',
            fontSize,
          },
          axisLabel: {
            ...valueLabels(1),
            width: left - 10,
            overflow: 'truncate',
          },
          boundaryGap: gap(plotHeight),
          splitNumber: height < 240 ? 3 : 5,
        },
        series: [
          {
            type: 'scatter',
            itemStyle: {
              opacity: 0.76,
              borderWidth: 1.5,
              borderColor: pale(78),
            },
            emphasis: { focus: 'self' },
            symbolSize:
              mode === 'BUBBLE'
                ? (value: number[]) => Math.sqrt(value[2]! / scale) * diameter
                : diameter,
            data: points,
          },
        ],
      };
    }
    case 'MAP': {
      registerCoasts();
      const [west, east] = mapExtent(series[0]!, 180);
      const [south, north] = mapExtent(series[1]!, 90);
      const size = Math.min(pointSize || 10, Math.min(width, height) * 0.2);
      const margin = size / 2 + 5;
      const local =
        points.length > 0 &&
        points.every((point) => insideProvince(point.value));
      // 按经纬度跨度留边，避免宽屏把地图横向拉伸。
      const ratio = (east! - west!) / (north! - south!) / 0.8;
      const plotHeight = Math.min(
        height - 2 * margin,
        (width - 2 * margin) / ratio,
      );
      const plotWidth = plotHeight * ratio;
      return {
        geo: {
          map: local ? 'oak-offline-regions' : 'oak-offline-land',
          roam: interactive,
          silent: true,
          left: (width - plotWidth) / 2,
          top: (height - plotHeight) / 2,
          width: plotWidth,
          height: plotHeight,
          boundingCoords: [
            [west!, north!],
            [east!, south!],
          ],
          itemStyle: { areaColor: pale(87), borderColor: pale(61) },
        },
        series: [
          {
            type: 'scatter',
            coordinateSystem: 'geo',
            symbolSize: size,
            label: {
              show: true,
              formatter: '{b}',
              position: 'right',
              fontSize,
              color: '#243452',
              textBorderWidth: 2,
              textBorderColor: '#fff',
            },
            labelLayout: { hideOverlap: true },
            data: points,
          },
        ],
      };
    }
    case 'RADAR': {
      // 短分类按实际字数占位，长分类截断。打印图例换行，交互图例可以翻页。
      const nameWidth = Math.min(
        width * 0.3,
        root * 8,
        categories.reduce(
          (longest, name) => Math.max(longest, name.length + 1),
          1,
        ) * fontSize,
      );
      const perLine = Math.max(
        1,
        Math.floor((width * 0.94) / (nameWidth + fontSize + 15)),
      );
      const legendHeight = interactive
        ? root * 2
        : Math.min(
            height * 0.32,
            Math.ceil(categories.length / perLine) * root * 1.45,
          );
      const available = height - legendHeight;
      return {
        legend: {
          show: true,
          data: categories,
          selectedMode: 'multiple',
          type: interactive ? 'scroll' : 'plain',
          left: 'center',
          bottom: 0,
          width: '94%',
          icon: 'circle',
          itemWidth: fontSize,
          itemHeight: fontSize,
          textStyle: {
            fontSize,
            width: nameWidth,
            overflow: 'truncate',
          },
        },
        radar: {
          indicator: metrics.map((name) => ({ name, min: 0 })),
          center: [width / 2, available * 0.55],
          axisName: { fontSize },
          axisNameGap: root * 0.65,
          splitNumber: 4,
          splitArea: {
            areaStyle: { color: ['transparent', 'rgba(98, 143, 201, 0.06)'] },
          },
          splitLine: { lineStyle: { color: 'rgba(128, 152, 186, 0.28)' } },
          axisLine: { lineStyle: { color: 'rgba(128, 152, 186, 0.28)' } },
          radius: Math.max(root, Math.min(available * 0.35, width * 0.29)),
        },
        series: [
          {
            type: 'radar',
            colorBy: 'data',
            symbol: 'circle',
            symbolSize: 5,
            areaStyle: { opacity: 0.12 },
            emphasis: { focus: 'self', lineStyle: { width: 3 } },
            data: points.map((point, index) => {
              const color = palette[index % palette.length]!.color;
              return {
                ...point,
                itemStyle: { color },
                lineStyle: { color, width: 2 },
                areaStyle: { color },
              };
            }),
          },
        ],
      };
    }
    case 'FUNNEL':
      return {
        series: [
          {
            type: 'funnel',
            sort: 'none',
            top: '5%',
            bottom: '5%',
            left: '5%',
            width: '65%',
            gap: 3,
            itemStyle: { borderWidth: 0, borderRadius: 4 },
            label: {
              position: 'right',
              fontSize,
              width: width * 0.23,
              overflow: 'truncate',
            },
            labelLine: { length: 6, lineStyle: { width: 1 } },
            labelLayout: { hideOverlap: true },
            data: one,
          },
        ],
      };
    case 'GAUGE':
      return {
        series: [
          {
            type: 'gauge',
            radius: '86%',
            axisLine: {
              roundCap: true,
              lineStyle: {
                width: root * 0.8,
                color: [[1, 'rgba(128, 152, 186, 0.2)']],
              },
            },
            progress: {
              show: true,
              roundCap: true,
              width: root * 0.8,
              itemStyle: { color: primary },
            },
            axisTick: { show: false },
            splitLine: { show: false },
            axisLabel: { show: false },
            pointer: { show: false },
            title: { offsetCenter: [0, '34%'], fontSize },
            detail: {
              formatter: '{value}%',
              offsetCenter: [0, 0],
              fontSize: Math.min(root * 1.8, height * 0.16, width * 0.18),
              fontWeight: 600,
            },
            data: one,
          },
        ],
      };
    case 'TREEMAP':
      return {
        series: [
          {
            type: 'treemap',
            roam: false,
            nodeClick: false,
            breadcrumb: { show: false },
            sort: false,
            left: '2.5%',
            top: '5%',
            squareRatio: 1.2,
            itemStyle: {
              gapWidth: 3,
              borderRadius: 5,
              borderColor: 'transparent',
            },
            label: { fontSize, fontWeight: 600 },
            width: '95%',
            height: '90%',
            // 小区块内的文字随实际填色调整，不能依赖浅色页面或深色页面的默认文字色。
            data: one.map((point, index) => {
              const color = palette[index % palette.length]!.color;
              return {
                ...point,
                itemStyle: { color },
                label: { color: chartColor.lum(color, 0) > 0.44 ? '#101828' : '#fff' },
              };
            }),
          },
        ],
      };
    case 'HEATMAP': {
      const cells = series.flatMap((values, y) =>
        values.flatMap((v, x) =>
          v === null
            ? []
            : [{ value: [x, y, v], categoryIndex: x, metricIndex: y }],
        ),
      );
      const low = cells.reduce((a, c) => Math.min(a, c.value[2]!), Infinity);
      const high = cells.reduce((a, c) => Math.max(a, c.value[2]!), -Infinity);
      // 仅同一计量单位可放在共享色阶上。不同单位的系列仅显示数值。
      const units = series.map(
        (_, index) =>
          formats?.[index]?.unit ??
          (formats?.[index]?.kind === 'MONEY' ? '元' : ''),
      );
      const unit = units.every((value) => value === units[0]) ? units[0] : '';
      const label = (value: number) => formatReportAxis(value) + (unit || '');
      const rangeText = cells.length ? [label(high), label(low)] : [];
      const labelWidth = rangeText.join('').length * fontSize * 0.68;
      return {
        grid: { ...grid, bottom: root * 2.65 },
        xAxis: { type: 'category', data: categories },
        yAxis: { type: 'category', data: metrics },
        visualMap: {
          show: cells.length > 0,
          orient: 'horizontal',
          left: 'center',
          bottom: 0,
          text: rangeText,
          textStyle: { fontSize },
          textGap: root * 0.5,
          itemWidth: root * 0.7,
          itemHeight: Math.max(
            28,
            Math.min(width * 0.36, width - labelWidth - root * 3),
          ),
          min: cells.length ? low : 0,
          max: cells.length ? high : 1,
          dimension: 2,
          inRange: { color: [endColor || pale(88), primary] },
        },
        series: [
          {
            type: 'heatmap',
            itemStyle: {
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.36)',
              borderRadius: 3,
            },
            data: cells,
          },
        ],
      };
    }
    case 'WATERFALL': {
      let total = 0;
      const deltas = one.map(({ name, value, rowIndex }) => ({
        name,
        rowIndex,
        value: [rowIndex, total, (total += value)],
      }));
      return {
        grid,
        xAxis: { type: 'category', data: categories },
        yAxis: { type: 'value', axisLabel: valueLabels(0) },
        series: [
          {
            type: 'custom',
            ...referenceMark(reference),
            encode: { x: 0, y: [1, 2] },
            data: deltas,
            clip: true,
            renderItem: (_params, api) => {
              const i = Number(api.value(0)),
                start = Number(api.value(1)),
                end = Number(api.value(2));
              const a = api.coord([i, start]),
                b = api.coord([i, end]);
              const width = Math.min(
                48,
                Number((api.size!([1, 0]) as number[])[0]) * 0.65,
              );
              return {
                type: 'rect',
                shape: {
                  x: a[0]! - width / 2,
                  y: Math.min(a[1]!, b[1]!),
                  width,
                  r: Math.min(4, width / 5, Math.abs(b[1]! - a[1]!) / 3),
                  height: Math.max(1, Math.abs(b[1]! - a[1]!)),
                },
                style: {
                  fill: end >= start ? primary : endColor || palette[2]!.color,
                },
              };
            },
          },
        ],
      };
    }
  }
}
