import type { ReportDataset, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { hasInvalidLocalExternalRelations, isExternalReportDataSource } from './report-source-kind';

type Kind=NonNullable<ReportDataset['scopeConditions']>[number]['kind'];
export const scopeNames:Record<Kind,string>={
  TENANT:'当前租户', ORGANIZATION:'我的组织（仅所属组织）', ORG_ACCESS:'我有权限的组织',
  PERSONAL:'我的个人数据权限', CONFIDENTIAL:'我的机密访问等级',
};
// 固定范围与普通条件使用相同的字段、比较和值布局。
const comparisons:Record<Kind,[string,string,string,string?]>={
  TENANT:['租户','等于','用户租户','平台没有当前租户时匹配租户为空的记录'],
  ORGANIZATION:['组织','等于','用户所属组织','用户没有所属组织时匹配组织为空的记录'],
  ORG_ACCESS:['组织','在集合内','用户有权限的组织','具有全部组织权限时不额外限制'],
  PERSONAL:['所属人','等于','用户本人','具有全部个人数据权限时不额外限制'],
  CONFIDENTIAL:['机密等级','小于等于','用户机密访问等级','机密等级为空也满足；未设置访问等级时仅匹配空值'],
};
export function scopeComparison(object:string,kind:Kind){
  const [field,operator,right,title]=comparisons[kind];
  return {left:object+'.'+field,operator,right,title};
}
export const scopeShort:Record<Kind,string>={
  TENANT:'租户', ORGANIZATION:'组织', ORG_ACCESS:'组织', PERSONAL:'个人', CONFIDENTIAL:'机密等级',
};
export function canDisableScope(kind:Kind,catalog:ReportSourceCatalog){
  const permissions=catalog.scopeConditionPermissions;
  switch(kind){
    case 'TENANT':return !!permissions?.canDisableTenant;
    case 'ORG_ACCESS':case 'ORGANIZATION':return !!permissions?.canDisableOrganization;
    case 'PERSONAL':return !!permissions?.canDisablePersonal;
    case 'CONFIDENTIAL':return !!permissions?.canDisableConfidential;
    default:return false;
  }
}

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
    // 新版直接消费服务端默认项；旧目录仍使用旧的当前组织语义。
    const kinds:Kind[]=capability.defaultKinds??[];
    if(!capability.defaultKinds){
      if(capability.tenant)kinds.push('TENANT');
      if(capability.organization)kinds.push('ORGANIZATION');
    }
    for (const kind of kinds) {
      const stored=existing.find(item=>item.source===id &&
        (item.kind===kind || kind==='ORG_ACCESS' && item.kind==='ORGANIZATION'));
      conditions.push(stored??{source:id,kind,enabled:true});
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
