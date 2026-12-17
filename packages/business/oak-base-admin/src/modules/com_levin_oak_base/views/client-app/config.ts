import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import { OAK_BASE_API_MODULE } from '../../api/_module';
import { clientAppService } from '../../api/client-app-service';
import { standardCrudDataAttrTargets } from '../../api/standard-crud-data-attr-targets';
import {
  authorizedControllerPathOptionsLoader,
  DEFAULT_CRUD_MODAL_WIDTH,
  tenantOptionsLoader,
} from '../api-module';

function generateUuidPart(length: number) {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replaceAll('-', '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

  return randomPart.padEnd(length, randomPart).slice(0, length);
}

function generateClientAppSecret() {
  return generateUuidPart(32);
}

function normalizePatternListValue(value: unknown) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? '').trim()).filter(Boolean);
  }

  if (typeof value === 'string') {
    const trimmedValue = value.trim();
    return trimmedValue ? [trimmedValue] : [];
  }

  return [];
}

function transformClientAppSubmit(
  values: Record<string, any>,
  editingRecord: null | Record<string, any>,
) {
  const payload: Record<string, unknown> = {
    ...values,
    allowedIpList: normalizePatternListValue(values.allowedIpList),
    allowedPathPatterns: normalizePatternListValue(values.allowedPathPatterns),
  };

  // appId 只是列表展示别名，后端请求对象以记录主键 id 识别应用，不能提交虚构字段。
  delete payload.appId;

  if (editingRecord) {
    delete payload.appSignSecret;
    return payload;
  }

  if (!String(payload.appSignSecret || '').trim()) {
    payload.appSignSecret = generateClientAppSecret();
  }

  return payload;
}

export const pageMeta = {
  name: 'ClientApp',
  title: '客户端应用管理',
  description: '维护客户端应用配置。',
} as const;

