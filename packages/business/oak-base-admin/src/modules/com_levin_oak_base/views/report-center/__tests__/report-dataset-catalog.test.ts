import { describe, expect, it } from 'vitest';
import { removeDatasetBranch, reportDatasetCatalog, setExternalDatasetSource } from '../report-dataset-catalog';
import { addComponent, newReportDesign, validateReportDesign } from '../report-design';
import type { ReportDataset, ReportSourceCatalog } from '../../../api/report-definition-management-service';
import type { ReportExternalMetadata } from '../../../api/report-data-source-service';

describe('数据集独立目录', () => {
  it('依赖缺失、重复或不连通时不改写草稿', () => {
    const local: ReportSourceCatalog = { sources: [], relations: [] };
    const edge = { id: 'r', leftSource: 'a', leftField: 'key', rightSource: 'b', rightField: 'key' };
    for (const edges of [[], [edge, edge], [{ ...edge, leftSource: 'other' }], [{ ...edge, rightSource: 'a' }]]) {
      const draft: ReportDataset = { id: 'd', root: 'a', dataSourceId: 'db', relations: ['r'], leftRelations: ['r'],
        externalRelations: edges, fields: [{ source: 'a', name: 'id', aggregation: 'NONE' }],
        filters: [{ source: 'b', name: 'id', operator: 'EQ', parameter: 'scope' }] };
      const original = structuredClone(draft);
      expect(removeDatasetBranch(draft, local, 'r')).toBe(false);
      expect(draft).toEqual(original);
    }
  });
  it('显式系统来源使用本地目录，含外部关联的本地配置拒绝展示', () => {
    const local: ReportSourceCatalog = { sources: [{ id: 'local', title: '本地实体', fields: [] }], relations: [] };
    const dataset: ReportDataset = { id: 'd', dataSourceId: '__system__', root: 'local', fields: [], filters: [], relations: [] };
    expect(reportDatasetCatalog(dataset, local, {})).toBe(local);
    expect(reportDatasetCatalog({ ...dataset, externalRelations: [{ id: 'bad' } as any] }, local, {})).toEqual({ sources: [], relations: [] });
    expect(() => setExternalDatasetSource(dataset, { dataSourceId: '__system__', tables: [{ id: 'local', name: '本地', fields: [] }] }, 'local')).toThrow();
  });
  it('按数据源标识隔离元数据，相同关系标识不会跨数据集串用', () => {
    const local: ReportSourceCatalog = { sources: [{ id: 'local', title: '本地实体', fields: [] }], relations: [] };
    const source = (id: string): ReportExternalMetadata => ({ dataSourceId: id, tables: [
      { id: `${id}a`, name: '主表', fields: [{ id: 'id', name: '编号', type: 'STRING' }] },
      { id: `${id}b`, name: '关联表', fields: [{ id: 'id', name: '编号', type: 'STRING' }] },
    ] });
    const data = (id: string): ReportDataset => ({ id, dataSourceId: id, root: `${id}a`, fields: [], filters: [], relations: ['r1'],
      externalRelations: [{ id: 'r1', leftSource: `${id}a`, leftField: 'id', rightSource: `${id}b`, rightField: 'id' }] });
    const metadata = { one: source('one'), two: source('two') };
    expect(reportDatasetCatalog(data('one'), local, metadata).relations[0]?.rightSource).toBe('oneb');
    expect(reportDatasetCatalog(data('two'), local, metadata).relations[0]?.rightSource).toBe('twob');
    expect(reportDatasetCatalog(data('one'), local, { two: source('two') }).sources).toEqual([]);
    expect(reportDatasetCatalog({ ...data('one'), dataSourceId: undefined, root: 'local', externalRelations: undefined }, local, metadata)).toBe(local);
  });
  it('切换到外部来源时清空本地范围、关系和字段，保留数据集身份', () => {
    const dataset: ReportDataset = { id: 'd', title: '名称', root: 'local', relations: ['r'], fields: [], filters: [],
      scopeConditions: [{ source: 'local', kind: 'TENANT', enabled: true }], parameterBindings: { p: 'filter' } };
    const metadata: ReportExternalMetadata = { dataSourceId: 'db', tables: [{ id: 'root', name: '订单', fields: [] }] };
    setExternalDatasetSource(dataset, metadata, 'root');
    expect(dataset).toMatchObject({ id: 'd', title: '名称', dataSourceId: 'db', root: 'root', relations: [], fields: [], filters: [] });
    expect(dataset.scopeConditions).toBeUndefined(); expect(dataset.parameterBindings).toBeUndefined();
    expect(() => setExternalDatasetSource(dataset, metadata, 'unknown')).toThrow();
  });
  it('设计校验为每个数据集独立解析同名关联，不混用其他连接', () => {
    const local: ReportSourceCatalog = { sources: [], relations: [] };
    const source = (id: string): ReportExternalMetadata => ({ dataSourceId: id, tables: [
      { id: `${id}a`, name: '主表', fields: [{ id: 'id', name: '编号', type: 'STRING' }] },
      { id: `${id}b`, name: '关联表', fields: [{ id: 'id', name: '编号', type: 'STRING' }] },
    ] });
    const data = (id: string): ReportDataset => ({ id, dataSourceId: id, root: `${id}a`, fields: [{ source: `${id}a`, name: 'id', aggregation: 'NONE' }], filters: [], relations: ['r1'],
      externalRelations: [{ id: 'r1', leftSource: `${id}a`, leftField: 'id', rightSource: `${id}b`, rightField: 'id' }] });
    const design = newReportDesign('测试'); const first = data('one'); const second = data('two');
    design.datasets.push(first, second); addComponent(design, 'one'); addComponent(design, 'two');
    const metadata = { one: source('one'), two: source('two') };
    expect(validateReportDesign(design, local, (dataset) => reportDatasetCatalog(dataset, local, metadata))).toEqual([]);
    expect(validateReportDesign(design, local, (dataset) => reportDatasetCatalog(dataset, local, { one: metadata.one })).length).toBeGreaterThan(0);
  });
  it('外部关联按最新目录控制主表汇总，保留组织条件并拒绝时间粒度', () => {
    const local: ReportSourceCatalog = { sources: [], relations: [] };
    const metadata: ReportExternalMetadata = { dataSourceId: 'db', tables: [
      { id: 'a', name: '主表', fields: [{ id: 'org', name: '组织', type: 'STRING' }, { id: 'amount', name: '金额', type: 'DECIMAL' }] },
      { id: 'b', name: '关联表', fields: [{ id: 'org', name: '组织', type: 'STRING' }] },
    ] };
    const dataset: ReportDataset = { id: 'd', dataSourceId: 'db', root: 'a', relations: [],
      fields: [{ source: 'a', name: 'org', aggregation: 'NONE' }], filters: [{ source: 'a', name: 'org', operator: 'EQ', context: 'CURRENT_ORG_ID' }] };
    const design = newReportDesign('测试'); design.datasets.push(dataset); addComponent(design, dataset.id);
    const resolve = (item: ReportDataset) => reportDatasetCatalog(item, local, { db: metadata });
    expect(validateReportDesign(design, local, resolve)).toEqual([]);
    dataset.relations.push('r'); dataset.externalRelations = [{ id: 'r', leftSource: 'a', leftField: 'org', rightSource: 'b', rightField: 'org' }];
    dataset.fields.push({ source: 'a', name: 'amount', aggregation: 'SUM' });
    expect(validateReportDesign(design, local, resolve)).toContain('数据集 d 的关联可能导致重复统计');

    // 可用键只能来自当前目录，右表可分组但不能作为汇总指标。
    metadata.tables[1]!.aggregateJoinFieldId = 'org';
    expect(validateReportDesign(design, local, resolve)).toEqual([]);
    dataset.fields.push({ source: 'b', name: 'org', aggregation: 'COUNT' });
    expect(validateReportDesign(design, local, resolve)).toContain('外部数据集 d 只能汇总主表字段');
    dataset.fields.pop();
    metadata.tables[1]!.aggregateJoinFieldId = null;
    expect(validateReportDesign(design, local, resolve)).toContain('数据集 d 的关联可能导致重复统计');
    dataset.fields[0]!.grain = 'DAY';
    expect(validateReportDesign(design, local, resolve)).toContain('外部数据集 d 暂不支持时间粒度或按事实去重');
  });
});
