import type {
  ReportComponent,
  ReportDataset,
  ReportPageDesign,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import { tenantReportSource } from '../../report-agent-boundary';
import { buildCharts, publicField } from './quick-chart';
import {
  addComponent,
  duplicateComponent,
  duplicateDataset,
  newReportDesign,
  setGridComponentColumns,
  validateReportDesign,
} from './report-design';
import { appendLayoutItem, removeLayoutItem } from './report-layout';
import { canCopyScopeConditions } from '../report-designer/shared-dataset-copy';

type Entry = Record<string, unknown>;
function ensure(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason);
}
function object(value: unknown): asserts value is Entry {
  ensure(
    value && typeof value === 'object' && !Array.isArray(value),
    '需要对象',
  );
}
export function entries(raw: string): Entry[] {
  ensure(raw.length <= 12000, '输入过长，请分批修改');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw Error('请填写有效 JSON');
  }
  const items = Array.isArray(parsed) ? parsed : [parsed];
  ensure(items.length > 0 && items.length <= 12, '每批支持 1 至 12 项');
  items.forEach(object);
  return items;
}
export function destructive(raw: string) {
  try {
    return entries(raw).some(
      (x) => x.operation === 'delete' || x.operation === 'deleteDataset',
    );
  } catch {
    return false;
  }
}
function unique<T extends { id: string; title?: string | null }>(
  all: T[],
  key: unknown,
) {
  ensure(typeof key === 'string' && key.trim(), '缺少目标标识');
  const exact = all.filter((x) => x.id === key);
  const found = exact.length ? exact : all.filter((x) => x.title === key);
  ensure(found.length === 1, '目标不存在或不唯一，请使用工作副本中的标识');
  return found[0]!;
}
function editable(data: ReportDataset, catalog: ReportSourceCatalog) {
  ensure(
    !data.dataSourceId && !data.sharedDatasetId,
    '外部或共享定义不可直接修改，请使用原编辑器',
  );
  ensure(
    !data.joinRules &&
      !data.aggregationMode &&
      !data.leftRelations?.length &&
      !data.parameterBindings &&
      !data.filters.some(
        (f) => f.context || f.parameter || f.compareField || f.period,
      ) &&
      data.fields.every(
        (f) =>
          Object.keys(f).every((k) =>
            ['name', 'source', 'fieldId', 'aggregation'].includes(k),
          ) &&
          catalog.sources
            .find((s) => s.id === f.source)
            ?.fields.some((x) => x.id === f.name && publicField(x)),
      ),
    '含受限字段或高级查询设置，请使用原编辑器',
  );
}
function patchQuery(
  data: ReportDataset,
  chart: ReportComponent,
  changes: Entry,
  catalog: ReportSourceCatalog,
) {
  editable(data, catalog);
  const [dim, value] = data.fields;
  ensure(
    dim &&
      value &&
      dim.aggregation === 'NONE' &&
      value.aggregation !== 'NONE' &&
      dim.fieldId === 'field1' &&
      value.fieldId === 'field2' &&
      chart.selectedFields?.join(',') === 'field1,field2' &&
      !chart.combine &&
      !chart.pivot &&
      !chart.sheet &&
      !chart.chartSelection,
    '仅支持快捷创建的单分组单指标查询，复杂图表请使用原编辑器',
  );
  // 复用原字段、关联、枚举和时间编译逻辑。未指定的条件及其它字段不重建。
  const draft = buildCharts(
    newReportDesign('校验'),
    catalog,
    JSON.stringify({
      title: chart.title,
      source: data.root,
      join: data.relations,
      group:
        changes.group === undefined
          ? dim.source + '.' + dim.name
          : changes.group,
      metric:
        changes.metric === undefined
          ? [value.aggregation, value.source + '.' + value.name]
          : changes.metric,
      where: changes.where === null ? undefined : changes.where,
      dateRange: changes.dateRange,
      having: changes.having === null ? undefined : changes.having,
    }),
  ).datasets[0]!;
  if (
    changes.metric !== undefined &&
    changes.having === undefined &&
    data.having?.some((h) => h.fieldId === value.fieldId)
  )
    throw Error('当前汇总筛选使用此指标，请同时明确 having 或用 null 清除');
  data.fields[0] = draft.fields[0]!;
  data.fields[1] = draft.fields[1]!;
  if ('where' in changes || 'dateRange' in changes) {
    data.filters = draft.filters;
    data.filterMatch = draft.filterMatch;
  }
  if ('having' in changes) {
    data.fields = draft.fields;
    data.having = draft.having;
    delete data.havingMatch;
  }
}
function edit(
  design: ReportPageDesign,
  catalog: ReportSourceCatalog,
  item: Entry,
) {
  const { operation, source, changes = {} } = item;
  ensure(
    Object.keys(item).every((k) =>
      ['operation', 'source', 'changes'].includes(k),
    ),
    '编辑只接受 operation、source、changes',
  );
  object(changes);
  ensure(
    Object.keys(changes).every((k) =>
      [
        'title',
        'type',
        'group',
        'metric',
        'where',
        'dateRange',
        'having',
        'columns',
        'position',
        'showTable',
      ].includes(k),
    ),
    '不支持此修改属性',
  );
  const visible = design.components.filter(
    (c) => !c.queryOnly && c.type !== 'DECORATION',
  );
  if (operation === 'deleteDataset') {
    const data = unique(design.datasets, source);
    ensure(
      !Object.keys(changes).length &&
        !design.components.some((c) => c.dataset === data.id),
      '数据集被引用或删除参数无效',
    );
    design.datasets.splice(design.datasets.indexOf(data), 1);
    return;
  }
  let chart: ReportComponent;
  if (operation === 'reference') {
    const data = unique(design.datasets, source);
    ensure(
      !data.dataSourceId &&
        (!data.sharedDatasetId || !!data.sharedDatasetVersion),
      '请先在原页面核对数据来源和共享版本',
    );
    ensure(typeof changes.title === 'string', '引用时请填写图表标题');
    chart = addComponent(design, data.id);
    const projections = design.components
      .filter((c) => c !== chart && c.dataset === data.id && !c.queryOnly)
      .map((c) => c.selectedFields);
    const same =
      projections.length &&
      projections.every(
        (fields) => JSON.stringify(fields) === JSON.stringify(projections[0]),
      );
    ensure(
      !projections.length || same,
      '存在不同可见列，请复制指定图表或在编辑器选择列',
    );
    if (same && projections[0]) chart.selectedFields = [...projections[0]];
  } else {
    const old = unique(visible, source);
    if (operation === 'delete') {
      ensure(!Object.keys(changes).length, '删除不接受 changes');
      ensure(
        !design.parameters.some((p) => p.owner === old.id) &&
          !design.components.some(
            (c) =>
              c.interactions?.some((x) => x.target === old.id) || c.combine,
          ) &&
          !design.dashboard?.tabs.some((t) =>
            t.componentIds.includes(old.id),
          ) &&
          !design.printTemplate &&
          !design.metricLinks?.length,
        '存在联动、组合、参数或展示依赖，请先在原编辑器核对',
      );
      if (design.layoutRows?.length)
        ensure(
          removeLayoutItem(design, { type: 'CHART', componentId: old.id })
            .length === 1,
          '布局目标已变化',
        );
      else design.components.splice(design.components.indexOf(old), 1);
      return;
    }
    ensure(operation === 'update' || operation === 'duplicate', '操作无效');
    const next =
      operation === 'duplicate'
        ? duplicateComponent(design, design.components.indexOf(old))
        : old;
    ensure(next, '布局或组件数量不允许复制');
    chart = next;
  }
  if (operation !== 'update' && design.layoutRows?.length)
    ensure(
      appendLayoutItem(design, { type: 'CHART', componentId: chart.id }),
      '布局无法容纳图表',
    );
  if ('title' in changes) {
    ensure(
      typeof changes.title === 'string' &&
        changes.title.trim() &&
        changes.title.length <= 100,
      '标题应为 1 至 100 字',
    );
    chart.title = changes.title.trim();
  }
  ensure(
    !design.components.some((c) => c !== chart && c.title === chart.title),
    '标题重复，请指定唯一标题',
  );
  if ('type' in changes) {
    const t = changes.type;
    ensure(
      t === 'BAR' || t === 'LINE' || t === 'PIE' || t === 'TABLE',
      '图表类型可用 BAR、LINE、PIE、TABLE',
    );
    chart.type = t;
  }
  if ('showTable' in changes) {
    ensure(typeof changes.showTable === 'boolean', 'showTable 需要布尔值');
    chart.showTable = changes.showTable;
  }
  if ('columns' in changes) {
    const n = changes.columns;
    ensure(
      !design.layoutRows?.length &&
        (n === 1 || n === 2 || n === 3) &&
        setGridComponentColumns(design, design.components.indexOf(chart), n),
      '普通网格每行可设 1、2、3 列',
    );
  }
  if ('position' in changes) {
    const pos = changes.position;
    object(pos);
    ensure(
      !design.layoutRows?.length &&
        Object.entries(pos).every(
          ([key, n]) =>
            ['x', 'y', 'width', 'height'].includes(key) &&
            typeof n === 'number' &&
            Number.isSafeInteger(n) &&
            n >= 0 &&
            n <= 10000,
        ),
      '请检查布局模式及坐标',
    );
    Object.assign(chart.position, pos);
    ensure(
      chart.position.width > 0 && chart.position.height > 0,
      '尺寸必须为正',
    );
    const { x, y, width, height } = chart.position;
    ensure(
      design.layout !== 'GRID' || (x + width <= 12 && y + height <= 10000),
      '超出网格边界',
    );
  }
  if (
    ['group', 'metric', 'where', 'dateRange', 'having'].some(
      (k) => k in changes,
    )
  ) {
    let data = unique(design.datasets, chart.dataset);
    if (design.components.some((c) => c !== chart && c.dataset === data.id)) {
      editable(data, catalog);
      ensure(canCopyScopeConditions(data, catalog), '无权复制当前数据范围');
      const copy = duplicateDataset(design, design.datasets.indexOf(data));
      ensure(copy, '数据集数量达到上限');
      chart.dataset = copy.id;
      data = copy;
    }
    patchQuery(data, chart, changes, catalog);
  }
}
export function editCharts(
  original: ReportPageDesign,
  catalog: ReportSourceCatalog,
  raw: string,
) {
  const items = entries(raw);
  ensure(!tenantReportSource(original), '来源不可用');
  if (items.every((item) => !('operation' in item))) {
    // 常见新增批次只克隆一次；出现错误时再逐项定位。
    try {
      return buildCharts(original, catalog, raw);
    } catch {
      /* 下方返回具体项号 */
    }
  }
  let design: ReportPageDesign = JSON.parse(JSON.stringify(original));
  for (const [i, item] of items.entries()) {
    try {
      if ('operation' in item) edit(design, catalog, item);
      else design = buildCharts(design, catalog, JSON.stringify(item));
    } catch (e) {
      throw Error(
        '第' +
          (i + 1) +
          '项：' +
          (e instanceof Error ? e.message : '输入不合法'),
      );
    }
  }
  const issues = validateReportDesign(design, catalog);
  ensure(!issues.length, '整批未应用：' + issues.slice(0, 3).join('；'));
  return design;
}
