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
  delete dataset.leftRelations;
  delete dataset.externalRelations;
  delete dataset.scopeConditions;
  delete dataset.parameterBindings;
  delete dataset.limit;
  delete dataset.aggregationMode;
}

/** 每个数据集独立解析目录，不因其他连接中存在同名关系而跨源读取。 */
export function reportDatasetCatalog(dataset: ReportDataset, local: ReportSourceCatalog,
  metadata: Readonly<Record<string, ReportExternalMetadata>>): ReportSourceCatalog {
  if (hasInvalidLocalExternalRelations(dataset)) return { sources: [], relations: [] };
  if (!isExternalReportDataSource(dataset.dataSourceId)) return local;
  const source = metadata[dataset.dataSourceId!];
  if (!source) return { sources: [], relations: [] };
  try { return externalCatalog(source, dataset); } catch { return { sources: [], relations: [] }; }
}
