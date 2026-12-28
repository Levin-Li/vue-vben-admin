import { categoryLabel, chartData } from './report-chart';

export type MultidimensionalChartResult = { error: string } | {
  categories: string[];
  series: Array<{ key: string; name: string; metricIndex: number; values: Array<null | number>; rawValues: unknown[] }>;
};

/** 首维作为横轴，后续维度组合与指标共同确定系列；缺失组合保持空值。 */
export function multidimensionalChartData(columns: string[], rows: unknown[][], dimensionCount: number): MultidimensionalChartResult {
  if (!Number.isInteger(dimensionCount) || dimensionCount < 1 || dimensionCount >= columns.length)
    return { error: '图表维度或指标不可用' } as const;
  if (!rows.length) return { error: '暂无数据' } as const;
  const metricNames = columns.slice(dimensionCount);
  const categories: string[] = [];
  const categoryKeys = new Map<string, number>();
  const displayKeys = new Map<string, string>();
  const series = new Map<string, { name: string; metricIndex: number; values: Map<number, number>; rawValues: Map<number, unknown> }>();
  const seriesNames = new Map<string, string>();
  for (const row of rows) {
    if (row.length !== columns.length) return { error: '图表数据列数不一致' } as const;
    const dimensions = row.slice(0, dimensionCount);
    if (dimensions.some((value) => value === undefined || (value !== null && !['string', 'number', 'boolean'].includes(typeof value))
      || (typeof value === 'number' && !Number.isFinite(value)) || String(value).length > 256))
      return { error: '分类数据不适合绘制图表，请查看结果表格' } as const;
    const parsed = chartData('LINE', [columns[0]!, ...metricNames], [[dimensions[0], ...row.slice(dimensionCount)]]);
    if ('error' in parsed) return { error: parsed.error || '图表数据不可用' };
    const axisKey = JSON.stringify(dimensions[0]);
    const axisLabel = categoryLabel(dimensions[0]);
    const priorKey = displayKeys.get(axisLabel);
    if (priorKey && priorKey !== axisKey) return { error: '分类显示值重复，请查看结果表格' } as const;
    displayKeys.set(axisLabel, axisKey);
    if (!categoryKeys.has(axisKey)) { categoryKeys.set(axisKey, categories.length); categories.push(axisLabel); }
    const axisIndex = categoryKeys.get(axisKey)!;
    const group = dimensions.slice(1);
    for (let index = 0; index < metricNames.length; index += 1) {
      const key = JSON.stringify([group, index]);
      let item = series.get(key);
      if (!item) {
        const name = [...group.map(categoryLabel), metricNames[index]!].join(' · ');
        if (seriesNames.has(name) && seriesNames.get(name) !== key) return { error: '图表系列名称重复，请调整字段名称' } as const;
        seriesNames.set(name, key);
        item = { name, metricIndex: index, values: new Map(), rawValues: new Map() };
        series.set(key, item);
      }
      if (item.values.has(axisIndex)) return { error: '图表分组结果重复' } as const;
      item.values.set(axisIndex, parsed.series[index]![0]!);
      item.rawValues.set(axisIndex, row[dimensionCount + index]);
    }
    if (series.size > 100) return { error: '图表系列过多，请缩小筛选范围' } as const;
  }
  return { categories, series: [...series.entries()].map(([key, item]) => ({ key, name: item.name,
    metricIndex: item.metricIndex, values: categories.map((_, index) => item.values.get(index) ?? null),
    rawValues: categories.map((_, index) => item.rawValues.get(index) ?? null) })) } as const;
}

// 数据库按横轴分类计算每个指标的比率。此处仅把每行的指标值映射到相应图形位置。
export function percentageSeries(
  rows: unknown[][], cells: Record<string,string>[] | undefined,
  dimensions:number, metrics:number[], multi?: MultidimensionalChartResult,
) {
  if(!cells || cells.length!==rows.length || multi&&'error' in multi)return;
  const positions=new Map<string,number>();
  if(multi)rows.forEach((row,i)=>positions.set(JSON.stringify([categoryLabel(row[0]),row.slice(1,dimensions)]),i));
  function value(row:number,index:number){
    const text=cells?.[row]?.['percent'+index];
    if(text==='')return null;
    if(typeof text!=='string'||!/^\d+(?:\.\d+)?$/.test(text)||Number(text)>100)throw Error('数据库占比不可用');
    return Number(text);
  }
  try{
    return multi ? multi.series.map(s=>multi.categories.map(label=>{
      const row=positions.get(JSON.stringify([label,JSON.parse(s.key)[0]]));
      return row===undefined?null:value(row,metrics[s.metricIndex]!);
    })) : metrics.map(index=>rows.map((_,i)=>value(i,index)));
  }catch{return;}
}
