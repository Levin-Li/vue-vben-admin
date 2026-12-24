<script lang="ts" setup>
import MenuPageHeading from "../../shared/menu-page-heading.vue";
import { menuCopyChanges } from "../../shared/menu-copy";
import { defineAdminAsyncComponent as defineAsyncComponent } from '../../shared/async-component';
import { localBusinessPages } from '../ai-agent/business-discovery';
import { getEnabledFrontendModules } from '../options';
import { useRbacAccess } from '../../rbac-access';
import { designModalWidth } from '../../shared/design-scale';
import { toDesignRem } from '@vben-core/foundation/shared/utils';
import type { NotificationItem } from '@vben/layouts';

import type { FrameworkEventListenerInfo } from '../../event-bus';
import type { AdminUserMessage } from '../../runtime';
import type { AdminUiPreferencesScope } from '../admin-ui-preferences-setting';

import {
  computed,
  h,
  onBeforeUnmount,
  onMounted,
  provide,
  reactive,
  ref,
  useSlots,
  watch,
  nextTick,
} from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationLoginExpiredModal } from '@vben/common-ui';
import {
  BasicLayout,
  LockScreen,
  Notification,
  registerPreferencesUploadAction,
  UserDropdown,
} from '@vben/layouts';
import { useWatermark } from '@vben/runtime/hooks';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';

import {
  preferences,
  resolveBackgroundColor,
  usePreferences,
} from '@vben-core/foundation/preferences';

import {
  getAdminMenuSyncService,
  getAdminRequestClient,
} from '@levin/admin-framework';
import { $t } from '@levin/admin-framework/framework-commons/app/locales';
import { resolveAdminPage } from '@levin/admin-framework/framework-commons/app/pages';
import { useAuthStore } from '@levin/admin-framework/framework-commons/app/store';
import { useAuthBrand } from '@levin/admin-framework/framework-commons/app/views/_core/authentication/auth-brand';
import {
  Button,
  Empty,
  Input,
  message,
  Modal,
  Popconfirm,
  Select,
  Tag,
} from 'ant-design-vue';

import { isDataAttrPolicyReady } from '../../data-attr-policy';
import {
  getFrameworkEventListeners,
  onFrameworkEvent,
  removeFrameworkEventListener,
  setFrameworkEventListenerEnabled,
} from '../../event-bus';
import {
  getAdminI18nLabelSyncService,
  getAdminUserMessageService,
} from '../../runtime';
import { getAdministrativeAreaOptions } from '../../shared/administrative-area-data';
import { filterCrudLocalSelectOption } from '../../shared/crud-local-search';
import { matchesPinyinFuzzySearch } from '../../shared/pinyin-fuzzy-search';
import { isPlatformUser } from '../../shared/user-identity';
import { getUserDropdownMenuItems } from '../../shared/user-dropdown-menu-service';
import { formatPersonalMessageSummary } from '../../shared/user-message-summary';
import { resolvePersonalMessageSourceRoute } from '../../shared/user-message-target';
import {
  ADMIN_UI_PREFERENCES_SETTING_CODE,
  loadAdminUiPreferencesScopeOptions,
  loadAdminUiPreferencesSetting,
  loadAdminUiPreferencesUploadTargets,
  resolveAdminUiPreferencesUploadScope,
  saveAdminUiPreferencesSetting,
} from '../admin-ui-preferences-setting';
import AgentFloatingWindow from '../ai-agent/agent-floating-window.vue';
import { loadAssistantModules, preloadAssistantModules } from '../ai-agent/loader';
import { useAssistantPreload } from '../ai-agent/preload';
import { useAssistantSidebar } from '../ai-agent/sidebar';
import { notifyApiErrorOnce } from '../api/api-error-message';
import { getFrontendBuildInfo } from '../frontend-build-versions';
import { currentGlobalDomainIds, globalDomainContextRevision } from '../global-domain-context-state';
import {
  currentGlobalOrgIds, currentGlobalOwnerIds, globalOrgContextRevision,
  currentGlobalOrgId,
  currentGlobalTenantId,
} from '../global-org-context-state';
import InterfaceScaleControl from '../interface-scale-control.vue';
import {
  clearPendingBindCallback,
  hasPendingBindCallback,
} from '../views/_core/profile/oauth-bind-callback';
import {
  getNavigationGradientClasses,
  getNavigationVisualThemeClass,
} from './navigation-visual-theme';
import SyncI18nLabelsModal from './sync-i18n-labels-modal.vue';
import { getApplicationBuildVersion } from '../options';
import { outdatedMenuVersion } from './sync-menu-routes-state';
import SyncMenuRoutesModal from './sync-menu-routes-modal.vue';
import { useSelectViewport } from '../../shared/select-viewport';

const selectViewport = useSelectViewport();

const notifications = ref<NotificationItem[]>([]);
const userMessageUnreadCount = ref(0);
const NOTIFICATION_PREVIEW_LIMIT = 7;
const NOTIFICATION_SYNC_INTERVAL = 3 * 60 * 1000;
const messagePriorityLabelMap: Record<string, string> = {
  Important: '重要',
  Normal: '普通',
  Urgent: '紧急',
  VeryUrgent: '非常紧急',
  VeryVeryUrgent: '非常非常紧急',
};

