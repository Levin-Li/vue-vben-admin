import type { UserInfo } from '@vben/runtime/types';

import type { DataAttrFieldGrants } from '../../data-attr-policy';
import type { FieldValueGrants } from '../../shared/crud-field-value-scope';
import type { BackendMenuInfo } from './core/menu-route';

import { ResAuthorize, Service } from '../../api-authorize';
import { RequestService } from '../../request-service';
import { baseRequestClient, requestClient } from './request';

export type AuthorizedUserInfo = UserInfo & {
  canAccessAllOrg?: boolean;
  agentSensitiveFields?: string[];
  fieldGroupGrants?: DataAttrFieldGrants;
  fieldValueGrants?: FieldValueGrants;
};

export const ADMIN_UI_BASE_SETTING_KEY = 'admin-ui-base-setting';

export namespace RbacApi {
  export interface LoginParams {
    account?: string;
    loginVerifyChallengeId?: string;
    password?: string;
    verifyCode?: string;
    verifyCodeType?: string;
  }

  export interface PasswordLoginChallenge {
    challengeId: string;
    verifyCodeType?: 'Captcha' | 'Hmi' | 'Mfa';
  }

  export interface LoginOptions {
    enableInvitationRegister?: boolean;
    enableThirdLogin: boolean;
    enableThirdRegister: boolean;
    enableUserRegister: boolean;
  }

  export interface RegisterParams extends Record<string, any> {
    account?: string;
    password?: string;
    verifyCode?: string;
    verifyCodeType?: string;
  }

  export interface LoginResult {
    accessToken: string;
    refreshToken?: string;
    userInfo?: BackendUserInfo;
  }

  export interface AppClientParams {
    appId?: string;
    tenantId?: string;
  }

  export interface CaptchaParams extends AppClientParams {
    [key: string]: any;
    account: string;
  }

  export interface VerifyCodeParams extends AppClientParams {
    account?: string;
    verifyCodeType?: string;
  }

  export interface VerifyCodeResult {
    account?: string;
    code?: null | string;
    interactionData?: null | Record<string, any> | string;
    interactionDataType?: null | string;
    isMock?: boolean;
    isSuccessful?: boolean;
    mock?: boolean;
    successful?: boolean;
    type?: string;
  }

  export interface BackendUserInfo {
    [key: string]: any;
    avatar?: string;
    canAccessAllOrg?: boolean;
    email?: string;
    agentSensitiveFields?: string[];
    fieldGroupGrants?: DataAttrFieldGrants;
    fieldValueGrants?: FieldValueGrants;
    id?: string;
    loginName?: string;
    mustChangeInitialPassword?: boolean;
    name?: string;
    nickname?: string;
    roleList?: string[];
    telephone?: string;
    tenantId?: string;
  }

  export interface TenantSiteInfo {
    [key: string]: any;
    appAuthDomain?: null | string;
    copyright?: null | string;
    domain?: null | string;
    id?: null | string;
    logo?: null | string;
    mainImg?: null | string;
    name?: null | string;
    shortcutIcon?: null | string;
    siteInfo?: null | TenantSiteDisplayInfo;
    sysLogo?: null | string;
    sysName?: null | string;
    techSupport?: null | string;
    tenantId?: null | string;
    title?: null | string;
    titleImg?: null | string;
    uiExInfo?: null | Record<string, any>;
  }

  export interface TenantSiteDisplayInfo {
    bannerImg?: null | string;
    bigImg?: null | string;
    copyright?: null | string;
    logo?: null | string;
    mainImg?: null | string;
    shortcutIcon?: null | string;
    techSupport?: null | string;
    title?: null | string;
    titleImg?: null | string;
  }

  export interface TenantInfo extends TenantSiteInfo {
    appId?: null | string;
    appSecret?: null | string;
    balance?: null | number;
    encryptKey?: null | string;
    remainingLicenseCnt?: null | number;
  }

  export interface UpdateLoginInfoParams {
    avatar?: string;
    birthday?: Date | string;
    newEmail?: string;
    newEmailVerifyCode?: string;
    newLoginName?: string;
    newName?: string;
    newPwd?: string;
    newTelephone?: string;
    newTelephoneVerifyCode?: string;
    nickname?: string;
    oldPwd?: string;
    signature?: string;
    verifyCode?: string;
    verifyCodeType?: 'Bio' | 'Captcha' | 'Email' | 'Hmi' | 'Mfa' | 'Sms';
  }

  export interface CompleteInitialPasswordChangeParams {
    newPwd: string;
    oldPwd: string;
  }

