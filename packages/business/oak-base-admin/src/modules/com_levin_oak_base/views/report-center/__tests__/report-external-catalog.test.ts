import { describe, expect, it } from 'vitest';
import { externalCatalog } from '../report-external-catalog';
import { addExternalRelation, replaceExternalKeys } from '../report-external-relation';
import type { ReportDataset } from '../../../api/report-definition-management-service';
import type { ReportExternalMetadata } from '../../../api/report-data-source-service';

const metadata: ReportExternalMetadata = { dataSourceId: 'db', tables: [
  { id: 'a', name: '订单', description: '订单表', fields: [{ id: 'id', name: '编号', description: '订单编号', type: 'STRING' }] },
  { id: 'b', name: '明细', fields: [{ id: 'orderId', name: '订单编号', type: 'STRING' }] },
] };
const dataset: ReportDataset = { id: 'd', dataSourceId: 'db', root: 'a', relations: ['r'], fields: [], filters: [],
  externalRelations: [{ id: 'r', leftSource: 'a', leftField: 'id', rightSource: 'b', rightField: 'orderId' }] };
describe('外部数据源目录', () => {
  it('展示服务端表与字段描述并保守处理关联基数', () => {
    const result = externalCatalog(metadata, dataset);
    expect(result.sources[0]).toMatchObject({ title: '订单', description: '订单表', fields: [{ title: '编号', description: '订单编号' }] });
    expect(result.relations[0]).toMatchObject({ id: 'r', multipliesLeft: true });
  });
  it('拒绝跨数据源及不存在的关联端点', () => {
    expect(() => externalCatalog(metadata, { ...dataset, dataSourceId: 'other' })).toThrow();
    expect(() => externalCatalog(metadata, { ...dataset, externalRelations: [{ ...dataset.externalRelations![0]!, rightSource: 'unknown' }] })).toThrow();
    expect(() => externalCatalog(metadata, { ...dataset, root: 'missing' })).toThrow();
    expect(() => externalCatalog(metadata, { ...dataset, relations: ['missing'] })).toThrow();
  });
  it('重新读取目录时拦截已变更的连接类型与不一致的关联标记', () => {
    const changed = structuredClone(metadata);
    changed.tables[1]!.fields[0]!.type = 'INTEGER';
    expect(() => externalCatalog(changed, dataset)).toThrow();
    expect(() => externalCatalog(metadata, { ...dataset, relations: [] })).toThrow();
    expect(() => externalCatalog(metadata, { ...dataset, leftRelations: ['missing'] })).toThrow();
    expect(() => externalCatalog(metadata, { ...dataset, leftRelations: ['r', 'r'] })).toThrow();
  });
  it('拒绝未知字段类型，保留服务端声明的六种合法类型', () => {
    for (const type of ['STRING', 'INTEGER', 'DECIMAL', 'DATE', 'DATETIME', 'BOOLEAN', 'UNKNOWN']) {
      const input = { ...metadata, tables: [{ ...metadata.tables[0]!, fields: [{ id: 'id', name: '编号', type }] }] } as ReportExternalMetadata;
      const draft = { ...dataset, relations: [], externalRelations: [] };
      if (type === 'UNKNOWN') expect(() => externalCatalog(input, draft)).toThrow();
      else expect(externalCatalog(input, draft).sources[0]?.fields[0]?.type).toBe(type);
    }
  });
  it('同时修复两级关联，保留主表统计、下级条件、连接方式和参数映射', () => {
    const meta = structuredClone(metadata);
    meta.tables[1]!.aggregateJoinFieldId = 'orderId';
    meta.tables.push({ id: 'c', name: '区域', aggregateJoinFieldId: 'id',
      fields: [{ id: 'id', name: '区域编号', type: 'STRING' }] });
    const draft: ReportDataset = { ...dataset, relations: ['r', 'next'], leftRelations: ['r'],
      externalRelations: [
        { ...dataset.externalRelations![0]!, leftField: 'gone' },
        { id: 'next', leftSource: 'b', leftField: 'orderId', rightSource: 'c', rightField: 'gone' },
      ],
      fields: [{ source: 'a', name: 'id', aggregation: 'COUNT' }],
      filters: [{ source: 'c', name: 'id', operator: 'EQ', parameter: 'region' }],
      parameterBindings: { region: 'area' } };
    const before = structuredClone(draft);
    const edits = structuredClone(draft.externalRelations!);
    edits[0]!.leftField = 'id';
    expect(() => replaceExternalKeys(draft, meta, edits)).toThrow();
    expect(draft).toEqual(before);
    edits[1]!.rightField = 'id';
    replaceExternalKeys(draft, meta, edits);
    expect(draft).toEqual({ ...before, externalRelations: edits });
    edits[0]!.leftField = '';
    expect(draft.externalRelations![0]!.leftField).toBe('id');
  });

  it('拒绝切换端点、失效字段、非汇总键、跨源和冻结引用，失败不改写原定义', () => {
    const draft: ReportDataset = structuredClone(dataset);
    draft.fields = [{ source: 'a', name: 'id', aggregation: 'COUNT' }];
    const before = structuredClone(draft);
    const edge = dataset.externalRelations![0]!;
    expect(() => replaceExternalKeys(draft, metadata, [edge])).toThrow('关联汇总键');
    const meta = structuredClone(metadata);
    meta.tables[1]!.aggregateJoinFieldId = 'orderId';
    for (const patch of [{ rightSource: 'a' }, { leftField: 'missing' }, { id: 'other' }])
      expect(() => replaceExternalKeys(draft, meta, [{ ...edge, ...patch }])).toThrow();
    expect(() => replaceExternalKeys(draft, { ...meta, dataSourceId: 'other' }, [edge])).toThrow();
    expect(() => replaceExternalKeys({ ...draft, sharedDatasetId: 'shared' }, meta, [edge])).toThrow();
    meta.tables[1]!.fields[0]!.type = 'INTEGER';
    expect(() => replaceExternalKeys(draft, meta, [edge])).toThrow();
    expect(draft).toEqual(before);
  });

  it('只允许从已连接表添加同源兼容字段，并记录左连接', () => {
    const draft: ReportDataset = { id: 'd', dataSourceId: 'db', root: 'a', relations: [], fields: [], filters: [] };
    expect(() => addExternalRelation(draft, metadata, 'b', 'orderId', 'a', 'id', false)).toThrow();
    addExternalRelation(draft, metadata, 'a', 'id', 'b', 'orderId', true);
    expect(draft.relations).toEqual(['externalRelation1']);
    expect(draft.leftRelations).toEqual(['externalRelation1']);
    expect(externalCatalog(metadata, draft).relations).toHaveLength(1);
  });
  it('关联字段类型不同时提前拒绝，和后端规则一致', () => {
    const draft: ReportDataset = { id: 'd', dataSourceId: 'db', root: 'a', relations: [], fields: [], filters: [] };
    const mismatched: ReportExternalMetadata = { ...metadata, tables: [metadata.tables[0]!, { ...metadata.tables[1]!, fields: [{ id: 'orderId', name: '数量', type: 'INTEGER' }] }] };
    expect(() => addExternalRelation(draft, mismatched, 'a', 'id', 'b', 'orderId', false)).toThrow();
    expect(draft.relations).toEqual([]);
  });
});