const pageActions=ref<HTMLElement>();
provide('levin:page-actions',pageActions);
const userStore = useUserStore();
menuCopyChanges.clear();
watch(()=>userStore.userInfo?.id,()=>menuCopyChanges.clear());
provide('vben:globalSearchMatcher', matchesPinyinFuzzySearch);
provide('vben:showGlobalSearch', computed(() => isPlatformUser(userStore.userInfo)));
const authStore = useAuthStore();
const slots = useSlots();
const headerTopSlots = computed(() => {
  return ['header-top-center'].filter((name) => Boolean(slots[name]));
});
const accessStore = useAccessStore();
const router = useRouter();
const { assistantDocked, dockAssistant } = useAssistantSidebar();
const { hasAllPermissions: canUseAssistantOperation } = useRbacAccess();
const layoutMenu = ref<{selectSidebar:(path:string)=>void}>();
async function refreshAuthorizedMenus() {
  const check=authStore.captureSessionGuard();
  await check();
  const [{prepareAccessRefresh},{resetRoutes}]=await Promise.all([import('../router/refresh-access'),import('../router')]);
  const prepared=await prepareAccessRefresh(userStore.userInfo?.roles ?? []);
  await check();
  const target=prepared.install(router,resetRoutes);
  accessStore.setAccessMenus(prepared.accessibleMenus);
  accessStore.setAccessRoutes(prepared.accessibleRoutes);
  if(target!==router.currentRoute.value.fullPath)await router.replace(target);
  await nextTick();
}
function selectSidebar(path:string) {
  const target=router.resolve(path);
  if(!layoutMenu.value || !target.matched.length || target.meta.link || target.meta.openInNewWindow || target.redirectedFrom)
    throw Error('侧栏目标不可用');
  layoutMenu.value.selectSidebar(path);
}
function assistantScope() {
  return JSON.stringify([
    userStore.userInfo?.id, currentIdentity(), globalOrgContextRevision.value,
    globalDomainContextRevision.value, accessStore.accessCodes,
  ]);
}
function currentIdentity(){
  return {user:String(userStore.userInfo?.realName||userStore.userInfo?.name||userStore.userInfo?.username||'当前用户'),
    tenant:currentGlobalTenantId.value||userStore.userInfo?.tenantId||undefined,
    organizations:currentGlobalOrgIds.value,owners:currentGlobalOwnerIds.value,domains:[...currentGlobalDomainIds.value],organization:currentGlobalOrgId.value||undefined,locale:navigator.language,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone};
}
function assistantDirectory() {
  return localBusinessPages({
    menus: accessStore.accessMenus,
    path: router.currentRoute.value.path,
    resolve: resolveAssistantRoute,
    resolveView: resolveAssistantView,
    open: async () => undefined,
  }, getEnabledFrontendModules(), canUseAssistantOperation);
}
// 用户资料用 / 代表未指定个人首页，不能把它当作页面地址或恢复最近访问页。
function assistantHome() {
  const home = [userStore.userInfo?.homePath,preferences.app.defaultHomePath, '/index']
    .find(path => path && path !== '/' && /^\/(?!\/)[^?#\\]+$/.test(path));
  if (!home) return;
  const route=router.resolve(home);
  const record=route.matched.at(-1);
  if (!record || record.name==='FallbackNotFound' || record.redirect) return;
  return record.aliasOf?.path ?? route.path;
}
function resolveAssistantView(path: string) {
  const route = router.resolve(path);
  const record = route.matched.at(-1);
  if (!record || !route.meta.title || record.redirect || record.path.includes(':')) return;
  return {path:record.aliasOf?.path || route.path,title:String(route.meta.title)};
}
function resolveAssistantRoute(path: string) {
  const route = router.resolve(path);
  if (!route.meta.crudResource || !route.matched.length) return;
  const record = route.matched.at(-1)!;
  return { path: record.aliasOf?.path || route.path, title: String(route.meta.title || ''), resource:String(route.meta.crudResource),hidden:route.meta.hideInMenu===true };
}
const loadAssistantPanel = () => import('../ai-agent/agent-panel.vue');
const { activated, openAssistant } = useAssistantPreload(
  () => accessStore.accessToken && !accessStore.isLockScreen && !accessStore.loginExpired
    ? userStore.userInfo?.id?.toString()
    : undefined,
  () => router.currentRoute.value.path ===
    router.resolve(userStore.userInfo?.homePath || preferences.app.defaultHomePath).path,
  () => Promise.all([
    loadAssistantPanel(),
    import('../ai-agent/sdk-runner'),
    preloadAssistantModules(),
  ]),
);
const AgentPanel = defineAsyncComponent(async () => {
  const [panel] = await Promise.all([loadAssistantPanel(), loadAssistantModules()]);
  return panel;
});
const agentPanel = ref<InstanceType<typeof AgentPanel> | null>(null);
const { appName, copyright, loadAuthBrand, logo } = useAuthBrand();
const LoginForm = defineAsyncComponent(
  resolveAdminPage('/_core/authentication/login.vue'),
);
const ProfileCenter = defineAsyncComponent(
  resolveAdminPage('/_core/profile/index.vue'),
);
const profileModalOpen = ref(false);
const profileInitialTab = ref<'basic' | 'social-account'>('basic');
const syncMenuRoutesModalOpen = ref(false);
const syncI18nLabelsModalOpen = ref(false);
const adminUiPreferencesUploadLoading = ref(false);
const adminUiPreferencesLoadLoading = ref(false);
const adminUiPreferencesUploadModalOpen = ref(false);
// 仅展示本次加载命中的记录，不将展示信息作为保存目标。
const loadedAdminUiSetting = ref<null | {
  id?: string;
  lastUpdateTime?: string;
  name?: string;
}>(null);
const syncNationalAdministrativeAreasModalOpen = ref(false);
const syncNationalAdministrativeAreasLoading = ref(false);
const eventListenerManagerOpen = ref(false);
const frontendVersionModalOpen = ref(false);
const eventListeners = ref<FrameworkEventListenerInfo[]>([]);
const adminUiPreferencesScope = reactive<AdminUiPreferencesScope>({});
const uploadTargetRecords = ref<
  Array<{ id?: string; lastUpdateTime?: string; name?: string }>
>([]);
const uploadTargetStatus = ref('');
// 范围变更时清除旧目标，并忽略已经过期的查询响应。
watch(
  [adminUiPreferencesUploadModalOpen, () => ({ ...adminUiPreferencesScope })],
  async ([open], _previous, onCleanup) => {
    let expired = false;
    onCleanup(() => {
      expired = true;
    });
    uploadTargetRecords.value = [];
    uploadTargetStatus.value = open ? '正在查询上传目标…' : '';
    if (!open) return;
    try {
      const records = await loadAdminUiPreferencesUploadTargets({
        ...adminUiPreferencesScope,
      });
      if (expired) return;
      uploadTargetRecords.value = records;
      uploadTargetStatus.value =
        records.length === 0
          ? '无精确匹配记录，上传将新建设置'
          : records.length > 1
            ? `匹配 ${records.length} 条，上传时选择更新目标或新建`
            : '';
    } catch {
      if (!expired) uploadTargetStatus.value = '目标查询失败，上传时将重新查询';
    }
  },
);
const adminUiPreferencesScopeOptions = reactive({
  orgCategories: [] as Array<{ label: string; value: string }>,
  orgTypes: [] as Array<{ label: string; value: string }>,
  sites: [] as Array<{ label: string; value: string }>,
  tenants: [] as Array<{ label: string; value: string }>,
  userCategories: [] as Array<{ label: string; value: string }>,
  userTypes: [] as Array<{ label: string; value: string }>,
});
const eventListenerManagerModalMaxWidth = 'min(80vw, 60rem)';
const eventListenerManagerModalStyle = {
  maxWidth: eventListenerManagerModalMaxWidth,
};
const { destroyWatermark, updateWatermark } = useWatermark();
const showDot = computed(() => userMessageUnreadCount.value > 0);
const scaleTarget = ref<HTMLElement | null>(null);
const extensionUserDropdownMenus = getUserDropdownMenuItems();

const canUploadPageRoutes = computed(() => {
  const userInfo = (userStore.userInfo || {}) as Record<string, any>;
  return userInfo.superAdmin === true && Boolean(getAdminMenuSyncService());
});
const outdatedVersion = ref<number>();
watch(
  () => [authStore.menuCheckPending, canUploadPageRoutes.value] as const,
  async ([pending, allowed]) => {
    if (!allowed) {
      outdatedVersion.value = undefined;
      syncMenuRoutesModalOpen.value = false;
      return;
    }
    if (!pending) return;
    authStore.menuCheckPending = false;
    const token = accessStore.accessToken;
    const service = getAdminMenuSyncService();
    try {
      const version = await outdatedMenuVersion(allowed, getApplicationBuildVersion(), service);
      if (version !== undefined && token && token === accessStore.accessToken && canUploadPageRoutes.value) {
        outdatedVersion.value = version;
        syncMenuRoutesModalOpen.value = true;
      }
    } catch {
      if (token && token === accessStore.accessToken) message.warning('菜单版本检查失败，可手动上传页面路由');
    }
  },
  { immediate: true },
);
watch(syncMenuRoutesModalOpen, (open) => {
  if (!open) outdatedVersion.value = undefined;
});
let unregisterPreferencesUploadAction: (() => void) | undefined;
let notificationSyncTimer: ReturnType<typeof setInterval> | undefined;

const canViewFrontendVersions = computed(() => {
  const userInfo = (userStore.userInfo || {}) as Record<string, any>;
  return userInfo.superAdmin === true;
});

const frontendBuildInfo = computed(() => getFrontendBuildInfo());

const canUploadI18nLabels = computed(() => {
  const userInfo = (userStore.userInfo || {}) as Record<string, any>;
  return (
    userInfo.superAdmin === true &&
    Boolean(getAdminI18nLabelSyncService()?.uploadModuleLabels)
  );
});

const fixedProfileUserDropdownMenu = computed(() => ({
  handler: () => {
    profileInitialTab.value = hasPendingBindCallback()
      ? 'social-account'
      : 'basic';
    profileModalOpen.value = true;
  },
  icon: 'lucide:user',
  id: 'profile',
  text: $t('page.auth.profile'),
}));

const builtInUserDropdownExtensionMenus = computed(() =>
  [
    {
      handler: () => {
        return router.push('/clob/V1/MySetting');
      },
      icon: 'lucide:user-cog',
      id: 'my-setting',
      order: 100,
      text: '我的设置',
    },
    ...(canUploadPageRoutes.value
      ? [
          {
            handler: () => {
              syncMenuRoutesModalOpen.value = true;
            },
            icon: 'lucide:cloud-upload',
            id: 'sync-menu-routes',
            order: 200,
            text: '上传页面路由',
          },
          {
            handler: () => {
              syncNationalAdministrativeAreasModalOpen.value = true;
            },
            icon: 'lucide:map-pin',
            id: 'sync-national-administrative-areas',
            order: 350,
            text: '上传默认国家行政编码',
          },
          {
            handler: () => {
              openEventListenerManager();
            },
            icon: 'lucide:list-tree',
            id: 'event-listener-manager',
            order: 400,
            text: '监听器管理',
          },
        ]
      : []),
    ...(canUploadI18nLabels.value
      ? [
          {
            handler: () => {
              syncI18nLabelsModalOpen.value = true;
            },
            icon: 'lucide:languages',
            id: 'sync-i18n-labels',
            order: 250,
            text: '上传国际化资源',
          },
        ]
      : []),
    ...(canViewFrontendVersions.value
      ? [
          {
            handler: () => {
              frontendVersionModalOpen.value = true;
            },
            icon: 'lucide:component',
            id: 'frontend-build-versions',
            order: 450,
            text: '前端组件版本',
          },
        ]
      : []),
  ].toSorted((left, right) => left.order - right.order),
);

const systemMenus = computed(() => builtInUserDropdownExtensionMenus.value);

const menus = computed(() => {
  return extensionUserDropdownMenus.value
    .filter((item) => !item.superAdminOnly || userStore.userInfo?.superAdmin === true)
    .map((item) => ({
      ...item,
      order: item.order ?? 1000,
    }))
    .toSorted((left, right) => left.order - right.order);
});

const avatar = computed(() => {
  return userStore.userInfo?.avatar || preferences.app.defaultAvatar;
});

const userDropdownDescription = computed(() => {
  const userInfo = (userStore.userInfo || {}) as Record<string, any>;
  return (
    userInfo.telephone ||
    userInfo.mobile ||
    userInfo.phone ||
    userInfo.email ||
    userInfo.loginName ||
    userInfo.username ||
    ''
  );
});
const { isDark } = usePreferences();

const navigationThemeClass = computed(() => [
  getNavigationVisualThemeClass(preferences.navigation.visualStyle),
  ...(preferences.theme.systemPreset !== 'classic'
    ? ['admin-system-theme-card']
    : ['admin-system-theme-classic']),
  ...(isDark.value ? [] : getNavigationGradientClasses(preferences.navigation)),
  ...(!isDark.value && preferences.navigation.gradientEnabled &&
  preferences.navigation.gradientSidebarEnabled &&
  preferences.theme.sidebarMenuBackgroundColorCustom
    ? ['admin-navigation-theme-gradient-custom-menu']
    : []),
]);
const navigationGradientStyle = computed(() => {
  const navigation = preferences.navigation;
  const endColor = navigation.gradientEndColor || '#fff4f5';

  return {
    // CRUD 分区与内容区复用同一组可配置圆角。
    '--admin-content-radius-top-left': toDesignRem(preferences.app.contentRadiusTopLeft),
    '--admin-content-radius-top-right': toDesignRem(preferences.app.contentRadiusTopRight),
    '--admin-content-radius-bottom-right': toDesignRem(preferences.app.contentRadiusBottomRight),
    '--admin-content-radius-bottom-left': toDesignRem(preferences.app.contentRadiusBottomLeft),
    ...(navigation.gradientStartColorEnabled
      ? {
          '--navigation-gradient-start-color':
            navigation.gradientStartColor || '#ffffff',
        }
      : {}),
    '--navigation-gradient-end-color': endColor,
    '--navigation-gradient-transition-position':
      navigation.gradientTransitionColorEnabled ? '52%' : '100%',
    '--navigation-gradient-tabbar-base': preferences.tabbar
      .backgroundColorCustom
      ? resolveBackgroundColor(
          preferences.tabbar.backgroundColor,
          preferences.tabbar.backgroundTransparency,
        )
      : 'hsl(var(--background))',
    '--navigation-gradient-content-base': preferences.theme
      .contentBackgroundColorCustom
      ? resolveBackgroundColor(
          preferences.theme.contentBackgroundColor,
          preferences.theme.contentBackgroundTransparency,
        )
      : 'hsl(var(--background))',
    '--navigation-gradient-transition-color':
      navigation.gradientTransitionColorEnabled
        ? navigation.gradientTransitionColor || endColor
        : endColor,
  };
});

async function handleLogout() {
  agentPanel.value?.clearConversation();
  await authStore.logout(false);
}

function clonePreferences() {
  return JSON.parse(JSON.stringify(preferences)) as Record<string, any>;
}

function openAdminUiPreferencesUpload() {
  loadedAdminUiSetting.value = null;
  // 每次打开都清除上次加载或编辑遗留的范围，避免未命中时误保存为旧范围。
  Object.keys(adminUiPreferencesScope).forEach((key) => {
    delete adminUiPreferencesScope[key as keyof AdminUiPreferencesScope];
  });
  void loadAdminUiPreferencesScopeOptions().then((options) =>
    Object.assign(adminUiPreferencesScopeOptions, options),
  );
  adminUiPreferencesUploadModalOpen.value = true;
}

function handleAdminUiPreferencesTenantChange() {
  // 域名候选依赖租户；切换租户后不能保留旧域名。
  adminUiPreferencesScope.domain = undefined;
  adminUiPreferencesScopeOptions.sites = [];
  void loadAdminUiPreferencesScopeOptions(
    adminUiPreferencesScope.tenantId,
  ).then((options) => Object.assign(adminUiPreferencesScopeOptions, options));
}

function selectAdminUiPreferencesCandidate(
  candidates: any[],
  candidateCount: number,
) {
  return new Promise<any | undefined>((resolve) => {
    let selectedId: string | undefined;
    Modal.confirm({
      width: '26rem',
      cancelText: '新建记录',
      content: h('div', { class: 'grid gap-3' }, [
        h(
          'div',
          `找到 ${candidateCount} 条完全匹配的配置，请选择一条更新；不选择将新建记录。`,
        ),
        h(
          'select',
          {
            class: 'border-border rounded border px-3 py-2',
            onChange: (event: Event) => {
              selectedId =
                (event.target as HTMLSelectElement).value || undefined;
            },
          },
          [
            h('option', { value: '' }, '不选择，改为新建记录'),
            ...candidates.map((item) =>
              h(
                'option',
                { value: item.id },
                `${item.code || '界面偏好设置'} · ${item.id || ''}`,
              ),
            ),
          ],
        ),
      ]),
      okText: '更新所选记录',
      onCancel: () => resolve(undefined),
      onOk: () => resolve(candidates.find((item) => item.id === selectedId)),
      title: '选择界面偏好设置',
    });
  });
}

watch(
  canUploadPageRoutes,
  (canUpload) => {
    unregisterPreferencesUploadAction?.();
    unregisterPreferencesUploadAction = canUpload
      ? registerPreferencesUploadAction(openAdminUiPreferencesUpload)
      : undefined;
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  // 组件卸载时释放全局扩展与通知轮询，避免离开布局后继续发起请求。
  unregisterPreferencesUploadAction?.();
  stopNotificationSync();
  stopMessageReadListener();
  notificationRequestVersion += 1;
});

async function handleSaveAdminUiPreferences() {
  if (adminUiPreferencesUploadLoading.value) {
    return;
  }

  adminUiPreferencesUploadLoading.value = true;

  try {
    await saveAdminUiPreferencesSetting(
      clonePreferences(),
      adminUiPreferencesScope,
      selectAdminUiPreferencesCandidate,
    );
    message.success('界面设置上传成功');
    adminUiPreferencesUploadModalOpen.value = false;
  } catch (error) {
    notifyApiErrorOnce(error);
  } finally {
    adminUiPreferencesUploadLoading.value = false;
  }
}

async function handleLoadAdminUiPreferences() {
  if (adminUiPreferencesLoadLoading.value) {
    return;
  }

  adminUiPreferencesLoadLoading.value = true;
  loadedAdminUiSetting.value = null;
  try {
    const resolution = await loadAdminUiPreferencesSetting();
    // 加载设置仅回填命中记录保存的范围，空字段不得取响应头的运行时上下文。
    Object.keys(adminUiPreferencesScope).forEach((key) => {
      delete adminUiPreferencesScope[key as keyof AdminUiPreferencesScope];
    });
    Object.assign(
      adminUiPreferencesScope,
      resolveAdminUiPreferencesUploadScope(resolution),
    );
    const options = await loadAdminUiPreferencesScopeOptions(
      resolution.setting?.tenantId,
    );
    Object.assign(adminUiPreferencesScopeOptions, options);
    if (resolution.setting) {
      loadedAdminUiSetting.value = resolution.setting;
      message.success('界面设置已加载');
    } else {
      message.warning('无适配设置');
    }
  } catch (error) {
    notifyApiErrorOnce(error);
  } finally {
    adminUiPreferencesLoadLoading.value = false;
  }
}

async function syncNationalAdministrativeAreas() {
  if (syncNationalAdministrativeAreasLoading.value) {
    return;
  }
  syncNationalAdministrativeAreasLoading.value = true;
  try {
    const result = await getAdminRequestClient().post<any>(
      '/Area/syncNationalAdministrativeAreas',
      { areas: getAdministrativeAreaOptions() },
    );
    message.success(
      `国家行政编码全量上传完成：新增 ${result?.createdCount || 0} 条，跳过 ${result?.skippedCount || 0} 条`,
    );
    syncNationalAdministrativeAreasModalOpen.value = false;
  } catch (error) {
    notifyApiErrorOnce(error);
  } finally {
    syncNationalAdministrativeAreasLoading.value = false;
  }
}

function resetAdminUiPreferencesUploadLoading() {
  adminUiPreferencesUploadLoading.value = false;
  adminUiPreferencesLoadLoading.value = false;
}

function refreshEventListeners() {
  eventListeners.value = getFrameworkEventListeners();
}

function openEventListenerManager() {
  refreshEventListeners();
  eventListenerManagerOpen.value = true;
}

function handleRemoveEventListener(id: string) {
  if (removeFrameworkEventListener(id)) {
    message.success('监听器已移除');
  } else {
    message.warning('监听器不存在或已被移除');
  }
  refreshEventListeners();
}

function handleSetEventListenerEnabled(id: string, enabled: boolean) {
  if (setFrameworkEventListenerEnabled(id, enabled)) {
    message.success(enabled ? '监听器已启用' : '监听器已禁用');
  } else {
    message.warning('监听器不存在或已被移除');
  }
  refreshEventListeners();
}

function formatNoticeDate(value?: string) {
  if (!value) {
    return '';
  }

  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) {
    return value;
  }

  const diffSeconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSeconds < 60) {
    return '刚刚';
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}分钟前`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}小时前`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return `${diffDays}天前`;
  }

  return value.slice(0, 10);
}