  export interface AuthorizedOrgListParams {
    inType?: string[];
    inCategory?: string[];
    assembleTree?: boolean;
    rootOrgIdList?: string[];
  }

  export interface AuthorizedPlatformDomainOption {
    id: string;
    name: string;
  }

  export interface AuthorizedResourceModulesParams {
    isShowSysDefaultRes?: boolean;
  }

  export interface AuthorizedPermissionTreeParams {
    excludeRootNodeTypes?: string[];
  }

  export interface PermissionTreeNode {
    children?: PermissionTreeNode[];
    id: string;
    label?: null | string;
    name: string;
    nodeType: string;
    permissionExpr?: null | string;
    remark?: null | string;
  }

  export interface AuthorizedMenuListParams {
    loadAll?: boolean;
  }

  export interface AuthorizedControllerPathInfo {
    description?: null | string;
    name?: null | string;
    url?: null | string;
  }

  export interface AuthorizedControllerPathListParams {
    keyword?: string;
  }
}

type BackendUserInfo = RbacApi.BackendUserInfo;

function normalizeHomePath(homePath: unknown) {
  return typeof homePath === 'string' && homePath.trim()
    ? homePath.trim()
    : '/';
}

function normalizeUserInfo(data: BackendUserInfo): AuthorizedUserInfo {
  const username =
    data.loginName || data.email || data.telephone || data.id || 'unknown';
  const realName = data.name || data.nickname || username;

  return {
    ...data,
    avatar: data.avatar || '',
    desc: data.tenantId ? `租户：${data.tenantId}` : '平台管理用户',
    homePath: normalizeHomePath(data.homePath),
    realName,
    roles: data.roleList || [],
    token: '',
    userId: data.id || '',
    username,
  };
}

function normalizeAuthorizedOrgOptions(data: any[]): any[] {
  return data.filter(Boolean).map((item) => {
    const children =
      item.children || item.childList || item.subList || item.orgList || [];
    return {
      ...item,
      children: Array.isArray(children)
        ? normalizeAuthorizedOrgOptions(children)
        : undefined,
      label: item.name ?? item.label ?? item.id,
      value: item.id ?? item.value ?? item.code,
    };
  });
}

