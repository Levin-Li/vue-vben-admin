import type { Recordable, UserInfo } from '@vben/runtime/types';

import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { LOGIN_PATH } from '@vben/runtime/constants';
import {
  resetAllStores,
  useAccessStore,
  useTabbarStore,
  useUserStore,
} from '@vben/runtime/stores';

import { preferences } from '@vben-core/foundation/preferences';

import {
  completePasswordLoginApi,
  getAccessCodesApi,
  getUserInfoApi,
  loginApi,
  logoutApi,
} from '@levin/admin-framework/framework-commons/app/api';
import { $t } from '@levin/admin-framework/framework-commons/app/locales';
import { shouldRefreshAuthorizedPermissions } from '@levin/admin-framework/framework-commons/rbac-access';
import { notification } from 'ant-design-vue';
import { defineStore } from 'pinia';

import {
  initializeDataAttrFieldGrants,
  suspendDataAttrPolicies,
} from '../../data-attr-policy';
import { initializeAgentSensitiveFields } from '../../shared/agent-field-policy';
import { initializeFieldValueGrants } from '../../shared/crud-field-value-scope';
import {
  INITIAL_PASSWORD_CHANGE_PATH,
  mustChangeInitialPassword,
} from '../initial-password';
import { resolveLoginRedirect } from '../router/login-redirect';
import {
  clearAdminSession,
  initializeAdminSession,
} from '../session-resources';
import { clearPreviousUserAccessState } from './user-access-session';

import { permissionRevision } from './permission-revision';
import '../api/session-role-options';

