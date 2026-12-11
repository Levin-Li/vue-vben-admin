import type { RouteRecordRaw } from 'vue-router';

import { toPathRouteName } from '@levin/admin-framework';

export interface OakBaseAdminCrudResource {
  description?: string;
  icon: string;
  name: string;
  /** 前端路由守卫及上传菜单使用的已有授权资源；缺省时使用 resource。 */
  permissionResource?: string;
  resource: string;
  /** 路由路径末段；缺省时使用 resource。 */
  routePath?: string;
  /** 上传页面路由时使用的源码位置；缺省时由资源名推导。 */
  sourceFilePath?: string;
  title: string;
  /** 上传页面路由时使用的页面注册位置；缺省时由资源名推导。 */
  viewPath?: string;
}

export interface CreateOakBaseAdminCrudRoutesOptions {
  fallbackComponent?: NonNullable<RouteRecordRaw['component']>;
  icon?: string;
  localViewMap?: Record<string, NonNullable<RouteRecordRaw['component']>>;
  order?: number;
  rootPath?: string;
  title?: string;
}

export const oakBaseAdminCrudResources: OakBaseAdminCrudResource[] = [
  { icon: 'lucide:database', name: 'ReportDataset', resource: 'ReportDataset',
    permissionResource: 'ReportDataset', title: '数据集管理',
    sourceFilePath: 'modules/com_levin_oak_base/views/report-shared-dataset/index.vue',
    viewPath: '/system/com_levin_oak_base/report-shared-dataset/index.vue' },
  {
    icon: 'lucide:database', name: 'ReportDataSource', resource: 'ReportDataSource',
    permissionResource: 'ReportDataSource', title: '数据源管理',
    sourceFilePath: 'modules/com_levin_oak_base/views/report-data-source/index.vue',
    viewPath: '/system/com_levin_oak_base/report-data-source/index.vue',
  },
  {
    icon: 'lucide:chart-column',
    name: 'ReportDefinition',
    resource: 'ReportDefinition',
    permissionResource: 'ReportDefinition',
    sourceFilePath: 'modules/com_levin_oak_base/views/report-center/index.vue',
    viewPath: '/system/com_levin_oak_base/report-center/index.vue',
    title: '报表管理',
  },
  {
    icon: 'lucide:database-zap',
    name: 'DomainDataDynamicModel',
    resource: 'DomainDataDynamicModel',
    permissionResource: 'DataModel',
    title: '领域数据动态模型',
  },
  {
    icon: 'lucide:bot-message-square',
    name: 'RobotNotifyGroup',
    resource: 'RobotNotifyGroup',
    title: '机器人通知群',
  },
  {
    icon: 'lucide:bell-ring',
    name: 'WorkflowNotificationRoute',
    resource: 'WorkflowNotificationRoute',
    title: '工作流通知渠道',
  },
  {
    icon: 'lucide:ticket',
    name: 'Ticket',
    resource: 'Ticket',
    title: '客服工单',
  },
  {
    icon: 'lucide:users-round',
    name: 'TicketQueue',
    resource: 'TicketQueue',
    title: '工单受理小组',
  },
  {
    icon: 'lucide:mail-check',
    name: 'SupportMailboxSetting',
    resource: 'SupportMailboxSetting',
    title: '客服邮箱设置',
  },
  {
    icon: 'lucide:send',
    name: 'NotificationAudit',
    resource: 'NotificationAudit',
    title: '通知投递',
  },
  {
    icon: 'lucide:git-branch',
    name: 'WorkflowDefinition',
    resource: 'WorkflowDefinition',
    title: '流程设计',
  },
  {
    icon: 'lucide:activity',
    name: 'WorkflowInstance',
    resource: 'WorkflowInstance',
    title: '工作流实例管理',
  },
  {
    icon: 'lucide:clipboard-check',
    name: 'WorkflowRequest',
    resource: 'WorkflowRequest',
    title: '流程申请样例',
  },
  {
    icon: 'lucide:play',
    name: 'WorkflowStart',
    resource: 'WorkflowStart',
    title: '发起流程',
  },
  {
    icon: 'lucide:list-checks',
    name: 'MyWorkflow',
    resource: 'MyWorkflow',
    title: '我的流程',
  },
  {
    icon: 'lucide:clipboard-check',
    name: 'AuditReport',
    resource: 'AuditReport',
    title: '审计报告',
  },
  {
    icon: 'lucide:timer',
    name: 'BackendFixedJob',
    resource: 'BackendFixedJob',
    title: '后端固定定时任务',
  },
  {
    icon: 'lucide:history',
    name: 'AccessLog',
    resource: 'AccessLog',
    title: '访问日志',
  },
  {
    icon: 'lucide:chart-no-axes-combined',
    name: 'DailyAccessStat',
    resource: 'DailyAccessStat',
    title: '性能监控',
  },
  {
    icon: 'lucide:map-pin',
    name: 'Address',
    resource: 'Address',
    title: '地址管理',
  },
  {
    icon: 'lucide:app-window',
    name: 'ClientApp',
    resource: 'ClientApp',
    title: '客户端应用',
  },
  { icon: 'lucide:map', name: 'Area', resource: 'Area', title: '区域管理' },
  {
    icon: 'lucide:map-pinned',
    name: 'OpenArea',
    resource: 'OpenArea',
    title: '开通区域',
  },
  {
    icon: 'lucide:waypoints',
    name: 'TenantCustomMenu',
    resource: 'TenantCustomMenu',
    title: '租户自定义菜单',
  },
  {
    icon: 'lucide:file-text',
    name: 'Article',
    resource: 'Article',
    title: '文章管理',
  },
  {
    icon: 'lucide:newspaper',
    name: 'ArticleChannel',
    resource: 'ArticleChannel',
    title: '文章栏目',
  },
  { icon: 'lucide:badge', name: 'Brand', resource: 'Brand', title: '品牌管理' },
  {
    icon: 'lucide:users',
    name: 'MemberUser',
    resource: 'MemberUser',
    title: '会员用户管理',
  },
  {
    icon: 'lucide:contact-round',
    name: 'Customer',
    resource: 'Customer',
    title: '客户',
  },
  {
    icon: 'lucide:flask-conical',
    name: 'Demo',
    resource: 'Demo',
    title: '示例管理',
  },
  {
    icon: 'lucide:map-pinned',
    name: 'AdministrativeAreaDemo',
    permissionResource: 'Demo',
    resource: 'AdministrativeAreaDemo',
    routePath: 'dev/TestDemo',
    sourceFilePath: 'modules/com_levin_oak_base/views/dev/TestDemo.vue',
    title: '常用组件测试',
    viewPath: '/system/com_levin_oak_base/dev/TestDemo.vue',
  },
  {
    icon: 'lucide:form-input',
    name: 'RuntimeSchemaFormDemo',
    permissionResource: 'Demo',
    resource: 'RuntimeSchemaFormDemo',
    routePath: 'dev/RuntimeSchemaFormDemo',
    sourceFilePath:
      'modules/com_levin_oak_base/views/dev/RuntimeSchemaFormDemo.vue',
    title: '动态表单测试',
    viewPath: '/system/com_levin_oak_base/dev/RuntimeSchemaFormDemo.vue',
  },
  {
    icon: 'lucide:book-open',
    name: 'Dict',
    resource: 'Dict',
    title: '数据字典',
  },
  {
    icon: 'lucide:globe',
    name: 'Domain',
    resource: 'Domain',
    title: '根域名管理',
  },
  {
    icon: 'lucide:network',
    name: 'PlatformDomain',
    resource: 'PlatformDomain',
    title: '平台领域',
  },
  {
    icon: 'lucide:file-signature',
    name: 'EContract',
    resource: 'EContract',
    title: '电子合同',
  },
  {
    icon: 'lucide:file-stack',
    name: 'EContractTemplate',
    resource: 'EContractTemplate',
    title: '电子合同模板',
  },
  {
    icon: 'lucide:receipt-text',
    name: 'EInvoice',
    resource: 'EInvoice',
    title: '开票申请',
  },
  {
    icon: 'lucide:badge-check',
    name: 'EInvoiceProviderConnection',
    resource: 'EInvoiceProviderConnection',
    title: '开票授权',
  },
  {
    icon: 'lucide:shield-check',
    name: 'DomainSslCert',
    resource: 'DomainSslCert',
    title: 'SSL证书管理',
  },
  {
    icon: 'lucide:folder-open',
    name: 'FileRes',
    resource: 'FileRes',
    title: '文件资源库',
  },
  {
    icon: 'lucide:wallet',
    name: 'FundAccount',
    resource: 'FundAccount',
    title: '资金账户',
  },
  {
    icon: 'lucide:receipt-text',
    name: 'FundAccountLog',
    resource: 'FundAccountLog',
    title: '资金账户日志',
  },
  {
    icon: 'lucide:repeat',
    name: 'FundExchangeRule',
    resource: 'FundExchangeRule',
    title: '资金兑换规则',
  },
  {
    icon: 'lucide:languages',
    name: 'I18nRes',
    resource: 'I18nRes',
    title: '国际化资源',
  },
  {
    icon: 'lucide:file-spreadsheet',
    name: 'ImportExportTemplate',
    resource: 'ImportExportTemplate',
    title: '导入导出模板',
  },
  {
    icon: 'lucide:briefcase-business',
    name: 'JobPost',
    resource: 'JobPost',
    title: '岗位管理',
  },
  { icon: 'lucide:menu', name: 'Menu', resource: 'Menu', title: '菜单管理' },
  {
    icon: 'lucide:flag',
    name: 'Nation',
    resource: 'Nation',
    title: '国家地区',
  },
  {
    icon: 'lucide:megaphone',
    name: 'Notice',
    resource: 'Notice',
    title: '通知公告',
  },
  {
    icon: 'lucide:list-checks',
    name: 'NoticeProcessLog',
    resource: 'NoticeProcessLog',
    title: '通知处理日志',
  },
  {
    icon: 'lucide:code-xml',
    name: 'OnlineCodeGen',
    resource: 'OnlineCodeGen',
    title: '在线代码生成',
  },
  {
    icon: 'lucide:building-2',
    name: 'Org',
    resource: 'Org',
    title: '组织管理',
  },
  {
    icon: 'lucide:landmark',
    name: 'LegalSubject',
    resource: 'LegalSubject',
    title: '法律主体',
  },
  {
    icon: 'lucide:credit-card',
    name: 'PayChannel',
    resource: 'PayChannel',
    title: '支付渠道',
  },
  {
    icon: 'lucide:receipt',
    name: 'PayOrder',
    resource: 'PayOrder',
    title: '支付订单',
  },
  {
    icon: 'lucide:test-tube-diagonal',
    name: 'PaymentSimulationWorkbench',
    resource: 'PaymentSimulationWorkbench',
    title: '支付模拟工作台',
  },
  {
    icon: 'lucide:receipt-text',
    name: 'SettlementOrder',
    resource: 'SettlementOrder',
    title: '结算单',
  },
  {
    icon: 'lucide:handshake',
    name: 'SupplierPartner',
    resource: 'SupplierPartner',
    title: '供应伙伴',
  },
  {
    icon: 'lucide:network',
    name: 'ChannelPartner',
    resource: 'ChannelPartner',
    title: '渠道伙伴',
  },
  {
    icon: 'lucide:key-round',
    name: 'RbacPermissionItem',
    resource: 'RbacPermissionItem',
    title: '权限项定义',
  },
  { icon: 'lucide:shield', name: 'Role', resource: 'Role', title: '角色管理' },
  {
    icon: 'lucide:clipboard-clock',
    name: 'ScheduledLog',
    resource: 'ScheduledLog',
    title: '定时任务日志',
  },
  {
    icon: 'lucide:calendar-clock',
    name: 'ScheduledTask',
    resource: 'ScheduledTask',
    title: '定时任务',
  },
  {
    icon: 'lucide:plug',
    name: 'ServicePlugin',
    resource: 'ServicePlugin',
    title: '服务插件',
  },
  {
    icon: 'lucide:plug-zap',
    name: 'ServicePluginSetting',
    resource: 'ServicePluginSetting',
    title: '服务插件设置',
  },
  {
    icon: 'lucide:plug-zap',
    name: 'TenantPluginSetting',
    resource: 'TenantPluginSetting',
    title: '租户插件设置',
  },
  {
    icon: 'lucide:mail',
    name: 'EmailRelayRoute',
    resource: 'EmailRelayRoute',
    title: '邮件中转',
  },
  { icon: 'lucide:inbox', name: 'Inbox', resource: 'Inbox', title: '收件箱' },
  {
    icon: 'lucide:settings',
    name: 'Setting',
    resource: 'Setting',
    title: '系统设置',
  },
  {
    icon: 'lucide:shield-ellipsis',
    name: 'DataMaskingSetting',
    resource: 'DataMaskingSetting',
    title: '数据脱敏设置',
  },
  {
    icon: 'lucide:panels-top-left',
    name: 'UiSetting',
    resource: 'UiSetting',
    title: '界面设置',
  },
  {
    icon: 'lucide:history',
    name: 'SettingHistoryData',
    resource: 'SettingHistoryData',
    title: '设置历史数据',
  },
  {
    icon: 'lucide:building-2',
    name: 'GlobalOrgSelectorSetting',
    resource: 'GlobalOrgSelectorSetting',
    title: '全局组织与用户选择器',
  },
  {
    icon: 'lucide:building',
    name: 'SettingForTenant',
    resource: 'SettingForTenant',
    title: '租户系统设置',
  },
  {
    icon: 'lucide:bell',
    name: 'MyMessages',
    resource: 'MyMessages',
    title: '我的消息',
  },
  {
    icon: 'lucide:message-circle-plus',
    name: 'MyTickets',
    resource: 'MyTickets',
    permissionResource: 'Ticket',
    title: '我提交的工单',
  },
  {
    icon: 'lucide:clipboard-list',
    name: 'MyHandlingTickets',
    resource: 'MyHandlingTickets',
    permissionResource: 'Ticket',
    title: '待我处理的工单',
  },
  {
    icon: 'lucide:user-cog',
    name: 'MySetting',
    resource: 'MySetting',
    title: '我的设置',
  },
  {
    icon: 'lucide:workflow',
    name: 'SimpleApi',
    resource: 'SimpleApi',
    title: '简单接口',
  },
  {
    icon: 'lucide:clipboard-list',
    name: 'SimpleForm',
    resource: 'SimpleForm',
    title: '简单表单',
  },
  {
    icon: 'lucide:file',
    name: 'SimplePage',
    resource: 'SimplePage',
    title: '简单页面',
  },
  {
    icon: 'lucide:user-round',
    name: 'SocialUser',
    resource: 'SocialUser',
    title: '社交用户',
  },
  {
    icon: 'lucide:building',
    name: 'Tenant',
    resource: 'Tenant',
    title: '租户管理',
  },
  {
    icon: 'lucide:monitor',
    name: 'TenantSite',
    resource: 'TenantSite',
    title: '租户站点',
  },
  {
    icon: 'lucide:gauge',
    name: 'TrafficControlRule',
    resource: 'TrafficControlRule',
    title: '流控规则',
  },
  {
    icon: 'lucide:lock-keyhole',
    name: 'UrlExAcl',
    resource: 'UrlExAcl',
    title: '访问控制',
  },
  {
    icon: 'lucide:users-round',
    name: 'OrgUser',
    resource: 'OrgUser',
    title: '组织与用户',
  },
  { icon: 'lucide:user', name: 'User', resource: 'User', title: '用户管理' },
  {
    icon: 'lucide:link-2',
    name: 'InvitationLink',
    resource: 'InvitationLink',
    title: '邀请链接',
  },
  {
    icon: 'lucide:user-cog',
    name: 'UserPersonalSetting',
    resource: 'UserPersonalSetting',
    title: '用户个性化设置',
  },
];