// 来源导航统一使用受控业务目标解析器，不保留旧公告管理页回退。
function toNotificationItem(
  record: AdminUserMessage,
): NotificationItem | undefined {
  const id = String(record.id || '').trim();
  if (!id) return undefined;
  const title = String(record.title || '消息').trim();
  const sourceRoute = resolvePersonalMessageSourceRoute(record);
  const link = sourceRoute?.path;

  return {
    id,
    avatar:
      'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2240%22 height=%2240%22 viewBox=%220 0 40 40%22%3E%3Crect width=%2240%22 height=%2240%22 rx=%2220%22 fill=%22%23e2e8f0%22/%3E%3Cpath d=%22M10 14h20v13H10zM10 14l10 8 10-8%22 fill=%22none%22 stroke=%22%23475569%22 stroke-width=%222%22/%3E%3C/svg%3E',
    date: formatNoticeDate(record.createTime),
    isRead: Boolean(record.readTime),
    level: messagePriorityLabelMap[String(record.priority || '')] || '',
    message: formatPersonalMessageSummary(record, '请查看消息详情'),
    title,
    ...(link ? { link } : {}),
    ...(sourceRoute ? { query: sourceRoute.query } : {}),
  };
}

// 任意个人消息入口成功标记已读后同步顶部计数。
const stopMessageReadListener = onFrameworkEvent(
  'personal-message',
  'read.changed',
  syncNotifications,
  '刷新个人消息未读数',
);
let notificationRequestVersion = 0;

async function loadNotifications() {
  const service = getAdminUserMessageService();
  const version = ++notificationRequestVersion;
  const token = accessStore.accessToken;
  const userId = userStore.userInfo?.id;
  if (!isDataAttrPolicyReady() || !token || !service) {
    notifications.value = [];
    userMessageUnreadCount.value = 0;
    return;
  }

  // 未读总数由专门接口返回，不从七条预览或分页总量推算。
  const [count, page] = await Promise.all([
    service.unreadCount(),
    service.list({
      unreadOnly: true,
      pageIndex: 1,
      pageSize: NOTIFICATION_PREVIEW_LIMIT,
    }),
  ]);
  if (
    version !== notificationRequestVersion ||
    token !== accessStore.accessToken ||
    userId !== userStore.userInfo?.id ||
    !isDataAttrPolicyReady()
  )
    return;

  userMessageUnreadCount.value = Number.isFinite(Number(count))
    ? Math.max(0, Number(count))
    : 0;
  notifications.value = (page.items || [])
    .slice(0, NOTIFICATION_PREVIEW_LIMIT)
    .map((item: AdminUserMessage) => toNotificationItem(item))
    .filter((item): item is NotificationItem => item !== undefined);
}

