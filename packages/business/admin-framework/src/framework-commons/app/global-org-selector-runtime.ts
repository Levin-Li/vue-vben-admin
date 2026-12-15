import { reactive, watch } from 'vue';

import { addLayoutHeaderExtensionAreaItem } from '@vben/layouts/basic/header-extension-area';
import { preferences } from '@vben-core/foundation/preferences';
import {
  useAccessStore,
  useTabbarStore,
  useUserStore,
} from '@vben/runtime/stores';

import { isDataAttrPolicyReady } from '../data-attr-policy';
import { resolveUiSettingRuntime } from './api/ui-setting-runtime';
import { onGlobalDomainContextChange } from './global-domain-context-state';
import {
  onGlobalUserOrgContextChange,
  setGlobalUserOrgContextEnabled,
} from './global-org-context-state';
import GlobalOrgSelector from './global-org-selector.vue';
import { router } from './router';

export const GLOBAL_ORG_SELECTOR_UI_SETTING_CODE = '全局组织与用户选择器';

const runtimeState = reactive({
  enabled: false,
  loading: false,
  valueContent: undefined as Record<string, any> | undefined,
});

export const globalOrgSelectorRuntimeState = runtimeState;

let headerDisposers: Array<() => void> = [];
let stopUserWatcher: (() => void) | undefined;
let stopOrgChangeListener: (() => void) | undefined;
let initializationVersion = 0;
let contextRefreshVersion = 0;

async function refreshMenusAndActivePage() {
  if (!isDataAttrPolicyReady()) return;
  const version = ++contextRefreshVersion;
  // 重新进入路由守卫以按最新 Header 拉取授权菜单，再重建活动页。
  useAccessStore().setIsAccessChecked(false);
  await router.replace(router.currentRoute.value.fullPath);
  if (version === contextRefreshVersion) {
    await useTabbarStore().invalidateCachedRouteViews(router);
  }
}

function isNonEmptyRecord(value: unknown): value is Record<string, any> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0
  );
}

function getUserIdentity() {
  // 关闭界面偏好时同步停用请求上下文，并阻止异步配置恢复选择器。
  if (!preferences.header.globalOrgSelector || !isDataAttrPolicyReady()) return '';
  const user = (useUserStore().userInfo || {}) as Record<string, any>;
  return String(user.userId || user.id || '').trim();
}

function resetRuntimeState() {
  initializationVersion += 1;
  runtimeState.enabled = false;
  runtimeState.loading = false;
  runtimeState.valueContent = undefined;
  setGlobalUserOrgContextEnabled(false);
}

async function loadRuntimeSetting(userId: string) {
  const version = ++initializationVersion;
  runtimeState.loading = true;
  runtimeState.enabled = false;
  runtimeState.valueContent = undefined;
  setGlobalUserOrgContextEnabled(false);

  try {
    const setting = await resolveUiSettingRuntime(
      GLOBAL_ORG_SELECTOR_UI_SETTING_CODE,
      `global-org-selector:${userId}`,
      { refresh: true },
    );
    const valueContent = setting?.valueContent;

    if (version !== initializationVersion) {
      return;
    }

    runtimeState.valueContent = isNonEmptyRecord(valueContent)
      ? valueContent
      : undefined;
    runtimeState.enabled = runtimeState.valueContent !== undefined;
    setGlobalUserOrgContextEnabled(runtimeState.enabled);
  } catch (error) {
    if (version !== initializationVersion) {
      return;
    }

    console.warn('加载全局组织与用户选择器配置失败', error);
    runtimeState.enabled = false;
    runtimeState.valueContent = undefined;
    setGlobalUserOrgContextEnabled(false);
  } finally {
    if (version === initializationVersion) {
      runtimeState.loading = false;
    }
  }
}

export function registerGlobalOrgSelectorRuntime() {
  for (const dispose of headerDisposers.splice(0)) dispose();
  // 桌面保留中间长选择器，手机改用右侧紧凑入口，避免中间区域被挤出视口。
  headerDisposers = [
    addLayoutHeaderExtensionAreaItem('center', {
      class: 'hidden max-w-[22.5rem] shrink-0 md:flex',
      component: GlobalOrgSelector,
      id: 'global-org-selector-desktop',
      order: 20,
    }),
    addLayoutHeaderExtensionAreaItem('right', {
      class: 'flex shrink-0 md:hidden',
      component: GlobalOrgSelector,
      id: 'global-org-selector-mobile',
      order: 20,
      props: { mobileOnly: true },
    }),
  ];

  stopUserWatcher?.();
  stopUserWatcher = watch(
    getUserIdentity,
    (userId) => {
      if (userId) {
        void loadRuntimeSetting(userId);
      } else {
        resetRuntimeState();
      }
    },
    // 身份变化时同步关闭旧范围，避免同一调用栈发出的请求带入上一账号组织。
    { flush: 'sync', immediate: true },
  );

  stopOrgChangeListener?.();
  stopOrgChangeListener = onGlobalUserOrgContextChange(() => {
    void refreshMenusAndActivePage();
  });

  const stopDomainChangeListener = onGlobalDomainContextChange(() => {
    void refreshMenusAndActivePage();
  });

  return () => {
    for (const dispose of headerDisposers.splice(0)) dispose();
    stopUserWatcher?.();
    stopUserWatcher = undefined;
    stopOrgChangeListener?.();
    stopOrgChangeListener = undefined;
    stopDomainChangeListener();
    resetRuntimeState();
  };
}
