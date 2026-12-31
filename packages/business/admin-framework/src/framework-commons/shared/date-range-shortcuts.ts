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
  {label:'昨天',period:{kind:'YESTERDAY'}},
  {label:'本周',period:{kind:'WEEK'}},
  {label:'本月',period:{kind:'MONTH'}},
  {label:'本季度',period:{kind:'QUARTER'}},
  ...[7,15,30,60].map(n=>({label:'最近 '+n+' 天',period:{kind:'DAYS' as const,n}})),
  {label:'近半年',period:{kind:'ROLLING_MONTHS',n:6}},
  {label:'近一年',period:{kind:'ROLLING_MONTHS',n:12}},
];
export function dateText(d: Date) {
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
    throw new Error('日期范围无效');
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
