import type { ReportPageDesign, ReportSourceCatalog } from '../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/report-definition-management-service';

import { describe, expect, it } from 'vitest';

import { demoEnumChoices, queryDemoDataset, retainCompatibleParameters } from '../demo-query';

const catalog: ReportSourceCatalog = {
  sources: [
    { id: 'sales', title: '收入', fields: [{ id: 'orgId', title: '组织', type: 'ORGANIZATION' },
      { id: 'amount', title: '金额', type: 'DECIMAL' }, { id: 'day', title: '日期', type: 'DATE' },
      { id: 'ownerId', title: '创建人', type: 'STRING' }, { id: 'tenantId', title: '租户', type: 'STRING' },
      { id: 'status', title: '状态', type: 'ENUM', choices: [{ value: 'SETTLED', label: '已结算' }, { value: 'PENDING', label: '待结算' }] }] },
    { id: 'organizations', title: '组织', fields: [{ id: 'id', title: '标识', type: 'ORGANIZATION' }, { id: 'name', title: '名称', type: 'STRING' }, { id: 'parentId', title: '上级标识', type: 'ORGANIZATION' }] },
    { id: 'parentOrganizations', title: '上级组织', fields: [{ id: 'id', title: '标识', type: 'ORGANIZATION' }, { id: 'name', title: '名称', type: 'STRING' }] },
    { id: 'goals', title: '目标', fields: [{ id: 'id', title: '标识', type: 'STRING' }, { id: 'orgId', title: '组织', type: 'ORGANIZATION' }, { id: 'amount', title: '金额', type: 'DECIMAL' }] },
  ],
  relations: [{ id: 'salesOrganization', leftSource: 'sales', leftField: 'orgId', rightSource: 'organizations', rightField: 'id', multipliesLeft: false },
    { id: 'organizationParent', leftSource: 'organizations', leftField: 'parentId', rightSource: 'parentOrganizations', rightField: 'id', multipliesLeft: false },
    { id: 'parentOrganizationChildren', leftSource: 'parentOrganizations', leftField: 'id', rightSource: 'organizations', rightField: 'parentId', multipliesLeft: true, leftPrimaryKey: true },
    { id: 'organizationGoals', leftSource: 'organizations', leftField: 'id', rightSource: 'goals', rightField: 'orgId', multipliesLeft: true, leftPrimaryKey: true }],
};

function design(): ReportPageDesign {
  return { version: 1, title: '示例', layout: 'GRID', background: {},
    parameters: [{ key: 'org', type: 'ORGANIZATION', required: false, requiredForAll: true },
      { key: 'window', type: 'DATE_RANGE', required: false, requiredForAll: true }],
    datasets: [{ id: 'data', root: 'sales', relations: ['salesOrganization'], fields: [
      { source: 'organizations', name: 'name', aggregation: 'NONE' },
      { source: 'sales', name: 'amount', aggregation: 'SUM', sort: 'DESC' },
    ], filters: [
      { source: 'sales', name: 'orgId', operator: 'EQ', parameter: 'organization' },
      { source: 'sales', name: 'day', operator: 'GE', parameter: 'from', boundary: 'START' },
      { source: 'sales', name: 'day', operator: 'LE', parameter: 'to', boundary: 'END' },
    ] }],
    components: ['first', 'second'].map((id) => ({ id, title: id, type: 'TABLE', dataset: 'data',
      bindings: { organization: 'org', from: 'window', to: 'window' }, position: { x: 0, y: 0, width: 6, height: 4 } })) };
}

