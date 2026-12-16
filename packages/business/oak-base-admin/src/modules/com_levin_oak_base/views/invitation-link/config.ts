import type {
  CrudApiService,
  CrudFieldConfig,
  CrudPageConfig,
  CrudRowAction,
} from '@levin/admin-framework/framework-commons/shared/types';

import type {
  InvitationLinkListQuery,
  InvitationRegistrationChannel,
  InvitationTarget,
  InvitationTargetOrganization,
  InvitationUsageMode,
  InvitationUserType,
} from '../../api/invitation-link-service';

import { getCrudOpMeta } from '@levin/admin-framework/framework-commons/api-authorize';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';

import { OAK_BASE_API_MODULE } from '../../api/_module';
import { invitationLinkService } from '../../api/invitation-link-service';

export const pageMeta = {
  name: 'InvitationLink',
  title: '邀请链接',
  description: '查询、创建、复制与作废邀请链接。',
} as const;

export const pageOperations = [
  {
    opName: 'targetTenants',
    apiMethods: [invitationLinkService.targetTenants],
  },
  {
    opName: 'targetChannels',
    apiMethods: [invitationLinkService.targetChannels],
  },
  {
    opName: 'targetDictionaryOptions',
    apiMethods: [invitationLinkService.targetDictionaryOptions],
  },
  {
    opName: 'targetOrganizations',
    apiMethods: [invitationLinkService.targetOrganizations],
  },
  { opName: 'list', apiMethods: [invitationLinkService.list] },
  { opName: 'queryTenants', apiMethods: [invitationLinkService.queryTenants] },
  { opName: 'retrieve', apiMethods: [invitationLinkService.retrieve] },
  {
    opName: 'createInternal',
    apiMethods: [invitationLinkService.createInternal],
  },
  { opName: 'createMember', apiMethods: [invitationLinkService.createMember] },
  {
    opName: 'createCustomer',
    apiMethods: [invitationLinkService.createCustomer],
  },
  {
    opName: 'createSupplierPartner',
    apiMethods: [invitationLinkService.createSupplierPartner],
  },
  {
    opName: 'createChannelPartner',
    apiMethods: [invitationLinkService.createChannelPartner],
  },
  {
    opName: 'inviteChildAdminOption',
    apiMethods: [invitationLinkService.canInviteChildAdmin],
  },
  {
    opName: 'inviteOrgAdminOption',
    apiMethods: [invitationLinkService.canInviteOrgAdmin],
  },
  { opName: 'copyLink', apiMethods: [invitationLinkService.copyLink] },
  { opName: 'revoke', apiMethods: [invitationLinkService.revoke] },
];

export const targetOptions: { label: string; value: InvitationTarget }[] = [
  { label: '内部用户', value: 'Internal' },
  { label: '会员用户', value: 'Member' },
  { label: '客户', value: 'Customer' },
  { label: '供应伙伴', value: 'SupplierPartner' },
  { label: '渠道伙伴', value: 'ChannelPartner' },
];
export const channelOptions: {
  label: string;
  value: InvitationRegistrationChannel;
}[] = [
  { label: '仅手机号', value: 'Phone' },
  { label: '仅邮箱', value: 'Email' },
  { label: '手机号或邮箱', value: 'Either' },
  { label: '仅第三方认证', value: 'ThirdParty' },
  { label: '不限', value: 'Unrestricted' },
];
export const usageOptions: { label: string; value: InvitationUsageMode }[] = [
  { label: '仅一次', value: 'Single' },
  { label: '限定人数', value: 'Limited' },
  { label: '不限人数', value: 'Unlimited' },
];
export const createMethodByTarget = {
  Internal: 'createInternal',
  Member: 'createMember',
  Customer: 'createCustomer',
  SupplierPartner: 'createSupplierPartner',
  ChannelPartner: 'createChannelPartner',
} as const;
/** 五种签发入口沿用真实 API 的按钮元数据和权限，统一交给公共 CRUD 工具栏。 */
export function invitationCreateActions(
  open: (target: InvitationTarget) => Promise<void>,
): CrudRowAction[] {
  return targetOptions.map(({ value }) => {
    const method = createMethodByTarget[value];
    const meta = getCrudOpMeta(invitationLinkService[method]);
    if (!meta) throw new Error(`邀请接口缺少操作声明：${method}`);
    return {
      ...meta,
      buttonType: 'primary',
      label: meta.label || method,
      displayKey: `invitation:${method}`,
      permission: buildApiMethodPermissions(invitationLinkService, method),
      handler: () => open(value),
      successMessage: false,
      reloadAfterAction: false,
      successAction: 'None',
    };
  });
}

