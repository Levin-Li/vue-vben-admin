// 前端导航仅重排已授权菜单，页面地址和权限保持原值。
export const oakPaymentMenuGroup = {
  icon: 'lucide:wallet-cards',
  parentPath: '/clob/V1/index',
  path: '/clob/V1/index/groups/支付&交易',
  title: '支付&交易',
};

export const oakReportCenterMenuGroup = {
  collapsePageAliases: true,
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

export const menuGroups = [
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
      'OrgStructure',
      'MemberManagement',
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

export function oakBusinessGroup(entity?: null | string) {
  return menuGroups.find(([, , resources]) => resources.some(name => name === entity))?.[0] ?? '未分组';
}
