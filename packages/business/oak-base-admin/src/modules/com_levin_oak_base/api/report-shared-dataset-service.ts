import { CRUD, ResAuthorize, Service } from '@levin/admin-framework';
import { ReportRequestService } from './report-request-service';
import { OAK_BASE_API_MODULE } from './_module';
import type { ReportDataset, ReportPublicationVersion, ReportSourceCatalog } from './report-definition-management-service';
import type { ReportDesignDataSource } from './report-definition-management-service';
import type { ReportExternalMetadata } from './report-data-source-service';

export interface SharedDatasetDraft {
  id: string; name: string; tenantId?: null | string; orgId?: null | string;
  optimisticLock: number; definitionVersion: number; draftReviewStatus: string;
  supportEvents: string[]; publishedOnline: boolean; publishedVersion?: null | number;
  definition: null | ReportDataset;
}
export interface SharedDatasetAction {
  id: string; expectedLock: number; expectedDefinitionVersion: number; remark?: string; tenantId?: null | string;
}
export type SharedDatasetSummary = Omit<SharedDatasetDraft, 'definition' | 'supportEvents'> & { databaseType?:string|null; enable?: boolean; editable?: boolean };
export interface SharedDatasetPage { items: SharedDatasetSummary[]; totals: number; pageIndex: number; pageSize: number }

@Service({ basePath: '/ReportDataset', controllerClass: 'com.levin.oak.base.controller.BizReportSharedDatasetController', title: '共享报表数据集', type: '平台数据-报表数据集' })
export class ReportSharedDatasetService extends ReportRequestService {
  constructor() { super(OAK_BASE_API_MODULE); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '查询列表' })
  siteTenantViewAvailable(): Promise<boolean> { return this.post('siteTenantViewAvailable', { __silentError: true }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '新增' })
  createLocalCatalog(tenantId?: null | string): Promise<ReportSourceCatalog> { return this.post('createLocalCatalog', { data: tenantId ? { tenantId } : undefined }); }
  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '更新' })
  updateLocalCatalog(tenantId?: null | string): Promise<ReportSourceCatalog> { return this.post('updateLocalCatalog', { data: tenantId ? { tenantId } : undefined }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '新增' })
  createDesignSources(tenantId?: null | string): Promise<ReportDesignDataSource[]> {
    return this.post('createDesignSources', { data: tenantId ? { tenantId } : undefined });
  }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '新增' })
  createDesignMetadata(id: string, tenantId?: null | string): Promise<ReportExternalMetadata> {
    return this.post('createDesignMetadata', { data: { id, ...(tenantId ? { tenantId } : {}) } });
  }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '更新' })
  updateDesignSources(tenantId?: null | string): Promise<ReportDesignDataSource[]> {
    return this.post('updateDesignSources', { data: tenantId ? { tenantId } : undefined });
  }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '更新' })
  updateDesignMetadata(id: string, tenantId?: null | string): Promise<ReportExternalMetadata> {
    return this.post('updateDesignMetadata', { data: { id, ...(tenantId ? { tenantId } : {}) } });
  }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '查询列表' })
  list(data: { pageIndex: number; pageSize: number; publishedOnly: boolean } & Record<string, unknown>, silent = false, headers?: Record<string,string>): Promise<SharedDatasetPage> {
    return this.post('list', { data, ...(headers ? {headers} : {}), ...(silent ? { __silentError: true } : {}) });
  }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '查看详情' })
  published(id: string, tenantId?: null | string): Promise<{ id: string; name: string; publishedVersion: number; definition: ReportDataset }> { return this.post('published', { data: { id, ...(tenantId ? { tenantId } : {}) } }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '新增' })
  copyFromReport(data: { reportId: string; expectedLock: number; expectedDefinitionVersion: number; datasetId: string; name: string; tenantId?: string }): Promise<string> { return this.post('copyFromReport', { data }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '查看详情' })
  @CRUD.Op({ label: '查看数据集草稿' })
  draft(id: string, tenantId?: null | string): Promise<SharedDatasetDraft> { return this.post('draft', { data: { id, ...(tenantId ? { tenantId } : {}) } }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '新增' })
  @CRUD.Op({ label: '新增数据集' })
  createBasic(data: { name: string; orgId?: null | string; tenantId?: null | string }): Promise<string> { return this.post('createBasic', { data }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '更新' })
  @CRUD.Op({ label: '修改基本信息' })
  updateBasic(data: SharedDatasetAction & { name: string }): Promise<void> { return this.post('updateBasic', { data }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '新增' })
  create(data: { name: string; orgId?: null | string; definition: ReportDataset }): Promise<string> { return this.post('create', { data }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '更新' })
  @CRUD.Op({ label: '保存数据集草稿' })
  save(data: SharedDatasetAction & { name: string; definition: ReportDataset }): Promise<void> { return this.post('save', { data }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '删除' })
  @CRUD.Op({ label: '删除数据集' })
  delete(data: Pick<SharedDatasetAction, 'id' | 'expectedLock' | 'expectedDefinitionVersion' | 'tenantId'>): Promise<void> { return this.post('delete', { data, __silentError: true }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '提交审核' })
  @CRUD.Op({ label: '提交审核' })
  submit(data: SharedDatasetAction): Promise<void> { return this.post('submit', { data }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '审核通过' })
  @CRUD.Op({ label: '审核通过' })
  approve(data: SharedDatasetAction): Promise<void> { return this.post('approve', { data }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '审核拒绝' })
  @CRUD.Op({ label: '审核拒绝' })
  reject(data: SharedDatasetAction): Promise<void> { return this.post('reject', { data }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '下线' })
  @CRUD.Op({ label: '下线' })
  offline(data: SharedDatasetAction): Promise<void> { return this.post('offline', { data }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '发布' })
  @CRUD.Op({ label: '重新上线' })
  online(data: SharedDatasetAction): Promise<void> { return this.post('online', { data }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '查看详情' })
  @CRUD.Op({ label: '查看数据集历史' })
  history(id: string, tenantId?: null | string): Promise<ReportPublicationVersion[]> { return this.post('history', { data: { id, ...(tenantId ? { tenantId } : {}) } }); }
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据集', action: '发布' })
  @CRUD.Op({ label: '恢复历史版本' })
  restore(data: SharedDatasetAction & { historyRevision: number }): Promise<void> { return this.post('restore', { data }); }
}
export const reportSharedDatasetService = new ReportSharedDatasetService();
