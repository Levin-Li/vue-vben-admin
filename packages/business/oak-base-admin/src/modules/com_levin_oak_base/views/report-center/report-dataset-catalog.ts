import type { ReportDataset, ReportSourceCatalog } from '../../api/report-definition-management-service';
import type { ReportExternalMetadata } from '../../api/report-data-source-service';
import { externalCatalog } from './report-external-catalog';
import { hasInvalidLocalExternalRelations, isExternalReportDataSource } from './report-source-kind';

/** 调用前由 UI 确认丢弃旧字段；调用方另行清除绑定该数据集的图表配置。 */
export function setExternalDatasetSource(dataset: ReportDataset, metadata: ReportExternalMetadata, root: string): void {
  if (!isExternalReportDataSource(metadata.dataSourceId) || !metadata.tables.some((table) => table.id === root)) throw new Error('数据源或主表不可用');
  dataset.dataSourceId = metadata.dataSourceId;
  dataset.root = root;
  dataset.relations = [];
  dataset.fields = [];
  dataset.filters = [];
  delete dataset.queryRelations;
  delete dataset.modelSources;
  delete dataset.leftRelations;
  delete dataset.externalRelations;
  delete dataset.scopeConditions;
  delete dataset.parameterBindings;
  delete dataset.whereExpression;delete dataset.havingExpression;
  delete dataset.joinRules; delete dataset.having; delete dataset.havingMatch; delete dataset.filterMatch;
  delete dataset.limit;
  delete dataset.aggregationMode;
}

/** 每个数据集独立解析目录，不因其他连接中存在同名关系而跨源读取。 */
export function reportDatasetCatalog(dataset: ReportDataset, local: ReportSourceCatalog,
  metadata: Readonly<Record<string, ReportExternalMetadata>>): ReportSourceCatalog {
  if (hasInvalidLocalExternalRelations(dataset)) return { sources: [], relations: [] };
  if (!isExternalReportDataSource(dataset.dataSourceId)) return dataset.queryRelations?.length?{...local,relations:[...local.relations,...dataset.queryRelations.map(relation=>({...relation,multipliesLeft:true}))]}:local;
  const source = metadata[dataset.dataSourceId!];
  if (!source) return { sources: [], relations: [] };
  try { const catalog=externalCatalog(source, dataset); return local.filterVariables ? {...catalog, filterVariables:local.filterVariables} : catalog; } catch { return { sources: [], relations: [] }; }
}

/** 草稿只用于确定编辑依赖。外部目录失效时仍能移除损坏分支，不据此授权查询。 */
export function removeDatasetBranch(dataset: ReportDataset, local: ReportSourceCatalog, target: string): boolean {
  const external = isExternalReportDataSource(dataset.dataSourceId);
  const edges = external ? dataset.externalRelations : [...local.relations,...(dataset.queryRelations??[]).filter(relation=>!local.relations.some(existing=>existing.id===relation.id)).map(relation=>({...relation,multipliesLeft:true}))];
  if (!edges || !dataset.relations.includes(target) || hasInvalidLocalExternalRelations(dataset)) return false;
  const byId = new Map(edges.map((edge) => [edge.id, edge] as const));
  if (edges.length !== byId.size || (external && edges.length !== dataset.relations.length)) return false;

  // 先核对整棵关联树。不能确认依赖时不修改草稿，尤其不能清空主表筛选。
  const connected = new Set([dataset.root]);
  const removed = new Set<string>();
  const retained: string[] = [];
  for (const id of dataset.relations) {
    const edge = byId.get(id);
    if (!edge || !connected.has(edge.leftSource) || !edge.rightSource || (connected.has(edge.rightSource) && !dataset.joinRules?.[id])) return false;
    connected.add(edge.rightSource);
    if (id === target || removed.has(edge.leftSource)) {if(edge.rightSource!==dataset.root)removed.add(edge.rightSource);}
    else retained.push(id);
  }
  for (const id of retained) removed.delete(byId.get(id)!.rightSource);
  if(dataset.joinRules) {
    for(const id of Object.keys(dataset.joinRules))if(!retained.includes(id))delete dataset.joinRules[id];
    if(!Object.keys(dataset.joinRules).length)delete dataset.joinRules;
  }
  if(dataset.queryRelations){dataset.queryRelations=dataset.queryRelations.filter(relation=>retained.includes(relation.id));if(!dataset.queryRelations.length)delete dataset.queryRelations;}
  dataset.fields=dataset.fields.filter(f=>!f.via||retained.includes(f.via));
  dataset.relations = retained;
  if (dataset.leftRelations) dataset.leftRelations = dataset.leftRelations.filter((id) => retained.includes(id));
  if (dataset.externalRelations) dataset.externalRelations = dataset.externalRelations.filter((edge) => retained.includes(edge.id));
  dataset.fields = dataset.fields.filter((field) => !removed.has(field.source));
  dataset.filters = dataset.filters.filter((filter) => !removed.has(filter.source));
  return true;
}

/** 只为新增选择写入当时的同步版本；重开已有定义不悄悄升级模型结构。 */
export function syncModelSources(dataset:ReportDataset,catalog:ReportSourceCatalog){
  const ids=new Set([dataset.root]);for(const id of dataset.relations){const edge=catalog.relations.find(edge=>edge.id===id);if(edge){ids.add(edge.leftSource);ids.add(edge.rightSource);}}
  for(const relation of dataset.queryRelations??[]){ids.add(relation.leftSource);ids.add(relation.rightSource);}
  const original=dataset.modelSources??[];const refs=[...ids].flatMap(id=>{const stored=original.find(ref=>ref.id===id);if(stored)return [stored];const source=catalog.sources.find(source=>source.id===id);return source?.modelKey&&source.modelVersion?[{id,key:source.modelKey,version:source.modelVersion}]:[];});
  if(refs.length)dataset.modelSources=refs;else delete dataset.modelSources;
}
