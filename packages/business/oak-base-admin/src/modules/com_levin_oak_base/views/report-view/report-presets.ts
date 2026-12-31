import type {
  ReportRuntimePage,
  createReportRuntime,
  ReportFieldSelection,
} from './report-runtime';
import type {
  ReportParameter,
  PivotAxes,
} from '../../api/report-definition-management-service';

type State = ReturnType<typeof createReportRuntime>['state'];
export const periods = {
  TODAY: '今天',
  YESTERDAY: '昨天',
  WEEK: '本周',
  PREV_WEEK: '上周',
  MONTH: '本月',
  PREV_MONTH: '上月',
  QUARTER: '本季度',
  PREV_QUARTER: '上季度',
  YEAR: '本年',
  PREV_YEAR: '去年',
  DAYS: '最近 N 天',
  MONTHS: '最近 N 个月',
  MTD: '本月初至今',
  ROLLING_MONTHS: '近 N 个月',
};
export interface Period {
  kind: keyof typeof periods;
  n?: number;
}
export const rangeShortcuts: {label:string;period:Period}[] = [
  {label:'今天',period:{kind:'TODAY'}},
  ...[7,15,30,60].map(n=>({label:'最近 '+n+' 天',period:{kind:'DAYS' as const,n}})),
  {label:'本月',period:{kind:'MONTH'}},
  {label:'近半年',period:{kind:'ROLLING_MONTHS',n:6}},
  {label:'近一年',period:{kind:'ROLLING_MONTHS',n:12}},
];
export type Dynamic = Record<string, Period>;
export interface Snapshot {
  version: string;
  signature: string;
  values: Record<string, string>;
  dynamic: Dynamic;
  selections?: Record<string, ReportFieldSelection>;
  pivots?: Record<string, PivotAxes>;
}
export interface Preset {
  id: string;
  name: string;
  pinned: boolean;
  snapshot: Snapshot;
}
export interface Collection {
  items: Preset[];
  queryMode?:'AUTO'|'MANUAL';
  defaultId?: string;
}
const invalid = () =>
  new Error(
    '报表版本、字段权限或筛选条件已变化。请检查方案后重新保存，或恢复设计默认值。',
  );
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
function dateText(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}
export function resolvePeriod(period: Period, type: string, now = new Date()) {
  const { kind, n = 1 } = period;
  if (
    !Object.hasOwn(periods, kind) ||
    !Number.isInteger(n) ||
    n < 1 ||
    n > 1200 ||
    !['DATE', 'DATETIME', 'DATE_RANGE', 'DATETIME_RANGE'].includes(type)
  )
    throw invalid();
  const y = now.getFullYear(),
    m = now.getMonth(),
    day = now.getDate();
  const at = (month: number, date: number) => new Date(y, month, date);
  let start = at(m, day),
    end = at(m, day);
  const prev = kind.startsWith('PREV_') ? 1 : 0;
  if (kind === 'ROLLING_MONTHS') {
    const last = at(m-n+1,0).getDate();
    start = at(m-n, Math.min(day,last)+1);
  } else if (kind === 'YESTERDAY') start = end = at(m, day - 1);
  else if (kind.endsWith('WEEK')) {
    const monday = day - ((now.getDay() + 6) % 7) - prev * 7;
    start = at(m, monday);
    end = at(m, monday + 6);
  } else if (
    kind.endsWith('MONTH') ||
    kind.endsWith('QUARTER') ||
    kind.endsWith('YEAR')
  ) {
    const length = kind.endsWith('MONTH')
      ? 1
      : kind.endsWith('QUARTER')
        ? 3
        : 12;
    const begin = (Math.floor(m / length) - prev) * length;
    start = at(begin, 1);
    end = at(begin + length, 0);
  } else if (kind === 'DAYS') start = at(m, day - n + 1);
  else if (kind === 'MONTHS') start = at(m - n + 1, 1);
  else if (kind === 'MTD') start = at(m, 1);
  const time = type.startsWith('DATETIME');
  const first = dateText(start) + (time ? 'T00:00:00' : '');
  return type.endsWith('_RANGE')
    ? first + '/' + dateText(end) + (time ? 'T23:59:59' : '')
    : first;
}
export function parameters(page: ReportRuntimePage) {
  return [
    ...page.parameters,
    ...page.components.flatMap((c) =>
      (c.localParameters ?? []).map((p) => ({ ...p, owner: c.id })),
    ),
  ];
}
function signature(page: ReportRuntimePage) {
  return JSON.stringify([
    parameters(page).map((p) => [
      p.owner,
      p.key,
      p.type,
      p.required,
      p.choices?.map((c) => c.value),
    ]),
    page.components.map((c) => [
      c.id,
      c.outputRestricted,
      c.outputFieldIds,
      c.chartSelection?.dimensions.map((f) => f.id),
      c.chartSelection?.metrics.map((f) => f.id),
    ]),
  ]);
}
export function capturePreset(
  page: ReportRuntimePage,
  state: State,
  dynamic: Dynamic,
  layout: boolean,
  omitFixedDates = false,
): Snapshot {
  const values: Record<string, string> = { ...state.parameters };
  for (const local of Object.values(state.localParameters))
    for (const [key, value] of Object.entries(local)) values[key] = value;
  for (const item of state.linked?.values ?? []) {
    if (item.previous === undefined) delete values[item.key];
    else values[item.key] = item.previous;
  }
  if (omitFixedDates) {
    for (const p of parameters(page)) if (p.type.startsWith('DATE')) delete values[p.key];
  }
  for (const key of Object.keys(dynamic)) delete values[key];
  const snapshot: Snapshot = {
    version: page.snapshotId ?? '',
    signature: signature(page),
    values,
    dynamic: clone(dynamic),
  };
  if (layout) {
    snapshot.selections = clone(state.selections);
    snapshot.pivots = clone(state.pivots);
  }
  resolvePreset(page, omitFixedDates ? withDateDefaults(page, snapshot) : snapshot);
  return snapshot;
}
function valid(p: ReportParameter, value: string) {
  if (typeof value !== 'string' || value.length > 256 || !value.trim())
    return false;
  switch (p.type) {
    case 'BOOLEAN':
      return ['true', 'false'].includes(value);
    case 'NUMBER':
      return /^[+-]?\d+([.]\d+)?$/.test(value);
    case 'TIME_GRAIN':
    case 'ENUM':
      return p.choices?.some((option) => option.value === value);
    case 'DATE':
    case 'DATETIME':
    case 'DATE_RANGE':
    case 'DATETIME_RANGE': {
      const parts = value.split('/');
      return (
        parts.length === (p.type.endsWith('RANGE') ? 2 : 1) &&
        parts.every((part) => {
          const re = p.type.startsWith('DATETIME')
            ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/
            : /^\d{4}-\d{2}-\d{2}$/;
          return (
            re.test(part) &&
            Number.isFinite(Date.parse(part)) &&
            dateText(new Date(part.slice(0, 10) + 'T00:00:00')) ===
              part.slice(0, 10)
          );
        }) &&
        (!parts[1] || parts[0]! <= parts[1])
      );
    }
    default:
      return true;
  }
}
export function resolvePreset(
  page: ReportRuntimePage,
  s: Snapshot,
  now = new Date(),
) {
  if (
    !s ||
    s.version !== (page.snapshotId ?? '') ||
    s.signature !== signature(page) ||
    !s.values ||
    !s.dynamic
  )
    throw invalid();
  const params = parameters(page);
  const shared: Record<string, string> = {};
  const locals: Record<string, Record<string, string>> = Object.fromEntries(
    page.components.map((c) => [c.id, {}]),
  );
  for (const k of [...Object.keys(s.values), ...Object.keys(s.dynamic)])
    if (!params.some((p) => p.key === k)) throw invalid();
  for (const p of params) {
    const v = Object.hasOwn(s.dynamic, p.key)
      ? resolvePeriod(s.dynamic[p.key]!, p.type, now)
      : Object.hasOwn(s.values, p.key)
        ? s.values[p.key]
        : undefined;
    // 待钻取的明细表允许保持未选状态，运行器会拦截缺少必填条件的组件。
    const waitingForClick =
      p.owner &&
      page.components.some((c) =>
        c.interactions?.some((a) => a.target === p.owner && a.key === p.key),
      );
    if (v === undefined) {
      if (p.required && !waitingForClick) throw invalid();
      continue;
    }
    if (!valid(p, v)) throw invalid();
    (p.owner ? locals[p.owner]! : shared)[p.key] = v;
  }
  for (const [id, sel] of Object.entries(s.selections ?? {})) {
    const component = page.components.find((c) => c.id === id);
    const config = component?.chartSelection;
    if (
      !config ||
      !Array.isArray(sel.dimensions) ||
      !Array.isArray(sel.metrics) ||
      new Set([...sel.dimensions, ...sel.metrics]).size !==
        sel.dimensions.length + sel.metrics.length ||
      (component?.type === 'PIE' && sel.metrics.length !== 1) ||
      !sel.dimensions.length ||
      !sel.metrics.length ||
      (!config.multiDimension && sel.dimensions.length !== 1) ||
      sel.dimensions.some((f) => !config.dimensions.some((d) => d.id === f)) ||
      sel.metrics.some((f) => !config.metrics.some((d) => d.id === f)) ||
      config.requiredFields?.some(
        (f) => ![...sel.metrics, ...sel.dimensions].includes(f),
      )
    )
      throw invalid();
  }
  for (const [id, pivot] of Object.entries(s.pivots ?? {})) {
    const component = page.components.find((c) => c.id === id);
    const ids = [...pivot.rowIds, ...pivot.columnIds, ...pivot.metricIds];
    if (
      !component ||
      component.type !== 'TABLE' ||
      component.outputRestricted ||
      !Array.isArray(pivot.rowIds) ||
      !Array.isArray(pivot.columnIds) ||
      !Array.isArray(pivot.metricIds) ||
      pivot.rowIds.length > 3 ||
      pivot.columnIds.length > 3 ||
      !pivot.rowIds.length ||
      !pivot.metricIds.length ||
      new Set(ids).size !== ids.length ||
      ids.some(
        (i) =>
          typeof i !== 'string' ||
          String(Number(i)) !== i ||
          !/^\d+$/.test(i) ||
          Number(i) >= component.columns.length,
      )
    )
      throw invalid();
  }
  return {
    shared,
    locals,
    selections: clone(s.selections ?? {}),
    pivots: clone(s.pivots ?? {}),
  };
}


// 补入本次打开时的日期初值，绝不从本地记录读取固定日期、图表布局或排序。
export function withDateDefaults(page: ReportRuntimePage, snapshot: Snapshot): Snapshot {
  const values = { ...snapshot.values };
  for (const p of parameters(page)) {
    if (!p.type.startsWith('DATE')) continue;
    delete values[p.key];
    if (!Object.hasOwn(snapshot.dynamic, p.key) && p.defaultValue) values[p.key] = p.defaultValue;
  }
  return { signature:snapshot.signature, version:snapshot.version, values, dynamic:snapshot.dynamic };
}
