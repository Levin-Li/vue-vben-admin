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

// 成员与用户共用接口契约。角色、密码只通过行操作维护。
const loginKeys = ['telephone', 'email', 'loginName'];
const loginHint = '手机号、邮箱、登录名至少填写一项';

function validateLogin(values: Record<string, any>) {
  if (!loginKeys.some((key) => String(values[key] ?? '').trim()))
    return loginHint;
  const phone = String(values.telephone ?? '').trim();
  const email = String(values.email ?? '').trim();
  if (phone && !/^(?:\+?86)?1[3-9]\d{9}$/.test(phone)) return '手机号格式错误';
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return '邮箱格式错误';
}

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
  category: '账号类别',
  containsName: '姓名',
  roleList: '角色',
  orgName: '所属组织',
  lastLoginTime: '最近登录',
  enable: '状态',
};
const fields = userPageCrudConfig.fields.map<CrudFieldConfig>((field) => ({
  ...field,
  ...(loginKeys.includes(field.key)
    ? {
        formTooltip: loginHint,
        validator: (_: unknown, state: Record<string, any>) =>
          validateLogin(state),
      }
    : {}),
  ...(field.key === 'tenantId' ? { disabledOnEdit: true } : {}),
  ...(field.key === 'password' ? { form: false, formCreate: false } : {}),
  // 从组织页进入时，窄屏也要直接看见当前组织。
  ...(field.key === 'orgId' ? { searchOrder: -210 } : {}),

  label: labels[field.key] || field.label,
  fixed: field.key === '__tenant' ? 'left' : undefined,
  search: filters.includes(field.key),
  table: columns.includes(field.key),
  ...(field.key === 'roleList' ? { sortable: false } : {}),
}));
// 三个入口共用资料范围，保留已有详情和字段授权。
const memberContract: CrudPageConfig = {
  ...userPageCrudConfig,
  apiBase: '/User',
  title: pageMeta.title,
  description: pageMeta.description,
  autoQuickFill: false,
  agentProfile: undefined,
  allowDelete: false,
  singlePageForm: {
    fields: ['tenantId', 'orgId', 'name', 'type', 'category', ...loginKeys],
    lockPreparedFields: ['tenantId', 'orgId'],
    columns: 2,
  },
  transformSubmit(values) {
    const payload = { ...values };
    for (const key of loginKeys) {
      if (typeof payload[key] === 'string') payload[key] = payload[key].trim();
    }
    const error = validateLogin(payload);
    if (error) throw new Error(error);
    return payload;
  },
  createFormTitle: '添加成员',
  defaultQueryAutoSearch: true,
  rowActions: [],
};

// 列表顺序与资料表单互相独立。
export const memberPageCrudConfig: CrudPageConfig = {
  ...memberContract,
  fields: [
    ...columns.map((key) => fields.find((field) => field.key === key)!),
    ...fields.filter((field) => !columns.includes(field.key)),
  ],
};