function syncNotifications() {
  // 统一处理异步同步失败，确保定时器回调不会产生未处理的 Promise 拒绝。
  void loadNotifications().catch((error) => {
    console.warn('加载通知失败', error);
  });
}

function stopNotificationSync() {
  // 同一基础布局只保留一个通知同步计时器。
  if (notificationSyncTimer) {
    clearInterval(notificationSyncTimer);
    notificationSyncTimer = undefined;
  }
}

function startNotificationSync() {
  // 仅在当前存在登录令牌时轮询，并在重新启动前清理旧计时器。
  stopNotificationSync();
  if (!isDataAttrPolicyReady() || !accessStore.accessToken) {
    return;
  }

  notificationSyncTimer = setInterval(
    syncNotifications,
    NOTIFICATION_SYNC_INTERVAL,
  );
}

async function markNotificationItemsRead(items: NotificationItem[]) {
  const ids = items
    .filter((item) => !item.isRead)
    .map((item) => String(item.id));
  if (ids.length === 0) return;

  const service = getAdminUserMessageService();
  if (!service) return;
  await service.markRead({ ids: ids.slice(0, NOTIFICATION_PREVIEW_LIMIT) });
  syncNotifications();
}

async function handleNoticeClear() {
  await markAllNotificationsRead();
}

async function markRead(id: number | string) {
  const item = notifications.value.find(
    (entry) => String(entry.id) === String(id),
  );
  if (item) await markNotificationItemsRead([item]);
}

async function remove(id: number | string) {
  await markRead(id);
}

async function handleMakeAll() {
  await markAllNotificationsRead();
}

async function markAllNotificationsRead() {
  const service = getAdminUserMessageService();
  const token = accessStore.accessToken;
  const userId = userStore.userInfo?.id;
  if (!service || !token) return;

  // 每次只读一页并在已读后重取第一页，直至没有未读消息。
  while (
    token === accessStore.accessToken &&
    userId === userStore.userInfo?.id
  ) {
    const page = await service.list({
      pageIndex: 1,
      pageSize: 100,
      unreadOnly: true,
    });
    const ids = (page.items || [])
      .map((item) => String(item.id))
      .filter(Boolean);
    if (ids.length === 0) break;
    await service.markRead({ ids });
  }
  syncNotifications();
}

function handleViewAllNotifications() {
  router.push('/clob/V1/MyMessages');
}

function handleClickLogo() {
  return router.push(
    userStore.userInfo?.homePath || preferences.app.defaultHomePath,
  );
}

onMounted(() => {
  // 保留原业务路由，在既有个人中心弹窗恢复主动绑定回调；独立个人页自行恢复。
  if (
    accessStore.accessToken &&
    hasPendingBindCallback() &&
    router.currentRoute.value.path !== '/profile'
  ) {
    profileInitialTab.value = 'social-account';
    profileModalOpen.value = true;
  }
  loadAuthBrand().catch((error) => {
    console.warn('加载租户站点品牌信息失败', error);
  });
  // 布局挂载后立即加载一次，并为已登录会话启动后续的三分钟同步。
  syncNotifications();
  startNotificationSync();
});

watch(
  logo,
  (siteLogo) => {
    if (siteLogo) {
      preferences.logo.source = siteLogo;
    }
  },
  { immediate: true },
);

watch(
  // 仅监听身份值变化，刷新同一用户资料不能重复查询消息。
  [
    () => isDataAttrPolicyReady(),
    () => accessStore.accessToken,
    () => userStore.userInfo?.id,
  ],
  () => {
    // 登录身份变化时立即同步，并按最新登录态更新定时器。
    syncNotifications();
    startNotificationSync();
  },
);

watch(
  () => ({
    enable: preferences.app.watermark,
    color: preferences.app.watermarkColorCustom
      ? preferences.app.watermarkColor || 'gray'
      : 'gray',
    content: preferences.app.watermarkContent,
    transparency: preferences.app.watermarkTransparency ?? 85,
  }),
  async ({ color, enable, content, transparency }) => {
    if (enable) {
      await updateWatermark({
        advancedStyle: {
          colorStops: [
            { color, offset: 0 },
            { color, offset: 1 },
          ],
          type: 'linear',
        },
        content:
          content ||
          `${userStore.userInfo?.username} - ${userStore.userInfo?.realName}`,
        globalAlpha: Math.min(1, Math.max(0, 1 - Number(transparency) / 100)),
      });
    } else {
      destroyWatermark();
    }
  },
  {
    immediate: true,
  },
);
</script>

