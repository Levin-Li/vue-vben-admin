import type {
  CrudPageConfig,
  CrudFieldConfig,
} from '@levin/admin-framework/framework-commons/shared/types';
import { userPageCrudConfig } from '../user/config';

export const pageMeta = {
  name: 'MemberManagement',
  title: '成员管理',
  description: '按组织、角色和状态查找与维护成员。',
} as const;

// 成员和用户共用字段契约。账号安全操作及角色分配仍由原用户管理承接。
const columns = [
  '__tenant',
  'name',
  'loginName',
  'roleList',
  'orgName',
  'lastLoginTime',
  'enable',
];
const filters = [
  'tenantId',
  'orgId',
  'containsName',
  'roleList',
  'enable',
  'loginName',
];
const labels: Record<string, string> = {
  name: '姓名',
  containsName: '姓名',
  roleList: '角色',
  orgName: '所属组织',
  lastLoginTime: '最近登录',
  enable: '状态',
};
const fields = userPageCrudConfig.fields.map<CrudFieldConfig>((field) => ({
  ...field,
  // 从组织页进入时，窄屏也要直接看见当前组织。
  ...(field.key === 'orgId' ? { searchOrder: -210 } : {}),

  label: labels[field.key] || field.label,
  fixed: field.key === '__tenant' ? 'left' : undefined,
  search: filters.includes(field.key),
  table: columns.includes(field.key),
  ...(field.key === 'roleList' ? { sortable: false } : {}),
}));
// 静态声明接口，详情和表单完整复用用户字段契约。
const memberContract: CrudPageConfig = {
  ...userPageCrudConfig,
  apiBase: '/User',
  title: pageMeta.title,
  description: pageMeta.description,
  autoQuickFill: false,
  agentProfile: undefined,
  allowDelete: false,
  createFormTitle: '添加成员',
  defaultQueryAutoSearch: true,
  rowActions: [],
};

// 只调整列表次序，表单仍按原 layoutOrder 排列。
export const memberPageCrudConfig: CrudPageConfig = {
  ...memberContract,
  fields: [
    ...columns.map((key) => fields.find((field) => field.key === key)!),
    ...fields.filter((field) => !columns.includes(field.key)),
  ],
};
