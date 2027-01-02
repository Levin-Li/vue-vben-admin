import { kinds, roles, singleDisplays, singleStyle, type SingleDisplay, type VisualStyle } from '../report-view/visuals/options';
import { reducedLabel } from './report-join-rules';
import type { ReportComponent, ReportDataset, ReportDatasetField, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { extendedPlots, isExtendedPlot } from './report-plot-modes';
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
      ...(['YOY','PREVIOUS'].includes(field.analysis?.kind ?? '') ? { comparison: true } : {}),
      dimension: field.aggregation === 'NONE', numeric,
      metric: numeric && (!aggregated || field.aggregation !== 'NONE') }];
  });
}

// 指标顺序只取自数据集，分组字段和同比、环比分析列不作为独立指标。
export function singleMetricIds(fields: ReturnType<typeof projectionOptions>) {
  return fields.filter(field => field.metric && !field.comparison).map(field => field.id);
}

// 按记录时保留原始列序，不对记录重排或推算记录数。
export function rowShapeError(fields: ReturnType<typeof projectionOptions>) {
  if (fields.length !== 2 || !fields[1]?.numeric)
    return '按记录必须恰好两个字段，请将数据集调整为第一列标题、第二列数值';
  return '';
}

// 展示方式与位置绑定。仅在完成字段编辑后裁剪，避免拖动排序的中间状态丢失样式。
export function syncSingleProjection(
  chart: ReportComponent, dataset: ReportDataset, catalog: ReportSourceCatalog,
  initial: SingleDisplay = 'CARD', auxiliary: readonly string[] = [],
) {
  const style = chart.visual;
  if (style?.kind !== 'SINGLE') return;
  const fields = projectionOptions(dataset, catalog);
  // 目录尚未加载或存在无权字段时拒绝重排，避免用下一列补位。
  if (fields.length !== dataset.fields.length) return;
  if (style.byRow) {
    chart.selectedFields = fields.map(field => field.id);
    if (!style.displays?.length) style.displays = ['CARD','CARD','CARD'];
    return;
  }
  const ids = singleMetricIds(fields);
  const previous = style.displays ?? [];
  chart.selectedFields = ids;
  style.displays = ids.map((id, index) => auxiliary.includes(id) ? 'HIDDEN' : previous[index] ?? initial);
  if (style.itemStyles) style.itemStyles = style.itemStyles.slice(0, ids.length);
}

// 箱线图的五个统计量均由数据集提供，前端不做分位数计算。
export function visualValueStart(style: VisualStyle) {
  if (!style.kind || kinds[style.kind][1] === '指标') return 0;
  return style.kind === 'BOX' ? 1 : roles(style).length - 1;
}

// 数值角色优先沿用已选指标，维度按原顺序分配，避免数值型维度占用唯一指标。
export function visualProjection(style: VisualStyle, fields: ReturnType<typeof projectionOptions>, selected: string[] = []) {
  if (style.kind === 'SINGLE') return style.byRow ? fields.map(field => field.id) : singleMetricIds(fields);
  const names = roles(style);
  const firstValue = visualValueStart(style);
  const byId = new Map(fields.map(field => [field.id, field]));
  const ordered = [...new Set([...selected, ...byId.keys()])].flatMap(id => byId.get(id) ?? []);
  const result = names.map(() => '');
  const values = names.length - firstValue;
  let availableNumbers = ordered.filter(field => field.metric).length;

  // 编号也可能是数值。仅在剩余数值不足时，优先把数值列留给统计角色。
  for (let i = 0; i < firstValue; i++) {
    const index = ordered.findIndex(field => field.dimension && (!field.metric || availableNumbers > values));
    if (index < 0) break;
    const [field] = ordered.splice(index, 1);
    if (field!.metric) availableNumbers--;
    result[i] = field!.id;
  }
  for (let i = firstValue; i < names.length; i++) {
    const index = ordered.findIndex(field => field.metric);
    if (index < 0) break;
    result[i] = ordered.splice(index, 1)[0]!.id;
  }
  return result;
}