export const oakBaseAdminResourceViewMap: Record<
  string,
  NonNullable<RouteRecordRaw['component']>
> = {
  DomainDataDynamicModel: () =>
    import('./views/domain-data-dynamic-model/index.vue'),
  ReportDefinition: () => import('./views/report-center/index.vue'),
  ReportDataset: () => import('./views/report-shared-dataset/index.vue'),
  ReportDataSource: () => import('./views/report-data-source/index.vue'),
  RobotNotifyGroup: () => import('./views/robot-notify-group/index.vue'),
  WorkflowNotificationRoute: () =>
    import('./views/workflow-notification-route/index.vue'),
  WorkflowDefinition: () => import('./views/workflow-definition/index.vue'),
  WorkflowInstance: () => import('./views/workflow-instance/index.vue'),
  WorkflowRequest: () => import('./views/workflow-request/index.vue'),
  WorkflowStart: () => import('./views/workflow-start/index.vue'),
  MyWorkflow: () => import('./views/my-workflow/index.vue'),
  AccessLog: () => import('./views/access-log/index.vue'),
  DailyAccessStat: () => import('./views/daily-access-stat/index.vue'),
  AuditReport: () => import('./views/audit-report/index.vue'),
  BackendFixedJob: () => import('./views/backend-fixed-job/index.vue'),
  Address: () => import('./views/address/index.vue'),
  ClientApp: () => import('./views/client-app/index.vue'),
  Area: () => import('./views/area/index.vue'),
  OpenArea: () => import('./views/open-area/index.vue'),
  Article: () => import('./views/article/index.vue'),
  ArticleChannel: () => import('./views/article-channel/index.vue'),
  Brand: () => import('./views/brand/index.vue'),
  MemberUser: () => import('./views/member-user/index.vue'),
  Customer: () => import('./views/customer/index.vue'),
  AdministrativeAreaDemo: () => import('./views/dev/TestDemo.vue'),
  RuntimeSchemaFormDemo: () => import('./views/dev/RuntimeSchemaFormDemo.vue'),
  Demo: () => import('./views/demo/index.vue'),
  Dict: () => import('./views/dict/index.vue'),
  Domain: () => import('./views/domain/index.vue'),
  PlatformDomain: () => import('./views/platform-domain/index.vue'),
  EContract: () => import('./views/electronic-contract/index.vue'),
  EInvoice: () => import('./views/electronic-invoice/index.vue'),
  EInvoiceProviderConnection: () =>
    import('./views/electronic-invoice-provider-connection/index.vue'),
  EContractTemplate: () =>
    import('./views/electronic-contract-template/index.vue'),
  DomainSslCert: () => import('./views/domain-ssl-cert/index.vue'),
  EmailRelayRoute: () => import('./views/email-relay-route/index.vue'),
  Inbox: () => import('./views/inbox/index.vue'),
  Ticket: () => import('./views/ticket/index.vue'),
  TicketQueue: () => import('./views/ticket-queue/index.vue'),
  SupportMailboxSetting: () =>
    import('./views/support-mailbox-setting/index.vue'),
  NotificationAudit: () => import('./views/notification-audit/index.vue'),
  FileRes: () => import('./views/file-res/index.vue'),
  FundAccount: () => import('./views/fund-account/index.vue'),
  FundAccountLog: () => import('./views/fund-account-log/index.vue'),
  FundExchangeRule: () => import('./views/fund-exchange-rule/index.vue'),
  I18nRes: () => import('./views/i18n-res/index.vue'),
  ImportExportTemplate: () =>
    import('./views/import-export-template/index.vue'),
  JobPost: () => import('./views/job-post/index.vue'),
  LegalSubject: () => import('./views/legal-subject/index.vue'),
  Menu: () => import('./views/menu/index.vue'),
  TenantCustomMenu: () => import('./views/tenant-custom-menu/index.vue'),
  Nation: () => import('./views/nation/index.vue'),
  Notice: () => import('./views/notice/index.vue'),
  NoticeProcessLog: () => import('./views/notice-process-log/index.vue'),
  OnlineCodeGen: () => import('./views/online-code-gen/index.vue'),
  Org: () => import('./views/org/index.vue'),
  OrgUser: () => import('./views/org-user/index.vue'),
  PayChannel: () => import('./views/pay-channel/index.vue'),
  PayOrder: () => import('./views/pay-order/index.vue'),
  PaymentSimulationWorkbench: () =>
    import('./views/payment-simulation-workbench/index.vue'),
  SettlementOrder: () => import('./views/settlement-order/index.vue'),
  SupplierPartner: () => import('./views/supplier-partner/index.vue'),
  ChannelPartner: () => import('./views/channel-partner/index.vue'),
  RbacPermissionItem: () => import('./views/rbac-permission-item/index.vue'),
  Role: () => import('./views/role/index.vue'),
  ScheduledLog: () => import('./views/scheduled-log/index.vue'),
  ScheduledTask: () => import('./views/scheduled-task/index.vue'),
  ServicePlugin: () => import('./views/service-plugin/index.vue'),
  ServicePluginSetting: () =>
    import('./views/service-plugin-setting/index.vue'),
  TenantPluginSetting: () => import('./views/tenant-plugin-setting/index.vue'),
  Setting: () => import('./views/setting/index.vue'),
  DataMaskingSetting: () => import('./views/data-masking-setting/index.vue'),
  UiSetting: () => import('./views/ui-setting/index.vue'),
  SettingHistoryData: () => import('./views/setting-history-data/index.vue'),
  GlobalOrgSelectorSetting: () =>
    import('./views/global-org-selector-setting/index.vue'),
  SettingForTenant: () => import('./views/setting-for-tenant/index.vue'),
  MySetting: () => import('./views/my-setting/index.vue'),
  MyMessages: () => import('./views/my-messages/index.vue'),
  MyTickets: () => import('./views/my-tickets/index.vue'),
  MyHandlingTickets: () => import('./views/my-handling-tickets/index.vue'),
  SimpleApi: () => import('./views/simple-api/index.vue'),
  SimpleForm: () => import('./views/simple-form/index.vue'),
  SimplePage: () => import('./views/simple-page/index.vue'),
  SocialUser: () => import('./views/social-user/index.vue'),
  Tenant: () => import('./views/tenant/index.vue'),
  TenantSite: () => import('./views/tenant-site/index.vue'),
  TrafficControlRule: () => import('./views/traffic-control-rule/index.vue'),
  UrlExAcl: () => import('./views/url-ex-acl/index.vue'),
  User: () => import('./views/user/index.vue'),
  InvitationLink: () => import('./views/invitation-link/index.vue'),
  UserPersonalSetting: () => import('./views/user-setting/index.vue'),
};

