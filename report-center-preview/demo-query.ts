import type { ReportDatasetField, ReportPageDesign, ReportParameter, ReportSourceCatalog } from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/report-definition-management-service';

type SampleRow = Record<string, number | string>;
type JoinedRow = Record<string, SampleRow>;

/** 恢复共享条件时只沿用原对象、标识和类型都未变化的值。 */
export function retainCompatibleParameters(previous: ReportParameter[], next: ReportParameter[], values: Readonly<Record<string, string>>,
                                           originalObjects?: ReadonlyMap<string, ReportParameter>,
                                           enumChoices?: Readonly<Record<string, Array<{ label: string; value: string }>>>) {
  const types = new Map(previous.map((parameter) => [parameter.key, parameter.type]));
  return Object.fromEntries(next.flatMap((parameter) => (!originalObjects || originalObjects.get(parameter.key) === parameter)
    && types.get(parameter.key) === parameter.type && values[parameter.key] !== undefined
    && (parameter.type !== 'ENUM' || !enumChoices || enumChoices[parameter.key]?.some((choice) => choice.value === values[parameter.key]))
    ? [[parameter.key, values[parameter.key]!]] : []));
}

/** 根据实际绑定的示例枚举字段生成共享筛选选项。 */
export function demoEnumChoices(design: ReportPageDesign, catalog: ReportSourceCatalog) {
  const result: Record<string, Array<{ label: string; value: string }>> = {};
  for (const component of design.components) {
    const dataset = design.datasets.find((item) => item.id === component.dataset);
    for (const filter of dataset?.filters || []) {
      const parameter = filter.parameter && component.bindings[filter.parameter];
      const field = catalog.sources.find((source) => source.id === filter.source)?.fields.find((item) => item.id === filter.name);
      if (parameter && field?.type === 'ENUM') result[parameter] = field.choices || [];
    }
  }
  return result;
}

/** 本地固定样本；此执行器仅用于体验页，不访问网络、业务数据或 SQL。 */
const sources: Record<string, SampleRow[]> = {
  sales: [
    { category: '渠道甲', product: '产品甲', amount: 85000, salesAmount: 72000, serviceAmount: 13000, day: '2026-10-24', orgId: 'north' },
    { category: '渠道乙', product: '产品乙', amount: 177000, salesAmount: 155000, serviceAmount: 22000, day: '2026-10-28', orgId: 'south' },
    { category: '渠道甲', product: '产品甲', amount: 61000, salesAmount: 43000, serviceAmount: 18000, day: '2026-11-01', orgId: 'north' },
    { category: '渠道丙', product: '产品丙', amount: 80000, salesAmount: 56000, serviceAmount: 24000, day: '2026-11-05', orgId: 'south' },
    { category: '渠道乙', product: '产品乙', amount: 46000, salesAmount: 32000, serviceAmount: 14000, day: '2026-11-09', orgId: 'north' },
    { category: '渠道甲', product: '产品乙', amount: 118000, salesAmount: 88000, serviceAmount: 30000, day: '2026-11-13', orgId: 'south' },
    { category: '渠道丙', product: '产品甲', amount: 271000, salesAmount: 230000, serviceAmount: 41000, day: '2026-11-17', orgId: 'north' },
    { category: '渠道甲', product: '产品丙', amount: 83000, salesAmount: 67000, serviceAmount: 16000, day: '2026-11-21', orgId: 'south' },
  ].map((row, index) => ({ ...row, id: `sale${index + 1}`, tenantId: 'demo-tenant', ownerId: index % 3 === 0 ? 'demo-user' : 'demo-other',
    status: index % 2 === 0 ? 'SETTLED' : 'PENDING' })),
  organizations: [{ id: 'north', name: '华北组织', parentId: 'group' }, { id: 'south', name: '华南组织', parentId: 'group' }],
  parentOrganizations: [{ id: 'group', name: '示例集团' }, { id: 'empty', name: '空示例集团' }],
  goals: [{ id: 'goal1', orgId: 'north', amount: 100000 }, { id: 'goal2', orgId: 'north', amount: 100000 },
    { id: 'goal3', orgId: 'south', amount: 300000 }],
};

function value(row: JoinedRow, field: { source: string; name: string }) {
  return row[field.source]?.[field.name];
}

