import type { ReportDataset, ReportDatasetField, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { analysisErrors } from './report-analysis';
import { validReportLiteral } from './report-literal';
import { noValue, operators } from './report-operators';

export function resultType(field: ReportDatasetField, catalog: ReportSourceCatalog) {
  if (['COUNT','UNIQUE'].includes(field.aggregation)) return 'INTEGER';
  if (field.aggregation === 'SUM' || field.aggregation === 'AVG') return 'DECIMAL';
  if (field.reduce) return 'DECIMAL';
  if (field.formulaType) return field.formulaType;
  return catalog.sources.find(s => s.id === field.source)?.fields.find(f => f.id === field.name)?.type;
}

export function resultOperators(type?: string) {
  return operators(type).filter(o => ['EQ','NE','GT','GE','LT','LE','IS_NULL','NOT_NULL'].includes(o.value));
}

export function resultErrors(dataset: ReportDataset, catalog: ReportSourceCatalog) {
  const errors: string[] = analysisErrors(dataset);
  const priorities = new Set<number>();
  for (const field of dataset.fields) {
    const p = field.sortPriority;
    if ((!field.sort && (p != null || field.nulls)) || (field.nulls && !['FIRST','LAST'].includes(field.nulls))
        || (p != null && (!Number.isInteger(p) || p < 1 || p > 64 || priorities.has(p)))) errors.push('请重新设置排序优先级和空值位置');
    if (p != null) priorities.add(p);
  }
  if (dataset.havingMatch && (!dataset.having?.length || !['ALL','ANY'].includes(dataset.havingMatch)))
    errors.push('请检查统计后筛选的组合方式');
  if (dataset.having?.length && (dataset.aggregationMode || dataset.root === 'dailyAccess' || dataset.having.length > 32))
    errors.push('统计后筛选最多 32 条，且需要数据库直接汇总');
  dataset.having?.forEach((condition,i) => {
    const field = dataset.fields.find(f => f.fieldId && f.fieldId === condition.fieldId && f.aggregation !== 'NONE');
    const type = field && resultType(field, catalog);
    if (!type) errors.push(`统计后筛选第 ${i+1} 条请重新选择指标`);
    else if (!resultOperators(type).some(o => o.value === condition.operator) ||
      (noValue(condition.operator) ? condition.literal != null : !validReportLiteral(condition.literal,type)))
      errors.push(`统计后筛选第 ${i+1} 条的比较值或操作符不符合指标类型`);
  });
  return errors;
}