// 固定展示和查看者交互共用字段标识与排序，固定展示不开放运行时换列。
export function setDisplayFields(chart: ReportComponent, dimensions: string[], metrics: string[],
  displayMode: 'AUTO' | 'MANUAL' = 'MANUAL') {
  chart.chartSelection = {
    displayMode, multiDimension: dimensions.length > 1 && chart.type !== 'PIE', allowMetricSelection: false,
    dimensionCandidates: [...dimensions], metricCandidates: [...metrics],
    defaultDimensions: [...dimensions], defaultMetrics: [...metrics],
  };
  chart.selectedFields = [...dimensions, ...metrics];
}

export function adaptChartFields(chart: ReportComponent, dataset: ReportDataset, catalog: ReportSourceCatalog) {
  if (chart.queryOnly || chart.combine || chart.type === 'DECORATION' || chart.sheet || chart.pivot || chart.treeFields) return;
  const config = chart.chartSelection;
  if (config && config.displayMode !== 'AUTO') return;
  const fields = projectionOptions(dataset, catalog);
  // 目录尚未加载或包含不可见列时不能拿相邻列替代。
  if (fields.length !== dataset.fields.length) return;
  if (chart.visual?.kind === 'SINGLE') return syncSingleProjection(chart, dataset, catalog);
  if (chart.visual?.kind || chart.type === 'TABLE' || chart.type === 'METRIC') {
    chart.selectedFields = defaultProjection(chart, dataset, catalog);
    return;
  }
  setDisplayFields(chart, fields.filter(f => f.dimension && !f.metric).map(f => f.id),
    fields.filter(f => f.metric).map(f => f.id), 'AUTO');
}

function fixedDisplayError(component: ReportComponent, dimensions: string[], metrics: string[], detail: boolean) {
  if (!dimensions.length && !detail) return '数据集没有分组字段。请添加“分组 / 明细”字段，或改用指标卡片';
  if (!dimensions.length) return '没有分类字段，请在“展示设置”中选择日期、地区等字段，也可将数字编号改为分类';
  if (!metrics.length) return '没有数值指标，请在“展示设置”中选择数值字段，或检查数据集的输出字段';
  if (component.type === 'PIE' && (dimensions.length !== 1 || metrics.length !== 1))
    return '饼图需要一个分类和一个指标，请取消多余勾选或改用柱状图';
  const mode = component.plotMode;
  if ((mode === 'COMBO' || mode === 'DUAL') && metrics.length < 2) return '柱线组合至少需要两个指标';
  if (isExtendedPlot(mode)) {
    const count = mode === 'BUBBLE' ? 3 : ['SCATTER', 'MAP'].includes(mode) ? 2 : 1;
    if (dimensions.length > (mode === 'HEATMAP' ? 2 : 1) ||
        (mode === 'RADAR' ? metrics.length < 3 : metrics.length !== count))
      return extendedPlots[mode][0] + '需要' + extendedPlots[mode][1] + '，请调整展示字段';
  }
  return '';
}

