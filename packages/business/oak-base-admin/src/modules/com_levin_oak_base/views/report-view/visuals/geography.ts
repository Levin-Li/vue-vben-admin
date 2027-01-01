import { seriesPalette } from './series-theme';
import { chartFont } from './options';
import type { VisualStyle } from './options';

import {
  MapChart,
  LinesChart,
  EffectScatterChart,
  HeatmapChart,
  ScatterChart,
} from 'echarts/charts';
import {
  GeoComponent,
  GraphicComponent,
  VisualMapComponent,
  TooltipComponent,
} from 'echarts/components';
import { registerMap, use } from 'echarts/core';

import { provinceData } from './china-geo';
import { mixChartColor } from './theme';

use([
  MapChart,
  LinesChart,
  EffectScatterChart,
  HeatmapChart,
  ScatterChart,
  GeoComponent,
  GraphicComponent,
  VisualMapComponent,
  TooltipComponent,
]);
const map = 'oak-province-cn';
registerMap(map, provinceData);

type Coord = [number, number];
const areas: Record<string, string[]> = {
  华东: ['上海', '江苏', '浙江', '安徽', '福建', '江西', '山东'],
  华北: ['北京', '天津', '河北', '山西', '内蒙古'],
  华南: ['广东', '广西', '海南'],
  华中: ['湖北', '湖南', '河南'],
  西南: ['重庆', '四川', '贵州', '云南', '西藏'],
  西北: ['陕西', '甘肃', '青海', '宁夏', '新疆'],
  东北: ['辽宁', '吉林', '黑龙江'],
};
// 仅做本地坐标映射。大区使用示意点，省级行政区使用离线底图自带的中心。
const locations = new Map<string, Coord>([
  ['华东', [119, 32]],
  ['华中', [112, 32]],
  ['华南', [111, 23]],
  ['华北', [112, 40]],
  ['西南', [103, 28]],
  ['西北', [95, 38]],
  ['东北', [126, 45]],
  ['吉林市', [126.55, 43.84]],
  ['深圳', [114.05, 22.55]],
  ['苏州', [120.59, 31.3]],
  ['青岛', [120.38, 36.07]],
  ['宁波', [121.55, 29.87]],
  ['大连', [121.61, 38.91]],
  ['厦门', [118.09, 24.48]],
]);
const capitals: Record<string, string> = {
  河北: '石家庄',
  山西: '太原',
  内蒙古: '呼和浩特',
  辽宁: '沈阳',
  吉林: '长春',
  黑龙江: '哈尔滨',
  江苏: '南京',
  浙江: '杭州',
  安徽: '合肥',
  福建: '福州',
  江西: '南昌',
  山东: '济南',
  河南: '郑州',
  湖北: '武汉',
  湖南: '长沙',
  广东: '广州',
  广西: '南宁',
  海南: '海口',
  四川: '成都',
  贵州: '贵阳',
  云南: '昆明',
  西藏: '拉萨',
  陕西: '西安',
  甘肃: '兰州',
  青海: '西宁',
  宁夏: '银川',
  新疆: '乌鲁木齐',
  台湾: '台北',
};
for (const [city, pos] of [...locations])
  if (!Object.hasOwn(areas, city) && !city.endsWith('市'))
    locations.set(city + '市', pos);
const provinces = new Map<string, string>();
for (const { properties: p } of provinceData.features) {
  if (!p.name || !p.center) continue;
  const short = p.name.replace(
    /(壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|省|市)$/,
    '',
  );
  for (const name of [p.name, short, String(p.adcode)]) {
    provinces.set(name, p.name);
    locations.set(name, p.center);
  }
  const city = capitals[short];
  if (city) {
    locations.set(city, p.center);
    locations.set(city + '市', p.center);
  }
}

// 通过 nameMap 关联多个边界与同一个大区数据项，不为省份复制大区统计值。
function regionNames(names: string[]) {
  const result: Record<string, string> = {};
  for (const name of names) {
    for (const part of Object.hasOwn(areas, name) ? areas[name]! : [name]) {
      const full = provinces.get(part);
      if (!full)
        throw Error('分区地图仅支持省级行政区或大区，城市请使用点位地图');
      if (result[full]) throw Error('地区重复或大区与省份重叠，请核对地区字段');
      result[full] = name;
    }
  }
  return result;
}

// 保留真实坐标，只调整视窗。最小跨度给相邻城市留出底图参照和标注空间。
function pointBounds(coords: number[][]) {
  function extent(axis: number) {
    const values = coords.map((c) => c[axis]!);
    const lo = Math.min(...values),
      hi = Math.max(...values);
    const padding = Math.max(2, (hi - lo) * 0.25);
    return [lo - padding, hi + padding] as const;
  }
  const [west, east] = extent(0),
    [south, north] = extent(1);
  return [
    [west, south],
    [east, north],
  ];
}