describe('隔离体验的示例数据集', () => {
  it('切换维度时先按所选组合重新汇总，并拒绝未配置字段', () => {
    const page = design(); const dataset = page.datasets[0]!; const component = page.components[0]!;
    dataset.fields[0]!.fieldId = 'org'; dataset.fields[1]!.fieldId = 'amount';
    dataset.fields.push({ source: 'sales', name: 'day', aggregation: 'NONE', fieldId: 'day' });
    component.type = 'LINE'; component.selectedFields = ['org', 'amount'];
    component.chartSelection = { multiDimension: true, dimensionCandidates: ['org', 'day'], metricCandidates: ['amount'], defaultDimensions: ['org'], defaultMetrics: ['amount'] };
    const one = queryDemoDataset(page, catalog, 'first', {}, { dimensions: ['org'], metrics: ['amount'] });
    const two = queryDemoDataset(page, catalog, 'first', {}, { dimensions: ['org', 'day'], metrics: ['amount'] });
    expect(one.rows).toHaveLength(2);
    expect(two.rows.length).toBeGreaterThan(one.rows.length);
    expect(two.rows.every((row) => row.length === 3)).toBe(true);
    expect(() => queryDemoDataset(page, catalog, 'first', {}, { dimensions: ['forged'], metrics: ['amount'] })).toThrow();
  });
  it('字段选择顺序不改变数据集原有多字段排序优先级', () => {
    const page = design(); const dataset = page.datasets[0]!; const component = page.components[0]!;
    dataset.fields[0]!.fieldId = 'org'; dataset.fields[1]!.fieldId = 'amount';
    dataset.fields.push({ source: 'sales', name: 'day', aggregation: 'NONE', fieldId: 'day', sort: 'ASC' });
    component.type = 'LINE'; component.selectedFields = ['day', 'org', 'amount'];
    component.chartSelection = { multiDimension: true, dimensionCandidates: ['org', 'day'], metricCandidates: ['amount'], defaultDimensions: ['day', 'org'], defaultMetrics: ['amount'] };
    const result = queryDemoDataset(page, catalog, 'first', {}, { dimensions: ['day', 'org'], metrics: ['amount'] });
    expect(result.rows[0]).toEqual(['2026-11-17', '华北组织', 271000]);
    expect(result.rows[1]).toEqual(['2026-10-28', '华南组织', 177000]);
  });
  it('排序键并列时按数据集定义顺序稳定截取，维度顺序反转不改变分组', () => {
    const page = design(); const dataset = page.datasets[0]!; const component = page.components[0]!;
    dataset.fields = [
      { source: 'organizations', name: 'name', aggregation: 'NONE', fieldId: 'org' },
      { source: 'sales', name: 'day', aggregation: 'NONE', fieldId: 'day' },
      { source: 'sales', name: 'amount', aggregation: 'COUNT', fieldId: 'count', sort: 'DESC' },
    ];
    dataset.limit = 2;
    component.type = 'LINE'; component.selectedFields = ['day', 'org', 'count'];
    component.chartSelection = { multiDimension: true, dimensionCandidates: ['org', 'day'], metricCandidates: ['count'], defaultDimensions: ['day', 'org'], defaultMetrics: ['count'] };
    const reverse = queryDemoDataset(page, catalog, 'first', {}, { dimensions: ['day', 'org'], metrics: ['count'] });
    const normal = queryDemoDataset(page, catalog, 'first', {}, { dimensions: ['org', 'day'], metrics: ['count'] });
    expect(reverse.rows.map((row) => [row[1], row[0], row[2]])).toEqual(normal.rows);
    expect(normal.rows).toEqual([['华北组织', '2026-10-24', 1], ['华北组织', '2026-11-01', 1]]);
  });
  it('模拟当前组织条件不因图表切换消失，禁用后保留完整虚构样本范围', () => {
    const page = design(); const dataset = page.datasets[0]!; const component = page.components[0]!;
    dataset.fields[0]!.fieldId = 'org'; dataset.fields[1]!.fieldId = 'amount';
    dataset.fields.push({ source: 'sales', name: 'day', aggregation: 'NONE', fieldId: 'day' });
    dataset.scopeConditions = [{ source: 'sales', kind: 'TENANT', enabled: true }, { source: 'sales', kind: 'ORGANIZATION', enabled: true }];
    component.type = 'LINE'; component.selectedFields = ['org', 'amount'];
    component.chartSelection = { multiDimension: true, dimensionCandidates: ['org', 'day'], metricCandidates: ['amount'], defaultDimensions: ['org'], defaultMetrics: ['amount'] };
    const selected = { dimensions: ['org', 'day'], metrics: ['amount'] };
    const scoped = queryDemoDataset(page, catalog, 'first', {}, selected);
    expect(scoped.rows.length).toBeGreaterThan(0);
    expect(scoped.rows.every((row) => row[0] === '华北组织')).toBe(true);
    dataset.scopeConditions[1]!.enabled = false;
    const unfiltered = queryDemoDataset(page, catalog, 'first', {}, selected);
    expect(unfiltered.rows.some((row) => row[0] === '华南组织')).toBe(true);
    expect(unfiltered.rows.some((row) => row[0] === '华北组织')).toBe(true);
  });
  it('右侧模拟组织条件在左连接匹配阶段执行，不丢弃左侧样本', () => {
    const page = design(); const dataset = page.datasets[0]!;
    dataset.leftRelations = ['salesOrganization'];
    dataset.scopeConditions = [{ source: 'organizations', kind: 'ORGANIZATION', enabled: true }];
    const rows = queryDemoDataset(page, catalog, 'first', {}).rows;
    expect(rows).toContainEqual(['华北组织', 463000]);
    expect(rows).toContainEqual([null, 458000]);
  });
  it('按图表所选字段投影结果，缺失字段不得静默显示其他列', () => {
    const page = design();
    page.datasets[0]!.fields[0]!.fieldId = 'dimension';
    page.datasets[0]!.fields[1]!.fieldId = 'amount';
    page.components[0]!.selectedFields = ['amount'];
    expect(queryDemoDataset(page, catalog, 'first', {}).rows).toEqual([[463000], [458000]]);
    page.components[0]!.selectedFields = ['missing'];
    expect(() => queryDemoDataset(page, catalog, 'first', {})).toThrow('示例图表字段不可用');
  });
  it('多事实汇总按记录去重，同金额的不同目标仍分别计入', () => {
    const page = design();
    page.datasets[0]!.relations.push('organizationGoals');
    page.datasets[0]!.aggregationMode = 'FACT_DISTINCT';
    page.datasets[0]!.fields.push({ source: 'goals', name: 'amount', aggregation: 'SUM' });
    expect(queryDemoDataset(page, catalog, 'first', {}).rows).toEqual([
      ['华北组织', 463000, 200000], ['华南组织', 458000, 300000],
    ]);
  });
  it('左连接保留没有匹配的上级并在计数中返回零', () => {
    const page = design();
    page.datasets[0]!.root = 'parentOrganizations';
    page.datasets[0]!.relations = ['parentOrganizationChildren'];
    page.datasets[0]!.leftRelations = ['parentOrganizationChildren'];
    page.datasets[0]!.filters = [];
    page.datasets[0]!.fields = [{ source: 'parentOrganizations', name: 'name', aggregation: 'NONE' },
      { source: 'organizations', name: 'id', aggregation: 'COUNT' }];
    expect(queryDemoDataset(page, catalog, 'first', {}).rows).toEqual([['示例集团', 2], ['空示例集团', 0]]);
  });
  it('连续关联收入、组织与上级组织并按上级汇总', () => {
    const page = design();
    page.datasets[0]!.relations.push('organizationParent');
    page.datasets[0]!.fields[0] = { source: 'parentOrganizations', name: 'name', aggregation: 'NONE' };
    expect(queryDemoDataset(page, catalog, 'first', {}).rows).toEqual([['示例集团', 921000]]);
    expect(queryDemoDataset(page, catalog, 'first', { org: 'north' }).rows).toEqual([['示例集团', 463000]]);
  });
  it('仅恢复仍存在且类型未变化的共享条件', () => {
    const previous = design().parameters;
    const next = [
      { key: 'org', type: 'TEXT' as const, required: false, requiredForAll: false },
      { key: 'window', type: 'DATE_RANGE' as const, required: false, requiredForAll: false },
      { key: 'newCondition', type: 'TEXT' as const, required: false, requiredForAll: false },
    ];
    expect(retainCompatibleParameters(previous, next, { org: 'north', window: '2026-11-01/2026-11-30', removed: 'old' }))
      .toEqual({ window: '2026-11-01/2026-11-30' });
    const originalObjects = new Map(previous.map((parameter) => [parameter.key, parameter]));
    const recreated = [previous[0]!, { ...previous[1]! }];
    expect(retainCompatibleParameters(previous, recreated, { org: 'north', window: '2026-11-01/2026-11-30' }, originalObjects))
      .toEqual({ org: 'north' });
  });
  it('按关联组织分组，并让多个组件共享组织与时间范围', () => {
    const page = design();
    expect(queryDemoDataset(page, catalog, 'first', {}).rows).toEqual([['华北组织', 463000], ['华南组织', 458000]]);
    const params = { org: 'north', window: '2026-11-01/2026-11-30' };
    expect(queryDemoDataset(page, catalog, 'first', params).rows).toEqual([['华北组织', 378000]]);
    expect(queryDemoDataset(page, catalog, 'second', params).rows).toEqual([['华北组织', 378000]]);
    expect(queryDemoDataset(page, catalog, 'first', { org: "north' OR '1'='1" }).rows).toEqual([]);
  });

  it('应用排序与排行上限，并拒绝未登记关联', () => {
    const page = design();
    page.datasets[0]!.limit = 1;
    expect(queryDemoDataset(page, catalog, 'first', {})).toEqual({ rows: [['华北组织', 463000]], hasMore: true });
    page.datasets[0]!.relations = ['forged'];
    expect(() => queryDemoDataset(page, catalog, 'first', {})).toThrow();
  });

  it('支持可信示例组织列表和共享日月粒度', () => {
    const page = design();
    page.parameters = [{ key: 'period', type: 'TIME_GRAIN', required: true, requiredForAll: true }];
    page.datasets[0]!.fields = [
      { source: 'sales', name: 'day', aggregation: 'NONE', grainParameter: 'grain', sort: 'ASC' },
      { source: 'sales', name: 'amount', aggregation: 'SUM' },
    ];
    page.datasets[0]!.filters = [{ source: 'sales', name: 'orgId', operator: 'IN', context: 'AUTHORIZED_ORG_IDS' }];
    page.components[0]!.bindings = { grain: 'period' };
    expect(queryDemoDataset(page, catalog, 'first', { period: 'MONTH' }).rows).toEqual([
      ['2026-10', 262000], ['2026-11', 659000],
    ]);
    page.datasets[0]!.filters = [{ source: 'sales', name: 'orgId', operator: 'EQ', context: 'CURRENT_ORG_ID' }];
    expect(queryDemoDataset(page, catalog, 'first', { period: 'MONTH' }).rows).toEqual([
      ['2026-10', 85000], ['2026-11', 378000],
    ]);
  });

  it('当前示例用户和租户来自固定上下文而非页面参数', () => {
    const page = design();
    page.datasets[0]!.fields = [{ source: 'sales', name: 'amount', aggregation: 'SUM' }];
    page.datasets[0]!.filters = [
      { source: 'sales', name: 'ownerId', operator: 'EQ', context: 'CURRENT_USER_ID' },
      { source: 'sales', name: 'tenantId', operator: 'EQ', context: 'CURRENT_TENANT_ID' },
      { source: 'sales', name: 'orgId', operator: 'IN', context: 'AUTHORIZED_ORG_IDS' },
    ];
    page.components[0]!.bindings = {};
    expect(queryDemoDataset(page, catalog, 'first', { userId: 'demo-other', tenantId: 'forged' }).rows).toEqual([[436000]]);
  });

  it('枚举分组显示业务名称，共享条件使用登记的选项', () => {
    const page = design();
    page.parameters = [{ key: 'state', type: 'ENUM', required: false, requiredForAll: false }];
    page.datasets[0]!.fields = [
      { source: 'sales', name: 'status', aggregation: 'NONE' },
      { source: 'sales', name: 'amount', aggregation: 'SUM', sort: 'DESC' },
    ];
    page.datasets[0]!.filters = [{ source: 'sales', name: 'status', operator: 'EQ', parameter: 'statusFilter' }];
    page.components.forEach((component) => { component.bindings = { statusFilter: 'state' }; });
    expect(demoEnumChoices(page, catalog).state).toEqual([{ value: 'SETTLED', label: '已结算' }, { value: 'PENDING', label: '待结算' }]);
    expect(queryDemoDataset(page, catalog, 'first', {}).rows).toEqual([['已结算', 463000], ['待结算', 458000]]);
    expect(queryDemoDataset(page, catalog, 'first', { state: 'PENDING' }).rows).toEqual([['待结算', 458000]]);
    const original = new Map(page.parameters.map((parameter) => [parameter.key, parameter]));
    expect(retainCompatibleParameters(page.parameters, page.parameters, { state: 'PENDING' }, original,
      { state: [{ value: 'SETTLED', label: '已结算' }] })).toEqual({});
    expect(retainCompatibleParameters(page.parameters, page.parameters, { state: 'PENDING' }, original,
      demoEnumChoices(page, catalog))).toEqual({ state: 'PENDING' });
  });
});

// 本地示例不具备真实数据库窗口和公式编译器，禁止将未知统计错误地当成最大值。
it('复杂公式和分析需要真实数据预览',()=>{
 const page=design();
 const item=page.datasets[0]!.fields[1]!;
 item.aggregation='CALC';
 expect(()=>queryDemoDataset(page,catalog,'first',{})).toThrow('真实');
 item.aggregation='SUM';item.analysis={kind:'RANK'};
 expect(()=>queryDemoDataset(page,catalog,'first',{})).toThrow('真实');
});

// 同一组织出现多次只计一次。
it('示例数据按组织去重计数',()=>{
 const page=design();
 page.datasets[0]!.fields=[{name:'orgId',source:'sales',aggregation:'UNIQUE'}];
 expect(queryDemoDataset(page,catalog,'first',{}).rows).toEqual([[2]]);
});
