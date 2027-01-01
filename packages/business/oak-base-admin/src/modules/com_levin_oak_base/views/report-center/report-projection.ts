import { kinds, roles, type VisualStyle } from '../report-view/visuals/options';
import { reducedLabel } from './report-join-rules';
import type { ReportComponent, ReportDataset, ReportDatasetField, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { analysisTitle } from './report-analysis';
import { matchesPinyinFuzzySearch } from '@levin/admin-framework';

const statistics = { NONE: '', COUNT: '计数', UNIQUE: '去重计数', CALC: '汇总公式', AVG: '平均值', SUM: '求和', MIN: '最小值', MAX: '最大值' };

// 搜索已加载的来源和字段名称，同时支持目录字段标识。
export function filterCatalogOption(input: string, option?: { label?: unknown; value?: unknown }) {
  return matchesPinyinFuzzySearch(input, String(option?.label ?? '')) ||
    String(option?.value ?? '').toLowerCase().includes(input.trim().toLowerCase());
}

export function projectionOptions(dataset: ReportDataset, catalog: ReportSourceCatalog) {
  const aggregated = dataset.fields.some((field) => field.aggregation !== 'NONE');
  return dataset.fields.flatMap((field) => {
    const source = catalog.sources.find((item) => item.id === field.source);
    const meta = source?.fields.find((item) => item.id === field.name);
    if (!source || !meta || !field.fieldId) return [];
    const numeric = field.analysis?.kind !== 'ABC' && (!!field.reduce || ['COUNT','UNIQUE','CALC'].includes(field.aggregation) || ['INTEGER','DECIMAL'].includes(field.formulaType ?? meta.type));
    const statistic = field.analysis ? analysisTitle(field.analysis) : field.reduce ? reducedLabel(field) : statistics[field.aggregation];
    const title = field.title || `${source.title} / ${meta.title}`;
    return [{ id: field.fieldId, label: statistic ? `${title}（${statistic}）` : title,
      dimension: field.aggregation === 'NONE', numeric,
      metric: numeric && (!aggregated || field.aggregation !== 'NONE') }];
  });
}

// 箱线图的五个统计量均由数据集提供，前端不做分位数计算。
export function visualValueStart(style: VisualStyle) {
  if (!style.kind || kinds[style.kind][1] === '指标') return 0;
  return style.kind === 'BOX' ? 1 : roles(style).length - 1;
}

// 数值角色优先沿用已选指标，维度按原顺序分配，避免数值型维度占用唯一指标。
export function visualProjection(style: VisualStyle, fields: ReturnType<typeof projectionOptions>, selected: string[] = []) {
  const names = roles(style);
  const firstValue = visualValueStart(style);
  const byId = new Map(fields.map(field => [field.id, field]));
  const ordered = [...new Set([...selected, ...byId.keys()])].flatMap(id => byId.get(id) ?? []);
  const result = names.map(() => '');
  const values = names.length - firstValue;
  let availableNumbers = ordered.filter(field => field.numeric).length;

  // 编号也可能是数值。仅在剩余数值不足时，优先把数值列留给统计角色。
  for (let i = 0; i < firstValue; i++) {
    const index = ordered.findIndex(field => !field.numeric || availableNumbers > values);
    if (index < 0) break;
    const [field] = ordered.splice(index, 1);
    if (field!.numeric) availableNumbers--;
    result[i] = field!.id;
  }
  for (let i = firstValue; i < names.length; i++) {
    const index = ordered.findIndex(field => field.numeric);
    if (index < 0) break;
    result[i] = ordered.splice(index, 1)[0]!.id;
  }
  return result;
}

export function defaultProjection(component: ReportComponent, dataset: ReportDataset, catalog: ReportSourceCatalog): string[] {
  const fields = projectionOptions(dataset, catalog);
  if (component.visual?.kind) return visualProjection(component.visual, fields);
  if (component.type === 'TABLE') return fields.map((item) => item.id);
  if (component.type === 'METRIC') return fields.filter((item) => item.numeric).slice(0, 1).map((item) => item.id);
  const dimension = fields.find((item) => item.dimension);
  return [...(dimension ? [dimension.id] : []), ...fields.filter((item) => item.numeric && item.id !== dimension?.id).map((item) => item.id)];
}

export function validProjection(component: ReportComponent, dataset: ReportDataset, catalog: ReportSourceCatalog): boolean {
  return !projectionError(component, dataset, catalog);
}

export function projectionError(component: ReportComponent, dataset: ReportDataset, catalog: ReportSourceCatalog): string {
  const fields = projectionOptions(dataset, catalog);
  const selected = component.selectedFields ?? defaultProjection(component, dataset, catalog);
  const config = component.chartSelection;
  const dimensions = config?.defaultDimensions ?? selected.slice(0, 1);
  const metrics = config?.defaultMetrics ?? selected.slice(1);
  const hasDimension = (id: string) => fields.some((field) => field.id === id && field.dimension);
  const numeric = (id: string) => fields.some((field) => field.id === id && field.numeric);
  const duplicate = (ids: string[]) => new Set(ids).size !== ids.length;
  if (selected.some((id) => id && !fields.some((field) => field.id === id))) return '字段已失效，请清空后重新选择';
  // 专属图表使用有序角色，禁止沿用普通表格的可选列与透视设置。
  if (component.visual?.kind) {
    const names = roles(component.visual);
    const firstValue = visualValueStart(component.visual);
    if (selected.length > names.length) return '请重新选择图表字段';
    for (const [index, name] of names.entries()) {
      const id = selected[index];
      if (!id || (index >= firstValue && !numeric(id))) return `请为「${name}」选择${index >= firstValue ? '数值' : ''}字段`;
    }
  }
  if (duplicate(selected)) return '请移除重复字段';
  const pivot = component.pivot;
  if (pivot) {
    if (component.type !== 'TABLE' || config || dataset.limit || dataset.aggregationMode || dataset.fields.some(field => field.analysis))
      return '交叉表需要数据库直接汇总，请取消限榜、特殊汇总或窗口分析';
    const dims = [...pivot.rowIds, ...pivot.columnIds];
    if (!pivot.rowIds.length || !pivot.metricIds.length) return '请至少添加一个行维度和一个汇总指标';
    if (pivot.rowIds.length > 3 || pivot.columnIds.length > 3 || pivot.metricIds.length > 8) return '行、列分别最多三级，指标最多八个';
    if (pivot.interactive && dims.length > 4) return '允许临时调整时行列合计最多四个维度';
    if (!pivot.totalLabel.trim() || !pivot.subtotalLabel.trim()) return '请填写小计和总计名称';
    if (!dims.every(hasDimension) || dims.length !== dataset.fields.filter(field => field.aggregation === 'NONE').length ||
      pivot.metricIds.some(hasDimension) || JSON.stringify(selected) !== JSON.stringify([...dims, ...pivot.metricIds]))
      return '请将所有分组字段放入行或列，重新选择汇总指标';
    return '';
  }
  if (!config && component.type === 'TABLE') return selected.length && !selected.includes('') ? '' : '请至少选择一个表格展示字段';
  if (!config && component.type === 'METRIC') return selected.length === 1 && numeric(selected[0]!) ? '' : '请选择一个数值指标';
  if (config) {
    if (!['LINE', 'BAR', 'PIE'].includes(component.type) || (component.type === 'PIE' && config.multiDimension)) return '请重新设置图表交互方式';
    if (!config.dimensionCandidates.length || duplicate(config.dimensionCandidates) || !config.dimensionCandidates.every(hasDimension)) return '请重新选择可选维度';
    if (!config.metricCandidates.length || duplicate(config.metricCandidates) || !config.metricCandidates.every((id) => fields.some((field) => field.id === id && field.metric))) return '请重新选择可选指标';
    if (!dimensions.length || (!config.multiDimension && dimensions.length !== 1) || !dimensions.every((id) => config.dimensionCandidates.includes(id))) return '请选择一个有效的默认维度';
    if (!metrics.length || (component.type === 'PIE' && metrics.length !== 1) || !metrics.every((id) => config.metricCandidates.includes(id))) return '请重新选择默认指标';
    if (JSON.stringify(selected) !== JSON.stringify([...dimensions, ...metrics])) return '请重新确认默认维度和指标';
    if (dataset.limit && dataset.fields.some((field) => field.sort && (!field.fieldId || !selected.includes(field.fieldId))))
      return '请将排行排序字段加入默认维度或指标';
  }
  if (!dimensions.length || !dimensions.every(hasDimension)) return '请选择分类维度';
  if (component.type==='PIE' && metrics.length!==1) return '饼图只能展示一个指标';
  if (!metrics.length || !metrics.every(numeric)) return '请至少选择一个数值指标';
  return '';
}

/** 新标识避开当前字段及仍被图表引用的旧标识，防止删除后错误复用。 */
function nextFieldId(design: ReportPageDesign, dataset: ReportDataset): string {
  const reserved = new Set(dataset.fields.map((field) => field.fieldId).filter((id): id is string => Boolean(id)));
  for (const condition of dataset.having ?? []) reserved.add(condition.fieldId);
  for(const field of dataset.fields){
    if(field.analysis?.orderId)reserved.add(field.analysis.orderId);
    for(const id of field.analysis?.partitionIds??[])reserved.add(id);
  }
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