<template>
  <BasicLayout
    ref="layoutMenu"
    :class="[navigationThemeClass, { 'assistant-docked': assistantDocked }]"
    :style="navigationGradientStyle"
    @click-logo="handleClickLogo"
  >
    <template #page-heading><MenuPageHeading><div ref="pageActions" class="ml-auto flex flex-wrap items-center justify-end gap-2" /></MenuPageHeading></template>
    <template #logo-text>
      {{ appName }}
    </template>
    <template v-if="copyright" #footer>
      <div class="text-muted-foreground text-center text-xs">
        {{ copyright }}
      </div>
    </template>
    <template #user-dropdown>
      <Modal
        v-model:open="profileModalOpen"
        :footer="null"
        :mask-closable="false"
        :title="$t('page.auth.profile')"
        :width="designModalWidth('60rem')"
        destroy-on-close
        @cancel="clearPendingBindCallback"
      >
        <ProfileCenter
          :initial-tab="profileInitialTab"
          class="max-h-[72vh] overflow-y-auto"
        />
      </Modal>
      <SyncMenuRoutesModal v-model:open="syncMenuRoutesModalOpen" :outdated-version="outdatedVersion" />
      <SyncI18nLabelsModal v-model:open="syncI18nLabelsModalOpen" />
      <Modal
        width="32.5rem"
        v-model:open="frontendVersionModalOpen"
        :footer="null"
        :mask-closable="false"
        title="前端组件版本"
      >
        <div class="text-muted-foreground mb-3 text-sm">
          当前页面引用的框架、基础业务包及框架直接公共依赖版本。
        </div>
        <div class="border-border max-h-[56vh] overflow-y-auto rounded border">
          <div
            v-for="item in frontendBuildInfo.versions"
            :key="`${item.id}:${item.version}`"
            class="border-border flex items-center justify-between gap-4 border-b px-4 py-3 last:border-b-0"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="truncate font-medium">{{ item.name }}</span>
                <Tag class="shrink-0">{{ item.category }}</Tag>
              </div>
              <div class="text-muted-foreground mt-1 text-xs">
                打包时间：{{
                  new Date(item.buildTime).toLocaleString('zh-CN', {
                    hour12: false,
                  })
                }}
              </div>
            </div>
            <Tag class="shrink-0">{{ item.version }}</Tag>
          </div>
        </div>
      </Modal>
      <Modal
        v-model:open="adminUiPreferencesUploadModalOpen"
        :confirm-loading="adminUiPreferencesUploadLoading"
        :mask-closable="false"
        :width="designModalWidth('42.25rem')"
        title="上传界面设置"
        @after-close="resetAdminUiPreferencesUploadLoading"
        @cancel="resetAdminUiPreferencesUploadLoading"
        @ok="handleSaveAdminUiPreferences"
      >
        <div class="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <!-- 已加载记录只读展示，便于管理员确认适配结果。 -->
          <section class="bg-muted min-w-0 rounded p-3 text-sm">
            <div class="mb-2 font-medium">匹配用户的设置</div>
            <dl
              v-if="loadedAdminUiSetting"
              class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 whitespace-nowrap"
              data-testid="loaded-admin-ui-setting"
            >
              <dt class="text-muted-foreground">设置 ID</dt>
              <dd class="truncate" :title="loadedAdminUiSetting.id">
                {{ loadedAdminUiSetting.id || '—' }}
              </dd>
              <dt class="text-muted-foreground">设置名称</dt>
              <dd class="truncate" :title="loadedAdminUiSetting.name">
                {{ loadedAdminUiSetting.name || '—' }}
              </dd>
              <dt class="text-muted-foreground">最后更新时间</dt>
              <dd class="truncate" :title="loadedAdminUiSetting.lastUpdateTime">
                {{ loadedAdminUiSetting.lastUpdateTime || '—' }}
              </dd>
            </dl>
            <div v-else class="text-muted-foreground">尚未加载适配设置</div>
          </section>
          <section
            class="bg-muted min-w-0 rounded p-3 text-sm"
            data-testid="admin-ui-upload-target"
          >
            <div class="mb-2 font-medium">上传更新的设置</div>
            <div v-if="uploadTargetStatus" class="text-muted-foreground">
              {{ uploadTargetStatus }}
            </div>
            <dl
              v-if="uploadTargetRecords.length === 1"
              class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 whitespace-nowrap"
            >
              <dt>设置 ID</dt>
              <dd class="truncate" :title="uploadTargetRecords[0]?.id">
                {{ uploadTargetRecords[0]?.id || '—' }}
              </dd>
              <dt>设置名称</dt>
              <dd class="truncate" :title="uploadTargetRecords[0]?.name">
                {{ uploadTargetRecords[0]?.name || '—' }}
              </dd>
              <dt>最后更新时间</dt>
              <dd
                class="truncate"
                :title="uploadTargetRecords[0]?.lastUpdateTime"
              >
                {{ uploadTargetRecords[0]?.lastUpdateTime || '—' }}
              </dd>
            </dl>
          </section>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <!-- 独立界面偏好记录的编码固定，适用范围为空时匹配任意上下文。 -->
          <Input
            :value="ADMIN_UI_PREFERENCES_SETTING_CODE"
            addon-before="设置项编码"
            disabled
          />
          <Select
            v-bind="selectViewport.select"
            v-model:value="adminUiPreferencesScope.tenantId"
            :options="adminUiPreferencesScopeOptions.tenants"
            :filter-option="filterCrudLocalSelectOption"
            allow-clear
            placeholder="适用租户（留空匹配任意）"
            show-search
            @change="handleAdminUiPreferencesTenantChange"
          />
          <Select
            v-bind="selectViewport.select"
            v-model:value="adminUiPreferencesScope.domain"
            :options="adminUiPreferencesScopeOptions.sites"
            :filter-option="filterCrudLocalSelectOption"
            :disabled="!adminUiPreferencesScope.tenantId"
            allow-clear
            placeholder="适用站点（留空匹配任意；请先选择租户）"
            show-search
          />
          <Select
            v-bind="selectViewport.select"
            v-model:value="adminUiPreferencesScope.userType"
            :options="adminUiPreferencesScopeOptions.userTypes"
            :filter-option="filterCrudLocalSelectOption"
            allow-clear
            placeholder="适用用户类型（留空匹配任意）"
            show-search
          />
          <Select
            v-bind="selectViewport.select"
            v-model:value="adminUiPreferencesScope.userCategory"
            :options="adminUiPreferencesScopeOptions.userCategories"
            :filter-option="filterCrudLocalSelectOption"
            allow-clear
            placeholder="适用用户类别（留空匹配任意）"
            show-search
          />
          <Select
            v-bind="selectViewport.select"
            v-model:value="adminUiPreferencesScope.orgCategory"
            :options="adminUiPreferencesScopeOptions.orgCategories"
            :filter-option="filterCrudLocalSelectOption"
            allow-clear
            placeholder="适用组织类别（留空匹配任意）"
            show-search
          />
          <Select
            v-bind="selectViewport.select"
            v-model:value="adminUiPreferencesScope.orgType"
            :options="adminUiPreferencesScopeOptions.orgTypes"
            :filter-option="filterCrudLocalSelectOption"
            allow-clear
            placeholder="适用组织类型（留空匹配任意）"
            show-search
          />
        </div>
        <template #footer>
          <Button
            :disabled="adminUiPreferencesUploadLoading"
            :loading="adminUiPreferencesLoadLoading"
            @click="handleLoadAdminUiPreferences"
          >
            加载设置
          </Button>
          <Button @click="adminUiPreferencesUploadModalOpen = false">
            取消
          </Button>
          <Button
            :loading="adminUiPreferencesUploadLoading"
            type="primary"
            @click="handleSaveAdminUiPreferences"
          >
            上传设置
          </Button>
        </template>
      </Modal>
      <Modal
        width="32.5rem"
        v-model:open="syncNationalAdministrativeAreasModalOpen"
        :confirm-loading="syncNationalAdministrativeAreasLoading"
        :mask-closable="false"
        title="上传默认国家行政编码"
        @ok="syncNationalAdministrativeAreas"
      >
        <p class="text-muted-foreground m-0 text-sm leading-6">
          将当前有效的全部国家行政编码一次性上传到后端区域镜像。已有编码会跳过，不会修改或删除现有区域数据。
        </p>
      </Modal>
      <Modal
        v-model:open="eventListenerManagerOpen"
        :footer="null"
        :mask-closable="false"
        :style="eventListenerManagerModalStyle"
        :width="eventListenerManagerModalMaxWidth"
        title="监听器管理"
      >
        <div class="mb-3 flex items-center justify-between gap-3">
          <div class="text-muted-foreground text-sm">
            当前全局事件总线监听器
          </div>
          <Button size="small" @click="refreshEventListeners">刷新</Button>
        </div>
        <Empty v-if="eventListeners.length === 0" description="暂无监听器" />
        <div
          v-else
          class="border-border max-h-[56vh] w-full max-w-full overflow-y-auto rounded border"
        >
          <div
            class="border-border bg-muted/40 text-muted-foreground grid grid-cols-[minmax(0,1.2fr)_7.5rem_minmax(0,1fr)_4.5rem_7.25rem] gap-3 border-b px-4 py-2 text-xs font-medium"
          >
            <div>描述</div>
            <div>事件类型</div>
            <div>主题匹配</div>
            <div>状态</div>
            <div class="text-right">操作</div>
          </div>
          <div
            v-for="listener in eventListeners"
            :key="listener.id"
            class="border-border grid grid-cols-[minmax(0,1.2fr)_7.5rem_minmax(0,1fr)_4.5rem_7.25rem] items-center gap-3 border-b px-4 py-3 last:border-b-0"
          >
            <div class="min-w-0 flex-1">
              <div class="text-muted-foreground truncate text-xs">
                {{ listener.remark || '未填写备注' }}
              </div>
              <div class="text-muted-foreground mt-1 truncate text-xs">
                {{ listener.id }}
              </div>
            </div>
            <div class="min-w-0">
              <Tag class="max-w-full truncate">{{ listener.type }}</Tag>
            </div>
            <div class="truncate font-medium">
              {{ listener.topicPattern }}
            </div>
            <div>
              <Tag :color="listener.enabled ? 'success' : 'default'">
                {{ listener.enabled ? '启用' : '禁用' }}
              </Tag>
            </div>
            <div class="flex justify-end gap-2">
              <Button
                size="small"
                @click="
                  handleSetEventListenerEnabled(listener.id, !listener.enabled)
                "
              >
                {{ listener.enabled ? '禁用' : '启用' }}
              </Button>
              <Popconfirm
                cancel-text="取消"
                ok-text="移除"
                title="确定移除这个监听器？"
                @confirm="handleRemoveEventListener(listener.id)"
              >
                <Button danger size="small">移除</Button>
              </Popconfirm>
            </div>
          </div>
        </div>
      </Modal>

      <UserDropdown
        :avatar
        :menus
        :profile-menu="fixedProfileUserDropdownMenu"
        :system-menus="systemMenus"
        :text="userStore.userInfo?.realName"
        :description="userDropdownDescription"
        tag-text="Pro"
        @logout="handleLogout"
      >
        <template #afterProfile>
          <div ref="scaleTarget" class="relative px-3 py-2"></div>
        </template>
      </UserDropdown>
      <InterfaceScaleControl
        :menu-target="scaleTarget"
        :user-id="userStore.userInfo?.id || userStore.userInfo?.userId"
      />
    </template>
    <template #notification>
      <Notification
        :dot="showDot"
        :count="userMessageUnreadCount"
        :notifications="notifications"
        @clear="handleNoticeClear"
        @read="(item) => item.id && markRead(item.id)"
        @remove="(item) => item.id && remove(item.id)"
        @make-all="handleMakeAll"
        @view-all="handleViewAllNotifications"
      />
    </template>
    <template #header-top-right>
      <slot name="header-top-right"></slot>
    </template>
    <template v-for="item in headerTopSlots" #[item]>
      <slot :name="item"></slot>
    </template>
    <template #extra>
      <AuthenticationLoginExpiredModal
        v-model:open="accessStore.loginExpired"
        :avatar
      >
        <LoginForm />
      </AuthenticationLoginExpiredModal>
    </template>
    <template #lock-screen>
      <LockScreen :avatar @to-login="handleLogout" />
    </template>
  </BasicLayout>
  <!-- 全局 AI 助手跟随布局挂载，在业务页面切换期间保留会话。 -->
  <template v-if="!accessStore.isLockScreen && !accessStore.loginExpired">
    <AgentFloatingWindow v-if="!activated" :expanded="false"
      :user-id="userStore.userInfo?.id"
      :scope-key="JSON.stringify([currentGlobalTenantId, currentGlobalOrgIds, currentGlobalOwnerIds, currentGlobalDomainIds])">
      <button class="agent-launcher" type="button" aria-label="展开AI助手" @click="openAssistant">AI助手</button>
    </AgentFloatingWindow>
  <AgentPanel v-else initially-open
    ref="agentPanel"
    @dock="dockAssistant"
    :access-token="accessStore.accessToken"
    :navigation="{ identity:currentIdentity, scope:assistantScope, refreshMenus:refreshAuthorizedMenus, selectSidebar, home: assistantHome(), directory: assistantDirectory, menus: accessStore.accessMenus, captureSessionGuard: authStore.captureSessionGuard, resolve: resolveAssistantRoute, resolveView: resolveAssistantView, viewKey: router.currentRoute.value.fullPath, path: router.currentRoute.value.matched.at(-1)?.aliasOf?.path || router.currentRoute.value.path, open: (path: string) => router.push(path) }"
    :current-path="router.currentRoute.value.path"
    :scope-key="
      JSON.stringify([
        currentGlobalTenantId,
        currentGlobalOrgIds,
        currentGlobalOwnerIds,
        currentGlobalDomainIds,
      ])
    "
    :user-id="userStore.userInfo?.id"
    :super-admin="userStore.userInfo?.superAdmin === true"
  />
  </template>
</template>

<style scoped>
.agent-launcher {
  border: 0;
  border-radius: 62.4375rem;
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
  padding: 0.875rem 1.125rem;
  box-shadow: 0 0.375rem 1.25rem #0003;
  cursor: pointer;
}
/* 为菜单和固定顶栏提供同一定位区域，不改变业务路由的挂载状态。 */
.assistant-docked {
  contain: layout;
  margin-inline-start: 23rem;
  width: calc(100% - 23rem);
}

/* 渐变由当前侧栏纯色开始，不覆盖边距、边框或阴影。 */
.admin-navigation-theme-gradient-sidebar :deep(aside.layout-sidebar),
.admin-navigation-theme-gradient-sidebar :deep(.layout-sidebar-extra) {
  background-image: linear-gradient(
    165deg,
    var(--navigation-gradient-start-color, hsl(var(--sidebar))) 0%,
    var(--navigation-gradient-transition-color)
      var(--navigation-gradient-transition-position),
    var(--navigation-gradient-end-color) 100%
  ) !important;
}
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar .layout-sidebar-scrollbar),
.admin-navigation-theme-gradient-sidebar
  :deep(.layout-sidebar-extra .layout-sidebar-scrollbar) {
  background-color: transparent !important;
}

