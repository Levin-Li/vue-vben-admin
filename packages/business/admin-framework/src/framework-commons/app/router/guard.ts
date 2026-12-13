import type { Router } from 'vue-router';

import { LOGIN_PATH } from '@vben/runtime/constants';
import {
  useAccessStore,
  useTabbarStore,
  useUserStore,
} from '@vben/runtime/stores';
import { startProgress, stopProgress } from '@vben/runtime/utils';

import { preferences } from '@vben-core/foundation/preferences';

import {
  coreRouteNames,
  rememberLastVisitedPath,
  resolveRestorablePath,
} from '@levin/admin-framework/framework-commons/app/router/routes';
import { useAuthStore } from '@levin/admin-framework/framework-commons/app/store';
import { clearPreviousUserAccessState } from '@levin/admin-framework/framework-commons/app/store/user-access-session';

import {
  INITIAL_PASSWORD_CHANGE_PATH,
  mustChangeInitialPassword,
} from '../initial-password';
import { resolveLoginRedirect } from './login-redirect';
import {
  keepSessionWithoutMenus,
  prepareSessionMenus,
} from './menu-load-failure';
import { prepareAccessRefresh } from './refresh-access';

/**
 * 通用守卫配置
 * @param router
 */
function setupCommonGuard(router: Router) {
  // 记录已经加载的页面
  const loadedPaths = new Set<string>();

  router.beforeEach((to) => {
    to.meta.loaded = loadedPaths.has(to.path);

    // 页面加载进度条
    if (!to.meta.loaded && preferences.transition.progress) {
      startProgress();
    }
    return true;
  });

  router.afterEach((to) => {
    // 记录页面是否加载,如果已经加载，后续的页面切换动画等效果不在重复执行

    loadedPaths.add(to.path);
    rememberLastVisitedPath(to);

    // 关闭页面加载进度条
    if (preferences.transition.progress) {
      stopProgress();
    }
  });
}

/**
 * 权限访问守卫配置
 * @param router
 */
function setupAccessGuard(router: Router, resetRoutes: () => void) {
  let navigation = 0;
  router.beforeEach(async (to, from) => {
    const attempt = ++navigation;
    const accessStore = useAccessStore();
    const tabbarStore = useTabbarStore();
    const userStore = useUserStore();
    const authStore = useAuthStore();

    // 基本路由，这些路由不需要进入权限拦截
    if (to.path === LOGIN_PATH || coreRouteNames.includes(to.name as string)) {
      // 到达登录页即结束当前账号会话；即使旧令牌仍在，也不得跳过清理并重定向。
      if (to.path === LOGIN_PATH) {
        clearPreviousUserAccessState(
          accessStore,
          resetRoutes,
          () => tabbarStore.$reset(),
          { clearCredentials: false },
        );
        userStore.setUserInfo(null);
      } else if (
        accessStore.accessToken &&
        mustChangeInitialPassword(userStore.userInfo)
      ) {
        // 已确认待改密时，核心演示路由也不得让用户离开改密页。
        return {
          path: INITIAL_PASSWORD_CHANGE_PATH,
          query: { tab: 'password' },
          replace: true,
        };
      }

      return true;
    }

    // accessToken 检查
    if (!accessStore.accessToken) {
      // 明确声明忽略权限访问权限，则可以访问
      if (to.meta.ignoreAccess) {
        return true;
      }

      // 没有访问权限，跳转登录页面
      if (to.fullPath !== LOGIN_PATH) {
        return {
          path: LOGIN_PATH,
          // 如不需要，直接删除 query
          query:
            to.fullPath === preferences.app.defaultHomePath
              ? {}
              : { redirect: to.fullPath },
          // 携带当前跳转的页面，登录后重新跳转该页面
          replace: true,
        };
      }
      return to;
    }

    const identity = accessStore.accessToken;
    const current = () =>
      attempt === navigation && accessStore.accessToken === identity;
    try {
      // 首先读取服务端首次改密事实；待改密会话不能进入权限/菜单请求。
      const userInfo = userStore.userInfo || (await authStore.fetchUserInfo());
      if (!current()) return false;
      if (mustChangeInitialPassword(userInfo)) {
        return to.path === INITIAL_PASSWORD_CHANGE_PATH &&
          to.query.tab === 'password'
          ? true
          : {
              path: INITIAL_PASSWORD_CHANGE_PATH,
              query: { tab: 'password' },
              replace: true,
            };
      }

      // 正常账号沿用既有访问码与动态路由加载流程。
      if (accessStore.isAccessChecked) {
        return true;
      }
      await authStore.ensureAccessCodesLoaded();

      // 在独立路由中准备授权菜单。只有当前导航和会话可以安装，迟到结果不能覆盖新账号。
      const next = await prepareSessionMenus(
        () => prepareAccessRefresh(userInfo.roles ?? []),
        current,
      );
      if (!next || !current()) return false;
      next.install(router, resetRoutes);
      accessStore.setAccessMenus(next.accessibleMenus);
      accessStore.setAccessRoutes(next.accessibleRoutes);
      accessStore.setIsAccessChecked(true);
      const redirectPath = resolveRestorablePath(
        resolveLoginRedirect(
          from.query.redirect ??
            (to.path === preferences.app.defaultHomePath
              ? userInfo.homePath || preferences.app.defaultHomePath
              : to.fullPath),
        ),
        router,
      );

      return {
        ...router.resolve(redirectPath),
        replace: true,
      };
    } catch (error) {
      if (!current()) return false;
      console.error(error);
      keepSessionWithoutMenus(accessStore);
      return true;
    }
  });
}

/**
 * 项目守卫配置
 * @param router
 */
function createRouterGuard(router: Router, resetRoutes: () => void) {
  /** 通用 */
  setupCommonGuard(router);
  /** 权限访问 */
  setupAccessGuard(router, resetRoutes);
}

export { createRouterGuard };
