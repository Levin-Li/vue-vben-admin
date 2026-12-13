// 自动生成：node scripts/scan-agent-api-candidates.mjs
import { accessLogService as service0 } from './access-log-service';
import { aclTestService as service1 } from './acl-test-service';
import { addressService as service2 } from './address-service';
import { areaService as service3 } from './area-service';
import { articleChannelService as service4 } from './article-channel-service';
import { articleService as service5 } from './article-service';
import { auditReportService as service6 } from './audit-report-service';
import { backendFixedJobService as service7 } from './backend-fixed-job-service';
import { brandService as service8 } from './brand-service';
import { businessRegistryService as service9 } from './business-registry-service';
import { channelPartnerService as service10 } from './channel-partner-service';
import { clientAppService as service11 } from './client-app-service';
import { contractSimulationService as service12 } from './contract-simulation-service';
import { customerService as service13 } from './customer-service';
import { dailyAccessStatService as service14 } from './daily-access-stat-service';
import { dataMaskingSettingService as service15 } from './data-masking-setting-service';
import { dataModelService as service16 } from './data-model-service';
import { demoService as service17 } from './demo-service';
import { dictService as service18 } from './dict-service';
import { domainService as service19 } from './domain-service';
import { domainSslCertService as service20 } from './domain-ssl-cert-service';
import { electronicContractService as service21 } from './electronic-contract-service';
import { electronicContractTemplateService as service22 } from './electronic-contract-template-service';
import { electronicInvoiceProviderConnectionService as service23 } from './electronic-invoice-provider-connection-service';
import { electronicInvoiceService as service24 } from './electronic-invoice-service';
import { emailRelayRouteService as service25 } from './email-relay-route-service';
import { fileResService as service26 } from './file-res-service';
import { fundAccountLogService as service27 } from './fund-account-log-service';
import { fundAccountService as service28 } from './fund-account-service';
import { fundExchangeRuleService as service29 } from './fund-exchange-rule-service';
import { i18nResService as service30 } from './i18n-res-service';
import { importExportTemplateService as service31 } from './import-export-template-service';
import { inboxService as service32 } from './inbox-service';
import { invitationLinkService as service33 } from './invitation-link-service';
import { jobPostService as service34 } from './job-post-service';
import { legalSubjectService as service35 } from './legal-subject-service';
import { memberUserService as service36 } from './member-user-service';
import { menuService as service37 } from './menu-service';
import { nationService as service38 } from './nation-service';
import { noticeProcessLogService as service39 } from './notice-process-log-service';
import { noticeService as service40 } from './notice-service';
import { notificationAuditService as service41 } from './notification-audit-service';
import { onlineCodeGenService as service42 } from './online-code-gen-service';
import { openAreaService as service43 } from './open-area-service';
import { orgService as service44 } from './org-service';
import { partnerService as service45 } from './partner-service';
import { payChannelService as service46 } from './pay-channel-service';
import { payOrderService as service47 } from './pay-order-service';
import { paymentSimulationWorkbenchService as service48 } from './payment-simulation-workbench-service';
import { platformDomainService as service49 } from './platform-domain-service';
import { rbacPermissionItemService as service50 } from './rbac-permission-item-service';
import { reportCopyService as service51 } from './report-copy-service';
import { reportDefinitionManagementService as service52 } from './report-definition-management-service';
import { reportMenuService as service53 } from './report-menu-service';
import { reportPreviewService as service54 } from './report-preview-service';
import { reportRuntimeService as service55 } from './report-runtime-service';
import { robotNotifyGroupService as service56 } from './robot-notify-group-service';
import { roleService as service57 } from './role-service';
import { scheduledLogService as service58 } from './scheduled-log-service';
import { scheduledTaskService as service59 } from './scheduled-task-service';
import { servicePluginService as service60 } from './service-plugin-service';
import { servicePluginSettingService as service61 } from './service-plugin-setting-service';
import { settingHistoryDataService as service62 } from './setting-history-data-service';
import { settingService as service63 } from './setting-service';
import { settlementOrderService as service64 } from './settlement-order-service';
import { simpleApiService as service65 } from './simple-api-service';
import { simpleFormService as service66 } from './simple-form-service';
import { simplePageService as service67 } from './simple-page-service';
import { socialUserService as service68 } from './social-user-service';
import { supplierPartnerService as service69 } from './supplier-partner-service';
import { supportMailboxSettingService as service70 } from './support-mailbox-setting-service';
import { tenantCustomMenuService as service71 } from './tenant-custom-menu-service';
import { tenantService as service72 } from './tenant-service';
import { tenantSiteService as service73 } from './tenant-site-service';
import { ticketQueueService as service74 } from './ticket-queue-service';
import { ticketService as service75 } from './ticket-service';
import { trafficControlRuleService as service76 } from './traffic-control-rule-service';
import { uiSettingService as service77 } from './ui-setting-service';
import { urlExAclService as service78 } from './url-ex-acl-service';
import { userMessageService as service79 } from './user-message-service';
import { userPersonalSettingService as service80 } from './user-personal-setting-service';
import { userService as service81 } from './user-service';
import { workflowDefinitionService as service82 } from './workflow-definition-service';
import { workflowDefinitionVersionService as service83 } from './workflow-definition-version-service';
import { workflowExpenseService as service84 } from './workflow-expense-service';
import { workflowManagementService as service85 } from './workflow-management-service';
import { workflowNotificationRouteService as service86 } from './workflow-notification-route-service';
import { workflowRequestService as service87 } from './workflow-request-service';
import { workflowRuntimeService as service88 } from './workflow-runtime-service';
import { workflowStaffService as service89 } from './workflow-staff-service';