export function geography(
  rows: unknown[][],
  v: VisualStyle,
  animate: boolean,
  still = false,
  format: (value: unknown) => string = String,
) {
  const primary = seriesPalette({...v,themeColor:v.color||v.themeColor})[0]!;
  const color = v.color || primary.color;
  const end = v.endColor || primary.endColor;
  // 使用实色以兼容静态 SVG。底图比最低档数据更浅，边界和文字保持深色。
  const paper = '#ffffff';
  const ink = mixChartColor(color, '#111827', 75);
  const points = rows.map(([label, x], rowIndex) => {
    const name = String(label).trim(),
      pos = locations.get(name),
      amount = Number(x);
    if (!pos) throw Error('地区无法定位，请选择省级行政区、大区或支持的城市');
    if (!Number.isFinite(amount) || x == null || !String(x).trim())
      throw Error('请核对地区数值');
    // 相邻大区的标签向外排，避免打印数值覆盖其他点。
    const position =
      name === '华东' || name === '华南'
        ? 'right'
        : name === '华中' || name === '西南' || name === '华北'
          ? 'left'
          : undefined;
    return {
      name,
      amount,
      rowIndex,
      value: [...pos, amount],
      text: format(x),
      label: position ? { position } : undefined,
    };
  });
  if (!points.length) throw Error('暂无地区数据');
  const hasAreas = points.some((d) => Object.hasOwn(areas, d.name));
  const max = Math.max(...points.map((d) => d.amount)),
    min = Math.min(...points.map((d) => d.amount));
  const low = points.find((p) => p.amount === min)!.text;
  const high = points.find((p) => p.amount === max)!.text;
  const bounds = pointBounds(points.map((p) => p.value));
  const magnitude = Math.max(max, -min) || 1;
  const geo = {
    map,
    roam: !still,
    layoutCenter: ['50%', '48%'],
    layoutSize: '93%',
    itemStyle: {
      areaColor: mixChartColor(color, paper, 92),
      borderColor: mixChartColor(ink, paper, 58),
      borderWidth: 0.7,
    },
    emphasis: {
      label: { show: false },
      itemStyle: { areaColor: mixChartColor(end, paper, 58) },
    },
  };
  const scale = {
    show: true,
    left: 10,
    top: 'center',
    itemWidth: 12,
    ...(min === max
      ? {
          type: 'piecewise',
          pieces: [{ value: max, label: high }],
          selectedMode: false,
          itemHeight: 12,
        }
      : { type: 'continuous', itemHeight: chartFont(5.5), text: [high, low] }),
    textGap: 6,
    textStyle: { color: ink, fontSize: chartFont(0.75) },
    padding: 6,
    backgroundColor: 'rgba(255,255,255,.88)',
    hoverLink: false,
    min,
    max,
    dimension: 0,
    seriesIndex: 0,
    inRange: {
      color: [mixChartColor(end, paper, 56), end, color],
      colorLightness: min === max ? [0.48, 0.48] : [0.79, 0.32],
    },
  };
  const tooltip = {
    renderMode: 'richText',
    confine: true,
    trigger: 'item',
    formatter: ({ data }: { data?: { name: string; text?: string } }) =>
      data?.text ? `${data.name}  ${data.text}` : '',
  };
  const note = (text: string) => ({
    type: 'text',
    left: 8,
    bottom: 4,
    silent: true,
    style: { text, fill: '#64748b', fontSize: chartFont(0.6875) },
  });
  const base = {
    geo: { ...geo, boundingCoords: bounds },
    tooltip,
    graphic: hasAreas ? note('大区点位为示意中心') : undefined,
  };
  const point = {
    type: 'scatter',
    coordinateSystem: 'geo',
    z: 4,
    symbolSize: (a: number[]) =>
      3 + (v.pointSize ?? 9) * Math.sqrt(Math.abs(a[2]!) / magnitude),
    data: points,
    labelLayout: { hideOverlap: true },
    label: {
      show: true,
      position: 'top',
      formatter: ({ data }: { data: (typeof points)[number] }) =>
        still ? data.name + ' ' + data.text : data.name,
      color: ink,
      textBorderColor: paper,
      textBorderWidth: 2,
      distance: 7,
      fontSize: chartFont(0.75),
    },
    itemStyle: { color, opacity: 1 },
  };
  if (v.kind === 'CHINA') {
    const nameMap = regionNames(points.map((p) => p.name));
    return {
      tooltip,
      geo: { ...geo, nameMap },
      visualMap: scale,
      graphic: note(hasAreas ? '大区按整体数值着色' : '按省级区域着色'),
      series: [
        {
          type: 'map',
          geoIndex: 0,
          map,
          nameMap,
          data: points.map(({ name, amount, text, rowIndex }) => ({
            name,
            text,
            rowIndex,
            value: amount,
          })),
        },
        {
          ...point,
          symbolSize: 1,
          label: { ...point.label, position: 'inside' },
          // 同纬度相邻大区沿相反方向标记，保留省级冲突避让。
          data: points,
          labelLayout: { hideOverlap: !hasAreas || points.length > 7 },
        },
      ],
    };
  }
  if (
    new Set(points.map((p) => p.value.slice(0, 2).join())).size !==
    points.length
  )
    throw Error('点位重复，请核对地区或选择同一层级');
  if (v.kind === 'GEO_HEAT') {
    if (min < 0) throw Error('地理热力图需要非负数值');
    const size = v.pointSize ?? 14;
    // 打印只允许矢量图形。等值数据也使用渐变点，避免热力层按零跨度归一化。
    const vector = still || min === max;
    const heat = vector
      ? {
          ...point,
          silent: true,
          z: 2,
          symbolSize: 2 * (size + 13),
          label: { show: false },
          data: points.map((p) => ({
            ...p,
            itemStyle: {
              opacity:
                p.amount === 0
                  ? 0
                  : max === min
                    ? 0.75
                    : (0.95 * (p.amount - min)) / (max - min),
              color: {
                type: 'radial',
                x: 0.5,
                y: 0.5,
                r: 0.5,
                colorStops: [
                  { offset: 0, color },
                  { offset: 0.45, color: end },
                  { offset: 1, color: 'transparent' },
                ],
              },
            },
          })),
        }
      : {
          type: 'heatmap',
          coordinateSystem: 'geo',
          pointSize: size,
          blurSize: 13,
          minOpacity: 0,
          data: points,
        };
    return {
      ...base,
      visualMap: {
        ...scale,
        dimension: 2,
        seriesIndex: vector ? [1] : [0, 1],
        inRange: { ...scale.inRange, color: [end, color] },
      },
      series: [
        heat,
        {
          ...point,
          symbolSize: 11,
          itemStyle: { borderColor: paper, borderWidth: 1.4, opacity: 1 },
        },
      ],
    };
  }
  const moving = animate && !still && v.enabled !== false;
  const ripple = {
    ...point,
    type:
      moving && (v.kind === 'RIPPLE' || v.loop !== false)
        ? 'effectScatter'
        : 'scatter',
    rippleEffect: {
      scale: 1.85,
      number: 2,
      period: v.rippleSpeed ?? 3,
      color: end,
      brushType: 'stroke',
    },
  };
  if (v.kind === 'RIPPLE') return { ...base, series: [ripple] };
  const center = v.center?.trim() || '北京',
    origin = locations.get(center);
  if (!origin) throw Error('无法定位中心，请选择有效的省份、大区或城市');
  const outgoing = v.direction === 'OUT';
  const lines = points
    .filter((p) => p.value[0] !== origin[0] || p.value[1] !== origin[1])
    .map((p) => {
      const pos = p.value.slice(0, 2);
      const dx = pos[0]! - origin[0];
      const dy = pos[1]! - origin[1];
      // 接近竖直的路线少弯折，斜向路线向两侧展开。
      const bend = Math.max(
        0,
        Math.min(0.25, Math.abs(dx) / Math.hypot(dx, dy) - 0.28),
      );
      return {
        ...p,
        value: p.amount,
        coords: outgoing ? [origin, pos] : [pos, origin],
        lineStyle: {
          curveness: (outgoing ? 1 : -1) * Math.sign(dx) * bend,
          width:
            (v.lineWidth ?? 1.5) *
            (0.5 + (0.65 * Math.abs(p.amount)) / magnitude),
        },
      };
    });
  if (!lines.length) throw Error('飞线需要至少一个与中心不同的点位');
  return {
    ...base,
    geo: {
      ...geo,
      boundingCoords: pointBounds([...points.map((p) => p.value), origin]),
    },
    graphic: note(
      (outgoing ? '从' + center + '发出' : '汇入' + center) +
        (hasAreas || Object.hasOwn(areas, center)
          ? ' · 大区点位为示意中心'
          : ''),
    ),
    series: [
      {
        type: 'lines',
        coordinateSystem: 'geo',
        zlevel: 1,
        data: lines,
        symbol: ['none', 'arrow'],
        symbolSize: 5,
        lineStyle: { color, opacity: 0.78 },
        effect: {
          show: moving,
          loop: v.loop !== false,
          period: (v.duration ?? 3000) / 1000,
          trailLength: v.trail ?? 0.32,
          symbolSize: v.pointSize ?? 4,
          color: end,
        },
      },
      {
        ...ripple,
        zlevel: 2,
        symbolSize: (a: number[]) =>
          3 + 6 * Math.sqrt(Math.abs(a[2]!) / magnitude),
      },
      {
        type: 'scatter',
        coordinateSystem: 'geo',
        zlevel: 2,
        silent: true,
        data: [{ name: center, value: origin }],
        symbol: 'pin',
        symbolSize: 19,
        label: {
          show: points.length === lines.length,
          position: 'right',
          color: ink,
          textBorderColor: paper,
          textBorderWidth: 2,
          fontSize: chartFont(0.75),
          formatter: '{b}',
        },
        itemStyle: { color: end },
      },
    ],
  };
}
