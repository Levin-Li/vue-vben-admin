import { applySeriesTheme, seriesPalette } from './series-theme';
import { chartFont } from './options';
import type { EChartsOption } from 'echarts';
import type { ReportNumberFormat } from '../report-number-format';
import type { VisualStyle } from './options';

import {
  BarChart,
  BoxplotChart,
  GraphChart,
  HeatmapChart,
  LineChart,
  PieChart,
  SankeyChart,
  SunburstChart,
} from 'echarts/charts';
import {
  CalendarComponent,
  GraphicComponent,
  GridComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { color as chartColor, use } from 'echarts/core';

import {
  decimal,
  formatReportAxis,
  formatReportNumber,
} from '../report-number-format';
import { geography } from './geography';
import { kinds, motion, roles } from './options';
import { mixChartColor } from './theme';

use([
  LineChart,
  BarChart,
  PieChart,
  BoxplotChart,
  GraphChart,
  SankeyChart,
  SunburstChart,
  HeatmapChart,
  CalendarComponent,
  GraphicComponent,
  GridComponent,
  TooltipComponent,
  VisualMapComponent,
]);

function amount(raw: unknown) {
  const value = Number(decimal(raw));
  if (!Number.isFinite(value)) throw Error('数值缺失或无效，请核对展示字段');
  return value;
}

function dayOf(raw: string) {
  const day = raw.slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}.*)?$/.test(raw) ||
    !Number.isFinite(Date.parse(raw)) ||
    new Date(day).toISOString().slice(0, 10) !== day
  )
    throw Error('日历热力图需要有效日期，如 2026-01-31');
  return day;
}

function unique(keys: string[], label: string) {
  if (new Set(keys).size !== keys.length)
    throw Error(label + '重复，请先在查询中按维度汇总');
}

function index(labels: string[]) {
  return new Map([...new Set(labels)].map((label, i) => [label, i]));
}

