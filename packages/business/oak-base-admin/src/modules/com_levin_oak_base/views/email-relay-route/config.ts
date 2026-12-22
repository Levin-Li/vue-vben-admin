import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import { emailRelayRouteService } from '../../api/email-relay-route-service';
import { standardCrudDataAttrTargets } from '../../api/standard-crud-data-attr-targets';
import {
  DEFAULT_CRUD_MODAL_WIDTH,
  domainOptionsLoader,
  tenantOptionsLoader,
} from '../api-module';

export type RelayTarget = {
  endpoint?: string;
  type?: string;
};

export function normalizeTargets(value: unknown): string[] {
  // UI 使用可编辑的类型化行；持久化使用稳定的 type:endpoint 协议。
  if (!Array.isArray(value)) {
    throw new TypeError('投递目标必须是数组');
  }

  const targets = value.map((value) => {
    if (typeof value === 'string') return value.trim();
    const target = (value || {}) as RelayTarget;
    const type = String(target.type || '')
      .trim()
      .toLowerCase();
    const endpoint = String(target.endpoint || '').trim();
    if (
      !['email', 'mail-webhook', 'notify-webhook'].includes(type) ||
      !endpoint
    ) {
      throw new TypeError(
        '每个投递目标都必须填写邮箱、完整邮件 Webhook 或通知 Webhook 类型及地址',
      );
    }
    if (type === 'email' && !/^\S[^\s@]*@\S[^\s.]*\.\S+$/.test(endpoint)) {
      throw new TypeError('邮箱投递目标格式无效');
    }
    if (type !== 'email') {
      const url = new URL(endpoint);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        !url.hostname
      ) {
        throw new TypeError('Webhook 必须是没有用户信息的 HTTPS URL');
      }
    }
    return `${type}:${endpoint}`;
  });

  const valid = targets.filter(Boolean);
  if (valid.length === 0) throw new TypeError('至少需要一个投递目标');
  return valid;
}

function validateTargets(value: unknown) {
  try {
    normalizeTargets(value);
  } catch (error) {
    return error instanceof Error ? error.message : '投递目标格式无效';
  }
  return undefined;
}

export const pageMeta = {
  name: 'EmailRelayRoute',
  title: '邮件中转',
  description: '维护邮件中转配置。',
} as const;