export function defaultProjection(component: ReportComponent, dataset: ReportDataset, catalog: ReportSourceCatalog): string[] {
  const fields = projectionOptions(dataset, catalog);
  if (component.visual?.kind) return visualProjection(component.visual, fields);
  if (component.type === 'TABLE') return fields.map((item) => item.id);
  if (component.type === 'METRIC') return fields.filter((item) => item.metric).slice(0, 1).map((item) => item.id);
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
  // 仅允许按原顺序展示完整的指标集合。隐藏项仍保留位置，避免后续样式错位。
  if (component.visual?.kind === 'SINGLE') {
    if (component.type !== 'TABLE' || component.pivot || component.sheet || component.treeFields || config)
      return '单值组合图不能使用表格或交互选列配置';
    if (fields.length !== dataset.fields.length) return '数据集字段不可用，请检查来源和查看权限';
    const { byRow, displays } = component.visual;
    if (byRow && rowShapeError(fields)) return rowShapeError(fields);
    const ids = visualProjection(component.visual, fields);
    if (!ids.length) return '请在数据集中添加数值指标';
    if (!component.selectedFields || selected.length !== ids.length || duplicate(selected) || ids.some((id,i) => selected[i] !== id))
      return '单值组合图指标已变化，请重新打开图表样式确认顺序';
    if (!Array.isArray(displays) || (byRow ? displays.length < 1 || displays.length > 100 : displays.length !== ids.length) ||
        [...displays].some(display => typeof display !== 'string' || !Object.hasOwn(singleDisplays, display)))
      return '请逐项设置单值组合图展示方式';
    // 位置参数可留空，区间校验使用合并后的有效值。
    const overrides = component.visual.itemStyles;
    if (overrides && (!Array.isArray(overrides) || overrides.length > displays.length))
      return '单值组合图样式位置超出展示项数量';
    for (const [i, display] of displays.entries()) {
      if (!['DIAL','RING','PROGRESS','LIQUID'].includes(display)) continue;
      const effective = singleStyle(component.visual, i);
      if ((effective.min ?? 0) >= (effective.max ?? 100)) return `第${i + 1}项最小值必须小于最大值`;
    }
    return displays.every(value => value === 'HIDDEN') ? '单值组合图至少显示一个指标' : '';
  }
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
  if (config?.displayMode) {
    const issue = fixedDisplayError(component, dimensions, metrics, dataset.fields.every(field => field.aggregation === 'NONE'));
    if (issue) return issue;
  }
  if (config) {
    if (!['LINE', 'BAR', 'PIE'].includes(component.type) || (component.type === 'PIE' && config.multiDimension)) return '请重新设置图表交互方式';
    if (!config.dimensionCandidates.length || duplicate(config.dimensionCandidates) || !config.dimensionCandidates.every(hasDimension)) return '请重新选择分组字段';
    if (!config.metricCandidates.length || duplicate(config.metricCandidates) || !config.metricCandidates.every((id) => fields.some((field) => field.id === id && field.metric))) return '请重新选择可选指标';
    if (!dimensions.length || (!config.multiDimension && dimensions.length !== 1) || !dimensions.every((id) => config.dimensionCandidates.includes(id))) return '请选择一个有效的默认维度';
    if (!metrics.length || (component.type === 'PIE' && metrics.length !== 1) || !metrics.every((id) => config.metricCandidates.includes(id))) return '请重新选择默认指标';
    if (JSON.stringify(selected) !== JSON.stringify([...dimensions, ...metrics])) return '请重新确认默认维度和指标';
    if (dataset.limit && dataset.fields.some((field) => field.sort && (!field.fieldId || !selected.includes(field.fieldId))))
      return '请将排行排序字段加入默认维度或指标';
  }
  if (!dimensions.length || !dimensions.every(hasDimension)) {
    return fields.some(field => field.dimension)
      ? '请在“设置图表样式 → 展示设置”中选择“分组字段”，例如月份或地区'
      : '没有可用的分组字段。请在数据集的“输出字段”中添加字段，统计方式选“分组 / 明细”';
  }
  if (component.type === 'PIE' && metrics.length > 1) return '饼图只能展示一个指标，请在“展示设置”中只勾选一项';
  if (!metrics.length || !metrics.every(numeric)) {
    if (!fields.some(field => field.numeric && !dimensions.includes(field.id)))
      return '没有可用的数值指标。请在数据集的“输出字段”中添加数值字段，或选择“计数”';
    return component.type === 'PIE'
      ? '请在“设置图表样式 → 展示设置”中勾选一个指标'
      : '请在“设置图表样式 → 展示设置”中至少勾选一个指标，例如人数或金额';
  }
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
