import type { ReportDataset, ReportPageDesign, ReportParameter, ReportParameterType, ReportSourceCatalog } from '../../api/report-definition-management-service';

import { isExternalReportDataSource } from './report-source-kind';

export function enumSignature(choices: Array<{ label: string; value: string }> = []) {
  return JSON.stringify([...new Set(choices.map(({ value, label }) => JSON.stringify([value, label])))].sort());
}

// 外部表不声明本项目的业务类型，由设计者明确将文本列绑定到组织选择器。
export function acceptsParameter(sourceId: string | undefined, type: string | undefined, target: ReportParameterType) {
  return type === target || (type === 'TEXT' && target === 'ORGANIZATION' && isExternalReportDataSource(sourceId));
}

export interface DatasetParameterChoice { enumKey?: string; datasetId: string; localKey: string; label: string; type: ReportParameterType; boundary?: 'START' | 'END' }
const fieldTypes: Record<string, ReportParameterType> = {
  STRING: 'TEXT', INTEGER: 'NUMBER', DECIMAL: 'NUMBER', BOOLEAN: 'BOOLEAN', DATE: 'DATE', DATETIME: 'DATETIME', ORGANIZATION: 'ORGANIZATION', ENUM: 'ENUM',
};

/** 只列出数据集显式开放的参数，固定值与身份范围不能变成用户输入。 */
export function datasetParameterChoices(dataset: ReportDataset, catalog: ReportSourceCatalog): DatasetParameterChoice[] {
  const options = new Map<string, DatasetParameterChoice>();
  const invalid = new Set<string>();
  for (const filter of dataset.filters) {
    if (!filter.parameter || invalid.has(filter.parameter)) continue;
    const source = (catalog.conditionSources ?? catalog.sources).find((item) => item.id === filter.source);
    const field = source?.fields.find((item) => item.id === filter.name);
    let type = field && fieldTypes[field.type];
    if (filter.boundary && type === 'DATE') type = 'DATE_RANGE';
    if (filter.boundary && type === 'DATETIME') type = 'DATETIME_RANGE';
    if (!type) continue;
    const previous = options.get(filter.parameter);
    const enumKey = type === 'ENUM' ? enumSignature(field?.choices) : undefined;
    if (previous && (previous.type !== type || previous.enumKey !== enumKey || previous.boundary !== filter.boundary)) { options.delete(filter.parameter); invalid.add(filter.parameter); continue; }
    options.set(filter.parameter, { datasetId: dataset.id, localKey: filter.parameter, boundary: filter.boundary, enumKey,
      label: `${source?.title || filter.source} / ${field?.title || filter.name}${filter.boundary === 'START' ? '（范围开始）' : filter.boundary === 'END' ? '（范围结束）' : ''}`, type });
  }
  for (const field of dataset.fields) {
    if (!field.grainParameter) continue;
    const source = catalog.sources.find((item) => item.id === field.source);
    const name = source?.fields.find((item) => item.id === field.name)?.title || field.name;
    options.set(field.grainParameter, { datasetId: dataset.id, localKey: field.grainParameter,
      label: `${source?.title || field.source} / ${name}统计周期`, type: 'TIME_GRAIN' });
  }
  return [...options.values()];
}

/** 兼容旧设计：只在历史图表绑定一致时回显，不推断同名参数。 */
export function boundPageParameter(design: ReportPageDesign, candidate: DatasetParameterChoice): string | undefined {
  const dataset = design.datasets.find((item) => item.id === candidate.datasetId);
  const explicit = dataset?.parameterBindings?.[candidate.localKey];
  if (explicit) return explicit;
  const values = new Set(design.components.filter((item) => item.dataset === candidate.datasetId)
    .map((item) => item.bindings[candidate.localKey]).filter((value): value is string =>
      Boolean(value) && design.parameters.some((parameter) => parameter.key === value && !parameter.owner)));
  return values.size === 1 ? [...values][0] : undefined;
}

export function bindDatasetParameter(design: ReportPageDesign, candidate: DatasetParameterChoice, parameter: ReportParameter, selected: boolean): boolean {
  const dataset = design.datasets.find((item) => item.id === candidate.datasetId);
  if (!dataset || !acceptsParameter(dataset.dataSourceId, candidate.type, parameter.type)) return false;
  const current = boundPageParameter(design, candidate);
  if (selected && current && current !== parameter.key) return false;
  if (selected && design.components.some((component) => component.dataset === candidate.datasetId
      && component.bindings[candidate.localKey] && component.bindings[candidate.localKey] !== parameter.key)) return false;
  const bindings = { ...dataset.parameterBindings };
  if (selected) bindings[candidate.localKey] = parameter.key;
  else if (bindings[candidate.localKey] === parameter.key) delete bindings[candidate.localKey];
  // 空映射也保留，表示用户已明确选择按需绑定，而非旧版必须全部绑定。
  dataset.parameterBindings = bindings;
  for (const component of design.components.filter((item) => item.dataset === dataset.id)) {
    if (selected) component.bindings[candidate.localKey] = parameter.key;
    else if (component.bindings[candidate.localKey] === parameter.key) delete component.bindings[candidate.localKey];
  }
  return true;
}