/* 单独配置菜单背景时，其滚动区域从菜单纯色开始渐变。 */
.admin-navigation-theme-gradient-custom-menu
  :deep(aside.layout-sidebar .layout-sidebar-scrollbar),
.admin-navigation-theme-gradient-custom-menu
  :deep(.layout-sidebar-extra .layout-sidebar-scrollbar) {
  background-image: linear-gradient(
    165deg,
    var(
        --navigation-gradient-start-color,
        hsl(var(--sidebar-menu-background-color, var(--sidebar)))
      )
      0%,
    var(--navigation-gradient-transition-color)
      var(--navigation-gradient-transition-position),
    var(--navigation-gradient-end-color) 100%
  ) !important;
}

/* 渐变横跨明暗时，为文字提供随侧栏明暗适配的可读底面。 */
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar.dark .vben-menu-item:not(.is-active)),
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar.dark .vben-sub-menu-content),
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar.dark .local-favorites__heading),
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar.dark .local-favorites__item:not(.is-active)),
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar.dark .layout-sidebar-brand) {
  color: hsl(var(--foreground));
  background-color: rgb(12 20 38 / 72%) !important;
  border-radius: 0.5rem;
}
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar.light .vben-menu-item:not(.is-active)),
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar.light .vben-sub-menu-content),
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar.light .local-favorites__heading),
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar.light .local-favorites__item:not(.is-active)),
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar.light .layout-sidebar-brand) {
  color: hsl(var(--foreground));
  background-color: rgb(255 255 255 / 85%) !important;
  border-radius: 0.5rem;
}
/* 深色侧栏品牌文字始终读取当前前景色。 */
.admin-navigation-theme-minimal
  :deep(aside.layout-sidebar.dark .layout-sidebar-brand),
.admin-navigation-theme-floating
  :deep(aside.layout-sidebar.dark .layout-sidebar-brand) {
  color: hsl(var(--foreground));
}

/* 品牌区使用柔和渐变承接应用 Logo 与菜单主体。 */
.admin-navigation-theme-brand-gradient
  :deep(aside.light div.layout-sidebar-brand.light) {
  position: relative;
  margin: 0.625rem 0.625rem 0.375rem;
  overflow: hidden;
  background: linear-gradient(
    125deg,
    hsl(var(--primary) / 16%) 0%,
    hsl(var(--primary) / 8%) 100%
  );
  border: 0;
  border-radius: 624.9375rem;
  box-shadow: none;
}

.admin-navigation-theme-brand-gradient
  :deep(aside.light div.layout-sidebar-brand.light > a.layout-sidebar-brand) {
  position: relative;
  z-index: 1;
  background: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
  padding-right: 0.875rem;
  padding-left: 0.875rem;
}

/* 主题 class 切换时也保持品牌区无边框，避免过渡中短暂闪现矩形轮廓。 */
.admin-navigation-theme-brand-gradient
  :deep(aside.light div.layout-sidebar-brand.light),
.admin-navigation-theme-brand-gradient
  :deep(aside.light div.layout-sidebar-brand.light > a.layout-sidebar-brand),
.admin-navigation-theme-minimal
  :deep(aside.light div.layout-sidebar-brand.light),
.admin-navigation-theme-minimal
  :deep(aside.light div.layout-sidebar-brand.light > a.layout-sidebar-brand) {
  border-color: transparent !important;
}

/* 顶栏和标签栏各自使用当前纯色作为渐变起点。 */
.admin-navigation-theme-gradient-header :deep(header.bg-header) {
  background-image: linear-gradient(
    165deg,
    var(--navigation-gradient-start-color, hsl(var(--header))) 0%,
    var(--navigation-gradient-transition-color)
      var(--navigation-gradient-transition-position),
    var(--navigation-gradient-end-color) 100%
  ) !important;
}
.admin-navigation-theme-gradient-tabbar :deep(.layout-tabbar) {
  background-image: linear-gradient(
    165deg,
    var(
        --navigation-gradient-start-color,
        var(--navigation-gradient-tabbar-base)
      )
      0%,
    var(--navigation-gradient-transition-color)
      var(--navigation-gradient-transition-position),
    var(--navigation-gradient-end-color) 100%
  ) !important;
}
/* 菜单和滚动层透明，让实际侧栏渐变可见，选中项保留原样。 */
.admin-navigation-theme-gradient-sidebar :deep(aside.layout-sidebar .vben-menu),
.admin-navigation-theme-gradient-sidebar
  :deep(aside.layout-sidebar .vben-sub-menu),
.admin-navigation-theme-gradient-sidebar
  :deep(.layout-sidebar-extra .vben-menu),
.admin-navigation-theme-gradient-sidebar
  :deep(.layout-sidebar-extra .vben-sub-menu) {
  background: transparent !important;
}

/* 顶栏控件静止透明，交互时与当前选中项使用同强度主题色。 */
.admin-navigation-theme-brand-gradient :deep(header.light) {
  --header-control-background: transparent;
  --header-control-background-hover: hsl(var(--primary) / 36%);
}

/* 标签栏与侧栏菜单保持一致的悬停、选中渐变层级。 */
.admin-navigation-theme-brand-gradient
  :deep(
    .layout-tabbar
      .tabs-chrome__item:not(.is-active):hover
      .tabs-chrome__background-content
  ) {
  background: linear-gradient(
    125deg,
    hsl(var(--primary) / 14%) 0%,
    hsl(var(--primary) / 7%) 100%
  ) !important;
}

.admin-navigation-theme-brand-gradient
  :deep(
    .layout-tabbar
      .tabs-chrome__item:not(.is-active):hover
      .tabs-chrome__background-before,
    .layout-tabbar
      .tabs-chrome__item:not(.is-active):hover
      .tabs-chrome__background-after
  ) {
  fill: hsl(var(--primary) / 14%) !important;
}

.admin-navigation-theme-brand-gradient
  :deep(
    .layout-tabbar .tabs-chrome__item.is-active .tabs-chrome__background-content
  ) {
  background: linear-gradient(
    125deg,
    hsl(var(--primary) / 36%) 0%,
    hsl(var(--primary) / 20%) 100%
  ) !important;
  box-shadow: 0 0.4375rem 1rem hsl(var(--primary) / 18%);
}

.admin-navigation-theme-brand-gradient
  :deep(
    .layout-tabbar .tabs-chrome__item.is-active .tabs-chrome__background-before,
    .layout-tabbar .tabs-chrome__item.is-active .tabs-chrome__background-after
  ) {
  fill: hsl(var(--primary) / 36%) !important;
}

.admin-navigation-theme-brand-gradient
  :deep(.layout-tabbar .tabs-chrome__item.is-active .tab-item-main),
.admin-navigation-theme-brand-gradient
  :deep(.layout-tabbar .tabs-chrome__item.is-active .tabs-chrome__extra) {
  color: hsl(var(--primary)) !important;
}

/* 标准 CRUD 的多种表格实现共用低饱和主题渐变表头。 */
.admin-navigation-theme-gradient-crud-header {
  --admin-crud-header-gradient: linear-gradient(
    125deg,
    var(
        --navigation-gradient-start-color,
        var(--navigation-gradient-content-base)
      )
      0%,
    var(--navigation-gradient-transition-color)
      var(--navigation-gradient-transition-position),
    var(--navigation-gradient-end-color) 100%
  );
}

.admin-navigation-theme-gradient-crud-header
  :deep(
    .ant-table-thead > tr,
    .vxe-table--header-wrapper .vxe-header--row,
    table thead > tr
  ) {
  background-color: hsl(var(--background)) !important;
  background-image: var(--admin-crud-header-gradient) !important;
  background-attachment: fixed;
}

.admin-navigation-theme-gradient-crud-header
  :deep(
    .ant-table-thead
      > tr
      > th:not(.ant-table-cell-fix-left):not(.ant-table-cell-fix-left-last):not(
        .ant-table-cell-fix-right
      ):not(.ant-table-cell-fix-right-first):not([style*='position: sticky']),
    .vxe-table--header-wrapper .vxe-header--row > th,
    table thead > tr > th
  ) {
  background: transparent !important;
}

/* 固定表头在渐变模式下复用不透明品牌渐变。 */
.admin-navigation-theme-gradient-crud-header
  :deep(
    .ant-table-thead
      > tr
      > th:is(
        .ant-table-cell-fix-left,
        .ant-table-cell-fix-left-last,
        .ant-table-cell-fix-right,
        .ant-table-cell-fix-right-first
      ),
    .ant-table-thead > tr > th[style*='position: sticky']
  ) {
  background-color: hsl(var(--background)) !important;
  background-image: var(--admin-crud-header-gradient) !important;
  background-attachment: fixed;
}

/* 工具栏图标静止时不叠加圆形表面，交互时与顶栏使用同强度主题色。 */
.admin-navigation-theme-brand-gradient :deep(.vben-crud-table-tool-button) {
  background: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
}

.admin-navigation-theme-brand-gradient
  :deep(.vben-crud-table-tool-button:hover),
.admin-navigation-theme-brand-gradient
  :deep(.vben-crud-table-tool-button:focus-visible) {
  color: hsl(var(--primary)) !important;
  background: hsl(var(--primary) / 36%) !important;
  border-color: transparent !important;
}