// 前端导航仅重排已授权菜单，页面地址和权限保持原值。
export const oakPaymentMenuGroup = {
  icon: 'lucide:wallet-cards',
  parentPath: '/clob/V1/index',
  path: '/clob/V1/index/groups/支付&交易',
  title: '支付&交易',
};

export const oakReportCenterMenuGroup = {
  icon: 'lucide:chart-no-axes-combined',
  parentPath: '/clob/V1/index',
  path: '/clob/V1/index/groups/报表中心',
  title: '报表中心',
};

/** 已授权的具体报表在报表中心下按独立目录展示。 */
export const oakReportViewMenuGroup = {
  icon: 'lucide:chart-column',
  parentPath: oakReportCenterMenuGroup.path,
  path: `${oakReportCenterMenuGroup.path}/报表`,
  title: '报表',
};

export const oakWorkflowMenuGroup = {
  icon: 'lucide:git-branch',
  parentPath: '/clob/V1/index',
  path: '/clob/V1/index/groups/工作流',
  title: '工作流',
};
export const oakWorkflowResources: readonly string[] = [
  'WorkflowDefinition',
  'WorkflowStart',
  'MyWorkflow',
  'WorkflowInstance',
  'WorkflowNotificationRoute',
  'WorkflowRequest',
];

const menuGroups = [
  [
    oakReportCenterMenuGroup.title,
    oakReportCenterMenuGroup.icon,
    ['ReportDefinition', 'ReportDataSource', 'ReportDataset'],
  ],
  [
    '用户&权限',
    'lucide:shield-check',
    [
      'User',
      'InvitationLink',
      'Role',
      'Org',
      'OrgUser',
      'RbacPermissionItem',
      'Menu',
      'UserPersonalSetting',
      'SocialUser',
    ],
  ],
  [
    '租户&域名',
    'lucide:building-2',
    [
      'Tenant',
      'TenantSite',
      'TenantPluginSetting',
      'SettingForTenant',
      'Domain',
      'DomainSslCert',
      'TenantCustomMenu',
    ],
  ],
  [
    '应用&接入',
    'lucide:app-window',
    ['ClientApp', 'EmailRelayRoute', 'Inbox', 'SupportMailboxSetting'],
  ],
  [
    oakPaymentMenuGroup.title,
    oakPaymentMenuGroup.icon,
    [
      'SettlementOrder',
      'PayOrder',
      'PayChannel',
      'FundAccount',
      'FundAccountLog',
      'FundExchangeRule',
      'EContract',
      'EContractTemplate',
      'EInvoice',
      'EInvoiceProviderConnection',
    ],
  ],
  [
    '客户&伙伴',
    'lucide:handshake',
    [
      'Customer',
      'MemberUser',
      'SupplierPartner',
      'ChannelPartner',
      'LegalSubject',
      'TicketQueue',
      'Ticket',
    ],
  ],
  [
    '内容&资源',
    'lucide:folder-open',
    ['Article', 'ArticleChannel', 'Brand', 'FileRes', 'Notice'],
  ],
  [
    '基础&设置',
    'lucide:settings-2',
    [
      'Address',
      'OpenArea',
      'Dict',
      'Setting',
      'DataMaskingSetting',
      'RobotNotifyGroup',
      'JobPost',
      'PlatformDomain',
    ],
  ],
  [oakWorkflowMenuGroup.title, oakWorkflowMenuGroup.icon, oakWorkflowResources],
  [
    '开发&工具',
    'lucide:code-2',
    [
      'DomainDataDynamicModel',
      'OnlineCodeGen',
      'SimpleForm',
      'SimpleApi',
      'SimplePage',
      'Demo',
      'AdministrativeAreaDemo',
      'RuntimeSchemaFormDemo',
      'PaymentSimulationWorkbench',
      'UiSetting',
      'SettingHistoryData',
      'GlobalOrgSelectorSetting',
      'ImportExportTemplate',
      'ServicePlugin',
      'ServicePluginSetting',
      'Area',
      'Nation',
      'I18nRes',
    ],
  ],
  [
    '个人&中心',
    'lucide:circle-user-round',
    ['MySetting', 'MyMessages', 'MyTickets', 'MyHandlingTickets'],
  ],
  [
    '运维&审计',
    'lucide:clipboard-check',
    [
      'NotificationAudit',
      'AccessLog',
      'DailyAccessStat',
      'AuditReport',
      'BackendFixedJob',
      'TrafficControlRule',
      'UrlExAcl',
      'ScheduledTask',
      'ScheduledLog',
      'NoticeProcessLog',
    ],
  ],
] as const;