export function visualOption(
  v: VisualStyle,
  rows: unknown[][],
  still = false,
  update = false,
  formats?: ReportNumberFormat[],
): EChartsOption {
  const kind = v.kind;
  if (!kind || !kinds[kind]) throw Error('请重新选择图表类型');
  const count = roles(v).length;
  if (!rows.length) throw Error('暂无数据');
  const data = rows.map((row, rowIndex) => {
    if (
      row.length < count ||
      row
        .slice(0, count)
        .some(
          (x) =>
            x == null ||
            !['string', 'number', 'boolean'].includes(typeof x) ||
            !String(x).trim(),
        )
    )
      throw Error('缺少分类或数值，请核对展示字段');
    return {
      name: String(row[0]).trim(),
      other: String(row[1]).trim(),
      value: amount(row[count - 1]),
      rowIndex,
    };
  });
  // 沿用单图自选主色生成渐变，分类避免与手选辅助色重复。
  const palette = seriesPalette({...v,themeColor:v.color||v.themeColor});
  const paint = v.color || palette[0]!.color;
  const second = v.endColor || palette[0]!.endColor;
  const colors = palette.map((pair) => pair.color);
  colors[0] = paint;
  if (v.endColor) {
    const match = colors.findIndex(
      (c) => c.toLowerCase() === v.endColor!.toLowerCase(),
    );
    if (match > 1) colors[match] = colors[1]!;
    colors[1] = v.endColor;
  }
  const format = (n: unknown) =>
    formatReportNumber(n, formats?.[count - 1]).text;
  const anim = motion(v, kind, still, update);
  const tooltip = {
    renderMode: 'richText',
    confine: true,
    valueFormatter: format,
  };
  const grid = { left: 18, right: 52, top: 22, bottom: 20 };
  const base = {
    ...anim,
    animationDelayUpdate: anim.animationDelay,
    color: colors,
    tooltip,
  };
  const names = data.map((d) => d.name);
  const valueAxis = {
    type: 'value',
    axisLabel: { formatter: formatReportAxis, hideOverlap: true },
  };
  const axes = {
    grid,
    xAxis: { type: 'category', data: names },
    yAxis: valueAxis,
  };
  const min = data.reduce((m, d) => Math.min(m, d.value), Infinity);
  const max = data.reduce((m, d) => Math.max(m, d.value), -Infinity);
  function heatScale(low: number, high: number, dimension: number) {
    // 相近的端点色只调整低值侧的明度，保留主色和已有明显反差的自选色。
    const luminance = chartColor.lum(paint, 0);
    const start =
      Math.abs(luminance - chartColor.lum(second, 0)) >= 0.32
        ? second
        : mixChartColor(second, luminance > 0.55 ? '#111827' : '#ffffff', 68);
    const upper = format(high),
      lower = format(low);
    return {
      min: low,
      max: high,
      dimension,
      orient: 'horizontal',
      left: 'center',
      bottom: 3,
      itemHeight: Math.max(
        44,
        Math.min(112, 228 - (upper.length + lower.length) * 7),
      ),
      itemWidth: 10,
      // ECharts 的 text 顺序为高值、低值。值相同时只显示一个真实数值。
      text: [upper, high === low ? '' : lower],
      textStyle: { fontSize: chartFont(0.75) },
      textGap: 8,
      formatter: format,
      inRange: { color: [high === low && !v.endColor ? paint : start, paint] },
    };
  }
  if (
    ['ROSE', 'SUNBURST', 'NETWORK', 'SANKEY'].includes(kind) &&
    (min < 0 || max === 0)
  )
    throw Error('需要非负数值且至少一项大于零');
  if (['RANK', 'ROSE', 'BOX'].includes(kind)) unique(names, '分类');
  if (['MATRIX', 'SUNBURST', 'NETWORK', 'SANKEY'].includes(kind))
    unique(
      data.map((d) => JSON.stringify([d.name, d.other])),
      '维度组合',
    );
  let option: Record<string, unknown>;
  if (['CHINA', 'FLIGHT', 'GEO_HEAT', 'RIPPLE'].includes(kind))
    option = geography(rows, v, anim.animation, still, format);
  else if (kind === 'STEP')
    option = {
      ...axes,
      series: [
        {
          type: 'line',
          step: 'end',
          data: data.map((d) => d.value),
          symbol: 'circle',
          symbolSize: 6,
          lineStyle: { width: v.lineWidth ?? 2.5, color: paint },
          itemStyle: { color: second },
        },
      ],
    };
  else if (kind === 'ROSE') {
    option = {
      series: [
        {
          type: 'pie',
          radius: ['14%', '72%'],
          roseType: 'radius',
          animationType: 'expansion',
          itemStyle: { borderRadius: v.radius ?? 4 },
          data,
        },
      ],
    };
  } else if (kind === 'RANK') {
    // 业务排名在服务端确定。使用稳定的分类 ID，让 ECharts 在名次变化时沿纵轴移动同一条形。
    if (data.some((d, i) => i > 0 && d.value > data[i - 1]!.value))
      throw Error('请在查询中按排名数值降序排列');
    const limit = v.limit ?? 10;
    const bars = data.map((d) => ({
      ...d,
      id: d.name,
      label: { position: d.value < 0 ? 'left' : 'right' },
    }));
    option = {
      grid: { ...grid, left: min < 0 ? 55 : 18, right: 65 },
      yAxis: {
        type: 'category',
        inverse: true,
        max: Math.min(data.length, limit) - 1,
        data: names,
        axisLabel: { width: 100, overflow: 'truncate' },
      },
      xAxis: valueAxis,
      series: [
        {
          type: 'bar',
          data: bars,
          barMaxWidth: v.barWidth || 28,
          itemStyle: {
            borderRadius: v.radius ?? 4,
            color: v.gradient
              ? {
                  type: 'linear',
                  x: 0,
                  y: 0,
                  x2: 1,
                  y2: 0,
                  colorStops: [
                    { offset: 0, color: paint },
                    { offset: 1, color: second },
                  ],
                }
              : paint,
          },
          label: {
            show: true,
            valueAnimation: anim.animation,
            formatter: ({ value }: { value: number }) => format(value),
          },
        },
      ],
    };
  } else if (kind === 'CALENDAR') {
    const dates = data.map((d) => [dayOf(d.name), d.value] as const);
    unique(
      dates.map(([day]) => day),
      '日期',
    );
    const years = [...new Set(dates.map(([date]) => date.slice(0, 4)))];
    if (!v.year && years.length > 1)
      throw Error('数据跨年，请在样式中指定年份');
    const year = String(v.year ?? years[0]);
    const entries = dates.filter(([date]) => date.startsWith(year + '-'));
    if (!entries.length) throw Error('所选年份没有数据');
    const lo = entries.reduce((m, [, value]) => Math.min(m, value), Infinity);
    const hi = entries.reduce((m, [, value]) => Math.max(m, value), -Infinity);
    option = {
      visualMap: heatScale(lo, hi, 1),
      calendar: {
        range: year,
        top: '20%',
        left: 53,
        right: 14,
        bottom: 58,
        cellSize: ['auto', 'auto'],
        dayLabel: { nameMap: 'cn' },
        monthLabel: { nameMap: 'cn' },
        yearLabel: { position: 'top', margin: 27, fontSize: chartFont(0.8125) },
      },
      tooltip: {
        ...tooltip,
        formatter: ({ value }: { value: [string, number] }) =>
          value[0] + '  ' + format(value[1]),
      },
      series: [
        { type: 'heatmap', coordinateSystem: 'calendar', data: entries },
      ],
    };
  } else if (kind === 'MATRIX') {
    const x = index(names),
      y = index(data.map((d) => d.other));
    option = {
      visualMap: heatScale(min, max, 2),
      grid: { ...grid, bottom: 65 },
      xAxis: { type: 'category', data: [...x.keys()] },
      yAxis: { type: 'category', data: [...y.keys()] },
      tooltip: {
        ...tooltip,
        formatter: ({ dataIndex }: { dataIndex: number }) => {
          const d = data[dataIndex]!;
          return d.name + ' · ' + d.other + '  ' + format(d.value);
        },
      },
      series: [
        {
          type: 'heatmap',
          itemStyle: {
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.36)',
            borderRadius: 3,
          },
          data: data.map((d) => [x.get(d.name), y.get(d.other), d.value]),
        },
      ],
    };
  } else if (kind === 'BOX') {
    const boxes = rows.map((row) => {
      const values = row.slice(1, 6).map(amount);
      if (
        values.length !== 5 ||
        values.some((n, i) => i > 0 && n < values[i - 1]!)
      )
        throw Error('箱线图需要从最小值到最大值依次提供五个有序统计值');
      return values;
    });
    option = {
      ...axes,
      yAxis: { ...valueAxis, scale: true },
      tooltip: {
        ...tooltip,
        formatter: ({ dataIndex: i }: { dataIndex: number }) =>
          [
            names[i],
            ...boxes[i]!.map(
              (n, j) =>
                roles(v)[j + 1] +
                '  ' +
                formatReportNumber(n, formats?.[j + 1]).text,
            ),
          ].join('\n'),
      },
      series: [
        {
          type: 'boxplot',
          data: boxes,
          itemStyle: { borderColor: paint, color: second },
        },
      ],
    };
  } else if (kind === 'SUNBURST') {
    const parents = new Map<
      string,
      { name: string; value: number; id: string }[]
    >();
    for (const d of data) {
      const children = parents.get(d.name) ?? [];
      children.push({
        id: JSON.stringify([d.name, d.other]),
        name: d.other,
        value: d.value,
      });
      parents.set(d.name, children);
    }
    option = {
      series: [
        {
          type: 'sunburst',
          radius: ['10%', '94%'],
          nodeClick: false,
          sort: null,
          data: [...parents].map(([name, children]) => ({
            id: JSON.stringify([name]),
            name,
            children,
          })),
        },
      ],
    };
  } else if (kind === 'NETWORK' || kind === 'SANKEY') {
    const graph = kind === 'NETWORK';
    if (min === 0) throw Error('请在查询中筛选大于零的关系权重');
    if (graph && data.some((d) => d.name === d.other))
      throw Error('关系图的来源和去向不能相同');
    // 桑基左右是两种维度，同名也必须保留为不同节点。关系网络则共享同名节点。
    const nodes: { id: string; name: string }[] = [];
    const ids = new Map<string, number>();
    function node(name: string, side: number) {
      const id = (graph ? 'node' : side) + ':' + name;
      if (!ids.has(id)) {
        ids.set(id, nodes.length);
        nodes.push({ name, id });
      }
      return ids.get(id)!;
    }
    const links = data.map((d) => ({
      source: node(d.name, 0),
      target: node(d.other, 1),
      value: d.value,
      name: d.name + ' → ' + d.other,
    }));
    const coloredNodes = nodes.map((node, i) => {
      // 等大节点沿圆周按半个间距起排，标签向外，边和箭头在环内。
      const itemStyle = { color: colors[i % colors.length] };
      if (!graph) return { ...node, itemStyle };
      const angle = ((i + 0.5) * 2 * Math.PI) / nodes.length;
      const x = Math.cos(angle);
      const position =
        Math.abs(x) < 0.4
          ? Math.sin(angle) < 0
            ? 'top'
            : 'bottom'
          : x < 0
            ? 'left'
            : 'right';
      return {
        ...node,
        label: { position },
        itemStyle,
      };
    });
    option = {
      tooltip: {
        ...tooltip,
        formatter: ({ data: d }: { data: { name: string; value?: number } }) =>
          d.name + (d.value == null ? '' : '  ' + format(d.value)),
      },
      series: [
        graph
          ? {
              type: 'graph',
              layout: 'circular',
              left: 'center',
              top: 'center',
              width: '62%',
              height: '72%',
              roam: true,
              symbolSize: v.pointSize ?? 22,
              edgeSymbol: ['none', 'arrow'],
              label: { show: true, distance: 6 },
              lineStyle: { curveness: 0.1, color: 'source', opacity: 0.48 },
              data: coloredNodes,
              links: links.map((link) => ({
                ...link,
                lineStyle: { width: 1 + (4 * link.value) / max },
              })),
            }
          : {
              type: 'sankey',
              label: {
                formatter: ({ data }: { data: { name: string } }) => data.name,
              },
              left: '5%',
              right: '20%',
              top: '6%',
              bottom: '6%',
              data: coloredNodes,
              links,
              nodeWidth: 12,
              nodeGap: 8,
              emphasis: { focus: 'adjacency' },
              lineStyle: { color: 'gradient', opacity: 0.32, curveness: 0.5 },
            },
      ],
    };
  } else throw Error('请重新选择图表类型');
  return applySeriesTheme({ ...base, ...option } as EChartsOption,v,chartFont(1));
}