export const emailRelayRoutePageCrudConfig: CrudPageConfig = {
  apiBase: '/EmailRelayRoute',
  domainObject: true,
  apiService: emailRelayRouteService,
  dataAttrTargets: standardCrudDataAttrTargets(emailRelayRouteService),
  defaultFormValues: {
    editable: true,
    enable: true,
    localPart: 'support',
    providerCode: 'forward-email',
    orderCode: 100,
    syncStatus: 'Pending',
    targetList: [],
  },
  defaultQuery: { pageIndex: 1, pageSize: 10 },
  description:
    '选择托管域名、填写别名和投递目标。保存后点击「自动配置」，系统将添加域名、补齐收件 DNS 并验证别名。',
  // 单独声明详情字段，保留表格、查询和提交配置。
  detailExtraFields: [
    { key: 'syncVersion', label: '同步版本', detail: false },
    { key: 'orderCode', label: '排序代码' },
    { key: 'editable', label: '是否可编辑', type: 'switch' },
    {
      visibleForPlatformUser: true,
      key: 'tenantName',
      label: '租户名称',
      detail: false,
    },
    {
      key: 'providerRouteId',
      label: '提供商路由标识',
    },
    {
      key: 'providerExInfo',
      label: '提供商扩展信息',
      detail: false,
    },
    {
      key: 'domainId',
      label: '领域标识',
      detail: false,
    },
    {
      key: 'creator',
      label: '创建者',
      detail: false,
    },
    {
      key: 'createTime',
      label: '创建时间',
      layoutOrder: 900,
      type: 'datetime',
    },
    {
      key: 'lastUpdateTime',
      label: '更新时间',
      layoutOrder: 905,
      type: 'datetime',
    },
    {
      key: 'optimisticLock',
      label: '乐观锁版本号',
      detail: false,
    },
  ],
  fields: [
    {
      key: 'tenantId',
      disabledOnEdit: true,
      label: '所属租户',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 5,
      loadOptions: tenantOptionsLoader,
      remoteSearch: true,
      search: true,
      type: 'select',
      visibleForPlatformUser: true,
    },
    {
      key: '__tenant',
      detail: false,
      label: '所属租户',
      fixed: 'left',
      form: false,
      table: true,
      type: 'tenant',
      visibleForPlatformUser: true,
      width: 160,
    },
    {
      key: 'id',
      label: '路由ID',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 10,
      fixed: 'left',
      form: false,
      table: true,
      width: 160,
    },
    {
      key: 'name',
      label: '路由名称',
      layoutGroupTitle: '基础信息',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutOrder: 45,
      help: '选填，留空使用完整邮箱地址。',
      search: true,
      table: true,
      width: 180,
    },
    { key: 'containsMailDomain', label: '邮件域名', form: false, search: true },
    {
      key: 'mailDomain',
      label: '邮件域名',
      layoutGroupTitle: '基础信息',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutOrder: 35,
      required: true,
      allowInput: true,
      help: '请选择未用于其他收件服务的托管域名。手工输入的外部域名需自行管理 DNS。',
      loadOptions: domainOptionsLoader,
      remoteSearch: true,
      table: true,
      type: 'select',
      width: 240,
    },
    { key: 'containsLocalPart', label: '邮箱别名', form: false, search: true },
    {
      key: 'localPart',
      label: '邮箱别名',
      help: '仅填 @ 前的部分，例如 support。',
      layoutGroupTitle: '基础信息',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutOrder: 40,
      required: true,
      table: true,
      width: 150,
    },
    // 精确匹配例外：提供商为固定枚举选项，查询时按选中的完整编码过滤。
    {
      key: 'providerCode',
      label: '提供商',
      layoutGroupTitle: '基础信息',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutOrder: 20,
      form: false,
      search: true,
      table: true,
      type: 'select',
      width: 210,
      options: [{ label: 'Forward Email', value: 'forward-email' }],
    },
    {
      key: 'syncStatus',
      label: '同步状态',
      form: false,
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 25,
      search: true,
      table: true,
      type: 'select',
      width: 120,
      options: [
        { label: '待同步', value: 'Pending' },
        { label: '已同步', value: 'Synced' },
        { label: '失败', value: 'Failed' },
        { label: '已停用', value: 'Disabled' },
      ],
    },
    {
      key: 'targetList',
      label: '投递目标',
      required: true,
      help: '至少添加一个目标，选择投递类型并填写接收邮箱或 HTTPS 地址。',
      complexValue: true,
      fullRow: true,
      layoutGroup: 'targets',
      layoutGroupTitle: '投递配置',
      layoutNewRow: true,
      layoutOrder: 10,
      type: 'json',
      validator: validateTargets,
    },
    {
      key: 'lastSyncError',
      label: '最近同步错误',
      form: false,
      table: true,
      type: 'textarea',
      width: 240,
    },
    {
      key: 'lastSyncedTime',
      label: '最近同步时间',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 30,
      form: false,
      table: true,
      type: 'datetime',
      width: 180,
    },
    {
      key: 'enable',
      label: '是否启用',
      layoutGroup: 'targets',
      layoutOrder: 20,
      search: true,
      table: true,
      type: 'switch',
      valueType: 'boolean',
      width: 100,
    },
    {
      key: 'remark',
      label: '备注',
      fullRow: true,
      layoutGroup: 'targets',
      layoutOrder: 30,
      type: 'textarea',
    },
  ],
  modalWidth: DEFAULT_CRUD_MODAL_WIDTH,
  title: '邮件中转',
  transformSubmit: async (values) => {
    const nextValues = { ...values };
    nextValues.mailDomain = String(nextValues.mailDomain || '')
      .trim()
      .toLowerCase()
      .replace(/\.$/, '');
    nextValues.localPart = String(nextValues.localPart || '')
      .trim()
      .toLowerCase();
    nextValues.providerCode ||= 'forward-email';
    nextValues.name =
      String(nextValues.name || '').trim() ||
      `${nextValues.localPart}@${nextValues.mailDomain}`;
    nextValues.editable = true;
    nextValues.enable = nextValues.enable !== false;
    nextValues.orderCode = nextValues.orderCode ?? 100;
    nextValues.syncStatus = nextValues.syncStatus ?? 'Pending';
    nextValues.syncVersion = nextValues.syncVersion ?? 0;
    if (
      !nextValues.mailDomain ||
      !nextValues.localPart ||
      !nextValues.providerCode
    ) {
      throw new TypeError('请填写邮件域名、邮箱别名和提供商');
    }
    // 在保存前规范化目标列表，后端仍会执行最终校验和 SSRF 防护。
    nextValues.targetList = normalizeTargets(nextValues.targetList);
    return nextValues;
  },
};
