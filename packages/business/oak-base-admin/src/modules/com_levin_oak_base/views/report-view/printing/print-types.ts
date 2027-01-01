import type { PivotAxes } from '../../../api/report-definition-management-service';
import type {
  ReportFieldSelection,
  ReportRuntimePage,
  ReportRuntimeResult,
  SliceResponse,
} from '../report-runtime';
import type { Paint } from '../../report-center/report-formats';

export interface PrintTemplate {
  paper: 'A3' | 'A4' | 'A5' | 'Letter' | 'CUSTOM';
  direction: 'AUTO' | 'LANDSCAPE' | 'PORTRAIT';
  layout: 'ORIGINAL' | 'STACK' | 'EACH';
  width: number;
  height: number;
  margin: number;
  scale: number;
  font: number;
  headerFont: number;
  line: number;
  gray: boolean;
  background: boolean;
  showTitle: boolean;
  filters: boolean;
  pageNumbers: boolean;
  metadata: boolean;
  title: string;
  subtitle: string;
  company: string;
  logo: string;
  signatures: string;
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  footerLeft: string;
  footerCenter: string;
  footerRight: string;
  watermark: string;
  forced: boolean;
  opacity: number;
  angle: number;
}
export const defaults = (): PrintTemplate => ({
  paper: 'A4',
  direction: 'AUTO',
  layout: 'ORIGINAL',
  width: 210,
  height: 297,
  margin: 12,
  scale: 0,
  font: 10,
  headerFont: 10,
  line: 140,
  gray: false,
  background: true,
  showTitle: true,
  filters: true,
  pageNumbers: true,
  metadata: false,
  title: '',
  subtitle: '',
  company: '',
  logo: '',
  signatures: '',
  headerLeft: '',
  headerCenter: '',
  headerRight: '',
  footerLeft: '',
  footerCenter: '',
  footerRight: '',
  watermark: '',
  forced: false,
  opacity: 16,
  angle: -30,
});
export type Col = {
  id: string;
  width: number;
  repeat: boolean;
  blocked: boolean;
  hidden?: boolean;
};
export type PrintOptions = {
  groupBy?: string;
  splitSheets?: boolean;
  overlay?: boolean;
  mode: 'DATA' | 'CHART' | 'BOTH';
  breakBefore: boolean;
  columns: Col[];
};
export type Component = ReportRuntimePage['components'][number];
export type PrintSource = {
  component: Component;
  params: Record<string, string>;
  selection?: ReportFieldSelection;
  axes?: PivotAxes;
  result?: ReportRuntimeResult;
  pivotPage?: { start: number; size: number; closed: string[] };
  pie?: number;
};
export type DataFile = NonNullable<SliceResponse['file']>;
export type SourceData = PrintSource & {
  transferId?: string;
  key?: string;
  total?: number;
  file: DataFile;
  options: PrintOptions;
  current: boolean;
};
export type Values = {
  title: string;
  user: string;
  org: string;
  time: string;
  filters: string;
};
export type Cell = {
  text: string;
  paint?: Paint;
  span?: number;
  depth?: number;
};
export function printableGraph(c: Component) {
  return !!c.visual?.kind || ['BAR', 'LINE', 'PIE'].includes(c.type);
}

export type VisualChart = {
  gauge?: boolean;
  visual: import('../visuals/options').VisualStyle;
  rows: unknown[][];
  formats: DataFile['formats'];
};
export type SingleChart = {
  indicators: (VisualChart & { title: string })[];
};

/** 分页和静态绘图共用列数，窄纸张优先换行。 */
export function singleColumns(count: number, width: number) {
  return Math.min(count, Math.max(1, Math.floor(width / 134)));
}
export type Chart =
  | { symbol: string; color: string }
  | SingleChart
  | VisualChart
  | {
      props: import('../report-chart-option').ChartProps;
      multi?: import('../report-multidimensional-chart').MultidimensionalChartResult;
      value: { categories: string[]; series: (number | null)[][] };
    };