export const clientAppPageCrudConfig: CrudPageConfig = {
  apiBase: '/ClientApp',
  domainObject: true,
  apiModuleBase: OAK_BASE_API_MODULE,
  apiService: clientAppService,
  dataAttrTargets: standardCrudDataAttrTargets(clientAppService),
  defaultFormValues: {
    editable: true,
    enable: true,
    orderCode: 100,
    signType: 'HMAC_SHA256',
  },
  defaultQuery: {
    pageIndex: 1,
    pageSize: 10,
  },
  // 单独声明详情字段，保留表格、查询和提交配置。
  detailExtraFields: [
    {
      visibleForPlatformUser: true,
      key: 'tenantName',
      label: '租户名称',
      detail: false,
    },
    {
      key: 'orgName',
      label: '组织名称',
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
      key: 'optimisticLock',
      label: '乐观锁版本号',
      detail: false,
    },
  ],
  // 收起查询时保留范围、名称及适用的非自动编号入口；用户布局仍优先。
  searchCollapsedCount: 3,
  fields: [
    {
      key: 'tenantId',
      disabledOnEdit: true,
      label: '归属租户',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 5,
      loadOptions: tenantOptionsLoader,
      remoteSearch: true,
      search: true,
      searchOrder: -300,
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
      layoutGroupTitle: '基础信息',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutOrder: 10,
      fixed: 'left',
      table: true,
      tableValue: (record) => record.orgName || record.orgId,
      type: 'org-tree-select',
      width: 150,
    },
    {
      key: 'orgIdList',
      label: '所属组织',
      detail: false,
      form: false,
      multiple: true,
      search: true,
      searchOrder: -200,
      tenantDependent: true,
      type: 'org-tree-select',
    },
    {
      key: 'id',
      label: '记录ID',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 15,
      fixed: 'left',
      form: false,
      search: true,
      table: true,
      width: 180,
    },
    {
      key: 'name',
      label: '应用名称',
      layoutGroupTitle: '基础信息',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutOrder: 20,
      required: true,
      search: true,
      searchOrder: -100,
      table: true,
      width: 160,
    },
    {
      key: 'appId',
      label: '应用ID',
      layoutGroupTitle: '基础信息',
      // 后端将应用 ID 定义为记录主键；保留列键以兼容已保存的列设置。
      form: false,
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutOrder: 25,
      sortField: 'id',
      table: true,
      tableValue: (record) => record.id,
      width: 180,
    },
    {
      key: 'serviceUserId',
      label: '绑定服务账号',
      layoutGroupTitle: '基础信息',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutOrder: 45,

      required: true,
      search: true,
      table: true,
      type: 'user-tree-select',
      width: 180,
    },
    {
      key: 'signType',
      label: '签名类型',
      layoutGroupTitle: '基础信息',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutOrder: 30,
      options: [{ label: 'HMAC_SHA256', value: 'HMAC_SHA256' }],
      required: true,
      table: true,
      type: 'select',
      width: 130,
    },
    {
      key: 'expiredTime',
      label: '过期时间',
      layoutGroupTitle: '基础信息',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutOrder: 35,
      search: true,
      table: true,
      type: 'datetime',
      width: 180,
    },
    {
      key: 'appSignSecret',
      label: '签名密钥',
      layoutGroupTitle: '基础信息',
      disabledOnEdit: true,
      fullRow: true,
      help: '新增时由前端自动生成，编辑时不允许修改。',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutNewRow: true,
      layoutOrder: 50,
      type: 'password',
    },
    // 两项访问白名单共同定义应用的安全边界，保留独立分组以避免与主体资料混排。
    {
      key: 'allowedPathPatterns',
      label: '允许访问路径',
      fullRow: true,
      help: '可搜索授权控制器URL路径填入，也可手动配置通配符路径；支持*和?，例如 /api/order/*、/api/order/??/detail。',
      layoutGroup: 'content',
      layoutGroupTitle: '配置内容',
      layoutNewRow: true,
      layoutOrder: 70,
      loadOptions: authorizedControllerPathOptionsLoader,
      remoteSearch: true,
      required: true,
      type: 'tags',
    },
    {
      key: 'allowedIpList',
      label: '允许访问IP',
      fullRow: true,
      help: '支持*和?通配匹配，例如 10.0.?.*；空表示不限制。',
      layoutGroup: 'content',
      layoutGroupTitle: '配置内容',
      layoutOrder: 80,
      type: 'tags',
    },
    {
      key: 'orderCode',
      label: '排序代码',
      layoutGroup: 'business',
      layoutGroupTitle: '状态与排序',
      layoutOrder: 10,
      type: 'number',
    },
    {
      key: 'enable',
      label: '是否启用',
      layoutGroup: 'business',
      layoutOrder: 20,
      search: true,
      table: true,
      type: 'switch',
      valueType: 'boolean',
      width: 100,
    },
    {
      key: 'editable',
      label: '是否可编辑',
      layoutGroup: 'business',
      layoutOrder: 30,
      search: true,
      table: true,
      type: 'switch',
      valueType: 'boolean',
      width: 110,
    },
    {
      key: 'exInfo',
      label: '扩展信息',
      layoutGroup: 'extension',
      layoutGroupTitle: '扩展信息',
      layoutNewRow: true,
      layoutOrder: 10,
      type: 'json',
    },
    // 备注固定置于表单末尾，作为与访问白名单独立的补充说明区。
    {
      key: 'remark',
      label: '备注',
      fullRow: true,
      layoutGroup: 'remark',
      layoutGroupTitle: '备注信息',
      layoutOrder: 10,
      type: 'textarea',
    },
    {
      key: 'createTime',
      label: '创建时间',
      layoutOrder: 900,
      form: false,
      table: true,
      type: 'datetime',
      width: 180,
    },
    {
      key: 'lastUpdateTime',
      label: '更新时间',
      layoutOrder: 905,
      form: false,
      table: true,
      type: 'datetime',
      width: 180,
    },
    {
      key: 'lastAccessTime',
      label: '最后访问时间',
      layoutGroup: 'basic',
      layoutGroupOrder: -10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 40,
      form: false,
      table: true,
      type: 'datetime',
      width: 180,
    },
  ],
  modalWidth: DEFAULT_CRUD_MODAL_WIDTH,
  title: '客户端应用管理',
  transformSubmit: transformClientAppSubmit,
};