const statuses: Record<string, string> = {
  Active: '有效',
  Expired: '已到期',
  Revoked: '已作废',
  Exhausted: '次数已用尽',
};
const organizationOptions = [
  { label: '加入所选组织', value: 'JoinInviterOrg' },
  { label: '为每人创建子组织', value: 'CreateChildOrg' },
];
const childOrgOptions = [
  { label: '公司', value: 'Company' },
  { label: '分公司', value: 'Branch' },
  { label: '部门', value: 'Department' },
  { label: '团队', value: 'Team' },
  { label: '小组', value: 'Group' },
];
// 选项名称使用实体枚举的中文说明，提交值仍保持 Java 常量名。
const supplierPartnerTypeOptions = [
  { label: '商品', value: 'Goods' },
  { label: '原材料', value: 'RawMaterials' },
  { label: '配件', value: 'Parts' },
  { label: '一般服务', value: 'Service' },
  { label: '物流', value: 'Logistics' },
  { label: '技术服务', value: 'Technology' },
  { label: '运营', value: 'Operation' },
  { label: '内容与版权', value: 'ContentAndCopyright' },
  { label: '其他', value: 'Other' },
];
const channelPartnerTypeOptions = [
  { label: '经销商', value: 'Dealer' },
  { label: '分销商', value: 'Distributor' },
  { label: '代理商', value: 'Agent' },
  { label: '线上店铺', value: 'OnlineStore' },
  { label: '线下店铺', value: 'OfflineStore' },
];

type InvitationCrudField = CrudFieldConfig & {
  formVisibleWhen?: (state: Record<string, any>) => boolean;
};

/** 内部邀请的普通身份显示为普通员工，其余身份仍交由标准选项映射。 */
export function invitationUserTypeDisplay(record: Record<string, any>) {
  return record.targetType === 'Internal' && record.userType === 'Employee'
    ? '普通员工'
    : record.userType;
}

/** 详情只接收已声明的业务摘要，避免通用详情将内部响应字段自动展示。 */
export function projectInvitationDetail(
  record: Record<string, any>,
  isPlatformUser: boolean,
) {
  const keys = [
    'targetOrgName',
    'targetType',
    'userType',
    'registrationChannel',
    'usageMode',
    'expiresAt',
    'successCount',
    'status',
    'createdAt',
    'organizationMode',
  ];
  if (isPlatformUser) keys.push('tenantId');
  if (record.usageMode === 'Limited') keys.push('maxRegistrations');
  if (
    ['Internal', 'Member'].includes(record.targetType) &&
    record.organizationMode === 'CreateChildOrg'
  ) {
    keys.push('childOrgType');
  }
  if (record.targetType === 'Customer') {
    keys.push('customerType');
    if (record.customerType === 'ChannelCustomer')
      keys.push('channelPartnerId');
  }
  if (record.targetType === 'SupplierPartner') keys.push('supplierPartnerType');
  if (record.targetType === 'ChannelPartner') keys.push('channelPartnerType');
  if (
    ['ChannelPartner', 'Customer', 'SupplierPartner'].includes(
      record.targetType,
    )
  ) {
    keys.push('organizationCategory', 'accountType');
  }

  return Object.fromEntries(
    keys
      .filter((key) => Object.hasOwn(record, key))
      .map((key) => {
        // 名称来自已授权的详情响应，不为回显额外读取租户字典。
        if (key === 'organizationCategory' || key === 'accountType') {
          const name = record[`${key}Name`];
          return [
            key,
            typeof name === 'string' && name.trim() ? name : record[key],
          ];
        }
        if (key === 'status')
          return [key, statuses[record.status] || record.status];
        return [
          key,
          key === 'userType' ? invitationUserTypeDisplay(record) : record[key],
        ];
      }),
  );
}

