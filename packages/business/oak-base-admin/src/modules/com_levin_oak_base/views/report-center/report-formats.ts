import { currentSystemColor } from '../report-view/visuals/theme';
import { decimal } from '../report-view/report-number-format';
export type Kind = 'TEXT' | 'NUMBER' | 'BOOLEAN' | 'ENUM' | 'DATE' | 'DATETIME';
export type Scope = 'DETAIL' | 'SUBTOTAL' | 'TOTAL';
export interface Test {
  op: string;
  other?: string;
  values: string[];
}
export interface FormatRule {
  fieldId: string;
  type: Kind;
  tests: Test[];
  match: 'ALL' | 'ANY';
  scopes: Scope[];
  row: boolean;
  bold: boolean;
  icon: string;
  color: string;
  background: string;
  effect: 'NONE' | 'GRADIENT' | 'BAR';
  min: string;
  max: string;
  from: string;
  to: string;
}
export interface Paint {
  color?: string;
  background?: string;
  bold?: boolean;
  icon?: string;
  bar?: number;
  fill?: string;
}
export const operators: Record<string, string> = {
  EQ: '等于',
  NE: '不等于',
  LT: '小于',
  LE: '小于等于',
  GT: '大于',
  GE: '大于等于',
  BETWEEN: '区间（含边界）',
  IN: '属于',
  NOT_IN: '不属于',
  NULL: '为空',
  NOT_NULL: '非空',
  CONTAINS: '包含',
  PREFIX: '开头是',
  SUFFIX: '结尾是',
  EXPIRED: '已过期',
  NEXT: '未来 N 天',
  PAST: '过去 N 天',
};
export function options(type: Kind) {
  const date = type === 'DATE' || type === 'DATETIME';
  return [
    'EQ',
    'NE',
    ...(type === 'NUMBER' || date
      ? ['GT', 'GE', 'LT', 'LE', 'BETWEEN']
      : ['IN', 'NOT_IN']),
    ...(date
      ? ['EXPIRED', 'NEXT', 'PAST']
      : type === 'TEXT'
        ? ['CONTAINS', 'PREFIX', 'SUFFIX']
        : []),
    'NULL',
    'NOT_NULL',
  ];
}
export function newRule(fieldId: string, type: Kind): FormatRule {
  return {
    fieldId,
    type,
    tests: [{ op: 'NOT_NULL', values: [] }],
    match: 'ALL',
    scopes: ['DETAIL', 'SUBTOTAL', 'TOTAL'],
    row: false,
    bold: true,
    color: '#b42318',
    background: '#fee4e2',
    icon: '',
    effect: 'NONE',
    min: '0',
    max: '100',
    from: '#edf6ff',
    to: '#4096ff',
  };
}
function scaled(values: unknown[]) {
  const strings = values.map(decimal);
  if (strings.some((s) => !s)) return;
  const places = Math.max(...strings.map((s) => s!.split('.')[1]?.length ?? 0));
  return strings.map((s) => {
    const [w, f = ''] = s!.split('.');
    return BigInt(w! + f.padEnd(places, '0'));
  });
}
function dateValue(v: unknown, type: Kind) {
  const s = String(v);
  if (!/^\d{4}-\d\d-\d\d/.test(s)) return NaN;
  return new Date(type === 'DATE' ? s.slice(0, 10) + 'T00:00:00' : s).getTime();
}
export function compare(a: unknown, b: unknown, type: Kind) {
  if (a == null || b == null) return NaN;
  if (type === 'NUMBER') {
    const n = scaled([a, b]);
    return n ? Number(n[0]! - n[1]!) : NaN;
  }
  if (type === 'DATE' || type === 'DATETIME')
    return dateValue(a, type) - dateValue(b, type);
  return String(a) === String(b) ? 0 : 1;
}
function test(
  value: unknown,
  type: Kind,
  t: Test,
  ids: string[],
  row: unknown[],
  now: Date,
) {
  if (t.op === 'NULL') return value === null;
  if (t.op === 'NOT_NULL') return value != null;
  if (value == null) return false;
  const [one, two] = t.values;
  const b = t.other ? row[ids.indexOf(t.other)] : one;
  const text = String(value);
  switch (t.op) {
    case 'IN':
      return t.values.includes(text);
    case 'NOT_IN':
      return !t.values.includes(text);
    case 'CONTAINS':
      return text.includes(one!);
    case 'PREFIX':
      return text.startsWith(one!);
    case 'SUFFIX':
      return text.endsWith(one!);
    case 'EXPIRED':
    case 'NEXT':
    case 'PAST': {
      const start = new Date(now);
      if (type === 'DATE') start.setHours(0, 0, 0, 0);
      const n = dateValue(value, type);
      if (t.op === 'EXPIRED') return n < start.getTime();
      const end = new Date(start);
      end.setDate(end.getDate() + Number(one) * (t.op === 'NEXT' ? 1 : -1));
      return n >= Math.min(+start, +end) && n <= Math.max(+start, +end);
    }
  }
  const cmp = compare(value, b, type);
  if (Number.isNaN(cmp)) return false;
  switch (t.op) {
    case 'EQ':
      return cmp === 0;
    case 'NE':
      return cmp !== 0;
    case 'LT':
      return cmp < 0;
    case 'GT':
      return cmp > 0;
    case 'LE':
      return cmp <= 0;
    case 'GE':
      return cmp >= 0;
    case 'BETWEEN':
      return cmp >= 0 && compare(value, two, type) <= 0;
    default:
      return false;
  }
}
// 每次命中时才读取系统主色，保证普通单元格、整行、渐变和数据条使用同一颜色语义。
const fixedColor = /^#[0-9a-f]{6}$/i;
function formatColor(value: string, systemColor?: string) {
  const resolved =
    value === 'SYSTEM' ? (systemColor ?? currentSystemColor()) : value;
  return fixedColor.test(resolved) ? resolved : '';
}