/** 仅用于 5190 固定虚构样本：所有样本视为已处于允许范围，附加条件不模拟生产授权。 */
function demoScopeAllows(dataset: ReportPageDesign['datasets'][number], source: string, row: SampleRow) {
  const conditions = (dataset.scopeConditions || []).filter((condition) => condition.source === source && condition.enabled);
  return conditions.every((condition) => {
    if (condition.kind === 'TENANT') return (row.tenantId ?? 'demo-tenant') === 'demo-tenant';
    if (condition.kind === 'ORGANIZATION') {
      const organization = source === 'organizations' || source === 'parentOrganizations' ? row.id : row.orgId;
      return organization === 'north';
    }
    return false;
  });
}

function bucket(row: JoinedRow, field: ReportDatasetField, bindings: Record<string, string>, parameters: Readonly<Record<string, string>>) {
  const raw = value(row, field);
  const grain = field.grain || (field.grainParameter ? parameters[bindings[field.grainParameter] || ''] : undefined);
  if (!grain) return raw ?? null;
  if (typeof raw !== 'string' || !['DAY', 'MONTH'].includes(grain)) throw new Error('示例时间分组无效');
  return raw.slice(0, grain === 'MONTH' ? 7 : 10);
}

/** 根据已应用的声明式配置执行固定样本查询。 */
export function queryDemoDataset(design: ReportPageDesign, catalog: ReportSourceCatalog, componentId: string,
                                 parameters: Readonly<Record<string, string>>, selection?: { dimensions: string[]; metrics: string[] }) {
  const component = design.components.find((item) => item.id === componentId);
  const dataset = design.datasets.find((item) => item.id === component?.dataset);
  if (!component || !dataset || !sources[dataset.root]) throw new Error('示例数据集不可用');
  // 固定样本仅验证基础统计，不用其他聚合替代未实现的计算。
  if(dataset.fields.some(f=>f.aggregation==='CALC'||f.formula||f.analysis||f.branches||f.reduce||f.coalesce)||dataset.having?.length)
    throw Error('高级分析请在报表设计器使用真实数据预览');
  const config = component.chartSelection;
  if (selection && !config) throw new Error('示例图表不支持字段切换');
  const picked = config ? selection || { dimensions: config.defaultDimensions, metrics: config.defaultMetrics } : undefined;
  if (picked && (!picked.dimensions.length || !picked.metrics.length || (!config!.multiDimension && picked.dimensions.length !== 1)
    || (component.type === 'PIE' && picked.metrics.length !== 1)
    || new Set([...picked.dimensions, ...picked.metrics]).size !== picked.dimensions.length + picked.metrics.length
    || picked.dimensions.some((id) => !config!.dimensionCandidates.includes(id))
    || picked.metrics.some((id) => !config!.metricCandidates.includes(id)))) throw new Error('示例图表字段不可用');
  const queryFields = picked ? [...picked.dimensions, ...picked.metrics].map((id) => {
    const field = dataset.fields.find((item) => item.fieldId === id);
    if (!field) throw new Error('示例图表字段不可用');
    return field;
  }) : dataset.fields;
  if (picked && dataset.limit && dataset.fields.some((field) => field.sort && !queryFields.includes(field))) throw new Error('示例排行必须保留排序字段');
  let rows: JoinedRow[] = sources[dataset.root]!.filter((item) => demoScopeAllows(dataset, dataset.root, item))
    .map((item) => ({ [dataset.root]: item }));
  for (const id of dataset.relations) {
    const relation = catalog.relations.find((item) => item.id === id);
    const right = relation && sources[relation.rightSource];
    if (!relation || !right) throw new Error('示例关联不可用');
    rows = rows.flatMap((row) => {
      const leftValue = row[relation.leftSource]?.[relation.leftField];
      // 右侧额外条件在连接匹配时应用，左连接没有匹配时仍保留左行。
      const matches = leftValue === undefined ? [] : right.filter((item) => demoScopeAllows(dataset, relation.rightSource, item)
        && item[relation.rightField] !== undefined && leftValue === item[relation.rightField]);
      if (!matches.length && dataset.leftRelations?.includes(id)) return [{ ...row, [relation.rightSource]: {} }];
      return matches.map((item) => ({ ...row, [relation.rightSource]: item }));
    });
  }
  for (const filter of dataset.filters) {
    let expected: string | string[] | undefined = filter.literal;
    if (filter.parameter) expected = parameters[component.bindings[filter.parameter] || ''];
    if (filter.context) {
      const contexts: Record<string, string | string[]> = { CURRENT_USER_ID: 'demo-user', CURRENT_TENANT_ID: 'demo-tenant',
        CURRENT_ORG_ID: 'north', AUTHORIZED_ORG_IDS: ['north', 'south'] };
      expected = contexts[filter.context];
    }
    if (expected === undefined || expected === '') continue;
    if (filter.boundary && typeof expected === 'string') expected = expected.split('/')[filter.boundary === 'START' ? 0 : 1];
    if (expected === undefined) throw new Error('示例范围无效');
    const selected = expected;
    rows = rows.filter((row) => {
      const actual = value(row, filter);
      if (actual === undefined) return false;
      if (Array.isArray(selected)) return selected.includes(String(actual));
      const comparison = typeof actual === 'number' ? Number(selected) : selected;
      if (typeof comparison === 'number' && !Number.isFinite(comparison)) return false;
      if (filter.operator === 'EQ') return actual === comparison;
      if (filter.operator === 'GE') return actual >= comparison;
      if (filter.operator === 'LE') return actual <= comparison;
      return false;
    });
  }
  const aggregated = queryFields.some((field) => field.aggregation !== 'NONE');
  let output: unknown[][];
  if (!aggregated) output = rows.map((row) => queryFields.map((field) => bucket(row, field, component.bindings, parameters)));
  else {
    const groups = new Map<string, JoinedRow[]>();
    for (const row of rows) {
      const key = JSON.stringify(queryFields.filter((field) => field.aggregation === 'NONE')
        .map((field) => bucket(row, field, component.bindings, parameters)));
      const group = groups.get(key) || []; group.push(row); groups.set(key, group);
    }
    if (rows.length === 0 && queryFields.every((field) => field.aggregation !== 'NONE')) groups.set('[]', []);
    output = [...groups.values()].map((group) => queryFields.map((field) => {
      if (field.aggregation === 'NONE') return group[0] ? bucket(group[0], field, component.bindings, parameters) : null;
      let values = group.map((row) => value(row, field)).filter((item) => item !== undefined);
      if (dataset.aggregationMode === 'FACT_DISTINCT') {
        const facts = new Map<string | number, number | string>();
        for (const row of group) {
          const id = row[field.source]?.id;
          const item = value(row, field);
          if (id === undefined || item === undefined) continue;
          if (facts.has(id) && facts.get(id) !== item) throw new Error('示例事实数据不一致');
          facts.set(id, item);
        }
        values = [...facts.values()];
      }
      if (field.aggregation === 'COUNT') return values.length;
      if (field.aggregation === 'UNIQUE') return new Set(values).size;
      if (values.length === 0) return null;
      if (field.aggregation === 'SUM' || field.aggregation === 'AVG') {
        if (values.some((item) => typeof item !== 'number')) throw new Error('示例聚合字段无效');
        const total = (values as number[]).reduce((sum, item) => sum + item, 0);
        return field.aggregation === 'AVG' ? total / values.length : total;
      }
      const sorted = [...values].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
      return field.aggregation === 'MIN' ? sorted[0] : sorted.at(-1);
    }));
  }
  // 排序优先级来自数据集原定义，不能因图表字段显示顺序改变。
  const sorts = dataset.fields.flatMap((field) => {
    const index = queryFields.indexOf(field);
    return field.sort && index >= 0 ? [{ index, direction: field.sort === 'ASC' ? 1 : -1 }] : [];
  });
  if (sorts.length) output.sort((a, b) => {
    for (const sort of sorts) {
      const left = a[sort.index], right = b[sort.index];
      if (left === right) continue;
      if (left == null) return 1;
      if (right == null) return -1;
      return (left < right ? -1 : 1) * sort.direction;
    }
    if (picked) for (const field of dataset.fields) {
      const index = queryFields.indexOf(field); if (index < 0 || field.sort) continue;
      const left = a[index], right = b[index];
      if (left === right) continue;
      if (left == null) return 1;
      if (right == null) return -1;
      return left < right ? -1 : 1;
    }
    return 0;
  });
  output = output.map((row) => row.map((item, index) => {
    const field = queryFields[index];
    const metadata = field && catalog.sources.find((source) => source.id === field.source)?.fields.find((entry) => entry.id === field.name);
    if (!field || field.aggregation !== 'NONE' || metadata?.type !== 'ENUM' || item == null) return item;
    const choice = metadata.choices?.find((entry) => entry.value === item);
    if (!choice) throw new Error('示例枚举值不可用');
    return choice.label;
  }));
  const indexes = picked ? undefined : component.selectedFields?.map((id) => {
    const index = dataset.fields.findIndex((field) => field.fieldId === id);
    if (index < 0) throw new Error('示例图表字段不可用');
    return index;
  });
  const limit = dataset.limit || 100;
  const selected = output.slice(0, limit);
  return { rows: indexes ? selected.map((row) => indexes.map((index) => row[index])) : selected, hasMore: output.length > limit };
}
