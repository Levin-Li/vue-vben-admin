import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';
import type { ReportDefinitionManagementService } from '../../api/report-definition-management-service';

import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { fixedCrudDataAttrTargets } from '../../api/standard-crud-data-attr-targets';
import { OAK_BASE_API_MODULE } from '../../api/_module';
import { formatVersionLabel } from '../design-versions';
import { createReportCrudAdapter } from './report-crud-adapter';
import { buildEnumOptionsLoader, tenantOptionsLoader } from '../api-module';
import type { CrudFieldConfig } from '@levin/admin-framework/framework-commons/shared/types';

/** 标准 CRUD 只维护报表基本信息；设计动作进入独立页面。 */
export function createReportCrudConfig(
  service: ReportDefinitionManagementService,
  options: { writeEnabled: boolean; canEdit?: boolean; siteTenantView?: boolean; tenantNames?: Map<string, string>; openDesign: (reportId: string, tenantId?: string) => Promise<void> },
): CrudPageConfig {
  const tenantNames = options.tenantNames ?? new Map<string, string>();
  const loadTenantOptions: typeof tenantOptionsLoader = async (keyword) => {
    const result = await tenantOptionsLoader(keyword);
    for (const option of result) if (option.value != null && option.label != null) tenantNames.set(String(option.value), String(option.label));
    return result;
  };
  const adapter = createReportCrudAdapter(service, tenantNames);
  return {
    apiModuleBase: OAK_BASE_API_MODULE,
    apiBase: '/ReportDefinition',
    tenantObject: true,
    apiService: adapter,
    dataAttrTargets: fixedCrudDataAttrTargets(service, {
      list: { method: 'POST', path: 'list' },
      retrieve: { method: 'POST', path: 'getDraft' },
      create: { method: 'POST', path: 'createBasic' },
      update: { method: 'POST', path: 'updateBasic' },
    }),
    dataAttrConditionKeys: ['reportId', 'tenantId', '__selectedTenant', 'optimisticLock', 'definitionVersion', 'draftReviewStatus', 'publishedVersion', 'publishedOnline', 'latestApprovedVersion', 'onlineVersion', 'hasDraft'],
    queryPermission: buildApiMethodPermissions(service, 'list'),
    detailPermission: buildApiMethodPermissions(service, 'getDraft'),
    createPermission: buildApiMethodPermissions(service, 'createBasic'),
    editPermission: buildApiMethodPermissions(service, 'updateBasic'),
    allowCreate: options.writeEnabled,
    async afterSave({ created, id, formState }) {
      if (created && id && options.canEdit) await options.openDesign(String(id), formState.tenantId || undefined);
      return undefined;
    },
    allowEdit: options.writeEnabled,
    // 草稿审核状态和线上快照状态相互独立，不能共用通用 FSM 事件过滤。
    editVisibleOn: "(draftReviewStatus == 'Draft' || draftReviewStatus == 'AuditRejected' || draftReviewStatus == 'Approved' || draftReviewStatus == 'Published' || draftReviewStatus == 'Offline')",
    allowRetrieve: true,
    allowDelete: false,
    allowExport: true,
    recordKey: 'reportId',
    title: '报表管理',
    description: '维护报表基本信息，通过设计入口配置数据集和页面。',
    defaultQuery: { pageIndex: 1, pageSize: 10 },
    loadEditRecord: async (record) => adapter.retrieve!({ reportId: record.reportId }),
    briefFields: { create: ['tenantId', 'orgId'] },
    fields: [
      // 生成标识（含集合）、菜单标识用于内部定位，版本用于流程与并发控制；均不作为普通查询条件。
      // 创建者、排序代码、启用、可编辑和备注是继承基础字段，本页按审核及上线状态管理，不单独查询。
      { key: 'id', label: '报表标识', form: false, table: false, detail: false },
      { key: 'reportId', label: '报表标识', form: false, table: false },
      { key: 'tenantId', label: '所属租户', type: 'select', disabledOnEdit: true, table: false, search: true,
        searchOrder: -200, loadOptions: loadTenantOptions, remoteSearch: true, visibleForPlatformUser: true },
      { key: '__tenant', label: '所属租户', type: 'tenant', form: false, detail: false, table: true, fixed: 'left', width: 180,
        tableValue: (record) => record.tenantId, visibleForPlatformUser: true, sortable: false },
      { key: 'orgId', label: '所属组织', type: 'org-tree-select', disabledOnEdit: true, table: true, fixed: 'left', width: 150, tenantDependent: true,
        ...(options.siteTenantView ? { placeholder: '留空使用当前站点组织' } : {}) },
      { key: 'orgIdList', label: '所属组织', type: 'org-tree-select', multiple: true, form: false, table: false, detail: false,
        search: true, searchOrder: -190, tenantDependent: true, orgCheckStrictly: true } as CrudFieldConfig & { orgCheckStrictly: boolean },
      { key: 'name', label: '报表名称', required: true, maxLength: 128, search: true, searchOrder: -100, table: true },
      { key: 'menuId', label: '菜单标识', form: false, table: false, detail: false },
      { key: 'definitionVersion', label: '定义修订号', type: 'number', form: false, table: false, detail: false },
      { key: 'publishedVersion', label: '发布修订号', type: 'number', form: false, table: false, detail: false },
      { key: 'hasDraft', label: '工作副本', form: false, table: false, detail: false },
      { key: 'baseVersion', label: '基础版本号', form: false, table: false, detail: false },
      { key: 'latestApprovedVersion', label: '最新正式版本号', form: false, table: false, detail: false },
      { key: 'onlineVersion', label: '线上版本号', form: false, table: false, detail: false },
      { key: 'baseApprovedAt', label: '草稿来源', width: 252, form: false, table: true, sortable: false,
        tableValue: row => row.hasDraft === false ? '无草稿' : row.baseApprovedAt || row.baseVersion ? formatVersionLabel(row.baseVersion, row.baseApprovedAt) : '首次设计' },
      { key: 'latestApprovedAt', label: '最新审核版本', width: 252, form: false, table: true, sortable: false,
        tableValue: row => row.latestApprovedAt || row.latestApprovedVersion ? formatVersionLabel(row.latestApprovedVersion, row.latestApprovedAt) : '暂无' },
      { key: 'onlineApprovedAt', label: '当前线上', width: 252, form: false, table: true, sortable: false,
        tableValue: row => row.onlineApprovedAt || row.onlineVersion ? formatVersionLabel(row.onlineVersion, row.onlineApprovedAt) : '未上线' },
      { key: 'changeDescription', label: '变更说明', form: false, table: false, detail: true },
      { key: 'rejectionReason', label: '打回意见', form: false, table: false, detail: true },
      { key: 'publishedOnline', label: '上线状态', type: 'select', form: false, table: true, search: true,
        options: [{ label: '已上线', value: true }, { label: '未上线', value: false }],
        tableValue: (record) => record.publishedOnline === true ? '已上线' : record.publishedOnline === false ? '未上线' : '-' },
      { key: 'draftReviewStatus', label: '审核状态', type: 'select', form: false, table: true,
        loadOptions: buildEnumOptionsLoader('com.levin.oak.base.entities.enums.SimpleFlowStatus'),
        tableValue: (record) => ({ Draft: '草稿', AuditPending: '待审核', AuditRejected: '审核拒绝', Approved: '审核通过', Published: '已发布', Offline: '已下线', Archived: '已归档', Deleted: '已删除' } as Record<string, string>)[String(record.draftReviewStatus)] || '未知' },
      { key: 'optimisticLock', label: '乐观锁版本', type: 'number', form: false, table: false, detail: false },
      { key: 'inDraftReviewStatus', label: '审核状态', type: 'select', multiple: true, form: false, table: false, detail: false, search: true,
        loadOptions: buildEnumOptionsLoader('com.levin.oak.base.entities.enums.SimpleFlowStatus') },
      { key: 'notInDraftReviewStatus', label: '审核状态（排除）', type: 'select', multiple: true, form: false, table: false, detail: false,
        loadOptions: buildEnumOptionsLoader('com.levin.oak.base.entities.enums.SimpleFlowStatus') },
      { key: 'submittedDefinitionVersion', label: '提交审核版本', type: 'number', form: false, table: false, detail: false },
      { key: 'creator', label: '创建者', type: 'user-tree-select', form: false, table: false, detail: false },
      { key: 'gteCreateTime', label: '创建时间起', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenCreateTime' },
      { key: 'lteCreateTime', label: '创建时间止', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenCreateTime' },
      { key: 'gteLastUpdateTime', label: '更新时间起', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenLastUpdateTime' },
      { key: 'lteLastUpdateTime', label: '更新时间止', type: 'datetime', form: false, table: false, detail: false, search: true, rangeQueryKey: 'betweenLastUpdateTime' },
      { key: 'orderCode', label: '排序代码', type: 'number', form: false, table: false, detail: false },
      { key: 'enable', label: '启用', type: 'switch', form: false, table: false, detail: false },
      { key: 'editable', label: '是否可编辑', type: 'switch', formVisibleWhen: () => false, table: false, detail: false },
      { key: 'remark', label: '备注', form: false, table: false, detail: false },
    ],
    rowActions: [{
      displayKey: 'report:design', readOnly: true, label: options.writeEnabled && options.canEdit !== false ? '设计' : '查看设计',
      permission: buildApiMethodPermissions(service, 'getDraft'),
      reloadAfterAction: false, successMessage: false,
      handler: async (record) => record.__selectedTenant
        ? options.openDesign(String(record.reportId), String(record.__selectedTenant)) : options.openDesign(String(record.reportId)),
    }],
  };
}