export const useAuthStore = defineStore('auth', () => {
  const accessStore = useAccessStore();
  const tabbarStore = useTabbarStore();
  const userStore = useUserStore();
  const router = useRouter();

  const loginLoading = ref(false);
  // 只有实际登录才安排检查，恢复会话、刷新路由及权限重载不重复触发。
  const menuCheckPending = ref(false);
  let logoutInFlight: Promise<void> | undefined;

  // 会话初始化由认证入口持有，切页和组织选择不触发目录重载。
  let initializationGeneration = 0;
  let userRead = 0;
  const revisions = permissionRevision(refreshPermissions);
  let initializationToken: string | undefined;
  let accessInitialization: Promise<string[]> | undefined;

  function resetSessionInitialization() {
    menuCheckPending.value = false;
    initializationGeneration++;
    initializationToken = undefined;
    accessInitialization = undefined;
    initializeAgentSensitiveFields();
    clearAdminSession();
    suspendDataAttrPolicies();
  }

  /**
   * 异步处理登录操作
   * Asynchronously handle the login process
   * @param params 登录表单数据
   */
  async function authLogin(
    params: Recordable<any>,
    onSuccess?: () => Promise<void> | void,
  ) {
    return loginWith(params, loginApi, onSuccess);
  }

  async function authLoginWithAccessToken(
    accessToken: string,
    onSuccess?: () => Promise<void> | void,
  ) {
    let userInfo: null | UserInfo = null;

    try {
      loginLoading.value = true;
      userInfo = await finishLoginWithAccessToken(accessToken, onSuccess);
    } finally {
      loginLoading.value = false;
    }

    return {
      userInfo,
    };
  }

  async function authLoginWithPasswordChallenge(
    params: Recordable<any>,
    onSuccess?: () => Promise<void> | void,
  ) {
    return loginWith(params, completePasswordLoginApi, onSuccess);
  }

  async function loginWith(
    params: Recordable<any>,
    login: typeof loginApi,
    onSuccess?: () => Promise<void> | void,
  ) {
    // 异步处理用户登录操作并获取 accessToken
    let userInfo: null | UserInfo = null;
    try {
      loginLoading.value = true;
      const { accessToken } = await login(params);

      // 如果成功获取到 accessToken
      if (accessToken) {
        userInfo = await finishLoginWithAccessToken(accessToken, onSuccess);
      }
    } finally {
      loginLoading.value = false;
    }

    return {
      userInfo,
    };
  }

  async function logout(
    redirect: boolean = true,
    remoteLogout: boolean = true,
    preserveNewSession: boolean = false,
  ) {
    // A logout endpoint's own 401 must not await the operation that is awaiting it.
    if (logoutInFlight) return remoteLogout ? logoutInFlight : undefined;
    revisions.clear();
    resetSessionInitialization();
    const route = router.currentRoute.value;
    const target = redirect
      ? resolveLoginRedirect(
          route.path === LOGIN_PATH ? route.query.redirect : route.fullPath,
        )
      : '';
    const hadAccessToken = remoteLogout && Boolean(accessStore.accessToken);
    // Assign before invoking the endpoint: another expired response shares this transition.
    logoutInFlight = Promise.resolve()
      .then(async () => {
        if (preserveNewSession && accessStore.accessToken) return;
        if (hadAccessToken) {
          try {
            await logoutApi();
          } catch {
            // Local session teardown must also complete when the token has expired.
          }
        }
        const { resetRoutes } = await import('../router');
        if (preserveNewSession && accessStore.accessToken) return;
        clearPreviousUserAccessState(accessStore, resetRoutes, () =>
          tabbarStore.$reset(),
        );
        if (preserveNewSession && accessStore.accessToken) return;
        userStore.setUserInfo(null);
        resetAllStores();
        accessStore.setLoginExpired(false);
        await router.replace({
          path: LOGIN_PATH,
          query: target ? { redirect: target } : {},
        });
      })
      .finally(() => {
        logoutInFlight = undefined;
      });
    return logoutInFlight;
  }

  async function fetchUserInfo() {
    const read = ++userRead;
    const accessToken = accessStore.accessToken;
    const userInfo = await getUserInfoApi();
    if (read !== userRead) throw new Error('已有更新的本人信息请求');
    if (logoutInFlight || accessToken !== accessStore.accessToken) {
      throw new Error('登录身份已变化，请重新登录');
    }
    userStore.setUserInfo(userInfo);
    if (accessToken && initializationToken === accessToken && accessInitialization
        && !mustChangeInitialPassword(userInfo)) installFields();
    return userInfo;
  }

  function installFields() {
    initializeDataAttrFieldGrants(
      userStore.userInfo?.fieldGroupGrants ?? { version: 1, allowed: [] },
    );
    initializeAgentSensitiveFields(userStore.userInfo?.agentSensitiveFields);
    initializeFieldValueGrants(userStore.userInfo?.fieldValueGrants);
  }

  /** 在首次请求前捕获身份，后续步骤不能转交给新登录的用户。 */
  function captureSessionGuard() {
    const token = accessStore.accessToken;
    return async () => {
      if (!token || logoutInFlight || accessStore.accessToken !== token)
        throw new Error('登录身份已变化，请重新登录');
      await revisions.whenReady(token);
      if (logoutInFlight || accessStore.accessToken !== token)
        throw new Error('登录身份已变化，请重新登录');
    };
  }

  function observePermissionRevision(token: string, revision: string) {
    if (logoutInFlight || !token || token !== accessStore.accessToken) return;
    return revisions.observe(token, revision);
  }

  // 仅版本变化时执行。旧结果先失效，生成新菜单时保留当前页面。
  async function refreshPermissions() {
    const token = accessStore.accessToken;
    if (!token || logoutInFlight) return;
    resetSessionInitialization();
    const epoch = initializationGeneration;
    accessStore.setAccessCodes([]);
    const info = await fetchUserInfo();
    if (epoch !== initializationGeneration || token !== accessStore.accessToken) return;
    if (mustChangeInitialPassword(info)) {
      accessStore.setIsAccessChecked(false);
      await router.replace({ path: INITIAL_PASSWORD_CHANGE_PATH, query: { tab: 'password' } });
      return;
    }
    await ensureAccessCodesLoaded(true);
    if (token !== accessStore.accessToken || logoutInFlight || !accessStore.isAccessChecked) return;
    const generation = initializationGeneration;
    const [{ resetRoutes }, { prepareAccessRefresh }] = await Promise.all([
      import('../router'), import('../router/refresh-access'),
    ]);
    if (token !== accessStore.accessToken || logoutInFlight || generation !== initializationGeneration) return;
    const next = await prepareAccessRefresh(info.roles ?? []);
    if (token !== accessStore.accessToken || logoutInFlight || generation !== initializationGeneration) return;
    const target = next.install(router, resetRoutes);
    accessStore.setAccessMenus(next.accessibleMenus);
    accessStore.setAccessRoutes(next.accessibleRoutes);
    if (target !== router.currentRoute.value.fullPath) await router.replace(target);
  }

  async function ensureAccessCodesLoaded(force = false) {
    const accessToken = accessStore.accessToken;
    if (logoutInFlight || !accessToken) {
      throw new Error('登录会话尚未就绪，请重新登录');
    }
    if (!force && initializationToken === accessToken && accessInitialization) {
      return accessInitialization;
    }

    // 每个身份只安装一次登录许可与共享目录；失败保留，不由路由循环重试。
    const tokenChanged =
      Boolean(initializationToken) && initializationToken !== accessToken;
    resetSessionInitialization();
    initializationToken = accessToken;
    const epoch = initializationGeneration;
    const assertCurrentSession = () => {
      if (
        logoutInFlight ||
        epoch !== initializationGeneration ||
        accessToken !== accessStore.accessToken
      ) {
        throw new Error('登录身份已变化，请重新登录');
      }
    };
    accessInitialization = Promise.resolve().then(async () => {
      const accessCodes =
        force ||
        tokenChanged ||
        shouldRefreshAuthorizedPermissions(accessStore.accessCodes)
          ? (await getAccessCodesApi()) || []
          : accessStore.accessCodes;
      assertCurrentSession();
      accessStore.setAccessCodes(accessCodes);
      installFields();
      assertCurrentSession();
      await initializeAdminSession();
      assertCurrentSession();
      return accessCodes;
    });
    return accessInitialization;
  }

  async function finishLoginWithAccessToken(
    accessToken: string,
    onSuccess?: () => Promise<void> | void,
  ) {
    revisions.clear();
    resetSessionInitialization();
    const { resetRoutes } = await import('../router');
    clearPreviousUserAccessState(accessStore, resetRoutes, () =>
      tabbarStore.$reset(),
    );
    userStore.setUserInfo(null);
    accessStore.setAccessToken(accessToken);

    // 先读取服务端首次改密状态；待改密会话不得请求权限和菜单。
    const userInfo = await fetchUserInfo();
    if (logoutInFlight || accessStore.accessToken !== accessToken) {
      throw new Error('登录身份已变化，请重新登录');
    }
    if (!userInfo) {
      throw new Error('无法读取当前登录用户信息');
    }
    userStore.setUserInfo(userInfo);
    if (mustChangeInitialPassword(userInfo)) {
      accessStore.setAccessCodes([]);
      accessStore.setIsAccessChecked(false);
      accessStore.setLoginExpired(false);
      await router.replace({
        path: INITIAL_PASSWORD_CHANGE_PATH,
        query: { tab: 'password' },
      });
      return userInfo;
    }

    const accessCodes = await ensureAccessCodesLoaded(true);
    if (logoutInFlight || accessStore.accessToken !== accessToken) {
      throw new Error('登录身份已变化，请重新登录');
    }
    accessStore.setAccessCodes(accessCodes);

    // 用户信息和权限码到位后再次撤销路由检查状态，避免旧账号未完成的异步路由生成回写其结果。
    accessStore.setIsAccessChecked(false);

    menuCheckPending.value = (userInfo as Record<string, unknown>).superAdmin === true;
    if (accessStore.loginExpired) {
      accessStore.setLoginExpired(false);
    } else {
      onSuccess
        ? await onSuccess?.()
        : await router.push(
            userInfo.homePath || preferences.app.defaultHomePath,
          );
    }

    if (userInfo?.realName) {
      notification.success({
        description: `${$t('authentication.loginSuccessDesc')}:${userInfo?.realName}`,
        duration: 2,
        message: $t('authentication.loginSuccess'),
      });
    }

    return userInfo;
  }

  function $reset() {
    initializeAgentSensitiveFields();
    menuCheckPending.value = false;
    revisions.clear();
    loginLoading.value = false;
  }

  return {
    $reset,
    authLogin,
    authLoginWithAccessToken,
    authLoginWithPasswordChallenge,
    captureSessionGuard,
    ensureAccessCodesLoaded,
    fetchUserInfo,
    observePermissionRevision,
    refreshPermissions,
    loginLoading,
    menuCheckPending,
    logout,
  };
});
