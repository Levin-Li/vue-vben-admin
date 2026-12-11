import type { ReportComponent, ReportDataset, ReportDatasetField, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { isExternalReportDataSource } from './report-source-kind';

export function projectionOptions(dataset: ReportDataset, catalog: ReportSourceCatalog) {
  const aggregated = dataset.fields.some((field) => field.aggregation !== 'NONE');
  return dataset.fields.map((field) => {
    const source = catalog.sources.find((item) => item.id === field.source);
    const meta = source?.fields.find((item) => item.id === field.name);
    return { id: field.fieldId || '', label: field.title || `${source?.title || field.source} / ${meta?.title || field.name}${field.aggregation === 'COUNT' ? '（计数）' : ''}`,
      dimension: field.aggregation === 'NONE', numeric: field.aggregation === 'COUNT' || meta?.type === 'INTEGER' || meta?.type === 'DECIMAL',
      metric: (field.aggregation === 'COUNT' || meta?.type === 'INTEGER' || meta?.type === 'DECIMAL') && (!aggregated || field.aggregation !== 'NONE') };
  }).filter((item) => item.id);
}

export function defaultProjection(component: ReportComponent, dataset: ReportDataset, catalog: ReportSourceCatalog): string[] {
  const fields = projectionOptions(dataset, catalog);
  if (component.type === 'TABLE') return fields.map((item) => item.id);
  if (component.type === 'METRIC') return fields.filter((item) => item.numeric).slice(0, 1).map((item) => item.id);
  const dimension = fields.find((item) => item.dimension);
  return [...(dimension ? [dimension.id] : []), ...fields.filter((item) => item.numeric && item.id !== dimension?.id).map((item) => item.id)];
}

export function validProjection(component: ReportComponent, dataset: ReportDataset, catalog: ReportSourceCatalog): boolean {
  const fields = projectionOptions(dataset, catalog); const selected = component.selectedFields || defaultProjection(component, dataset, catalog);
  if (!selected.length || new Set(selected).size !== selected.length || selected.some((id) => !fields.some((field) => field.id === id))) return false;
  const external = isExternalReportDataSource(dataset.dataSourceId);
  if ((external || (!!component.chartSelection && !!dataset.limit))
    && dataset.fields.some((field) => field.sort && (!field.fieldId || !selected.includes(field.fieldId)))) return false;
  if (component.chartSelection) {
    const config = component.chartSelection;
    if (!['LINE', 'BAR', 'PIE'].includes(component.type) || (component.type === 'PIE' && config.multiDimension)) return false;
    if ([config.dimensionCandidates, config.metricCandidates, config.defaultDimensions, config.defaultMetrics].some((items) => !items.length || new Set(items).size !== items.length)) return false;
    if ((!config.multiDimension && config.defaultDimensions.length !== 1) || (component.type === 'PIE' && config.defaultMetrics.length !== 1)) return false;
    if (!config.dimensionCandidates.every((id) => fields.some((field) => field.id === id && field.dimension)) || !config.metricCandidates.every((id) => fields.some((field) => field.id === id && field.metric))) return false;
    if (!config.defaultDimensions.every((id) => config.dimensionCandidates.includes(id)) || !config.defaultMetrics.every((id) => config.metricCandidates.includes(id) && !config.defaultDimensions.includes(id))) return false;
    return JSON.stringify(selected) === JSON.stringify([...config.defaultDimensions, ...config.defaultMetrics]);
  }
  if (component.type === 'TABLE') return true;
  if (component.type === 'METRIC') return selected.length === 1 && fields.some((field) => field.id === selected[0] && field.numeric);
  return selected.length >= 2 && fields.some((field) => field.id === selected[0] && field.dimension)
    && selected.slice(1).every((id) => fields.some((field) => field.id === id && field.numeric));
}

/** 新标识避开当前字段及仍被图表引用的旧标识，防止删除后错误复用。 */
function nextFieldId(design: ReportPageDesign, dataset: ReportDataset): string {
  const reserved = new Set(dataset.fields.map((field) => field.fieldId).filter((id): id is string => Boolean(id)));
  for (const component of design.components.filter((item) => item.dataset === dataset.id))
    for (const id of [...(component.selectedFields || []), ...(component.chartSelection?.dimensionCandidates || []), ...(component.chartSelection?.metricCandidates || [])]) reserved.add(id);
  let index = 1; while (reserved.has(`field${index}`)) index += 1;
  return `field${index}`;
}

/** 仅在用户进入图表编辑后为旧字段分配稳定标识。 */
export function ensureFieldIds(design: ReportPageDesign, dataset: ReportDataset) {
  for (const field of dataset.fields) if (!field.fieldId) field.fieldId = nextFieldId(design, dataset);
}

/** 字段语义改变后分配新标识，让使用旧字段的图表显式提示重新选择。 */
export function renewFieldId(design: ReportPageDesign, dataset: ReportDataset, field: ReportDatasetField) {
  if (field.fieldId) field.fieldId = nextFieldId(design, dataset);
}
