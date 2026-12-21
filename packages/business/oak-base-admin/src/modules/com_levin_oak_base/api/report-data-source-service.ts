import { CRUD, ResAuthorize, Service } from '@levin/admin-framework';
import { ReportRequestService } from './report-request-service';
import { OAK_BASE_API_MODULE } from './_module';

export type ReportDatabaseType = 'PostgreSQL' | 'MySQL' | 'MariaDB' | 'Oracle' | 'SQLServer' | 'Dameng' | 'Kingbase' | 'ClickHouse' | 'H2';
export interface ReportDataSourceItem {
  id: string;
  name: string;
  databaseType?: ReportDatabaseType;
  host?: string;
  port?: number;
  maxPoolSize?: number;
  databaseName?: string;
  schemaName?: string;
  username?: string;
  passwordConfigured?: boolean;
  connectionProperties?: Record<string, string>;
  tenantId?: null | string;
  orgId?: null | string;
  enable: boolean;
  editable?: boolean;
  remark?: string;
  optimisticLock?: number;
  systemDefault: boolean;
  lastSyncTime?: null | string;
  lastSyncStatus?: null | 'FAILED' | 'PENDING' | 'RUNNING' | 'SUCCESS';
  lastSyncError?: null | string;
  /** 仅表示当前主体可尝试删除，引用冲突由服务端最终判定。 */
  deleteCandidate?: boolean;
}
export type ReportDataSourceSave = Omit<ReportDataSourceItem, 'passwordConfigured' | 'systemDefault' | 'deleteCandidate' | 'editable' | 'lastSyncTime' | 'lastSyncStatus' | 'lastSyncError'> & { password?: string };
export interface ReportDataSourcePage { items: ReportDataSourceItem[]; pageIndex: number; pageSize: number; totals: number }
export interface ReportExternalMetadata {
  dataSourceId: string;
  tables: Array<{ aggregateJoinFieldId?: null | string; id: string; name: string; description?: null | string;
    fields: Array<{ id: string; name: string; description?: null | string; type: 'STRING' | 'INTEGER' | 'DECIMAL' | 'DATE' | 'DATETIME' | 'BOOLEAN' }> }>;
}

@Service({ basePath: '/ReportDataSource', controllerClass: 'com.levin.oak.base.controller.BizReportDataSourceController', title: '报表数据源', type: '平台数据-报表数据源' })
export class ReportDataSourceService extends ReportRequestService {
  constructor() { super(OAK_BASE_API_MODULE); }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据源', action: '查询列表' })
  list(params: Record<string, unknown> = {}, headers?: Record<string,string>): Promise<ReportDataSourcePage> { return this.get('list', { params, ...(headers ? {headers} : {}) }); }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据源', action: '查看详情' })
  retrieve(id: string, tenantId?: string): Promise<ReportDataSourceItem> { return this.get('retrieve', { params: { id, ...(tenantId ? { tenantId } : {}) } }); }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据源', action: '查询列表' })
  metadata(id: string): Promise<ReportExternalMetadata> { return this.get('metadata', { params: { id } }); }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据源', action: '更新' })
  @CRUD.Op({ label: '同步库表' })
  syncMetadata(data: { id: string; optimisticLock: number; tenantId?: string }): Promise<boolean> {
    return this.post('syncMetadata', { data, __silentError: true });
  }

  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据源', action: '查看详情' })
  @CRUD.Op({ label: '查看库表' })
  tableModel(data: { id: string; optimisticLock: number; tenantId?: string }): Promise<ReportExternalMetadata> {
    return this.post('tableModel', { data, __silentError: true });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据源', action: '查看详情' })
  @CRUD.Op({ label: '测试连接' })
  testConnection(data: { id: string; optimisticLock: number; tenantId?: string }): Promise<boolean> {
    return this.post('testConnection', { data, __silentError: true });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据源', action: '新增' })
  @CRUD.Op({ label: '新增数据源' })
  create(data: Omit<ReportDataSourceSave, 'id'>): Promise<string> { return this.post('create', { data }); }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据源', action: '更新' })
  @CRUD.Op({ label: '修改数据源' })
  update(data: ReportDataSourceSave): Promise<string> { return this.post('update', { data }); }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表数据源', action: '删除' })
  @CRUD.Op({ label: '删除数据源' })
  delete(data: { id: string; optimisticLock: number; tenantId?: null | string }): Promise<boolean> {
    // 页面在确认当前身份和选择后统一提示，避免旧请求的全局错误污染新范围。
    return this.post('delete', { data, __silentError: true });
  }
}
export const reportDataSourceService = new ReportDataSourceService();