@Service({
  basePath: '/rbac',
  controllerClass: 'com.levin.oak.base.web.controller.rbac.RbacController',
  description: '授权管理',
  title: '授权管理',
  type: '通用数据-权限控制',
})
export class RbacService extends RequestService {
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '查询授权的控制器路径',
    ignored: true,
  })
  async authorizedControllerPathList(
    params: RbacApi.AuthorizedControllerPathListParams = {},
  ) {
    return requestClient.get<RbacApi.AuthorizedControllerPathInfo[]>(
      this.buildRequestPath('authorizedControllerPathList'),
      {
        params,
      },
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '完成初始密码修改',
    onlyRequireAuthenticated: true,
  })
  async completeInitialPasswordChange(
    data: RbacApi.CompleteInitialPasswordChangeParams,
  ) {
    return requestClient.post<null>(
      this.buildRequestPath('completeInitialPasswordChange'),
      data,
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '完成密码登录验证码挑战',
    ignored: true,
  })
  async completePasswordLogin(data: RbacApi.LoginParams) {
    return requestClient.post<RbacApi.LoginResult>(
      this.buildRequestPath('loginVerifyChallenge/complete'),
      data,
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取授权的组织选项',
    onlyRequireAuthenticated: true,
  })
  async fetchAuthorizedOrgOptions(
    params: RbacApi.AuthorizedOrgListParams = {},
  ) {
    const data = await this.fetchAuthorizedOrgTree(params);
    return normalizeAuthorizedOrgOptions(data);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取授权的组织列表',
    onlyRequireAuthenticated: true,
  })
  async fetchAuthorizedOrgTree(params: RbacApi.AuthorizedOrgListParams = {}) {
    const { rootOrgIdList, ...restParams } = params;
    return requestClient.get<any[]>(
      this.buildRequestPath('authorizedOrgList'),
      {
        params: {
          assembleTree: true,
          ...restParams,
          ...(rootOrgIdList ? { rootOrgIdList } : {}),
        },
      },
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取指定租户授权组织列表',
    onlyRequireAuthenticated: true,
  })
  async fetchAuthorizedOrgTreeByTenant(tenantId: string, filters: RbacApi.AuthorizedOrgListParams = {}) {
    const options = {
      params: { ...filters, tenantId, assembleTree: true },
      __skipGlobalUserOrgContext: true,
    };
    return requestClient.get<any[]>(this.buildRequestPath('authorizedOrgListByTenant'), options);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取授权的纯树形资源权限',
    onlyRequireAuthenticated: true,
  })
  async fetchAuthorizedPermissionTree(
    params: RbacApi.AuthorizedPermissionTreeParams = {},
  ) {
    return requestClient.get<RbacApi.PermissionTreeNode[]>(
      this.buildRequestPath('authorizedPermissionTree'),
      {
        params,
      },
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取当前用户可选的平台领域',
    onlyRequireAuthenticated: true,
  })
  async fetchAuthorizedPlatformDomainOptions(keyword = '') {
    const items = await requestClient.get<
      RbacApi.AuthorizedPlatformDomainOption[]
    >(this.buildRequestPath('authorizedPlatformDomainList'), {
      params: keyword.trim() ? { keyword: keyword.trim() } : {},
    });
    return Array.isArray(items)
      ? items.map((item) => ({
          label: String(item.name || item.id),
          value: String(item.id),
        }))
      : [];
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取授权的树形资源权限',
    onlyRequireAuthenticated: true,
  })
  async fetchAuthorizedResourceModules(
    params: RbacApi.AuthorizedResourceModulesParams = {},
  ) {
    return requestClient.get<any[]>(
      this.buildRequestPath('authorizedResList'),
      {
        params: {
          isShowSysDefaultRes: false,
          ...params,
        },
      },
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取授权的资源权限列表',
    onlyRequireAuthenticated: true,
  })
  async getAccessCodes() {
    return requestClient.get<string[]>(
      this.buildRequestPath('authorizedPermissionList'),
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取授权的菜单列表',
    onlyRequireAuthenticated: true,
  })
  async getAuthorizedMenuList(params: RbacApi.AuthorizedMenuListParams = {}) {
    return requestClient.get<BackendMenuInfo[]>(
      this.buildRequestPath('authorizedMenuList'),
      {
        params: {
          loadAll: false,
          ...params,
        },
      },
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '验证码图片链接',
    ignored: true,
  })
  getCaptchaUrl(params: RbacApi.CaptchaParams) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        search.set(key, String(value));
      }
    }
    const query = search.toString();
    const path = this.buildRequestPath('captcha');
    return query ? `${path}?${query}` : path;
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取公开登录选项',
    ignored: true,
  })
  async getLoginOptions() {
    return baseRequestClient.get<RbacApi.LoginOptions>(
      this.buildRequestPath('loginOptions'),
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取租户信息',
    ignored: true,
  })
  async getTenantInfo() {
    return baseRequestClient.get<RbacApi.TenantInfo>(
      this.buildRequestPath('tenantInfo'),
      {
        __silentError: true,
      } as any,
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取租户站点信息',
    ignored: true,
  })
  async getTenantSiteInfo() {
    return baseRequestClient.get<RbacApi.TenantSiteInfo>(
      this.buildRequestPath('tenantSiteInfo'),
      {
        __silentError: true,
      } as any,
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '用户信息',
    onlyRequireAuthenticated: true,
  })
  async getUserInfo() {
    const data = await requestClient.get<BackendUserInfo>(
      this.buildRequestPath('userInfo'),
    );
    return normalizeUserInfo(data);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '获取验证码',
    ignored: true,
  })
  async getVerifyCode(params: RbacApi.VerifyCodeParams) {
    return baseRequestClient.post<RbacApi.VerifyCodeResult>(
      this.buildRequestPath('getVerifyCode'),
      params,
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '用户登录',
    ignored: true,
  })
  async login(data: RbacApi.LoginParams) {
    return requestClient.post<RbacApi.LoginResult>(
      this.buildRequestPath('login'),
      data,
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '用户登出',
    ignored: true,
  })
  async logout() {
    return requestClient.get(this.buildRequestPath('logout'), {
      withCredentials: true,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '用户注册并登录',
    ignored: true,
  })
  async register(data: RbacApi.RegisterParams) {
    return baseRequestClient.post<RbacApi.LoginResult>(
      this.buildRequestPath('register'),
      data,
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '创建密码登录验证码挑战',
    ignored: true,
  })
  async startPasswordLogin(data: RbacApi.LoginParams) {
    return requestClient.post<RbacApi.PasswordLoginChallenge>(
      this.buildRequestPath('loginVerifyChallenge'),
      data,
    );
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '通用数据-权限控制',
    action: '修改登录信息',
    onlyRequireAuthenticated: true,
  })
  async updateLoginInfo(data: RbacApi.UpdateLoginInfoParams) {
    return requestClient.put<null>(
      this.buildRequestPath('updateLoginInfo'),
      data,
    );
  }
}

export const rbacService = new RbacService();
