import type {
  AdminFrontendModule,
  AdminI18nLabelSyncService,
  AdminMenuSyncService,
  AdminPageMap,
  AdminUserMessageService,
  AdminUserSecurityService,
} from '../index';

export interface AdminApplicationOptions {
  buildVersion?: number;
  i18nLabelSyncService?: AdminI18nLabelSyncService;
  menuSyncService?: AdminMenuSyncService;
  modules?: AdminFrontendModule[];
  pageOverrides?: AdminPageMap;
  userMessageService?: AdminUserMessageService;
  userSecurityService?: AdminUserSecurityService;
}

let applicationOptions: AdminApplicationOptions = {
  modules: [],
  pageOverrides: {},
};

export function configureAdminApplication(options: AdminApplicationOptions) {
  applicationOptions = {
    buildVersion: options.buildVersion,
    i18nLabelSyncService: options.i18nLabelSyncService,
    menuSyncService: options.menuSyncService,
    modules: options.modules || [],
    userMessageService: options.userMessageService,
    pageOverrides: options.pageOverrides || {},
    userSecurityService: options.userSecurityService,
  };
}

export function getApplicationBuildVersion() {
  const version = applicationOptions.buildVersion;
  return version && Number.isSafeInteger(version) && version > 0 ? version : undefined;
}

export function getEnabledFrontendModules() {
  return applicationOptions.modules || [];
}

export function getAdminPageOverrides() {
  return applicationOptions.pageOverrides || {};
}

export function getAdminApplicationServices() {
  return {
    menuSyncService: applicationOptions.menuSyncService,
    i18nLabelSyncService: applicationOptions.i18nLabelSyncService,
    userMessageService: applicationOptions.userMessageService,
    userSecurityService: applicationOptions.userSecurityService,
  };
}
