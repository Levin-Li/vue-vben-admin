import type { AdminPageMap } from '@levin/admin-framework';

import { unmountGlobalLoading } from '@vben/runtime/utils';

import { initPreferences, preferences, updatePreferences } from '@vben-core/foundation/preferences';

import {
  configureAdminApplication,
  normalizeAdminGlobPageMap,
} from '@levin/admin-framework';
import {
  i18nResService,
  menuService,
  userMessageService,
  userService,
} from '@levin/oak-base-admin/modules/com_levin_oak_base/api/index';

import { registerDemoInfrastructureExtensions } from './demo-infrastructure-extensions';
import { enabledFrontendModules } from './modules/list';
import { ensureConfiguredAccessMode, overridesPreferences } from './preferences';

const pageOverrides = normalizeAdminGlobPageMap(
  import.meta.glob('./pages/**/*.vue') as AdminPageMap,
  './pages',
);

configureAdminApplication({
  i18nLabelSyncService: i18nResService,
  menuSyncService: menuService,
  modules: enabledFrontendModules,
  userMessageService,
  pageOverrides,
  userSecurityService: userService,
});

registerDemoInfrastructureExtensions();

/**
 * 应用初始化完成之后再进行页面加载渲染
 */
async function initApplication() {
  // name用于指定项目唯一标识
  // 用于区分不同项目的偏好设置以及存储数据的key前缀以及其他一些需要隔离的数据
  const env = import.meta.env.PROD ? 'prod' : 'dev';
  const appVersion = import.meta.env.VITE_APP_VERSION;
  const namespace = `${import.meta.env.VITE_APP_NAMESPACE}-${appVersion}-${env}`;

  // app偏好设置初始化
  await initPreferences({
    namespace,
    overrides: overridesPreferences,
  });
  ensureConfiguredAccessMode(preferences.app.accessMode, updatePreferences);

  // 启动应用并挂载
  // vue应用主要逻辑及视图
  const { bootstrap } =
    await import('@levin/admin-framework/framework-commons/app/bootstrap');
  await bootstrap(namespace);

  // 移除并销毁loading
  unmountGlobalLoading();
}

initApplication();
