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
import { dataMaskingCatalogService as service15 } from './data-masking-catalog-service';
import { dataMaskingSettingService as service16 } from './data-masking-setting-service';
import { dataModelService as service17 } from './data-model-service';
import { demoService as service18 } from './demo-service';
import { dictService as service19 } from './dict-service';
import { domainService as service20 } from './domain-service';
import { domainSslCertService as service21 } from './domain-ssl-cert-service';
import { electronicContractService as service22 } from './electronic-contract-service';
import { electronicContractTemplateService as service23 } from './electronic-contract-template-service';
import { electronicInvoiceProviderConnectionService as service24 } from './electronic-invoice-provider-connection-service';
import { electronicInvoiceService as service25 } from './electronic-invoice-service';
import { emailRelayRouteService as service26 } from './email-relay-route-service';
import { fileResService as service27 } from './file-res-service';
import { fundAccountLogService as service28 } from './fund-account-log-service';
import { fundAccountService as service29 } from './fund-account-service';
import { fundExchangeRuleService as service30 } from './fund-exchange-rule-service';
import { i18nResService as service31 } from './i18n-res-service';
import { importExportTemplateService as service32 } from './import-export-template-service';
import { inboxService as service33 } from './inbox-service';
import { invitationLinkService as service34 } from './invitation-link-service';
import { jobPostService as service35 } from './job-post-service';
import { legalSubjectService as service36 } from './legal-subject-service';
import { memberUserService as service37 } from './member-user-service';
import { menuService as service38 } from './menu-service';
import { nationService as service39 } from './nation-service';
import { noticeProcessLogService as service40 } from './notice-process-log-service';
import { noticeService as service41 } from './notice-service';
import { notificationAuditService as service42 } from './notification-audit-service';
import { onlineCodeGenService as service43 } from './online-code-gen-service';
import { openAreaService as service44 } from './open-area-service';
import { orgService as service45 } from './org-service';
import { partnerService as service46 } from './partner-service';
import { payChannelService as service47 } from './pay-channel-service';
import { payOrderService as service48 } from './pay-order-service';
import { paymentSimulationWorkbenchService as service49 } from './payment-simulation-workbench-service';
import { platformDomainService as service50 } from './platform-domain-service';
import { rbacPermissionItemService as service51 } from './rbac-permission-item-service';
import { reportCopyService as service52 } from './report-copy-service';
import { reportDataSourceService as service53 } from './report-data-source-service';
import { reportDefinitionManagementService as service54 } from './report-definition-management-service';
import { reportMenuService as service55 } from './report-menu-service';
import { reportPreviewService as service56 } from './report-preview-service';
import { reportRuntimeService as service57 } from './report-runtime-service';
import { reportSharedDatasetService as service58 } from './report-shared-dataset-service';
import { robotNotifyGroupService as service59 } from './robot-notify-group-service';
import { roleService as service60 } from './role-service';
import { scheduledLogService as service61 } from './scheduled-log-service';
import { scheduledTaskService as service62 } from './scheduled-task-service';
import { servicePluginService as service63 } from './service-plugin-service';
import { servicePluginSettingService as service64 } from './service-plugin-setting-service';
import { settingHistoryDataService as service65 } from './setting-history-data-service';
import { settingService as service66 } from './setting-service';
import { settlementOrderService as service67 } from './settlement-order-service';
import { simpleApiService as service68 } from './simple-api-service';
import { simpleFormService as service69 } from './simple-form-service';
import { simplePageService as service70 } from './simple-page-service';
import { socialUserService as service71 } from './social-user-service';
import { supplierPartnerService as service72 } from './supplier-partner-service';
import { supportMailboxSettingService as service73 } from './support-mailbox-setting-service';
import { tenantCustomMenuService as service74 } from './tenant-custom-menu-service';
import { tenantService as service75 } from './tenant-service';
import { tenantSiteService as service76 } from './tenant-site-service';
import { ticketQueueService as service77 } from './ticket-queue-service';
import { ticketService as service78 } from './ticket-service';
import { trafficControlRuleService as service79 } from './traffic-control-rule-service';
import { uiSettingService as service80 } from './ui-setting-service';
import { urlExAclService as service81 } from './url-ex-acl-service';
import { userMessageService as service82 } from './user-message-service';
import { userPersonalSettingService as service83 } from './user-personal-setting-service';
import { userService as service84 } from './user-service';
import { workflowDefinitionService as service85 } from './workflow-definition-service';
import { workflowDefinitionVersionService as service86 } from './workflow-definition-version-service';
import { workflowExpenseService as service87 } from './workflow-expense-service';
import { workflowManagementService as service88 } from './workflow-management-service';
import { workflowNotificationRouteService as service89 } from './workflow-notification-route-service';
import { workflowRequestService as service90 } from './workflow-request-service';
import { workflowRuntimeService as service91 } from './workflow-runtime-service';
import { workflowStaffService as service92 } from './workflow-staff-service';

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
  "DataMaskingCatalogService": service15,
  "DataMaskingSettingService": service16,
  "DataModelService": service17,
  "DemoService": service18,
  "DictService": service19,
  "DomainService": service20,
  "DomainSslCertService": service21,
  "ElectronicContractService": service22,
  "ElectronicContractTemplateService": service23,
  "ElectronicInvoiceProviderConnectionService": service24,
  "ElectronicInvoiceService": service25,
  "EmailRelayRouteService": service26,
  "FileResService": service27,
  "FundAccountLogService": service28,
  "FundAccountService": service29,
  "FundExchangeRuleService": service30,
  "I18nResService": service31,
  "ImportExportTemplateService": service32,
  "InboxService": service33,
  "InvitationLinkService": service34,
  "JobPostService": service35,
  "LegalSubjectService": service36,
  "MemberUserService": service37,
  "MenuService": service38,
  "NationService": service39,
  "NoticeProcessLogService": service40,
  "NoticeService": service41,
  "NotificationAuditService": service42,
  "OnlineCodeGenService": service43,
  "OpenAreaService": service44,
  "OrgService": service45,
  "PartnerService": service46,
  "PayChannelService": service47,
  "PayOrderService": service48,
  "PaymentSimulationWorkbenchService": service49,
  "PlatformDomainService": service50,
  "RbacPermissionItemService": service51,
  "ReportCopyService": service52,
  "ReportDataSourceService": service53,
  "ReportDefinitionManagementService": service54,
  "ReportMenuService": service55,
  "ReportPreviewService": service56,
  "ReportRuntimeService": service57,
  "ReportSharedDatasetService": service58,
  "RobotNotifyGroupService": service59,
  "RoleService": service60,
  "ScheduledLogService": service61,
  "ScheduledTaskService": service62,
  "ServicePluginService": service63,
  "ServicePluginSettingService": service64,
  "SettingHistoryDataService": service65,
  "SettingService": service66,
  "SettlementOrderService": service67,
  "SimpleApiService": service68,
  "SimpleFormService": service69,
  "SimplePageService": service70,
  "SocialUserService": service71,
  "SupplierPartnerService": service72,
  "SupportMailboxSettingService": service73,
  "TenantCustomMenuService": service74,
  "TenantService": service75,
  "TenantSiteService": service76,
  "TicketQueueService": service77,
  "TicketService": service78,
  "TrafficControlRuleService": service79,
  "UiSettingService": service80,
  "UrlExAclService": service81,
  "UserMessageService": service82,
  "UserPersonalSettingService": service83,
  "UserService": service84,
  "WorkflowDefinitionService": service85,
  "WorkflowDefinitionVersionService": service86,
  "WorkflowExpenseService": service87,
  "WorkflowManagementService": service88,
  "WorkflowNotificationRouteService": service89,
  "WorkflowRequestService": service90,
  "OakWorkflowRuntimeService": service91,
  "WorkflowStaffService": service92,
};
