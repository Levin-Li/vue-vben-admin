export { registerAdminAgentModelTransport } from './framework-commons/app/ai-agent/transport';
export { registerAssistantLoader } from './framework-commons/app/ai-agent/loader';
import { defineAdminAsyncComponent as defineAsyncComponent } from './framework-commons/shared/async-component';

export * from './framework-commons/api';
export * from './framework-commons/api-authorize';
export {
  type AgentAvailableProvider,
  type AgentModelChoice,
  type AgentModelTransport,
} from './framework-commons/app/ai-agent/chat';
export {
  agentExactKeys,
  agentId,
  agentLimit,
  AgentPlanError,
  type AgentSkill,
  listAdminAgentSkills,
  registerAdminAgentSkills,
} from './framework-commons/app/ai-agent/skills';
export { rbacService } from './framework-commons/app/api/rbac-service';
export * from './framework-commons/app/global-domain-context-state';
export {
  currentGlobalOrgId,
  currentGlobalTenantId,
} from './framework-commons/app/global-org-context-state';
export * from './framework-commons/app/options';
export * from './framework-commons/app/session-resources';
export * from './framework-commons/app/views/_core/authentication/behavior-captcha';
export * from './framework-commons/data-attr-policy';
export * from './framework-commons/event-bus';
export * from './framework-commons/locale-utils';
export * from './framework-commons/menu-fixed-query';
export * from './framework-commons/module-contract';
export * from './framework-commons/page-map';
export { usePermission, type OperationPermission } from './framework-commons/permission';
export { useRbacAccess } from './framework-commons/rbac-access';
export * from './framework-commons/page-operation-metadata';
export * from './framework-commons/page-registry';
export { default as RbacPermissionMatchUtils } from './framework-commons/rbac-permission-match';
export * from './framework-commons/request-service';
export * from './framework-commons/runtime';
export * from './framework-commons/shared/administrative-area-data';
export * from './framework-commons/shared/crud-form-elements';
export * from './framework-commons/shared/list-beautify';
export { default as ListBeautifyCell } from './framework-commons/shared/list-beautify-cell.vue';
export * from './framework-commons/shared/crud-list-operations';
export * from './framework-commons/shared/draggable-floating-panel-service';
export * from './framework-commons/shared/mp4-json-metadata';
export * from './framework-commons/shared/pattern-list-utils';
export * from './framework-commons/shared/pinyin-fuzzy-search';
export * from './framework-commons/shared/user-dropdown-menu-service';
export * from './framework-commons/shared/user-message-summary';

export * from './framework-commons/shared/user-message-target';

export const DraggableFloatingPanel = defineAsyncComponent(
  () => import('./framework-commons/shared/draggable-floating-panel.vue'),
);
export const BehaviorCaptcha = defineAsyncComponent(
  () =>
    import('./framework-commons/app/views/_core/authentication/behavior-captcha.vue'),
);
export const AdministrativeAreaCascader = defineAsyncComponent(
  () => import('./framework-commons/shared/administrative-area-cascader.vue'),
);
export const DraggableFloatingPanelHost = defineAsyncComponent(
  () => import('./framework-commons/shared/draggable-floating-panel-host.vue'),
);
export const PatternListEditor = defineAsyncComponent(
  () => import('./framework-commons/shared/pattern-list-editor.vue'),
);
export const UserOrgSelector = defineAsyncComponent(
  () => import('./framework-commons/shared/user-org-selector.vue'),
);

export * from './framework-commons/shared/user-org-selector-types';

export {
  addLayoutHeaderExtensionAreaItem,
  clearLayoutHeaderExtensionArea,
  getLayoutHeaderExtensionAreaItems,
  type LayoutHeaderExtensionAreaItem,
  type LayoutHeaderExtensionAreaName,
  removeLayoutHeaderExtensionAreaItem,
  useLayoutHeaderExtensionArea,
} from '@vben/layouts/basic/header-extension-area';

export { agentProviderPreset } from './framework-commons/app/ai-agent/provider-presets';

export { runVirtualCursor } from './framework-commons/app/ai-agent/virtual-cursor';
