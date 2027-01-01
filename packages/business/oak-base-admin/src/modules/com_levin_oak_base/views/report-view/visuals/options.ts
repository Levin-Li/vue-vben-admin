import { seriesPalette } from './series-theme';
import { currentSystemColor } from './theme';
import type { ReportNumberFormat } from '../report-number-format';

/** 只持久化声明式图表样式，不携带查询语句、脚本、URL 或业务数据。 */
export const singleDisplays = {
  CARD: '指标卡',
  NUMBER: '数字',
  FLIP: '数字翻牌器',
  DIAL: '指针仪表盘',
  GAUGE: '百分比仪表盘',
  RING: '进度环',
  PROGRESS: '进度条',
  LIQUID: '水球图',
  HIDDEN: '隐藏',
} as const;
export type SingleDisplay = keyof typeof singleDisplays;

export type VisualKind =
  | 'SINGLE'
  | 'CARD'
  | 'FLIP'
  | 'DIAL'
  | 'RING'
  | 'PROGRESS'
  | 'LIQUID'
  | 'CHINA'
  | 'GEO_HEAT'
  | 'FLIGHT'
  | 'RIPPLE'
  | 'CALENDAR'
  | 'MATRIX'
  | 'RANK'
  | 'ROSE'
  | 'SUNBURST'
  | 'SANKEY'
  | 'NETWORK'
  | 'STEP'
  | 'BOX';
export interface VisualStyle {
  lineVariant?: 'line-simple'|'line-smooth'|'area-basic'|'line-stack'|'area-stack'|'area-stack-gradient';
  chartTheme?: import('./official-themes').ChartTheme;
  /** 渲染阶段的实际底色，不持久化。 */
  surfaceColor?: string;
  /** 渲染时解析的报表主题，不存入组件定义。 */
  themeColor?: string;
  kind?: VisualKind;
  displays?: SingleDisplay[];
  itemStyles?: SingleItemStyle[];
  byRow?: boolean;
  enabled?: boolean;
  duration?: number;
  delay?: number;
  easing?: 'linear' | 'cubicOut' | 'cubicInOut' | 'bounceOut';
  effect?: 'AUTO' | 'FADE' | 'GROW';
  onRefresh?: boolean;
  onSwitch?: boolean;
  loop?: boolean;
  color?: string;
  endColor?: string;
  prefix?: string;
  suffix?: string;
  unit?: string;
  icon?: 'money' | 'orders' | 'users' | 'trend' | 'target';
  min?: number;
  max?: number;
  trend?: boolean;
  yoy?: boolean;
  mom?: boolean;
  flipDirection?: 'UP' | 'DOWN';
  digits?: number;
  center?: string;
  direction?: 'IN' | 'OUT';
  trail?: number;
  lineWidth?: number;
  pointSize?: number;
  rippleSpeed?: number;
  barWidth?: number;
  barGap?: number;
  radius?: number;
  gradient?: boolean;
  limit?: number;
  year?: number;
}
export type SingleItemStyle = Pick<
  VisualStyle,
  | 'color'
  | 'endColor'
  | 'min'
  | 'max'
  | 'digits'
  | 'flipDirection'
  | 'icon'
  | 'unit'
  | 'prefix'
  | 'suffix'
  | 'enabled'
  | 'duration'
  | 'delay'
  | 'easing'
  | 'effect'
  | 'loop'
  | 'onRefresh'
  | 'onSwitch'
>;

export function defaultDuration(kind: string) {
  if (kind === 'FLIGHT') return 3000;
  if (kind === 'RANK') return 1000;
  if (['FLIP', 'LIQUID', 'AREA', 'STEP', 'LINE'].includes(kind)) return 2000;
  if (
    ['BAR', 'STACK', 'PERCENT', 'HORIZONTAL', 'BUBBLE', 'SCATTER'].includes(
      kind,
    )
  )
    return 1200;
  return 1500;
}
export const kinds: Record<VisualKind, [string, string, string[]]> = {
  SINGLE: ['单值组合图', '指标', []],
  CARD: ['指标卡', '指标', ['主指标']],
  FLIP: ['数字翻牌器', '指标', ['主指标']],
  DIAL: ['指针仪表盘', '指标', ['主指标']],
  RING: ['进度环', '指标', ['主指标']],
  PROGRESS: ['进度条', '指标', ['主指标']],
  LIQUID: ['水球图', '指标', ['主指标']],
  CHINA: ['中国分区地图', '地图', ['地区', '数值']],
  GEO_HEAT: ['地理热力图', '地图', ['地区', '数值']],
  RIPPLE: ['涟漪地图', '地图', ['地区', '数值']],
  FLIGHT: ['动态飞线地图', '地图', ['地区', '数值']],
  CALENDAR: ['日历热力图', '热力', ['日期', '数值']],
  MATRIX: ['矩阵热力图', '热力', ['横轴', '纵轴', '数值']],
  RANK: ['动态排名', '对比', ['分类', '数值']],
  ROSE: ['玫瑰图', '占比', ['分类', '数值']],
  SUNBURST: ['旭日图', '占比', ['上级', '下级', '数值']],
  SANKEY: ['桑基图', '关系', ['来源', '去向', '数值']],
  NETWORK: ['关系网络图', '关系', ['来源', '去向', '数值']],
  STEP: ['阶梯折线图', '趋势', ['分类', '数值']],
  BOX: [
    '箱线图',
    '统计',
    ['分组', '最小值', '下四分位', '中位数', '上四分位', '最大值'],
  ],
};
export function roles(v: VisualStyle) {
  if (!v.kind) return [];
  if (v.kind === 'SINGLE')
    return (v.displays ?? []).map((_, i) => '第' + (i + 1) + '项');
  const result = [...kinds[v.kind][2]];
  if (kinds[v.kind][1] === '指标') {
    if (v.yoy) result.push('同比值');
    if (v.mom) result.push('环比值');
  }
  return result;
}
export function motion(
  v: VisualStyle,
  mode: string,
  still = false,
  update = false,
) {
  const duration = v.duration ?? defaultDuration(v.kind || mode);
  const easing = v.easing ?? 'cubicOut';
  return {
    animation:
      !still && v.enabled !== false && (!update || v.onRefresh !== false),
    animationDuration: duration,
    animationDelay: v.delay ?? 0,
    animationEasing: easing,
    animationDurationUpdate: duration,
    animationEasingUpdate: easing,
    animationThreshold: 5000,
  };
}

