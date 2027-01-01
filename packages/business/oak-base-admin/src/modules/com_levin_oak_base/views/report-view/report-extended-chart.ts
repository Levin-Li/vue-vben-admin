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
  GeoComponent,
  MarkLineComponent,
  VisualMapComponent,
  RadarComponent,
} from 'echarts/components';
import { use, registerMap } from 'echarts/core';
export { extendedError } from './report-chart-validation';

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
  palette = chartPalette(),
  endColor?: string,
): EChartsOption {
  // 仅用主题色渲染数据，底图和低值区留浅色衬底。
  const primary = palette[0]!.color;
  const pale = (weight: number) => mixChartColor(primary, '#ffffff', weight);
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
          itemStyle: { areaColor: pale(87), borderColor: pale(61) },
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
            progress: { show: true, itemStyle: { color: primary } },
            itemStyle: { color: primary },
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
          inRange: { color: [endColor || pale(88), primary] },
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
                style: {
                  fill: end >= start ? primary : endColor || palette[4]!.color,
                },
              };
            },
          },
        ],
      };
    }
  }
}