/* CRUD 操作栏只作轻量承接，不抢占新增和工具按钮的操作层级。 */
.admin-navigation-theme-gradient-crud-toolbar
  :deep(.vben-crud-page > .vben-crud-section:nth-of-type(2) > .mb-3.flex) {
  background: linear-gradient(
    125deg,
    var(
        --navigation-gradient-start-color,
        var(--navigation-gradient-content-base)
      )
      0%,
    var(--navigation-gradient-transition-color)
      var(--navigation-gradient-transition-position),
    var(--navigation-gradient-end-color) 100%
  );
  border-radius: calc(var(--radius) + 0.15rem);
}

.admin-navigation-theme-gradient-crud-table
  :deep(.vben-crud-page > .vben-crud-section:nth-of-type(2)) {
  background: linear-gradient(
    125deg,
    var(
        --navigation-gradient-start-color,
        var(--navigation-gradient-content-base)
      )
      0%,
    var(--navigation-gradient-transition-color)
      var(--navigation-gradient-transition-position),
    var(--navigation-gradient-end-color) 100%
  );
  border-radius: calc(var(--radius) + 0.2rem);
}

.admin-navigation-theme-gradient-crud-rows
  :deep(
    .ant-table-tbody > tr,
    .vxe-table--body-wrapper .vxe-body--row,
    table tbody > tr
  ) {
  background: linear-gradient(
    125deg,
    var(
        --navigation-gradient-start-color,
        var(--navigation-gradient-content-base)
      )
      0%,
    var(--navigation-gradient-transition-color)
      var(--navigation-gradient-transition-position),
    var(--navigation-gradient-end-color) 100%
  ) !important;
}

.admin-navigation-theme-gradient-crud-rows
  :deep(
    .ant-table-tbody > tr > td,
    .vxe-table--body-wrapper .vxe-body--row > td,
    table tbody > tr > td
  ) {
  background: transparent !important;
}

.admin-navigation-theme-gradient-crud-query
  :deep(.vben-crud-page > .vben-crud-section:nth-of-type(1)) {
  background: linear-gradient(
    125deg,
    var(
        --navigation-gradient-start-color,
        var(--navigation-gradient-content-base)
      )
      0%,
    var(--navigation-gradient-transition-color)
      var(--navigation-gradient-transition-position),
    var(--navigation-gradient-end-color) 100%
  );
  border-radius: calc(var(--radius) + 0.15rem);
}

/* 卡片主题的查询区顶部不叠加边框，区域间距直接采用布局配置。 */
.admin-system-theme-card :deep(.vben-crud-section) {
  border-radius: var(--admin-content-radius-top-left)
    var(--admin-content-radius-top-right)
    var(--admin-content-radius-bottom-right)
    var(--admin-content-radius-bottom-left);
}
.admin-system-theme-card
  :deep(.vben-crud-page > .vben-crud-section:first-child) {
  border-top-width: 0;
}

.admin-navigation-theme-gradient-crud-create-form
  :deep(.vben-crud-form-modal--create .ant-modal-content),
.admin-navigation-theme-gradient-crud-edit-form
  :deep(.vben-crud-form-modal--edit .ant-modal-content),
.admin-navigation-theme-gradient-crud-detail-form
  :deep(.vben-crud-detail-form-modal .ant-modal-content) {
  background: linear-gradient(
    125deg,
    var(
        --navigation-gradient-start-color,
        var(--navigation-gradient-content-base)
      )
      0%,
    var(--navigation-gradient-transition-color)
      var(--navigation-gradient-transition-position),
    var(--navigation-gradient-end-color) 100%
  );
}

.admin-navigation-theme-gradient-crud-create-form
  :deep(
    .vben-crud-form-modal--create .ant-modal-header,
    .vben-crud-form-modal--create .ant-modal-body,
    .vben-crud-form-modal--create .ant-modal-footer
  ),
.admin-navigation-theme-gradient-crud-edit-form
  :deep(
    .vben-crud-form-modal--edit .ant-modal-header,
    .vben-crud-form-modal--edit .ant-modal-body,
    .vben-crud-form-modal--edit .ant-modal-footer
  ),
.admin-navigation-theme-gradient-crud-detail-form
  :deep(
    .vben-crud-detail-form-modal .ant-modal-header,
    .vben-crud-detail-form-modal .ant-modal-body,
    .vben-crud-detail-form-modal .ant-modal-footer
  ) {
  background: transparent !important;
}

/* 菜单主体维持中性，只在悬停和当前项提供明确、轻量的层次。 */
.admin-navigation-theme-brand-gradient
  :deep(aside.light .vben-menu.is-vertical) {
  padding: 0.375rem 0.5rem 1.25rem;
  --menu-background-color: transparent !important;
  --sidebar-menu-active-background-color: transparent !important;
  --sidebar-menu-background-color: transparent !important;
  background: transparent !important;
}

/* 滚动层、子菜单和底部控制层必须透明，才能露出整块侧栏渐变。 */
.admin-navigation-theme-brand-gradient
  :deep(
    aside.light .layout-sidebar-scrollbar,
    aside.light .vben-menu,
    aside.light .vben-menu .vben-sub-menu,
    aside.light .vben-menu .vben-sub-menu-content
  ) {
  background: transparent !important;
}

.admin-navigation-theme-brand-gradient :deep(aside.light .scrollbar-top-shadow),
.admin-navigation-theme-brand-gradient
  :deep(aside.light .scrollbar-bottom-shadow),
.admin-navigation-theme-brand-gradient
  :deep(aside.light .sidebar-bottom-control) {
  background: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
}

/* 底部收起与固定控件静止透明，悬停时与顶部菜单按钮使用同一主色反馈。 */
.admin-navigation-theme-brand-gradient
  :deep(
    aside.light .sidebar-bottom-control:hover,
    aside.light .sidebar-bottom-control:focus-visible
  ) {
  color: hsl(var(--foreground)) !important;
  background: var(
    --header-control-background-hover,
    hsl(var(--primary) / 36%)
  ) !important;
  border-color: transparent !important;
}

.admin-navigation-theme-brand-gradient
  :deep(
    aside.light .vben-menu.is-vertical .vben-menu-item,
    aside.light .vben-menu.is-vertical .vben-sub-menu-content
  ) {
  position: relative;
  border: 1px solid transparent;
  border-radius: calc(var(--radius) + 0.2rem);
  transition:
    background-color 180ms ease,
    border-color 180ms ease,
    box-shadow 180ms ease,
    color 180ms ease;
}

.admin-navigation-theme-brand-gradient
  :deep(
    aside.light .vben-menu.is-vertical .vben-menu-item:not(.is-active):hover,
    aside.light
      .vben-menu.is-vertical
      .vben-sub-menu-content:not(.is-active):hover
  ) {
  background: hsl(var(--sidebar-menu-hover-background-color, var(--primary) / 7.5%)) !important;
  border-color: transparent;
  border-radius: 624.9375rem;
}

.admin-navigation-theme-brand-gradient
  :deep(aside.light .vben-menu.is-vertical .vben-menu-item.is-active) {
  color: hsl(var(--primary));
  background: linear-gradient(
    125deg,
    hsl(var(--primary) / 36%) 0%,
    hsl(var(--primary) / 20%) 100%
  ) !important;
  border-color: transparent;
  border-radius: 624.9375rem;
  box-shadow: 0 0.4375rem 1rem hsl(var(--primary) / 18%);
}

.admin-navigation-theme-brand-gradient
  :deep(
    aside.light .vben-menu.is-vertical .vben-menu-item:focus-visible,
    aside.light .vben-menu.is-vertical .vben-sub-menu-content:focus-visible
  ) {
  outline: 2px solid hsl(var(--ring));
  outline-offset: 0.125rem;
}

/* 收起后移除品牌卡片边距，确保图标导航保持紧凑清晰。 */
.admin-navigation-theme-brand-gradient
  :deep(aside.light .vben-menu.is-collapse) {
  padding-right: 0;
  padding-left: 0;
}

.admin-navigation-theme-brand-gradient
  :deep(
    aside.light:has(.vben-menu.is-collapse) div.layout-sidebar-brand.light
  ) {
  margin-right: 0;
  margin-left: 0;
  background: transparent;
  border-color: transparent;
  box-shadow: none;
}

/* 极简留白主题仅保留边界与选中态，适合追求信息密度的后台。 */
.admin-system-theme-classic :deep(aside.light.bg-sidebar) {
  background: hsl(var(--sidebar));
}

.admin-system-theme-classic :deep(aside.light div.layout-sidebar-brand.light) {
  margin: 0.625rem 0.625rem 0.5rem;
}

.admin-navigation-theme-minimal :deep(aside.light .vben-menu.is-vertical) {
  padding: 0.375rem 0.5rem 1.25rem;
  --menu-item-margin-y: var(--sidebar-menu-item-gap, 0.125rem);
}

.admin-navigation-theme-minimal
  :deep(
    aside.light .vben-menu.is-vertical .vben-menu-item,
    aside.light .vben-menu.is-vertical .vben-sub-menu-content
  ) {
  border: 1px solid transparent;
  border-radius: calc(var(--radius) + 0.2rem);
}

.admin-navigation-theme-minimal
  :deep(aside.light .vben-menu.is-vertical .vben-menu-item.is-active) {
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 8%) !important;
  border-radius: var(--radius);
}

.admin-system-theme-classic :deep(header.light.bg-header) {
  background: hsl(var(--header));
}

/* 两种导航主题统一收紧租户名称，Logo 图标仍由组件独立尺寸控制。 */
.admin-navigation-theme-brand-gradient
  :deep(aside.light div.layout-sidebar-brand.light),
.admin-navigation-theme-brand-gradient
  :deep(aside.light div.layout-sidebar-brand.light > a.layout-sidebar-brand),
.admin-system-theme-classic :deep(aside.light div.layout-sidebar-brand.light),
.admin-system-theme-classic
  :deep(aside.light div.layout-sidebar-brand.light > a.layout-sidebar-brand) {
  font-size: 0.9375rem !important;
}

