import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import { OAK_BASE_API_MODULE } from '../../api/_module';
import { noticeProcessLogService } from '../../api/notice-process-log-service';
import { standardCrudDataAttrTargets } from '../../api/standard-crud-data-attr-targets';
import {
  buildEnumOptionsLoader,
  DEFAULT_CRUD_MODAL_WIDTH,
  tenantOptionsLoader,
} from '../api-module';

const noticeProcessStatusOptionsLoader = buildEnumOptionsLoader(
  'com.levin.oak.base.entities.NoticeProcessLog$Status',
);

export const pageMeta = {
  name: 'NoticeProcessLog',
  title: '通知处理日志管理',
  description: '查询通知处理日志。',
} as const;

export const noticeProcessLogPageCrudConfig: CrudPageConfig = {
  apiBase: '/NoticeProcessLog',
  domainObject: true,
  apiModuleBase: OAK_BASE_API_MODULE,
  apiService: noticeProcessLogService,
  dataAttrTargets: standardCrudDataAttrTargets(noticeProcessLogService),
  defaultQuery: {
    pageIndex: 1,
    pageSize: 10,
  },
  detailExtraFields: [
    { visibleForPlatformUser: true, key: 'tenantName', label: '租户名称', detail: false },
    { key: 'orgName', label: '组织名称', layoutOrder: 30 },
    { key: 'ownerName', label: '拥有者名称', layoutOrder: 50 },
    { key: 'owner', label: '所有者', detail: false },
    { key: 'domainId', label: '领域标识', layoutOrder: 90 },
    { key: 'optimisticLock', label: '乐观锁版本号', detail: false },
  ],
  fields: [
    {
      key: 'tenantId',
      label: '归属租户',
      disabledOnEdit: true,
      layoutOrder: 10,
      loadOptions: tenantOptionsLoader,
      remoteSearch: true,
      search: true,
      type: 'select',
      visibleForPlatformUser: true,
    },
    {
      key: '__tenant',
      detail: false,
      label: '归属租户',
      fixed: 'left',
      form: false,
      table: true,
      type: 'tenant',
      visibleForPlatformUser: true,
      width: 180,
    },
    {
      key: 'orgId',
      label: '所属组织',
      layoutOrder: 20,
      type: 'org-tree-select',
      search: true,
      table: true,
      tableValue: (record) => record.orgName || record.orgId,
      width: 180,
    },
    {
      key: 'ownerId',
      label: '所属用户',
      layoutOrder: 40,
      type: 'user-tree-select',
    },
    {
      key: 'id',
      label: '处理日志ID',
      fixed: 'left',
      form: false,
      search: true,
      table: true,
      width: 180,
      layoutOrder: 60,
    },
    {
      key: 'noticeId',
      label: '通知ID',
      layoutOrder: 70,
      required: true,
      search: true,
      table: true,
      width: 180,
    },
    {
      key: 'inStatus',
      label: '处理状态',
      form: false,
      loadOptions: noticeProcessStatusOptionsLoader,
      multiple: true,
      search: true,
      type: 'select',
    },
    {
      key: 'status',
      label: '处理状态',
      layoutOrder: 80,
      loadOptions: noticeProcessStatusOptionsLoader,
      required: true,
      table: true,
      type: 'select',
      width: 120,
    },
    {
      key: 'remark',
      label: '备注',
      fullRow: true,
      layoutOrder: 100,
      required: true,
      type: 'textarea',
    },
    {
      key: 'createTime',
      label: '创建时间',
      form: false,
      table: true,
      type: 'datetime',
      width: 180,
      layoutOrder: 110,
    },
  ],
  modalWidth: DEFAULT_CRUD_MODAL_WIDTH,
  title: '通知处理日志管理',
};
