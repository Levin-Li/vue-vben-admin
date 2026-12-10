import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';
import type { ReportDefinitionManagementService } from '../../api/report-definition-management-service';

import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { fixedCrudDataAttrTargets } from '../../api/standard-crud-data-attr-targets';
import { OAK_BASE_API_MODULE } from '../../api/_module';
import { createReportCrudAdapter } from './report-crud-adapter';

/** 标准 CRUD 只维护报表基本信息；设计动作进入独立页面。 */
export function createReportCrudConfig(
  service: ReportDefinitionManagementService,
  options: { writeEnabled: boolean; canEdit?: boolean; openDesign: (reportId: string) => Promise<void> },
): CrudPageConfig {
  const adapter = createReportCrudAdapter(service);
  return {
    apiModuleBase: OAK_BASE_API_MODULE,
    apiBase: '/ReportDefinitionManagement',
    tenantObject: true,
    apiService: adapter,
    dataAttrTargets: fixedCrudDataAttrTargets(service, {
      list: { method: 'POST', path: 'list' },
      retrieve: { method: 'POST', path: 'getDraft' },
      create: { method: 'POST', path: 'createBasic' },
      update: { method: 'POST', path: 'updateBasic' },
    }),
    dataAttrConditionKeys: ['reportId', 'optimisticLock', 'definitionVersion', 'draftReviewStatus', 'publishedVersion', 'publishedOnline'],
    queryPermission: buildApiMethodPermissions(service, 'list'),
    detailPermission: buildApiMethodPermissions(service, 'getDraft'),
    createPermission: buildApiMethodPermissions(service, 'createBasic'),
    editPermission: buildApiMethodPermissions(service, 'updateBasic'),
    allowCreate: options.writeEnabled,
    allowEdit: options.writeEnabled,
    // 草稿审核状态和线上快照状态相互独立，不能共用通用 FSM 事件过滤。
    editVisibleOn: "(draftReviewStatus == 'Draft' || draftReviewStatus == 'AuditRejected' || draftReviewStatus == 'Published' || draftReviewStatus == 'Offline')",
    allowRetrieve: true,
    allowDelete: false,
    allowExport: false,
    recordKey: 'reportId',
    title: '报表管理',
    description: '维护报表基本信息，通过设计入口配置数据集和页面。',
    defaultQuery: { pageIndex: 1, pageSize: 10 },
    loadEditRecord: async (record) => adapter.retrieve!({ reportId: record.reportId }),
    fields: [
      { key: 'reportId', label: '报表标识', form: false, table: false },
      { key: 'name', label: '报表名称', required: true, maxLength: 128, search: true, table: true },
      { key: 'orgId', label: '所属组织', type: 'org-tree-select', formCreate: true, formEdit: false, table: true },
      { key: 'definitionVersion', label: '草稿版本', type: 'number', form: false, table: true },
      { key: 'publishedVersion', label: '发布版本', type: 'number', form: false, table: true },
      { key: 'publishedOnline', label: '上线状态', form: false, table: true,
        tableValue: (record) => !record.publishedVersion ? '未发布' : record.publishedOnline ? '已上线' : '已下线' },
      { key: 'draftReviewStatus', label: '审核状态', form: false, table: true,
        tableValue: (record) => ({ Draft: '草稿', AuditPending: '待审核', AuditRejected: '审核拒绝', Approved: '审核通过', Published: '已发布', Offline: '已下线', Archived: '已归档', Deleted: '已删除' } as Record<string, string>)[String(record.draftReviewStatus)] || '未知' },
      { key: 'optimisticLock', label: '乐观锁版本', type: 'number', form: false, table: false, detail: false },
    ],
    rowActions: [{
      displayKey: 'report:design', label: options.writeEnabled && options.canEdit !== false ? '设计' : '查看设计',
      permission: buildApiMethodPermissions(service, 'getDraft'),
      reloadAfterAction: false, successMessage: false,
      handler: async (record) => options.openDesign(String(record.reportId)),
    }],
  };
}
