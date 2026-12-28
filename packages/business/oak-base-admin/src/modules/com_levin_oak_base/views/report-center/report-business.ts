// 仅处理通过完整性和权限校验的展示列。每步返回新行，原始结果可用于前后对比。
export const operations = {
  FIRST: ['每人第一条', '人员标识', '发生时间'],
  LAST: ['每人最后一条', '人员标识', '发生时间'],
  REPURCHASE: [
    '首次后复购率（按人数，写入标识列）',
    '人员标识',
    '发生时间',
    '天内',
  ],
  REPEAT: ['首次后再次发生', '人员标识', '发生时间', '天内'],
  WITHIN: ['两次事件相距不超过', '起始日期', '结束日期', '天'],
  CONVERSION: ['期限内完成率（写入结束列）', '起始日期', '结束日期', '天'],
  DAYS: ['计算相隔天数（写入结束列）', '起始日期', '结束日期'],
  MINIMUM: ['保留达到门槛的记录', '数值列', '', '最少'],
  AVERAGE: ['按固定天数算日均（含无记录日）', '总额列', '', '天数'],
  MULTIPLE: ['高于基准的指定倍数', '当前值', '基准值', '倍'],
  DIFF: ['计算差额（写入第一列）', '原金额', '减去'],
  RATE: ['计算占比（写入第一列，%）', '部分', '全部'],
  BAND: ['按门槛分两档', '数值列', '', '分界值'],
  COUNT: ['按类别统计行数', '分组列', '写入列'],
  SUM: ['按类别合计', '分组列', '金额列'],
  PEOPLE: ['按类别统计去重人数', '分组列', '人员标识'],
  TOTAL: ['统计全部行数', '写入列'],
} as const;
export interface BusinessStep {
  op: keyof typeof operations;
  a: number;
  b: number;
  n: number;
  name: string;
  disabled?: boolean;
}
export function stepError(steps: BusinessStep[], width: number) {
  if (!Array.isArray(steps) || !steps.length || steps.length > 16)
    return '请设置 1 至 16 步';
  for (const [i, s] of steps.entries()) {
    if (
      !s ||
      !Object.hasOwn(operations, s.op) ||
      !s.name?.trim() ||
      s.name.length > 64 ||
      !Number.isInteger(s.n) ||
      s.n < 1 ||
      s.n > 1e9 ||
      [s.a, s.b].some((k) => !Number.isInteger(k) || k < 0 || k >= width) ||
      (operations[s.op][2] && s.a === s.b)
    )
      return (
        '请检查第 ' +
        (i + 1) +
        ' 步的名称、列和正整数参数，两个用途需选择不同列'
      );
  }
}
function date(value: unknown) {
  const raw = String(value);
  if (!/^\d{4}-\d\d-\d\d([ T]\d\d:\d\d(:\d\d(\.\d+)?)?)?$/.test(raw))
    throw Error('请选择未脱敏的日期或日期时间');
  const time = Date.parse(raw.replace(' ', 'T') + (raw.length > 10 ? 'Z' : ''));
  if (
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== raw.slice(0, 10)
  )
    throw Error('日期无效');
  return time;
}
// 对齐十进制小数位。金额差额、阈值比较和合计均不通过浮点加减。
function decimal(value: unknown) {
  const raw = String(value);
  if (!/^-?\d{1,38}(\.\d{1,20})?$/.test(raw))
    throw Error('请选择有效数值列，空值和脱敏值不能计算');
  return (
    BigInt(raw.replace('.', '')) *
    10n ** BigInt(20 - (raw.split('.')[1]?.length ?? 0))
  );
}
function format(v: bigint, scale = 20) {
  const raw = (v < 0n ? -v : v).toString().padStart(scale + 1, '0');
  const text =
    (v < 0n ? '-' : '') + raw.slice(0, -scale) + '.' + raw.slice(-scale);
  return scale === 2 ? text : text.replace(/\.?0+$/, '');
}
function ratio(a: bigint, b: bigint) {
  if (!b) return null;
  const x = (a < 0n ? -a : a) * 100n,
    y = b < 0n ? -b : b;
  return format(((x + y / 2n) / y) * (a < 0n !== b < 0n ? -1n : 1n), 2);
}
function apply(
  rows: unknown[][],
  { a, b, op, n }: BusinessStep,
  width: number,
) {
  const blank = (): unknown[] => Array(width).fill(null);
  const within = (r: unknown[]) =>
    r[a] != null &&
    r[b] != null &&
    date(r[b]) >= date(r[a]) &&
    date(r[b]) - date(r[a]) <= n * 86400000;
  if (op === 'TOTAL' || op === 'CONVERSION') {
    const row = blank();
    if (op === 'TOTAL') row[a] = rows.length;
    else
      row[b] = ratio(
        BigInt(rows.filter(within).length) * 100n,
        BigInt(rows.length),
      );
    return [row];
  }
  if (op === 'WITHIN') return rows.filter(within);
  if (op === 'MINIMUM') return rows.filter((r) => decimal(r[a]) >= decimal(n));
  if (op === 'MULTIPLE')
    return rows.filter((r) => decimal(r[a]) > decimal(r[b]) * BigInt(n));
  if (
    [
      'FIRST',
      'LAST',
      'REPURCHASE',
      'REPEAT',
      'COUNT',
      'SUM',
      'PEOPLE',
    ].includes(op)
  ) {
    const groups = new Map<unknown, unknown[][]>();
    for (const r of rows) {
      if (r[a] == null) throw Error('分组标识不能为空');
      if (!groups.has(r[a])) groups.set(r[a], []);
      groups.get(r[a])!.push(r);
    }
    const result: unknown[][] = [];
    for (const [key, list] of groups) {
      if (
        op === 'FIRST' ||
        op === 'LAST' ||
        op === 'REPEAT' ||
        op === 'REPURCHASE'
      ) {
        const dated = list
          .map((row) => ({ row, time: date(row[b]) }))
          .sort((x, y) => x.time - y.time);
        const first = dated[0]!;
        const match =
          op === 'FIRST'
            ? first
            : op === 'LAST'
              ? dated.at(-1)
              : dated.find(
                  (d) =>
                    d.time > first.time && d.time - first.time <= n * 86400000,
                );
        if (match) result.push(match.row);
      } else {
        const out = blank();
        out[a] = key;
        out[b] =
          op === 'COUNT'
            ? list.length
            : op === 'PEOPLE'
              ? new Set(list.map((r) => r[b]).filter((v) => v != null)).size
              : format(list.reduce((z, r) => z + decimal(r[b]), 0n));
        result.push(out);
      }
    }
    if (op === 'REPURCHASE') {
      const out = blank();
      out[a] = ratio(BigInt(result.length) * 100n, BigInt(groups.size));
      return [out];
    }
    return result;
  }
  return rows.map((row) => {
    const out = [...row];
    switch (op) {
      case 'DAYS':
        out[b] = (date(row[b]) - date(row[a])) / 86400000;
        break;
      case 'BAND':
        out[a] = (decimal(row[a]) >= decimal(n) ? '至少' : '低于') + n;
        break;
      case 'DIFF':
        out[a] = format(decimal(row[a]) - decimal(row[b]));
        break;
      case 'RATE':
        out[a] = ratio(decimal(row[a]) * 100n, decimal(row[b]));
        break;
      case 'AVERAGE':
        out[a] = ratio(decimal(row[a]), decimal(n));
        break;
      default:
        throw Error('不支持的步骤');
    }
    return out;
  });
}
export function runSteps(
  rows: unknown[][],
  steps: BusinessStep[],
  width = rows[0]?.length ?? 0,
  trace?: (name: string, before: number, after: number) => void,
) {
  const issue = stepError(steps, width);
  if (issue) throw Error(issue);
  return steps.reduce((current, s, i) => {
    if (s.disabled) return current;
    try {
      const next = apply(current, s, width);
      trace?.(s.name, current.length, next.length);
      return next;
    } catch (e) {
      throw Error(
        '第 ' + (i + 1) + ' 步「' + s.name + '」' + (e as Error).message,
      );
    }
  }, rows);
}
