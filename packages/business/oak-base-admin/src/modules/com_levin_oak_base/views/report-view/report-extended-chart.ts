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
  GeoComponent,
  MarkLineComponent,
  VisualMapComponent,
  RadarComponent,
} from 'echarts/components';
import { use, registerMap } from 'echarts/core';
import { extendedPlots } from '../report-center/report-plot-modes';

use([
  ScatterChart,
  FunnelChart,
  GaugeChart,
  HeatmapChart,
  TreemapChart,
  CustomChart,
  RadarChart,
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
  mapReady = true;
}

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
export function extendedOption(
  mode: ExtendedPlot,
  { categories, series }: Values,
  metrics: string[],
  reference?: number,
  root = 16,
): EChartsOption {
  const first = series[0]!;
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
      return {
        grid,
        xAxis: {
          type: 'value',
          name: metrics[0],
          nameLocation: 'middle',
          nameGap: 26,
          scale: true,
        },
        yAxis: { type: 'value', name: metrics[1], scale: true },
        series: [
          {
            type: 'scatter',
            symbolSize:
              mode === 'BUBBLE'
                ? (value: number[]) => Math.sqrt(value[2]! / scale) * 40
                : 10,
            data: points,
          },
        ],
      };
    }
    case 'MAP':
      registerCoasts();
      return {
        geo: {
          map: 'oak-offline-land',
          roam: true,
          silent: true,
          boundingCoords: [
            [-180, 90],
            [180, -90],
          ],
          itemStyle: { areaColor: '#d6e6f4', borderColor: '#9cb4cb' },
        },
        series: [
          {
            type: 'scatter',
            coordinateSystem: 'geo',
            symbolSize: 10,
            data: points,
          },
        ],
      };
    case 'RADAR':
      return {
        radar: {
          indicator: metrics.map((name) => ({
            name,
            min: 0,
          })),
          radius: '62%',
        },
        series: [{ type: 'radar', areaStyle: { opacity: 0.12 }, data: points }],
      };
    case 'FUNNEL':
      return {
        series: [
          {
            type: 'funnel',
            sort: 'none',
            top: '5%',
            bottom: '5%',
            left: '10%',
            width: '75%',
            gap: 2,
            label: { position: 'inside' },
            data: one,
          },
        ],
      };
    case 'GAUGE':
      return {
        series: [
          {
            type: 'gauge',
            progress: { show: true },
            detail: { formatter: '{value}%', fontSize: root * 1.125 },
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
            width: '95%',
            height: '90%',
            data: one,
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
      return {
        grid,
        xAxis: { type: 'category', data: categories },
        yAxis: { type: 'category', data: metrics },
        visualMap: {
          show: false,
          min: low,
          max: high === low ? low + 1 : high,
          dimension: 2,
          inRange: { color: ['#dbeafe', '#2563eb'] },
        },
        series: [{ type: 'heatmap', data: cells }],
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
        yAxis: { type: 'value' },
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
                  height: Math.max(1, Math.abs(b[1]! - a[1]!)),
                },
                style: { fill: end >= start ? '#16a085' : '#e05c66' },
              };
            },
          },
        ],
      };
    }
  }
}
