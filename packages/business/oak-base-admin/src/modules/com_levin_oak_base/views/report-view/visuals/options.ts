/** 只持久化声明式图表样式，不携带查询语句、脚本、URL 或业务数据。 */
export type VisualKind =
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
  kind?: VisualKind;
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