/* 菜单选中和悬停不依赖边框，主题切换时也不会闪现边框颜色。 */
.admin-navigation-theme-brand-gradient
  :deep(
    aside.light .vben-menu.is-vertical .vben-menu-item,
    aside.light .vben-menu.is-vertical .vben-sub-menu-content
  ),
.admin-navigation-theme-minimal
  :deep(
    aside.light .vben-menu.is-vertical .vben-menu-item,
    aside.light .vben-menu.is-vertical .vben-sub-menu-content
  ) {
  border-color: transparent !important;
  transition-property: background-color, box-shadow, color;
}

/* 父级只负责展开当前分支，不继承叶子菜单的选中颜色和背景。 */
.admin-navigation-theme-brand-gradient
  :deep(aside.light .vben-menu.is-vertical .vben-sub-menu-content.is-active),
.admin-navigation-theme-minimal
  :deep(aside.light .vben-menu.is-vertical .vben-sub-menu-content.is-active) {
  color: inherit;
  background: transparent !important;
  border-color: transparent;
  box-shadow: none;
}
</style>

<style scoped>
/* 悬浮侧栏与内容区分离，阴影只作用于当前导航主题。 */
.admin-navigation-theme-floating
  :deep(aside.layout-sidebar .layout-sidebar-brand) {
  color: hsl(var(--foreground));
}

.admin-system-theme-card :deep(aside.layout-sidebar) {
  box-shadow:
    0 0.75rem 2rem rgb(19 31 60 / 24%),
    0 0.125rem 0.5rem rgb(19 31 60 / 14%);
}
/* 双列右侧的顶层分组加边框，叶子页面保持轻量。 */
:deep(
  aside.layout-sidebar
    .vben-normal-menu.is-header-mixed-icon-only
    .vben-normal-menu__item
) {
  border: 1px solid hsl(var(--foreground) / 18%);
}
.admin-navigation-theme-floating
  :deep(
    .layout-sidebar-extra
      .vben-menu.is-vertical
      > .vben-sub-menu
      > .vben-sub-menu-content
  ),
.admin-navigation-theme-floating
  :deep(
    .layout-sidebar-extra
      .vben-menu.is-vertical
      > .vben-sub-menu
      > [data-state]
      > .vben-sub-menu-content
  ) {
  background: hsl(var(--foreground) / 5%);
  border: 1px solid hsl(var(--foreground) / 18%);
  border-radius: 0.625rem;
}
.admin-navigation-theme-floating
  :deep(
    .layout-sidebar-extra
      .vben-menu.is-vertical:not(.is-collapse)
      > .vben-sub-menu
      > .vben-sub-menu-content
  ),
.admin-navigation-theme-floating
  :deep(
    .layout-sidebar-extra
      .vben-menu.is-vertical:not(.is-collapse)
      > .vben-sub-menu
      > [data-state]
      > .vben-sub-menu-content
  ) {
  min-height: calc(3 * var(--menu-unit, 1rem));
}
/* 仅为根级导航绘制独立卡片，嵌套菜单保持轻量列表。 */
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-vertical
      > .vben-menu-item:not(.is-active)
  ),
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-vertical
      > .vben-sub-menu
      > .vben-sub-menu-content
  ),
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-vertical
      > .vben-sub-menu
      > [data-state]
      > .vben-sub-menu-content
  ) {
  min-height: calc(3.25 * var(--menu-unit, 1rem));
  color: hsl(var(--foreground));
  background: hsl(var(--foreground) / 8%);
  border: 1px solid hsl(var(--foreground) / 16%);
  border-radius: 0.625rem;
}
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar .vben-menu.is-vertical > .vben-menu-item.is-active
  ) {
  min-height: calc(3.25 * var(--menu-unit, 1rem));
  border: 1px solid rgb(174 193 239 / 30%);
  border-radius: 0.625rem;
}
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-vertical
      > .vben-menu-item
      .vben-menu__icon
  ),
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-vertical
      > .vben-sub-menu
      > .vben-sub-menu-content
      .vben-menu__icon
  ),
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-vertical
      > .vben-sub-menu
      > [data-state]
      > .vben-sub-menu-content
      .vben-menu__icon
  ),
.admin-navigation-theme-floating
  :deep(
    .layout-sidebar-extra
      .vben-menu.is-vertical:not(.is-collapse)
      > .vben-sub-menu
      > .vben-sub-menu-content
      .vben-menu__icon
  ),
.admin-navigation-theme-floating
  :deep(
    .layout-sidebar-extra
      .vben-menu.is-vertical:not(.is-collapse)
      > .vben-sub-menu
      > [data-state]
      > .vben-sub-menu-content
      .vben-menu__icon
  ) {
  width: calc(2 * var(--menu-unit, 1rem));
  height: calc(2 * var(--menu-unit, 1rem));
  padding: calc(0.4375 * var(--menu-unit, 1rem));
  margin-right: calc(0.625 * var(--menu-unit, 1rem));
  color: inherit;
  background: hsl(var(--foreground) / 12%);
  border: 1px solid hsl(var(--foreground) / 14%);
  border-radius: 0.5rem;
}
.admin-navigation-theme-floating
  :deep(aside.layout-sidebar .vben-menu.is-vertical > .vben-menu-item:hover),
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-vertical
      > .vben-sub-menu
      > .vben-sub-menu-content:hover
  ),
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-vertical
      > .vben-sub-menu
      > [data-state]
      > .vben-sub-menu-content:hover
  ) {
  border-color: hsl(var(--foreground) / 40%);
  box-shadow: 0 0.25rem 0.75rem rgb(8 16 40 / 16%);
}
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-vertical.is-collapse
      > .vben-menu-item
      .vben-menu__icon
  ),
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-vertical.is-collapse
      > .vben-sub-menu
      .vben-sub-menu-content
      .vben-menu__icon
  ) {
  margin-right: 0;
}

/* 叶子选中层随菜单切换移动，描边与阴影一并移动。 */
.admin-navigation-theme-floating
  :deep(aside.layout-sidebar .menu-sliding-indicator),
.admin-navigation-theme-floating
  :deep(.layout-sidebar-extra .menu-sliding-indicator),
.admin-navigation-theme-floating
  :deep(aside.layout-sidebar .local-favorites__item.is-active),
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .vben-menu.is-collapse
      > .vben-sub-menu
      .vben-sub-menu-content.is-active
  ) {
  background:
    linear-gradient(180deg, rgb(255 255 255 / 12%), transparent 62%),
    linear-gradient(
      105deg,
      hsl(var(--primary)),
      color-mix(in srgb, hsl(var(--primary)) 78%, black)
    );
  box-shadow:
    inset 0.1875rem 0 0 hsl(var(--primary-foreground) / 80%),
    inset 0 0 0 1px hsl(var(--primary-foreground) / 50%),
    0 0.375rem 1rem rgb(5 12 35 / 46%),
    0 0.125rem 0.4375rem hsl(var(--primary) / 36%);
}
.admin-navigation-theme-floating
  :deep(aside.layout-sidebar .vben-menu-item.is-active),
.admin-navigation-theme-floating
  :deep(.layout-sidebar-extra .vben-menu-item.is-active),
.admin-navigation-theme-floating
  :deep(aside.layout-sidebar .local-favorites__item.is-active),
.admin-navigation-theme-floating
  :deep(aside.layout-sidebar .local-favorites__item.is-active button) {
  color: hsl(var(--primary-foreground)) !important;
}

/* 收藏操作与选中菜单使用同一前景色，悬停时保持可读。 */
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .local-favorites__item.is-active
      .local-favorites__actions
      button:not(:disabled):hover
  ),
.admin-navigation-theme-floating
  :deep(
    aside.layout-sidebar
      .local-favorites__item.is-active
      .local-favorites__actions
      button:not(:disabled):focus-visible
  ) {
  background: hsl(var(--primary-foreground) / 20%);
}

/* 光晕分置两列内部，避免圆角裁切发光，也不拦截菜单点击。 */
:deep(aside.layout-sidebar.is-sidebar-mixed::after),
:deep(.layout-sidebar-extra::before) {
  position: absolute;
  z-index: 15;
  top: 0;
  bottom: 0;
  width: 0.6875rem;
  pointer-events: none;
  content: '';
  mask-image: linear-gradient(
    180deg,
    transparent,
    #000 3%,
    #000 97%,
    transparent
  );
}
:deep(aside.layout-sidebar.is-sidebar-mixed::after) {
  right: 0;
  background: linear-gradient(
    90deg,
    transparent,
    hsl(var(--primary) / 20%) 70%,
    hsl(var(--primary) / 72%) 96%,
    hsl(var(--primary) / 82%)
  );
}
:deep(.layout-sidebar-extra::before) {
  left: 0;
  background: linear-gradient(
    90deg,
    hsl(var(--primary) / 32%),
    hsl(var(--primary) / 12%) 30%,
    transparent
  );
}

/* 一级菜单与收藏标题都按基础菜单字号的 1.1 倍显示。 */
:deep(aside.layout-sidebar .vben-normal-menu__name),
:deep(
  aside.layout-sidebar
    .vben-menu.is-vertical
    > .vben-menu-item
    .vben-menu-item__content
    span
),
:deep(
  aside.layout-sidebar
    .vben-menu.is-vertical
    > .vben-menu-item.is-collapse-show-title
    .vben-menu__name
),
:deep(
  aside.layout-sidebar
    .vben-menu.is-vertical
    > .vben-sub-menu
    > .vben-sub-menu-content
    .vben-sub-menu-content__title
),
:deep(
  aside.layout-sidebar
    .vben-menu.is-vertical
    > .vben-sub-menu
    > [data-state]
    > .vben-sub-menu-content
    .vben-sub-menu-content__title
) {
  font-size: calc(var(--font-size-sidebar-menu) * 1.1) !important;
  font-weight: 600;
}
</style>
