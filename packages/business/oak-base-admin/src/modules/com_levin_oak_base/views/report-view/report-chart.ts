type ChartType = 'BAR' | 'LINE' | 'PIE';
export const EMPTY_CATEGORY_LABEL = '（空）';
export const categoryLabel = (value: unknown) => value === null ? EMPTY_CATEGORY_LABEL : String(value);

/** 图表采用第一列分类、后续列数值；缺失或非法数值不能悄悄变成零。 */
export function chartData(
  type: ChartType,
  columns: string[],
  rows: unknown[][],
) {
  if (rows.length === 0) return { error: '暂无数据' } as const;
  if (columns.length < 2 || (type === 'PIE' && columns.length !== 2)) {
    return {
      error: '图表需要分类列和数值列，饼图需要且只能有一列数值',
    } as const;
  }
  const categories: string[] = [];
  const series = columns.slice(1).map(() => [] as number[]);
  let hasNullCategory = false;
  let hasEmptyLabel = false;
  for (const row of rows) {
    const category = row[0];
    if (
      row.length !== columns.length ||
      category === undefined ||
      (category !== null && !['boolean', 'number', 'string'].includes(typeof category)) ||
      (typeof category === 'number' && !Number.isFinite(category)) ||
      String(category).length > 256
    ) {
      return { error: '分类数据不适合绘制图表，请查看结果表格' } as const;
    }
    hasNullCategory ||= category === null;
    hasEmptyLabel ||= category === EMPTY_CATEGORY_LABEL;
    if (hasNullCategory && hasEmptyLabel) return { error: '分类显示值重复，请查看结果表格' } as const;
    categories.push(categoryLabel(category));
    for (let index = 1; index < columns.length; index += 1) {
      const value = row[index];
      let numeric = Number.NaN;
      if (typeof value === 'number') numeric = value;
      else if (
        typeof value === 'string' &&
        /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)
      ) {
        numeric = Number(value);
        // 非零十进制下溢到零会改变图表含义，保留原值供表格查看。
        if (numeric === 0 && /[1-9]/.test(value.split(/e/i)[0] || '')) {
          return { error: '数值精度超出图表范围，请查看结果表格' } as const;
        }
      }
      if (!Number.isFinite(numeric) || (type === 'PIE' && numeric < 0)) {
        return {
          error: '数值缺失或不适合绘制图表，请查看结果表格',
        } as const;
      }
      series[index - 1]?.push(numeric);
    }
  }
  if (type === 'PIE') {
    const values = series[0] || [];
    const total = values.reduce((sum, value) => sum + value, 0);
    if (!Number.isFinite(total)) {
      // 仅在总和溢出时等比例缩放；悬停仍读取原始数据而非缩放值。
      const maximum = Math.max(...values);
      const scaled = values.map((value) => value / maximum);
      if (scaled.some((value, index) => value === 0 && values[index] !== 0)) {
        return { error: '数值比例超出图表范围，请查看结果表格' } as const;
      }
      series[0] = scaled;
    }
  }
  // 不同分组可能只剩同一可见分类。用结果行号区分图例，绝不把原始值相加或写回表格。
  if (new Set(categories).size !== categories.length) {
    return { categories: categories.map((name, index) => `第${index + 1}行 · ${name}`), series } as const;
  }
  return { categories, series } as const;
}