export type Part = {
  titleColor?: string;
  breaks?: number[];
  overlay?: boolean;
  title: string;
  columns: Col[];
  headers: Cell[][];
  rows: Cell[][];
  chart?: Chart;
  totals?: boolean[];
  breakBefore: boolean;
  left: number;
  share: number;
  band: number;
  image?: string;
  metric?: boolean;
};
export type Box = { x: number; y: number; w: number; h: number };
export type Draw = Box & {
  lines?: string[];
  size?: number;
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
  paint?: Paint;
  grid?: boolean;
  image?: string;
  chart?: Chart;
  angle?: number;
  opacity?: number;
};
export type Sheet = { color?: string; w: number; h: number; draw: Draw[] };
export type Job = {
  systemColor?: string;
  chartTheme?: import('../visuals/official-themes').ChartTheme;
  chartBackground?: import('../../../api/report-definition-management-service').ReportComponent['background'];
  themeColor?: string;
  color?: string;
  parts: SourceData[];
  template: PrintTemplate;
  values: Values;
  layout?: ReportRuntimePage['layoutRows'];
};
export const MAX_PAGES = 600;
export const MAX_BYTES = 80 * 1024 * 1024;
export function column(id: string): Col {
  return { id, width: 100, repeat: false, blocked: false };
}
export function optionsFor(component: Component): PrintOptions {
  const config = component.printOptions;
  const visual = component.visual;
  const ids = (component.outputFieldIds ?? []).filter(
    (_, i) =>
      visual?.kind !== 'SINGLE' ||
      visual.byRow ||
      visual.displays?.[i] !== 'HIDDEN',
  );
  const saved = config?.columns.filter((c) => ids.includes(c.id)) ?? [];
  return {
    mode: config?.mode ?? (component.showTable ? 'BOTH' : 'CHART'),
    breakBefore: !!config?.breakBefore,
    ...(component.sheet
      ? {
          groupBy: config?.groupBy,
          splitSheets: config?.splitSheets,
          overlay: config?.overlay,
        }
      : {}),
    columns: [
      ...saved.map((c) => ({ ...column(c.id), ...c })),
      ...ids.filter((id) => !saved.some((c) => c.id === id)).map(column),
    ],
  };
}
export function pageNumbers(text: string, total: number) {
  if (!text.trim()) return Array.from({ length: total }, (_, i) => i);
  const pages = new Set<number>();
  for (const part of text.replaceAll('，', ',').split(',')) {
    const m = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
    if (!m) throw Error('请填写页码，例如 1,3-5');
    const a = Number(m[1]),
      b = Number(m[2] ?? m[1]);
    if (a < 1 || a > b || b > total) throw Error('页码超出范围');
    for (let i = a; i <= b; i++) pages.add(i - 1);
  }
  return [...pages].sort((a, b) => a - b);
}
export function personal(t: PrintTemplate) {
  const {
    paper,
    direction,
    layout,
    width,
    height,
    margin,
    scale,
    font,
    headerFont,
    line,
    gray,
    background,
    showTitle,
    filters,
    pageNumbers,
    metadata,
  } = t;
  return {
    paper,
    direction,
    layout,
    width,
    height,
    margin,
    scale,
    font,
    headerFont,
    line,
    gray,
    background,
    showTitle,
    filters,
    pageNumbers,
    metadata,
  };
}
export function validate(t: PrintTemplate) {
  const limits = {
    width: [100, 600],
    height: [100, 600],
    margin: [3, 40],
    font: [7, 22],
    headerFont: [7, 22],
    line: [100, 220],
    opacity: [5, 80],
    angle: [-90, 90],
    scale: [50, 150],
  };
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    if (key === 'scale' && t.scale === 0) continue;
    const n = t[key];
    if (!Number.isInteger(n) || n < limits[key][0]! || n > limits[key][1]!)
      throw Error('请检查纸张尺寸、边距、字号、缩放和水印数值');
  }
  if (t.forced && !t.watermark.trim()) throw Error('请填写强制水印文字');
  if (
    !['A3', 'A4', 'A5', 'Letter', 'CUSTOM'].includes(t.paper) ||
    !['AUTO', 'LANDSCAPE', 'PORTRAIT'].includes(t.direction) ||
    !['STACK', 'ORIGINAL', 'EACH'].includes(t.layout)
  )
    throw Error('纸张设置无效');
  for (const s of [
    t.headerLeft,
    t.headerCenter,
    t.headerRight,
    t.footerLeft,
    t.footerCenter,
    t.footerRight,
    t.title,
    t.subtitle,
    t.company,
    t.watermark,
    t.signatures,
  ]) {
    if (
      typeof s !== 'string' ||
      s.length > 160 ||
      s
        .replace(
          /\$\{(报表名称|所属组织|当前用户|打印时间|筛选条件|当前页码|总页数)\}/g,
          '',
        )
        .includes('${')
    )
      throw Error('请检查打印文字和变量名称');
  }
}
export function validColumns(options: PrintOptions) {
  if (options.splitSheets && !options.groupBy) return false;
  if (
    options.groupBy &&
    !options.columns.some(
      (c) => c.id === options.groupBy && !c.blocked && !c.hidden,
    )
  )
    return false;
  return options.columns.every(
    (c) => Number.isInteger(c.width) && c.width >= 36 && c.width <= 480,
  );
}
