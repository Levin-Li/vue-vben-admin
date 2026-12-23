import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import {
  collectUserRoleIdentityValues,
  isPlatformUser,
  isSuperAdminUser,
  isTenantAdminUser,
} from '@levin/admin-framework/framework-commons/shared/user-identity';

import { robotNotifyGroupService } from '../../api/robot-notify-group-service';
import { standardCrudDataAttrTargets } from '../../api/standard-crud-data-attr-targets';
import {
  buildModuleEnumOptionsLoader,
  tenantOptionsLoader,
} from '../api-module';

const platformOptionsLoader = buildModuleEnumOptionsLoader(
  'com.levin.oak.base.entities.RobotNotifyGroup$PlatformType',
);

/** 前端仅按维护身份优化控件显隐；Webhook 凭据仍须由服务端独立保护。 */
export function canManageRobotWebhook(userInfo: unknown) {
  if (!userInfo || typeof userInfo !== 'object') return false;
  const roles = collectUserRoleIdentityValues(
    userInfo as Record<string, unknown>,
  );
  return (
    roles.has('R_ADMIN') ||
    [...roles].some((role) => role.startsWith('R_PLATFORM_'))
  );
}

/** 测试发送还须通过操作权限校验，普通平台角色不能仅凭前缀获得测试入口。 */
export function isRobotTestAdministrator(userInfo: unknown) {
  if (!userInfo || typeof userInfo !== 'object') return false;
  const user = userInfo as Record<string, unknown>;
  const roles = collectUserRoleIdentityValues(user);
  return (
    user.admin === true ||
    user.isAdmin === true ||
    user.platformAdmin === true ||
    user.isPlatformAdmin === true ||
    isSuperAdminUser(userInfo) ||
    isTenantAdminUser(userInfo) ||
    roles.has('R_ADMIN') ||
    roles.has('R_PLATFORM_SA') ||
    roles.has('R_PLATFORM_ADMIN')
  );
}

export function canTestSendRobotNotifyGroup(
  record: Record<string, any>,
  userInfo: unknown,
) {
  if (!isRobotTestAdministrator(userInfo)) return false;
  const { tenantId } = userInfo as Record<string, unknown>;
  return (
    (isPlatformUser(userInfo) ||
      (!!tenantId && tenantId === record.tenantId)) &&
    record.enable === true &&
    typeof record.webhookUrl === 'string' &&
    record.webhookUrl.trim().length > 0
  );
}

export const pageMeta = {
  name: 'RobotNotifyGroup',
  title: '机器人通知群',
  description: '按租户、组织和业务类型维护飞书、企微及钉钉群机器人配置。',
} as const;

