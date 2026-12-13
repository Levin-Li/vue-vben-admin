import type { ReportDataset } from '../../api/report-definition-management-service';
import type { ReportExternalMetadata } from '../../api/report-data-source-service';
import { externalCatalog } from './report-external-catalog';

/** 仅允许从已连接的表延伸到该数据源内尚未连接的表。 */
export function addExternalRelation(dataset: ReportDataset, metadata: ReportExternalMetadata,
    leftSource: string, leftField: string, rightSource: string, rightField: string, leftJoin: boolean): void {
  const catalog = externalCatalog(metadata, dataset);
  const included = new Set([dataset.root]);
  for (const id of dataset.relations) {
    const relation = catalog.relations.find((item) => item.id === id);
    if (!relation || !included.has(relation.leftSource) || included.has(relation.rightSource)) throw new Error('关联路径不可用');
    included.add(relation.rightSource);
  }
  const left = catalog.sources.find((item) => item.id === leftSource);
  const right = catalog.sources.find((item) => item.id === rightSource);
  const first = left?.fields.find((item) => item.id === leftField);
  const second = right?.fields.find((item) => item.id === rightField);
  if (!included.has(leftSource) || included.has(rightSource) || !first || !second
      || first.type !== second.type) throw new Error('请选择同一数据源中类型相同的关联字段');
  // 在修改草稿前拦截无法保持主表汇总口径的关联。
  if (dataset.fields.some((field) => field.aggregation !== 'NONE')
      && metadata.tables.find((table) => table.id === rightSource)?.aggregateJoinFieldId !== rightField)
    throw new Error('汇总时请选择右表的关联汇总键');
  if (dataset.relations.length >= 7) throw new Error('最多支持 7 条关联');
  let index = 1;
  while ((dataset.externalRelations || []).some((item) => item.id === `externalRelation${index}`)) index++;
  const id = `externalRelation${index}`;
  dataset.externalRelations ||= [];
  dataset.externalRelations.push({ id, leftSource, leftField, rightSource, rightField });
  dataset.relations.push(id);
  if (leftJoin) { dataset.leftRelations ||= []; dataset.leftRelations.push(id); }
}
