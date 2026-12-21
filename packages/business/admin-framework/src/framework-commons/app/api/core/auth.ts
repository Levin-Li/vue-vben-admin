import type { RbacApi } from '../rbac-service';

import { baseRequestClient } from '@levin/admin-framework/framework-commons/app/api/request';

import { rbacService } from '../rbac-service';

export namespace AuthApi {
  export type LoginParams = RbacApi.LoginParams;
  export type LoginOptions = RbacApi.LoginOptions;
  export type PasswordLoginChallenge = RbacApi.PasswordLoginChallenge;
  export type LoginResult = RbacApi.LoginResult;
  export type RefreshTokenResult =
    | string
    | { accessToken?: string; data?: string };
  export type UpdateLoginInfoParams = RbacApi.UpdateLoginInfoParams;
  export type CompleteInitialPasswordChangeParams =
    RbacApi.CompleteInitialPasswordChangeParams;
  export type VerifyCodeParams = RbacApi.VerifyCodeParams;
  export type VerifyCodeResult = RbacApi.VerifyCodeResult;
}

export async function loginApi(data: AuthApi.LoginParams) {
  return rbacService.login(data);
}

export async function startPasswordLoginApi(data: AuthApi.LoginParams) {
  return rbacService.startPasswordLogin(data);
}

export async function completePasswordLoginApi(data: AuthApi.LoginParams) {
  return rbacService.completePasswordLogin(data);
}

/**
 * 刷新accessToken。
 * 注意：当前后端 com.levin.oak.base.web.controller.rbac.RbacController 没有 refresh 映射。
 */
export async function refreshTokenApi(): Promise<AuthApi.RefreshTokenResult> {
  return baseRequestClient.post(
    rbacService.buildRequestPath('refresh'),
    {
      withCredentials: true,
    },
  );
}

export async function getVerifyCodeApi(params: AuthApi.VerifyCodeParams) {
  return rbacService.getVerifyCode(params);
}

export async function updateLoginInfoApi(data: AuthApi.UpdateLoginInfoParams) {
  return rbacService.updateLoginInfo(data);
}

export async function completeInitialPasswordChangeApi(
  data: AuthApi.CompleteInitialPasswordChangeParams,
) {
  return rbacService.completeInitialPasswordChange(data);
}

export async function logoutApi() {
  return rbacService.logout();
}

export async function getUserInfoApi() {
  return rbacService.getUserInfo();
}

export async function getAccessCodesApi() {
  return rbacService.getAccessCodes();
}

export async function getLoginOptionsApi(): Promise<AuthApi.LoginOptions> {
  return rbacService.getLoginOptions();
}