export const robotNotifyGroupPageCrudConfig: CrudPageConfig = {
  apiBase: '/RobotNotifyGroup',
  apiService: robotNotifyGroupService,
  dataAttrTargets: standardCrudDataAttrTargets(robotNotifyGroupService),
  domainObject: true,
  defaultFormValues: {
    editable: true,
    enable: true,
    orgShared: false,
    quietHours: '00:00-08:00',
  },
  defaultQuery: { pageIndex: 1, pageSize: 10 },
  description:
    '同一租户、组织和业务类型只配置一个通知群；精确配置优先，公共配置作为发送回退。',
  // 按详情响应模型补充公共审计字段，不改变新增、编辑及列表的字段契约。
  detailExtraFields: [
    {
      visibleForPlatformUser: true,
      key: 'tenantName',
      label: '租户名称',
      detail: false,
    },
    { key: 'orgName', label: '组织名称', detail: false },
    { key: 'domainId', label: '领域标识', detail: false },
    {
      key: 'creator',
      label: '创建者',
      layoutGroup: 'maintenance',
      layoutGroupTitle: '补充与维护',
      layoutOrder: 40,
    },
    {
      key: 'createTime',
      label: '创建时间',
      type: 'datetime',
      layoutGroup: 'audit',
      layoutGroupTitle: '维护时间',
      layoutOrder: 10,
    },
    {
      key: 'lastUpdateTime',
      label: '更新时间',
      type: 'datetime',
      layoutGroup: 'audit',
      layoutGroupTitle: '维护时间',
      layoutOrder: 20,
    },
    { key: 'orderCode', label: '排序代码', detail: false },
    { key: 'editable', label: '是否可编辑', detail: false },
    { key: 'remark', label: '备注', detail: false },
  ],
  // 识别信息在前、接入凭据居中、维护开关与描述在后；布局仅是开发默认，用户UI设置优先。
  formMaxColumns: 2,
  fields: [
    {
      key: 'tenantId',
      label: '所属租户',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutGroupTitle: '基础信息',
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
      fixed: 'left',
      form: false,
      label: '所属租户',
      table: true,
      type: 'tenant',
      visibleForPlatformUser: true,
      width: 160,
    },
    {
      key: 'orgId',
      label: '所属组织',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 20,
      search: true,
      table: true,
      type: 'org-tree-select',
      width: 160,
    },
    {
      key: 'id',
      fixed: 'left',
      form: false,
      label: '通知群 ID',
      table: false,
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 30,
    },
    {
      key: 'optimisticLock',
      label: '版本号',
      detail: false,
      form: false,
      table: false,
    },
    // 查询 DTO 仅提供精确 name/bizType 条件，页面不能假造 containsName 参数。
    {
      key: 'name',
      label: '名称',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 40,
      maxLength: 128,
      required: true,
      search: true,
      table: true,
      width: 190,
    },
    {
      key: 'containsBizCategory',
      label: '业务类别',
      form: false,
      detail: false,
      table: false,
      search: true,
      maxLength: 128,
      placeholder: '输入类别关键词',
    },
    {
      key: 'bizCategory',
      label: '业务类别',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 45,
      maxLength: 128,
      placeholder: '例如系统维护、业务通知',
      search: false,
      table: true,
      width: 160,
    },
    {
      key: 'bizType',
      label: '业务类型',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 50,
      maxLength: 384,
      required: true,
      search: true,
      table: true,
      width: 190,
    },
    {
      key: 'inPlatformType',
      form: false,
      label: '平台类型',
      loadOptions: platformOptionsLoader,
      multiple: true,
      search: true,
      type: 'select',
    },
    {
      key: 'platformType',
      help: '文本发送无需选择；发送卡片时必须选择与 Webhook 地址一致的机器人平台。',
      label: '平台类型',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutGroupTitle: '基础信息',
      layoutGroupForceDisplay: true,
      layoutOrder: 60,
      loadOptions: platformOptionsLoader,
      required: false,
      table: true,
      type: 'select',
      width: 135,
    },
    {
      key: 'description',
      fullRow: true,
      label: '描述',
      layoutGroup: 'maintenance',
      layoutGroupOrder: 90,
      layoutGroupTitle: '补充与维护',
      layoutOrder: 30,
      maxLength: 1024,
      table: false,
      type: 'textarea',
    },
    {
      key: 'webhookUrl',
      detail: false,
      export: false,
      fullRow: true,
      help: '待配置记录可暂为空；启用前必须填写。地址包含发送凭据，仅平台或租户管理员可编辑，列表和详情不展示完整地址。',
      label: 'Webhook 地址',
      layoutGroup: 'connection',
      layoutGroupOrder: 20,
      layoutGroupTitle: '机器人接入',
      layoutGroupForceDisplay: true,
      layoutOrder: 20,
      maxLength: 768,
      required: false,
      search: false,
      table: false,
      type: 'password',
    },
    {
      key: 'quietHours',
      label: '免打扰时间',
      help: '多个时段用半角或全角分号分隔，忽略空格，支持跨午夜。任一时段内暂停业务通知，清空后全天发送。测试发送不受限制。',
      layoutGroup: 'connection',
      layoutGroupOrder: 20,
      layoutGroupTitle: '机器人接入',
      layoutOrder: 30,
      maxLength: 255,
      placeholder: '例如 12:00-14:00;22:00-08:00',
      table: true,
      width: 160,
    },
    {
      key: 'minSendIntervalMinutes',
      label: '最小发送间隔（分钟）',
      help: '同一租户、组织和业务类型在间隔内只发送一次。留空或填 0 不限制，测试发送不受影响。',
      layoutGroup: 'connection',
      layoutGroupOrder: 20,
      layoutGroupTitle: '机器人接入',
      layoutOrder: 40,
      placeholder: '留空或填 0 不限制',
      search: false,
      table: true,
      type: 'number',
      width: 190,
    },
    {
      key: 'orgShared',
      label: '组织共享',
      layoutGroup: 'maintenance',
      layoutGroupOrder: 90,
      layoutGroupTitle: '补充与维护',
      layoutOrder: 10,
      table: true,
      type: 'switch',
      valueType: 'boolean',
      width: 110,
    },
    {
      key: 'enable',
      label: '是否启用',
      layoutGroup: 'maintenance',
      layoutGroupOrder: 90,
      layoutGroupTitle: '补充与维护',
      layoutOrder: 20,
      search: true,
      table: true,
      type: 'switch',
      valueType: 'boolean',
      width: 110,
    },
  ],
  modalWidth: '60rem',
  title: '机器人通知群',
  transformSubmit: (values, editingRecord) => {
    const next = { ...values };
    next.name = String(next.name ?? '').trim();
    next.bizType = String(next.bizType ?? '').trim();
    if ('bizCategory' in next) {
      next.bizCategory = String(next.bizCategory ?? '').trim() || null;
      if (editingRecord && !next.bizCategory) {
        next.forceUpdateFields = [
          ...new Set(['bizCategory', ...(next.forceUpdateFields || [])]),
        ];
      }
    }
    if ('minSendIntervalMinutes' in next) {
      const value = String(next.minSendIntervalMinutes ?? '').trim();
      if (value && (!/^\d+$/.test(value) || Number(value) > 2_147_483_647)) {
        throw new TypeError('最小发送间隔请输入 0 至 2147483647 的整数');
      }
      next.minSendIntervalMinutes = value ? Number(value) : null;
      if (editingRecord && !value) {
        next.forceUpdateFields = [
          ...new Set([
            'minSendIntervalMinutes',
            ...(next.forceUpdateFields || []),
          ]),
        ];
      }
    }
    if ('quietHours' in next) {
      const quietHours = String(next.quietHours ?? '').replaceAll('；', ';');
      const compact = quietHours.replaceAll(/[\s\u0085]/gu, '');
      if (quietHours.length > 255) {
        throw new TypeError('免打扰时间最多 255 个字符');
      }
      if (compact) {
        for (const period of compact.split(';')) {
          if (
            !/^(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d$/.test(
              period,
            ) ||
            period.slice(0, 5) === period.slice(6)
          ) {
            throw new TypeError(
              '免打扰时间格式应为 HH:mm-HH:mm，多段用分号分隔，起止时间不能相同',
            );
          }
        }
      }
      next.quietHours = compact ? quietHours : null;
      if (editingRecord && !compact) {
        next.forceUpdateFields = [
          ...new Set(['quietHours', ...(next.forceUpdateFields || [])]),
        ];
      }
    }
    if (!next.name || !next.bizType) {
      throw new TypeError('请填写名称和业务类型');
    }
    if ('webhookUrl' in next) {
      next.webhookUrl = String(next.webhookUrl ?? '').trim();
      if (!next.webhookUrl && editingRecord) delete next.webhookUrl;
      else if (next.webhookUrl.length > 768) {
        throw new TypeError('Webhook 地址不能超过 768 字符');
      }
    }
    if (next.enable !== false && !next.webhookUrl) {
      throw new TypeError('启用通知群前须填写 Webhook 地址');
    }
    if (next.webhookUrl) {
      let url: URL;
      try {
        url = new URL(next.webhookUrl);
      } catch {
        throw new TypeError('Webhook 地址格式无效');
      }
      // 文本发送由地址识别平台，不能因未选择或历史平台值阻止保存。
      const hosts = new Set([
        'oapi.dingtalk.com',
        'open.feishu.cn',
        'qyapi.weixin.qq.com',
      ]);
      if (
        url.protocol !== 'https:' ||
        !hosts.has(url.host) ||
        url.username ||
        url.password ||
        url.hash
      ) {
        throw new TypeError(
          'Webhook 必须使用飞书、企业微信或钉钉的官方 HTTPS 地址',
        );
      }
    }
    return next;
  },
};
