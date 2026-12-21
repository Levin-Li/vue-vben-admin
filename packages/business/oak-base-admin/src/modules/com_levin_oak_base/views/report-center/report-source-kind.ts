import type { ReportDataset } from '../../api/report-definition-management-service';

/** 系统标识是本项目实体来源，不是外部数据库连接。 */
export function isExternalReportDataSource(
  id: null | string | undefined,
): boolean {
  return !!id && id !== '__system__';
}

/** 本地来源不得携带外部关联；不完整或未知格式同样失败关闭。 */
export function hasInvalidLocalExternalRelations(
  dataset: ReportDataset,
): boolean {
  const relations = dataset.externalRelations;
  return (
    !isExternalReportDataSource(dataset.dataSourceId) &&
    relations != null &&
    (!Array.isArray(relations) || relations.length > 0)
  );
}

// 设计器与助手共用同一个受支持枚举映射，其他类型由能力目录明确给出。
export function externalDesignType(value: string) {
  return value === 'PostgreSQL-PostgreSQL' ? 'PostgreSQL' : value;
}