// ECharts 的画布字号只接受像素，脱离浏览器打印时按基准字号换算。
export function chartFont(rem: number) {
  const size =
    typeof document === 'undefined'
      ? 16
      : Number.parseFloat(
          document.defaultView?.getComputedStyle(document.documentElement)
            .fontSize ?? '',
        );
  return (size || 16) * rem;
}

// 色板按原始位置循环，隐藏某一项不会改变相邻项目的颜色。
const palette = [
  ['#3659D9', '#659DFF'],
  ['#087F79', '#2CC8A1'],
  ['#7650C9', '#B084EE'],
  ['#C45B1A', '#F5A441'],
  ['#147DAF', '#50BDD4'],
  ['#68713B', '#ADC358'],
] as const;

export function singlePalette(index: number) {
  const [color, endColor] = palette[index % palette.length]!;
  return { color, endColor };
}

export function singleStyle(visual: VisualStyle, index: number): VisualStyle {
  const display = visual.displays?.[index] ?? 'CARD';
  const { displays, itemStyles, ...style } = visual;
  const colors = visual.chartTheme || visual.themeColor ? seriesPalette(visual) : undefined;
  const result: VisualStyle = {
    ...(colors ? colors[index % colors.length] : singlePalette(index)),
    ...style,
    ...itemStyles?.[index],
    kind:
      display === 'GAUGE'
        ? 'DIAL'
        : display === 'HIDDEN' || display === 'NUMBER'
          ? undefined
          : display,
  };
  if (display === 'GAUGE')
    Object.assign(result, { min: 0, max: 100, unit: '%' });
  if (display === 'NUMBER') delete result.icon;
  return result;
}

// 只改变显示方向，不对结果做二次统计或排序。序号在隐藏前确定。
export function singleItems(
  visual: VisualStyle,
  columns: string[],
  rows: unknown[][],
  formats?: ReportNumberFormat[],
) {
  const byRow = !!visual.byRow;
  if (
    !columns.length ||
    (byRow &&
      (columns.length !== 2 ||
        rows.some((row) => !String(row[0] ?? '').trim()))) ||
    rows.some((row) => row.length !== columns.length)
  )
    return [];
  const total = byRow ? rows.length : columns.length;
  return Array.from({ length: total }, (_, index) => index).flatMap((index) => {
    const display = visual.displays?.[index] ?? 'CARD';
    if (display === 'HIDDEN') return [];
    const col = byRow ? columns.length - 1 : index;
    const row = rows[index];
    const label = byRow ? row?.[0] : columns[col];
    const title = String(label ?? '').trim() || '第 ' + (index + 1) + ' 项';
    const format = formats?.[col];
    const style = singleStyle(visual, index);
    if (
      format &&
      format.kind !== 'PLAIN' &&
      (format.unit || format.kind === 'MONEY')
    )
      delete style.unit;
    if (byRow) delete style.trend;
    return [
      {
        index,
        title,
        visual: style,
        rows: byRow ? [[row?.[col]]] : rows.map((values) => [values[col]]),
        formats: format ? [format] : [],
      },
    ];
  });
}

/** 只在送入绘图器前解析动态色，保留原配置和位置。 */
export function resolveVisualColors(visual: VisualStyle, systemColor = currentSystemColor()): VisualStyle {
  const resolve = <T extends SingleItemStyle>(value: T): T => ({
    ...value,
    ...(value.color === 'SYSTEM' ? { color: systemColor } : {}),
    ...(value.endColor === 'SYSTEM' ? { endColor: systemColor } : {}),
  });
  const next = resolve(visual);
  if (visual.itemStyles) next.itemStyles = visual.itemStyles.map(resolve);
  return next;
}
