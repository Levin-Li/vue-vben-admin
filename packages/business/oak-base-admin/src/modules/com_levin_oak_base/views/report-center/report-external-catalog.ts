import {businessName} from './report-source-label';
import type { ReportDataset, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { isExternalReportDataSource } from './report-source-kind';
import type { ReportExternalMetadata } from '../../api/report-data-source-service';

/** 元数据标识由服务端生成；前端只组合相同连接内已登记的表和字段。 */
export function externalCatalog(metadata: ReportExternalMetadata, dataset: ReportDataset): ReportSourceCatalog {
  if (!isExternalReportDataSource(dataset.dataSourceId) || dataset.dataSourceId !== metadata.dataSourceId) throw new Error('数据源不匹配');
  const sourceIds = new Set<string>();
  const sources = metadata.tables.map((table) => {
    if (!table.id || sourceIds.has(table.id)) throw new Error('表目录不可用');
    sourceIds.add(table.id);
    const fieldIds = new Set<string>();
    return { id: table.id, title: businessName(table.name,table.description), entityName:table.name, description: table.description,
      fields: table.fields.map((field) => {
        if (!field.id || fieldIds.has(field.id) || !['STRING', 'INTEGER', 'DECIMAL', 'DATE', 'DATETIME', 'BOOLEAN'].includes(field.type)) throw new Error('字段目录不可用');
        fieldIds.add(field.id);
        return { id: field.id, title: businessName(field.name,field.description), description: field.description, type: field.type };
      }) };
  });
  const relationIds = new Set<string>();
  const relations = (dataset.externalRelations || []).map((item) => {
    const left = sources.find((source) => source.id === item.leftSource);
    const right = sources.find((source) => source.id === item.rightSource);
    const leftKey = left?.fields.find((field) => field.id === item.leftField);
    const rightKey = right?.fields.find((field) => field.id === item.rightField);
    if (!item.id || relationIds.has(item.id) || !left || !right || left.id === right.id
        || !leftKey || !rightKey || leftKey.type !== rightKey.type) throw new Error('关联字段不可用');
    relationIds.add(item.id);
    // 关联能否汇总只取决于当前服务端目录，忽略草稿中的基数声明。
    const key = metadata.tables.find((table) => table.id === item.rightSource)?.aggregateJoinFieldId;
    return { ...item, multipliesLeft: !key || key !== item.rightField };
  });
  if (!sourceIds.has(dataset.root)) throw new Error('主表不可用');
  const outer = dataset.leftRelations ?? [];
  if (relations.length !== dataset.relations.length || new Set(outer).size !== outer.length
      || outer.some((id) => !relationIds.has(id))) throw new Error('关联配置不一致');
  const included = new Set([dataset.root]);
  for (const id of dataset.relations) {
    const relation = relations.find((item) => item.id === id);
    if (!relation || !included.has(relation.leftSource) || (included.has(relation.rightSource) && (!dataset.joinRules?.[id] || dataset.root===relation.rightSource))) throw new Error('关联路径不可用');
    included.add(relation.rightSource);
  }
  return { sources, relations };
}
