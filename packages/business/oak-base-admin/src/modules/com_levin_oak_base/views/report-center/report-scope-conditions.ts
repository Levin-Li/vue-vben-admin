import type { ReportDataset, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { hasInvalidLocalExternalRelations, isExternalReportDataSource } from './report-source-kind';

/** 只依据服务端可信目录补齐范围条件，保留已有的管理员选择。 */
export function syncScopeConditions(dataset: ReportDataset, catalog: ReportSourceCatalog): void {
  if (isExternalReportDataSource(dataset.dataSourceId) || hasInvalidLocalExternalRelations(dataset)) return;
  const sourceIds = new Set([dataset.root]);
  for (const id of dataset.relations) {
    const relation = catalog.relations.find((item) => item.id === id);
    if (relation && sourceIds.has(relation.leftSource)) sourceIds.add(relation.rightSource);
  }
  // 旧目录没有能力信息时不猜测，也不删除已存在的条件。
  if ([...sourceIds].some((id) => !catalog.sources.find((source) => source.id === id)?.scopeCapabilities)) return;
  const existing = dataset.scopeConditions || [];
  const conditions: NonNullable<ReportDataset['scopeConditions']> = [];
  for (const id of sourceIds) {
    const capability = catalog.sources.find((source) => source.id === id)!.scopeCapabilities!;
    for (const [kind, enabled] of [['TENANT', capability.tenant], ['ORGANIZATION', capability.organization]] as const) {
      if (enabled) conditions.push(existing.find((item) => item.source === id && item.kind === kind) || { source: id, kind, enabled: true });
    }
  }
  if (conditions.length || dataset.scopeConditions) dataset.scopeConditions = conditions;
}

/** 仅同步服务端为同一来源确认的条件，保留保存期间用户对来源或条件的修改。 */
export function reconcileSavedScopeConditions(
  target: ReportPageDesign,
  submitted: ReportPageDesign,
  saved: ReportPageDesign | null | undefined,
): void {
  if (!Array.isArray(target.datasets) || !Array.isArray(submitted.datasets) || !Array.isArray(saved?.datasets)) return;
  const sourceIdentity = (dataset: ReportDataset) => JSON.stringify({
    root: dataset.root,
    relations: dataset.relations,
    leftRelations: dataset.leftRelations || [],
    dataSourceId: dataset.dataSourceId === '__system__' ? undefined : dataset.dataSourceId,
    externalRelations: dataset.externalRelations || [],
    sharedDatasetId: dataset.sharedDatasetId,
    sharedDatasetVersion: dataset.sharedDatasetVersion,
  });
  for (const dataset of target.datasets) {
    const originals = submitted.datasets.filter((item) => item.id === dataset.id);
    const results = saved.datasets.filter((item) => item.id === dataset.id);
    if (target.datasets.filter((item) => item.id === dataset.id).length !== 1 || originals.length !== 1 || results.length !== 1) continue;
    const original = originals[0]!;
    const result = results[0]!;
    if (sourceIdentity(dataset) !== sourceIdentity(original) || sourceIdentity(original) !== sourceIdentity(result)
        || JSON.stringify(dataset.scopeConditions) !== JSON.stringify(original.scopeConditions)) continue;
    if (result.scopeConditions === undefined) delete dataset.scopeConditions;
    else dataset.scopeConditions = result.scopeConditions.map((condition) => ({ ...condition }));
  }
}
