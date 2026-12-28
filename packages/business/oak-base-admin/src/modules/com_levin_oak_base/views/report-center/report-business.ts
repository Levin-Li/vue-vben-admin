// 前端只声明业务步骤与配置约束。执行及统计交给数据库。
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
