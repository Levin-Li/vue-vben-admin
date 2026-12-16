import type { ReportDataset, ReportSourceCatalog } from '../../api/report-definition-management-service';

/** 服务端实体的可选 null 按报表 JSON 约定转为缺省；保留 false、0 和空数组。 */
export function cloneReportDatasetDefinition(definition: ReportDataset): ReportDataset {
  return JSON.parse(JSON.stringify(definition, (_key, value) => value === null ? undefined : value)) as ReportDataset;
}

/** 独立副本重新接受当前主体的范围校验，不擅自改变共享快照中的关闭条件。 */
export function canCopyScopeConditions(definition: ReportDataset, catalog: ReportSourceCatalog): boolean {
  return (definition.scopeConditions || []).every((condition) => condition.enabled ||
    (condition.kind === 'TENANT' ? !!catalog.scopeConditionPermissions?.canDisableTenant : !!catalog.scopeConditionPermissions?.canDisableOrganization));
}

/** 复制配置而不保留共享对象引用；报表中的标识必须唯一。 */
export function copySharedDataset(definition: ReportDataset, existing: ReportDataset[]): ReportDataset {
  if (existing.length >= 32) throw new Error('单个报表最多支持 32 个数据集');
  let suffix = 1;
  while (existing.some((item) => item.id === `dataset${suffix}`)) suffix++;
  const copy = { ...cloneReportDatasetDefinition(definition), id: `dataset${suffix}` };
  delete copy.sharedDatasetId;
  delete copy.sharedDatasetVersion;
  // 页面参数键属于来源报表，不能带入另一张报表的参数空间。
  delete copy.parameterBindings;
  return copy;
}

export function referenceSharedDataset(definition: ReportDataset, existing: ReportDataset[], id: string, version: number): ReportDataset {
  if (!id || !Number.isSafeInteger(version) || version < 1) throw new Error('数据集版本不可用');
  return { ...copySharedDataset(definition, existing), sharedDatasetId: id, sharedDatasetVersion: version };
}