export function createOakBaseAdminCrudRoutes(
  options: CreateOakBaseAdminCrudRoutesOptions = {},
): RouteRecordRaw[] {
  const {
    fallbackComponent,
    icon = 'lucide:database',
    localViewMap = {},
    order = 120,
    rootPath = '/clob/V1/index',
    title = '基础框架',
  } = options;

  return [
    {
      meta: {
        icon,
        keepAlive: true,
        order,
        title,
      },
      name: toPathRouteName(rootPath),
      path: rootPath,
      children: menuGroups.map<RouteRecordRaw>(([title, icon, resources]) => ({
        children: [...resources.flatMap((resource) => {
          const item = oakBaseAdminCrudResources.find(
            (candidate) => candidate.resource === resource,
          );
          if (!item) return [];
          const component =
            localViewMap[item.resource] ||
            oakBaseAdminResourceViewMap[item.resource] ||
            fallbackComponent;

          if (!component) {
            throw new Error(
              `Missing admin page component for ${item.resource}.`,
            );
          }

          const path = `/clob/V1/${item.routePath || item.resource}`;

          return {
            alias:
              item.resource === 'UserPersonalSetting'
                ? '/clob/V1/UserSetting'
                : undefined,
            component,
            meta: {
              crudResource: item.permissionResource || item.resource,
              ...(['MyTickets', 'MyHandlingTickets'].includes(item.resource)
                ? { fullPathKey: false }
                : {}),
              icon: item.icon,
              keepAlive: true,
              title: item.title,
            },
            name: toPathRouteName(path),
            path,
          };
        }), ...(title === oakReportCenterMenuGroup.title ? [{
          path: '/clob/V1/ReportDesigner',
          name: toPathRouteName('/clob/V1/ReportDesigner'),
          component: () => import('./views/report-designer/index.vue'),
          meta: { title: '报表设计', icon: 'lucide:chart-no-axes-combined', hideInMenu: true,
            keepAlive: true, crudResource: 'ReportDefinition' },
        }] : [])],
        meta: { icon, keepAlive: true, title },
        name: toPathRouteName(`${rootPath}/groups/${title}`),
        path: `groups/${title}`,
      })),
    },
  ];
}
