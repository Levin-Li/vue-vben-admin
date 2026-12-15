import type { ReportDatasetFilter, ReportSourceField } from '../../api/report-definition-management-service';
import { validReportLiteral } from './report-literal';

export type Operator = ReportDatasetFilter['operator'];
const labels: Record<Operator, string> = {
  EQ: '等于', NE: '不等于', GT: '大于', GE: '大于等于', LT: '小于', LE: '小于等于',
  PREFIX: '开头是', SUFFIX: '结尾是', CONTAINS: '包含', IS_NULL: '为空', NOT_NULL: '非空',
  ONE_OF: '属于其中之一（IN）', NOT_IN: '不属于（NOT IN）', IN: '属于授权组织',
};
export const noValue = (op?: string) => op === 'IS_NULL' || op === 'NOT_NULL';
export const manyValues = (op?: string) => op === 'ONE_OF' || op === 'NOT_IN';
export function operators(type?: string, external = false) {
  const keys: Operator[] = ['EQ','NE'];
  if (['DATE','DATETIME','INTEGER','DECIMAL'].includes(type ?? '')) keys.push('GT','GE','LT','LE');
  if (!external) {
    if (type === 'STRING') keys.push('CONTAINS','PREFIX','SUFFIX');
    if (type !== 'ORGANIZATION') keys.push('ONE_OF','NOT_IN');
    keys.push('IS_NULL','NOT_NULL');
  }
  return keys.map(value => ({ value, label: labels[value] }));
}
export function valueOptions(field?: ReportSourceField) {
  return field?.type === 'BOOLEAN' ? [{ label: '是', value: 'true' }, { label: '否', value: 'false' }]
    : field?.type === 'ENUM' ? field.choices : undefined;
}
export function validFixed(field: ReportSourceField, filter: ReportDatasetFilter, external = false, branch = false) {
  const op = filter.operator;
  if (filter.parameter || filter.boundary || filter.context || !operators(field.type, external).some(o => o.value === op)) return false;
  if (noValue(op)) return filter.literal == null && !filter.literals;
  const valid = (value: string) => field.type === 'ENUM' ? field.choices?.some(c => c.value === value)
    : validReportLiteral(value, field.type);
  if (manyValues(op)) return filter.literal == null && !!filter.literals?.length && filter.literals.length <= 100
    && new Set(filter.literals).size === filter.literals.length && filter.literals.every(valid);
  return !filter.literals && filter.literal != null && !!valid(filter.literal)
    && (branch || !['PREFIX','SUFFIX','CONTAINS'].includes(op) || !/[%_\\]/.test(filter.literal));
}