/** 每种目标在公共表单打开前固定，策略、权限与提交接口使用同一目标。 */
export function createInvitationLinkCrudConfig(options: {
  apiService: CrudApiService;
  canCreate: boolean;
  canInviteChildAdmin: boolean;
  canSelectTenant?: boolean;
  createActions?: CrudRowAction[];
  isPlatformUser?: boolean;
  loadTenantOptions?: CrudFieldConfig['loadOptions'];
  target: InvitationTarget;
  targetOrganizations?: InvitationTargetOrganization[];
}): CrudPageConfig {
  const { target, apiService, canCreate } = options;
  const method = createMethodByTarget[target];
  const external = ['ChannelPartner', 'Customer', 'SupplierPartner'].includes(
    target,
  );
  const userTypeOptions: { label: string; value: InvitationUserType }[] = [
    { label: '普通用户', value: 'Employee' },
    { label: '管理员', value: 'Administrator' },
  ];
  return {
    apiBase: '/InvitationLink',
    apiModuleBase: OAK_BASE_API_MODULE,
    apiService,
    queryPermission: buildApiMethodPermissions(invitationLinkService, 'list'),
    createPermission: buildApiMethodPermissions(invitationLinkService, method),
    detailPermission: buildApiMethodPermissions(
      invitationLinkService,
      'retrieve',
    ),
    dataAttrTargets: {
      list: {
        method: 'POST',
        path: `${OAK_BASE_API_MODULE}/InvitationLink/list`,
      },
      create: {
        method: 'POST',
        path: `${OAK_BASE_API_MODULE}/InvitationLink/${method}`,
      },
      retrieve: {
        method: 'POST',
        path: `${OAK_BASE_API_MODULE}/InvitationLink/retrieve`,
      },
    },
    title: pageMeta.title,
    createFormTitle: `新增${targetOptions.find((item) => item.value === target)?.label}邀请链接`,
    description: pageMeta.description,
    createButtonVisible: false,
    rowActions: options.createActions,
    defaultQuery: { pageIndex: 1, pageSize: 20 },
    defaultFormValues: {
      ...(options.targetOrganizations?.length === 1
        ? { targetOrgId: options.targetOrganizations[0]?.id }
        : {}),
      ...(['Internal', 'Member'].includes(target)
        ? { userType: 'Employee' }
        : {}),
      ...(external ? { organizationMode: 'CreateChildOrg' } : {}),
      ...(external ? { childOrgType: target } : {}),
    },
    createSubmitKeys: [
      ...(options.isPlatformUser ? ['tenantId'] : []),
      'targetOrgId',
      'userType',
      'organizationMode',
      'childOrgType',
      ...(external ? ['organizationCategory', 'accountType'] : []),
    ],
    formMaxColumns: 2,
    modalWidth: '60rem',
    allowCreate: canCreate,
    allowEdit: false,
    allowDelete: false,
    allowRetrieve: true,
    allowExport: false,
    // 单独声明详情字段，保留表格、查询和提交配置。
    detailExtraFields: [
      {
        key: 'organizationCategoryName',
        label: '组织类别名称',
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 130,
      },
      {
        key: 'accountTypeName',
        label: '用户类型名称',
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 80,
      },
      {
        key: 'url',
        label: '邀请链接',
        layoutGroup: 'content',
        layoutGroupOrder: 30,
        layoutGroupTitle: '邀请设置',
        layoutOrder: 50,
      },
      {
        key: 'revokedAt',
        label: '作废时间',
        type: 'datetime',
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 200,
      },
      {
        key: 'remainingRegistrations',
        label: '剩余可用次数',
        layoutGroup: 'content',
        layoutGroupOrder: 30,
        layoutGroupTitle: '邀请设置',
        layoutOrder: 40,
      },
      {
        key: 'requiresExternalOrganization',
        label: '是否需要外部组织',
        detail: false,
      },
    ],
    fields: [
      ...(options.isPlatformUser
        ? [
            {
              visibleForPlatformUser: true,
              key: 'tenantId',
              label: '归属租户',
              type: 'select' as const,
              form: true,
              defaultVisibleRoleCodes: [],
              search: options.canSelectTenant === true,
              table: true,
              detail: true,
              loadOptions: options.canSelectTenant
                ? options.loadTenantOptions
                : undefined,
              required: true,
              layoutGroup: 'basic',
              layoutGroupOrder: 10,
              layoutGroupTitle: '基础信息',
              layoutOrder: 10,
            },
          ]
        : []),
      {
        key: 'targetOrgId',
        userOrgSummary: 'org',
        label: '邀请到哪个组织',
        type: 'select',
        options: (options.targetOrganizations || []).map((org) => ({
          label: org.name,
          value: org.id,
        })),
        form: true,
        search: false,
        table: false,
        required: true,
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 20,
      },
      {
        key: 'targetOrgName',
        label: '目标组织',
        type: 'text',
        form: false,
        search: false,
        table: true,
        detail: true,
        width: 180,
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 30,
      },
      {
        key: 'targetType',
        label: '邀请目标',
        type: 'select',
        options: targetOptions,
        search: true,
        table: true,
        form: false,
        width: 140,
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 50,
      },
      {
        key: 'userType',
        label: '账号身份',
        type: 'select',
        options: userTypeOptions,
        tableValue: invitationUserTypeDisplay,
        search: true,
        table: true,
        form: target !== 'Member',
        required: target !== 'Member',
        width: 130,
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 60,
      },
      {
        key: 'organizationCategory',
        label: '组织类别',
        type: 'select',
        form: external,
        search: false,
        table: false,
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 120,
      },
      {
        key: 'accountType',
        label: '用户类型',
        type: 'select',
        form: external,
        search: false,
        table: false,
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 70,
      },
      {
        key: 'registrationChannel',
        label: '注册方式',
        type: 'select',
        options: channelOptions,
        search: true,
        table: true,
        required: true,
        width: 160,
        defaultValue: 'Either',
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 150,
      },
      {
        key: 'usageMode',
        label: '使用次数',
        type: 'select',
        options: usageOptions,
        search: true,
        table: true,
        required: true,
        defaultValue: 'Single',
        width: 120,
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 160,
      },
      {
        key: 'expiresAfter',
        label: '到期日期起',
        type: 'date',
        form: false,
        detail: false,
        table: false,
        search: true,
      },
      {
        key: 'expiresBefore',
        label: '到期日期止',
        type: 'date',
        form: false,
        detail: false,
        table: false,
        search: true,
      },
      {
        key: 'organizationMode',
        label: '组织安排',
        type: 'select',
        options: organizationOptions,
        form: !external,
        table: false,
        required: !external,
        defaultValue: 'JoinInviterOrg',
        validator: (value, state) =>
          target !== 'Internal' &&
          state.userType === 'Administrator' &&
          value !== 'CreateChildOrg'
            ? '管理员必须创建新子组织'
            : undefined,
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 170,
      },
      {
        key: 'childOrgType',
        label: '新子组织类型',
        type: 'select',
        options: childOrgOptions,
        form: !external,
        table: false,
        formVisibleWhen: (state) => state.organizationMode === 'CreateChildOrg',
        required: !external,
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 180,
      },
      {
        key: 'customerType',
        label: '客户类型',
        type: 'select',
        options: [
          { label: '直接客户', value: 'DirectCustomer' },
          { label: '渠道客户', value: 'ChannelCustomer' },
        ],
        form: target === 'Customer',
        table: false,
        required: target === 'Customer',
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 90,
      },
      {
        key: 'channelPartnerId',
        label: '渠道伙伴',
        type: 'select',
        form: target === 'Customer',
        table: false,
        formVisibleWhen: (state) => state.customerType === 'ChannelCustomer',
        required: target === 'Customer',
        layoutGroup: 'content',
        layoutGroupOrder: 30,
        layoutGroupTitle: '邀请设置',
        layoutOrder: 10,
      },
      {
        key: 'supplierPartnerType',
        label: '供应伙伴类型',
        type: 'select',
        options: supplierPartnerTypeOptions,
        form: target === 'SupplierPartner',
        table: false,
        required: target === 'SupplierPartner',
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 100,
      },
      {
        key: 'channelPartnerType',
        label: '渠道伙伴类型',
        type: 'select',
        options: channelPartnerTypeOptions,
        form: target === 'ChannelPartner',
        table: false,
        required: target === 'ChannelPartner',
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 110,
      },
      {
        key: 'expiresAt',
        label: '到期日期',
        type: 'date',
        table: true,
        required: false,
        placeholder: '留空表示永不过期',
        width: 190,
        validator: (value) => {
          if (value === null || value === undefined || value === '')
            return undefined;
          const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
          if (!parsed) return '到期日期格式无效';
          const year = Number(parsed[1]);
          const month = Number(parsed[2]);
          const day = Number(parsed[3]);
          const expires = new Date(year, month - 1, day);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const limit = new Date(today);
          limit.setDate(limit.getDate() + 366);
          return expires.getFullYear() !== year ||
            expires.getMonth() !== month - 1 ||
            expires.getDate() !== day ||
            expires < today ||
            expires >= limit
            ? '到期日期须为今天起366天内的有效日期'
            : undefined;
        },
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 190,
      },
      {
        key: 'maxRegistrations',
        label: '人数上限',
        type: 'number',
        table: false,
        required: true,
        formVisibleWhen: (state) => state.usageMode === 'Limited',
        validator: (value) =>
          !Number.isInteger(Number(value)) ||
          Number(value) < 1 ||
          Number(value) > 10_000
            ? '限定人数须为1到10000的整数'
            : undefined,
        layoutGroup: 'content',
        layoutGroupOrder: 30,
        layoutGroupTitle: '邀请设置',
        layoutOrder: 20,
      },
      {
        key: 'successCount',
        label: '成功人数',
        form: false,
        table: true,
        width: 110,
        layoutGroup: 'content',
        layoutGroupOrder: 30,
        layoutGroupTitle: '邀请设置',
        layoutOrder: 30,
      },
      {
        key: 'status',
        label: '状态',
        form: false,
        table: true,
        width: 120,
        tableValue: (record) => statuses[record.status] || record.status,
        layoutGroup: 'basic',
        layoutGroupOrder: 10,
        layoutGroupTitle: '基础信息',
        layoutOrder: 140,
      },
      {
        key: 'createdAt',
        label: '创建时间',
        type: 'datetime',
        form: false,
        table: true,
        width: 190,
        layoutGroup: 'audit',
        layoutGroupOrder: 100,
        layoutGroupTitle: '维护时间',
        layoutOrder: 10,
      },
      {
        key: 'id',
        label: '链接ID',
        form: false,
        table: false,
        detail: true,
        layoutGroup: 'basic',
        layoutGroupTitle: '基础信息',
        layoutOrder: 40,
      },
    ] as InvitationCrudField[],
  };
}

export function normalizeInvitationListQuery(
  params: Record<string, any>,
): InvitationLinkListQuery {
  const query: InvitationLinkListQuery = {
    pageIndex: Math.max(1, Number(params.pageIndex) || 1),
    pageSize: Math.min(100, Math.max(1, Number(params.pageSize) || 20)),
  };
  for (const key of [
    'tenantId',
    'targetType',
    'userType',
    'registrationChannel',
    'usageMode',
    'expiresAfter',
    'expiresBefore',
  ] as const) {
    if (
      params[key] !== undefined &&
      params[key] !== null &&
      params[key] !== ''
    ) {
      Object.assign(query, { [key]: params[key] });
    }
  }
  return query;
}
