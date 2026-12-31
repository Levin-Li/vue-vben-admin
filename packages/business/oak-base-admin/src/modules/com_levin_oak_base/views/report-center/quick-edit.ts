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
            [
              'name',
              'source',
              'fieldId',
              'aggregation',
              'sort',
              'sortPriority',
              'nulls',
              'grain',
            ].includes(k),
          ) &&
          catalog.sources
            .find((s) => s.id === f.source)
            ?.fields.some((x) => x.id === f.name && publicField(x)),
      ),
    '含受限字段或高级查询设置，请使用原编辑器',
  );
}
const queryKeys = [
  'group',
  'grain',
  'metric',
  'metrics',
  'sort',
  'limit',
  'having',
  'pivotRows',
  'plotMode',
  'where',
  'dateRange',
  'addWhere',
  'replaceFilter',
  'removeFilter',
];

function patchQuery(
  data: ReportDataset,
  chart: ReportComponent,
  changes: Entry,
  catalog: ReportSourceCatalog,
) {
  editable(data, catalog);
  const fields = data.fields;
  const selected = fields.slice(0, chart.selectedFields?.length ?? 0);
  const dims = selected.filter((f) => f.aggregation === 'NONE');
  const measures = selected.slice(dims.length);
  const keys = (items: typeof fields) => items.map((f) => f.fieldId);
  const selection = chart.chartSelection;
  ensure(
    dims.length &&
      measures.length &&
      measures.every((f) => f.aggregation !== 'NONE') &&
      fields.every((f, i) => f.fieldId === 'field' + (i + 1)) &&
      JSON.stringify(chart.selectedFields) === JSON.stringify(keys(selected)) &&
      !chart.combine &&
      !chart.sheet &&
      (!chart.pivot ||
        (!chart.pivot.interactive &&
          !chart.pivot.rowTotal &&
          !chart.pivot.columnTotal &&
          !chart.pivot.rowSubtotals &&
          !chart.pivot.columnSubtotals)) &&
      (!selection ||
        ([selection.defaultDimensions, selection.dimensionCandidates].every(
          (ids) => JSON.stringify(ids) === JSON.stringify(keys(dims)),
        ) &&
          [selection.defaultMetrics, selection.metricCandidates].every(
            (ids) => JSON.stringify(ids) === JSON.stringify(keys(measures)),
          ))),
    '仅支持快捷创建的查询，复杂图表请使用原编辑器',
  );
  const name = (f: (typeof fields)[number]) => f.source + '.' + f.name;
  const operation = [
    'where',
    'addWhere',
    'replaceFilter',
    'removeFilter',
  ].filter((k) => k in changes);
  ensure(
    operation.length <= 1 &&
      !(operation.length && operation[0] !== 'where' && 'dateRange' in changes),
    '条件修改方式冲突，请分项提交',
  );
  const [from, to] = data.filters;
  // 只识别快捷入口保存在顶层开头的整日区间，不按字段名称猜测业务意义。
  const range = !!(
    from &&
    to &&
    data.filterMatch !== 'ANY' &&
    !from.groupPath &&
    !to.groupPath &&
    from.name === to.name &&
    from.source === to.source &&
    catalog.sources
      .find((s) => s.id === from.source)
      ?.fields.some(
        (f) => f.id === from.name && ['DATE', 'DATETIME'].includes(f.type),
      ) &&
    from.operator === 'GE' &&
    ['LE', 'LT'].includes(to.operator) &&
    /^\d{4}-\d{2}-\d{2}(T00:00:00)?$/.test(from.literal ?? '') &&
    /^\d{4}-\d{2}-\d{2}(T00:00:00)?$/.test(to.literal ?? '')
  );
  const oldRange = range ? data.filters.slice(0, 2) : [];
  const rest = data.filters.slice(oldRange.length);
  let condition = changes.where;
  let index = -1;
  if ('replaceFilter' in changes || 'removeFilter' in changes) {
    const patch = changes.replaceFilter;
    if ('replaceFilter' in changes) {
      object(patch);
      ensure(
        Object.keys(patch).every((k) => ['index', 'condition'].includes(k)) &&
          'condition' in patch,
        'replaceFilter 需要 index 和 condition',
      );
      condition = patch.condition;
    }
    const at = patch ? (patch as Entry).index : changes.removeFilter;
    ensure(
      typeof at === 'number' &&
        Number.isSafeInteger(at) &&
        at >= 0 &&
        at < data.filters.length,
      '记录条件下标不存在',
    );
    index = at;
  }
  ensure(
    !('metric' in changes && 'metrics' in changes),
    'metric 和 metrics 不能同时提供',
  );
  const group =
    'group' in changes
      ? changes.group
      : dims.map((f) => ({
          field: name(f),
          grain: 'grain' in changes ? undefined : f.grain,
        }));
  ensure(
    !(
      'grain' in changes &&
      changes.grain !== null &&
      'group' in changes &&
      typeof changes.group === 'object' &&
      changes.group !== null &&
      'grain' in changes.group
    ),
    '请只在一个位置指定 grain',
  );
  const priorHaving = data.having?.[0];
  const havingField = fields.find((f) => f.fieldId === priorHaving?.fieldId);
  ensure(
    !priorHaving ||
      (data.having?.length === 1 &&
        !priorHaving.groupPath &&
        havingField &&
        priorHaving.literal !== undefined),
    '复杂汇总筛选请使用原编辑器',
  );
  const having =
    'having' in changes
      ? changes.having
      : priorHaving && havingField
        ? [
            havingField.aggregation,
            name(havingField),
            priorHaving.operator,
            priorHaving.literal,
          ]
        : undefined;
  const priorSort = selected
    .filter((f) => f.sort)
    .sort((a, b) => (a.sortPriority ?? 65) - (b.sortPriority ?? 65));
  const preserveOrder = !('sort' in changes) && priorSort.length > 0;
  const limit = ('limit' in changes ? changes.limit : data.limit) ?? undefined;
  if (limit !== undefined)
    ensure(
      typeof limit === 'number' &&
        Number.isInteger(limit) &&
        limit >= 1 &&
        limit <= 100,
      'limit 须为 1 至 100 的整数',
    );
  const result = buildCharts(
    newReportDesign('校验'),
    catalog,
    JSON.stringify({
      title: chart.title,
      type: chart.type,
      source: data.root,
      join: data.relations,
      group,
      grain: changes.grain ?? undefined,
      pivotRows:
        ('pivotRows' in changes
          ? changes.pivotRows
          : chart.pivot?.rowIds.length) ?? undefined,
      plotMode:
        ('plotMode' in changes ? changes.plotMode : chart.plotMode) ??
        undefined,
      ...('metric' in changes
        ? { metric: changes.metric }
        : {
            metrics:
              'metrics' in changes
                ? changes.metrics
                : measures.map((f) => [f.aggregation, name(f)]),
          }),
      where:
        'addWhere' in changes
          ? changes.addWhere
          : condition === null
            ? undefined
            : condition,
      dateRange: changes.dateRange ?? undefined,
      having: having ?? undefined,
      sort: changes.sort ?? undefined,
      limit: preserveOrder ? undefined : limit,
    }),
  );
  const draft = result.datasets[0]!;
  const output = result.components[0]!;
  // 用原字段语义重绑排序，禁止因插入维度将排序悄悄移到别的指标。
  if (preserveOrder) {
    ensure(!output.pivot, '交叉表请明确清除原排序');
    draft.limit = limit;
    for (const f of priorSort) {
      const next = draft.fields.find(
        (n) =>
          output.selectedFields?.includes(n.fieldId!) &&
          n.source === f.source &&
          n.name === f.name &&
          n.aggregation === f.aggregation &&
          n.grain === f.grain,
      );
      ensure(next, '原排序字段已变化，请明确 sort 或用 null 清除');
      next.sort = f.sort;
      next.sortPriority = f.sortPriority;
      next.nulls = f.nulls;
    }
  }
  const append = (filters: ReportDataset['filters'], match?: string) => {
    if (!filters.length) return;
    const prefix = match === 'ANY' ? 'O' : 'A';
    const used = new Set(data.filters.map((f) => f.groupPath?.split('/')[0]));
    let n = 1;
    while (used.has(prefix + n)) n++;
    for (const f of filters) {
      if (match === 'ANY' || f.groupPath) {
        f.groupPath = prefix + n + (f.groupPath ? '/' + f.groupPath : '');
        ensure(
          f.groupPath.length <= 32 && f.groupPath.split('/').length <= 6,
          '条件嵌套过深',
        );
      }
      data.filters.push(f);
    }
  };
  if (index >= 0) {
    if ('removeFilter' in changes) data.filters.splice(index, 1);
    else {
      ensure(draft.filters.length === 1, 'replaceFilter 需要单个条件');
      data.filters[index] = {
        ...draft.filters[0]!,
        groupPath: data.filters[index]!.groupPath,
      };
    }
  } else if (
    'addWhere' in changes ||
    ('dateRange' in changes && !('where' in changes))
  ) {
    const prior = 'addWhere' in changes ? data.filters : rest;
    data.filters = [];
    if (data.filterMatch === 'ANY') append(prior, 'ANY');
    else data.filters = prior;
    data.filterMatch = 'ALL';
    if ('addWhere' in changes) append(draft.filters, draft.filterMatch);
    else data.filters.unshift(...draft.filters);
  } else if ('where' in changes) {
    if (range && !('dateRange' in changes)) {
      data.filters = oldRange;
      data.filterMatch = 'ALL';
      append(draft.filters, draft.filterMatch);
    } else {
      data.filters = draft.filters;
      data.filterMatch = draft.filterMatch;
    }
  }
  data.fields = draft.fields;
  data.limit = draft.limit;
  data.having = draft.having;
  if ('having' in changes) delete data.havingMatch;
  chart.selectedFields = output.selectedFields;
  chart.chartSelection = output.chartSelection;
  chart.plotMode = output.plotMode;
  chart.pivot = output.pivot;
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
        ...queryKeys,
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
    if (!queryKeys.some((k) => k in changes) && chart.type !== t) {
      const data = unique(design.datasets, chart.dataset);
      const columns = chart.selectedFields ?? [];
      const dims = columns.filter((id) =>
        data.fields.some((f) => f.fieldId === id && f.aggregation === 'NONE'),
      );
      const metrics = columns.filter((id) => !dims.includes(id));
      ensure(
        t !== 'PIE' || (dims.length === 1 && metrics.length === 1),
        '饼图只支持一个维度和一个指标',
      );
      if (t === 'TABLE') {
        ensure(
          !chart.chartSelection ||
            (JSON.stringify(chart.chartSelection.dimensionCandidates) ===
              JSON.stringify(dims) &&
              JSON.stringify(chart.chartSelection.metricCandidates) ===
                JSON.stringify(metrics)),
          '请用原编辑器保留可切换字段',
        );
        delete chart.chartSelection;
      } else if (dims.length > 1 && !chart.chartSelection) {
        chart.chartSelection = {
        allowMetricSelection: false,
          multiDimension: true,
          dimensionCandidates: dims,
          metricCandidates: metrics,
          defaultDimensions: [...dims],
          defaultMetrics: [...metrics],
        };
      }
    }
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
  if (queryKeys.some((k) => k in changes)) {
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
  const failures: string[] = [];
  for (const [i, item] of items.entries()) {
    try {
      if ('operation' in item) {
        const next = JSON.parse(JSON.stringify(design));
        edit(next, catalog, item);
        design = next;
      } else design = buildCharts(design, catalog, JSON.stringify(item));
    } catch (e) {
      failures.push(
        '第' +
          (i + 1) +
          '项：' +
          (e instanceof Error ? e.message : '输入不合法'),
      );
    }
  }
  if (failures.length)
    throw Error(
      failures.join('；') +
        '。其余 ' +
        (items.length - failures.length) +
        ' 项通过单项检查，整批未应用',
    );
  const issues = validateReportDesign(design, catalog);
  ensure(!issues.length, '整批未应用：' + issues.slice(0, 3).join('；'));
  return design;
}
