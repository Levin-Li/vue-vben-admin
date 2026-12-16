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
import { reportDataSourceService as service52 } from './report-data-source-service';
import { reportDefinitionManagementService as service53 } from './report-definition-management-service';
import { reportMenuService as service54 } from './report-menu-service';
import { reportPreviewService as service55 } from './report-preview-service';
import { reportRuntimeService as service56 } from './report-runtime-service';
import { reportSharedDatasetService as service57 } from './report-shared-dataset-service';
import { robotNotifyGroupService as service58 } from './robot-notify-group-service';
import { roleService as service59 } from './role-service';
import { scheduledLogService as service60 } from './scheduled-log-service';
import { scheduledTaskService as service61 } from './scheduled-task-service';
import { servicePluginService as service62 } from './service-plugin-service';
import { servicePluginSettingService as service63 } from './service-plugin-setting-service';
import { settingHistoryDataService as service64 } from './setting-history-data-service';
import { settingService as service65 } from './setting-service';
import { settlementOrderService as service66 } from './settlement-order-service';
import { simpleApiService as service67 } from './simple-api-service';
import { simpleFormService as service68 } from './simple-form-service';
import { simplePageService as service69 } from './simple-page-service';
import { socialUserService as service70 } from './social-user-service';
import { supplierPartnerService as service71 } from './supplier-partner-service';
import { supportMailboxSettingService as service72 } from './support-mailbox-setting-service';
import { tenantCustomMenuService as service73 } from './tenant-custom-menu-service';
import { tenantService as service74 } from './tenant-service';
import { tenantSiteService as service75 } from './tenant-site-service';
import { ticketQueueService as service76 } from './ticket-queue-service';
import { ticketService as service77 } from './ticket-service';
import { trafficControlRuleService as service78 } from './traffic-control-rule-service';
import { uiSettingService as service79 } from './ui-setting-service';
import { urlExAclService as service80 } from './url-ex-acl-service';
import { userMessageService as service81 } from './user-message-service';
import { userPersonalSettingService as service82 } from './user-personal-setting-service';
import { userService as service83 } from './user-service';
import { workflowDefinitionService as service84 } from './workflow-definition-service';
import { workflowDefinitionVersionService as service85 } from './workflow-definition-version-service';
import { workflowExpenseService as service86 } from './workflow-expense-service';
import { workflowManagementService as service87 } from './workflow-management-service';
import { workflowNotificationRouteService as service88 } from './workflow-notification-route-service';
import { workflowRequestService as service89 } from './workflow-request-service';
import { workflowRuntimeService as service90 } from './workflow-runtime-service';
import { workflowStaffService as service91 } from './workflow-staff-service';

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
  "ReportDataSourceService": service52,
  "ReportDefinitionManagementService": service53,
  "ReportMenuService": service54,
  "ReportPreviewService": service55,
  "ReportRuntimeService": service56,
  "ReportSharedDatasetService": service57,
  "RobotNotifyGroupService": service58,
  "RoleService": service59,
  "ScheduledLogService": service60,
  "ScheduledTaskService": service61,
  "ServicePluginService": service62,
  "ServicePluginSettingService": service63,
  "SettingHistoryDataService": service64,
  "SettingService": service65,
  "SettlementOrderService": service66,
  "SimpleApiService": service67,
  "SimpleFormService": service68,
  "SimplePageService": service69,
  "SocialUserService": service70,
  "SupplierPartnerService": service71,
  "SupportMailboxSettingService": service72,
  "TenantCustomMenuService": service73,
  "TenantService": service74,
  "TenantSiteService": service75,
  "TicketQueueService": service76,
  "TicketService": service77,
  "TrafficControlRuleService": service78,
  "UiSettingService": service79,
  "UrlExAclService": service80,
  "UserMessageService": service81,
  "UserPersonalSettingService": service82,
  "UserService": service83,
  "WorkflowDefinitionService": service84,
  "WorkflowDefinitionVersionService": service85,
  "WorkflowExpenseService": service86,
  "WorkflowManagementService": service87,
  "WorkflowNotificationRouteService": service88,
  "WorkflowRequestService": service89,
  "OakWorkflowRuntimeService": service90,
  "WorkflowStaffService": service91,
};