export const generatedAgentServices: Record<string, object> = {
  "AccessLogService": service0,
  "AclTestService": service1,
  "AddressService": service2,
  "AreaService": service3,
  "ArticleChannelService": service4,
  "ArticleService": service5,
  "AuditReportService": service6,
  "BackendFixedJobService": service7,
  "BrandService": service8,
  "BusinessRegistryService": service9,
  "ChannelPartnerService": service10,
  "ClientAppService": service11,
  "ContractSimulationService": service12,
  "CustomerService": service13,
  "DailyAccessStatService": service14,
  "DataMaskingSettingService": service15,
  "DataModelService": service16,
  "DemoService": service17,
  "DictService": service18,
  "DomainService": service19,
  "DomainSslCertService": service20,
  "ElectronicContractService": service21,
  "ElectronicContractTemplateService": service22,
  "ElectronicInvoiceProviderConnectionService": service23,
  "ElectronicInvoiceService": service24,
  "EmailRelayRouteService": service25,
  "FileResService": service26,
  "FundAccountLogService": service27,
  "FundAccountService": service28,
  "FundExchangeRuleService": service29,
  "I18nResService": service30,
  "ImportExportTemplateService": service31,
  "InboxService": service32,
  "InvitationLinkService": service33,
  "JobPostService": service34,
  "LegalSubjectService": service35,
  "MemberUserService": service36,
  "MenuService": service37,
  "NationService": service38,
  "NoticeProcessLogService": service39,
  "NoticeService": service40,
  "NotificationAuditService": service41,
  "OnlineCodeGenService": service42,
  "OpenAreaService": service43,
  "OrgService": service44,
  "PartnerService": service45,
  "PayChannelService": service46,
  "PayOrderService": service47,
  "PaymentSimulationWorkbenchService": service48,
  "PlatformDomainService": service49,
  "RbacPermissionItemService": service50,
  "ReportCopyService": service51,
  "ReportDefinitionManagementService": service52,
  "ReportMenuService": service53,
  "ReportPreviewService": service54,
  "ReportRuntimeService": service55,
  "RobotNotifyGroupService": service56,
  "RoleService": service57,
  "ScheduledLogService": service58,
  "ScheduledTaskService": service59,
  "ServicePluginService": service60,
  "ServicePluginSettingService": service61,
  "SettingHistoryDataService": service62,
  "SettingService": service63,
  "SettlementOrderService": service64,
  "SimpleApiService": service65,
  "SimpleFormService": service66,
  "SimplePageService": service67,
  "SocialUserService": service68,
  "SupplierPartnerService": service69,
  "SupportMailboxSettingService": service70,
  "TenantCustomMenuService": service71,
  "TenantService": service72,
  "TenantSiteService": service73,
  "TicketQueueService": service74,
  "TicketService": service75,
  "TrafficControlRuleService": service76,
  "UiSettingService": service77,
  "UrlExAclService": service78,
  "UserMessageService": service79,
  "UserPersonalSettingService": service80,
  "UserService": service81,
  "WorkflowDefinitionService": service82,
  "WorkflowDefinitionVersionService": service83,
  "WorkflowExpenseService": service84,
  "WorkflowManagementService": service85,
  "WorkflowNotificationRouteService": service86,
  "WorkflowRequestService": service87,
  "OakWorkflowRuntimeService": service88,
  "WorkflowStaffService": service89,
};