// 后台打印任务不访问 DOM，复制颜色时使用任务创建时的主题色快照。
export function resolveFormatRules(
  rules: FormatRule[] | undefined,
  systemColor: string,
): FormatRule[] | undefined {
  return rules?.map((rule) => ({
    ...rule,
    color: formatColor(rule.color, systemColor),
    background: formatColor(rule.background, systemColor),
    from: formatColor(rule.from, systemColor),
    to: formatColor(rule.to, systemColor),
  }));
}

function paint(r: FormatRule, value: unknown): Paint {
  const result: Paint = {
    color: formatColor(r.color),
    background: formatColor(r.background),
    bold: r.bold,
    icon: r.icon,
  };
  if (r.effect === 'NONE' || !r.effect) return result;
  const numbers = scaled([value, r.min, r.max]);
  if (!numbers) return result;
  const [v, min, max] = numbers as [bigint, bigint, bigint];
  if (max <= min) return result;
  const pct = Math.max(
    0,
    Math.min(100, Number(((v - min) * 100n) / (max - min))),
  );
  const from = formatColor(r.from);
  const to = formatColor(r.to);
  if (!from || !to) return result;
  if (r.effect === 'BAR')
    return { ...result, bar: pct, fill: to, background: from };
  const channel = (hex: string, i: number) =>
    Number.parseInt(hex.slice(i, i + 2), 16);
  const background =
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          (channel(from, i) * (100 - pct) + channel(to, i) * pct) / 100,
        )
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  return { ...result, background };
}
export function evaluateFormats(
  rules: FormatRule[] | undefined,
  ids: string[] | null | undefined,
  row: unknown[],
  scope: Scope = 'DETAIL',
  now = new Date(),
): Paint[] {
  const result: Paint[] = [];
  if (!ids || !rules?.length) return result;
  for (const r of rules) {
    const index = ids.indexOf(r.fieldId);
    if (
      index < 0 ||
      row[index] === undefined ||
      !r.scopes.includes(scope) ||
      r.tests.some((t) => t.other && row[ids.indexOf(t.other)] === undefined)
    )
      continue;
    const matches = (t: Test) => test(row[index], r.type, t, ids, row, now);
    if (!(r.match === 'ALL' ? r.tests.every(matches) : r.tests.some(matches)))
      continue;
    const style = paint(r, row[index]);
    if (r.row)
      for (let i = 0; i < ids.length; i++)
        result[i] ??=
          i === index
            ? style
            : {
                color: style.color,
                bold: style.bold,
                background: formatColor(r.background),
              };
    else result[index] ??= style;
  }
  return result;
}
export function css(p?: Paint) {
  if (!p) return {};
  return {
    color: p.color || undefined,
    fontWeight: p.bold ? '700' : undefined,
    background:
      p.bar == null
        ? p.background || undefined
        : `linear-gradient(90deg, ${p.fill} ${p.bar}%, ${p.background} ${p.bar}%)`,
  };
}
export function ruleError(rule: FormatRule) {
  if (
    [rule.color, rule.background, rule.from, rule.to].some(
      (value) =>
        value != null &&
        value !== '' &&
        value !== 'SYSTEM' &&
        !fixedColor.test(value),
    )
  )
    return '请选择有效的条件格式颜色';
  if (rule.effect !== 'NONE' && (!rule.from || !rule.to))
    return '请设置下界和上界颜色';
  if (!rule.scopes.length || !rule.tests.length)
    return '请至少选择一个应用范围并添加条件';
  if (rule.effect !== 'NONE' && !(compare(rule.min, rule.max, 'NUMBER') < 0))
    return '数据条或渐变的上界必须大于下界';
  for (const t of rule.tests) {
    if (!options(rule.type).includes(t.op)) return '请选择有效操作符';
    if (t.other || ['NULL', 'NOT_NULL', 'EXPIRED'].includes(t.op)) continue;
    if (
      !t.values.length ||
      t.values.length > 100 ||
      t.values.some((v) => v.length > 256)
    )
      return '请填写有效比较值，最多 100 项';
    if (['NEXT', 'PAST'].includes(t.op)) {
      if (!/^[1-9]\d{0,3}$/.test(t.values[0]!))
        return '请填写 1 到 9999 的天数';
      continue;
    }
    if (
      t.values.some((v) =>
        rule.type === 'NUMBER'
          ? !/^[+-]?\d+(\.\d+)?$/.test(v)
          : rule.type === 'BOOLEAN'
            ? !['true', 'false'].includes(v)
            : Number.isNaN(compare(v, v, rule.type)),
      )
    )
      return '请按字段类型填写比较值';
    if (
      t.op === 'BETWEEN' &&
      !(compare(t.values[0], t.values[1], rule.type) <= 0)
    )
      return '区间起点不能大于终点';
  }
  return '';
}
