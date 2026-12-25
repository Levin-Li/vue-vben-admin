import { assertAgentRequest } from './agent-operation-policy';
import { isAiOperationMarked } from './ai-operation-marker';
import { denyUnknownRequest, dispatchRequest } from './page-action-scope';
import type { WorkflowMessageActionTarget } from './shared/user-message-target';

export interface AdminRequestClient {
  delete<T = any>(url: string, config?: Record<string, any>): Promise<T>;
  get<T = any>(url: string, config?: Record<string, any>): Promise<T>;
  post<T = any>(
    url: string,
    data?: any,
    config?: Record<string, any>,
  ): Promise<T>;
  put<T = any>(
    url: string,
    data?: any,
    config?: Record<string, any>,
  ): Promise<T>;
  request<T = any>(
    urlOrConfig: Record<string, any> | string,
    config?: Record<string, any>,
  ): Promise<T>;
  upload?<T = any>(
    url: string,
    data?: Record<string, any>,
    config?: Record<string, any>,
  ): Promise<T>;
}

export interface AdminUserMessage {
  actionTarget?: null | WorkflowMessageActionTarget;
  createTime?: string;
  id: string;
  priority?: string;
  readTime?: null | string;
  sourceId?: string;
  sourceType?: string;
  summary?: string;
  title?: string;
}

export interface AdminUserMessageService {
  list(params: {
    pageIndex: number;
    pageSize: number;
    unreadOnly: boolean;
  }): Promise<{
    items: AdminUserMessage[];
    totals: number;
  }>;
  markRead(data: { ids: string[] }): Promise<unknown>;
  unreadCount(): Promise<number>;
}

export interface AdminMenuSyncService {
  syncVersion?(): Promise<number>;
  syncMenu(data?: any, options?: any): Promise<any>;
}

export interface AdminI18nLabelSyncService {
  runtimeLabels?(data?: any, options?: any): Promise<any>;
  serverLabels?(params?: any, options?: any): Promise<any>;
  syncLabels(data?: any, options?: any): Promise<any>;
  uploadModuleLabels?(data?: any, options?: any): Promise<any>;
}

export interface AdminUserSecurityService {
  resetMfaSecretKey(data?: any, options?: any): Promise<any>;
  viewMyMfaQrCode(params?: any, options?: any): Promise<any>;
}

export interface AdminFrameworkRuntime {
  i18nLabelSyncService?: AdminI18nLabelSyncService;
  menuSyncService?: AdminMenuSyncService;
  requestClient: AdminRequestClient;
  userMessageService?: AdminUserMessageService;
  userSecurityService?: AdminUserSecurityService;
}

let runtime: AdminFrameworkRuntime | undefined;

function assertRuntime() {
  if (!runtime) {
    throw new Error(
      '@levin/admin-framework runtime is not configured. Call setAdminFrameworkRuntime() in the host app before mounting admin modules.',
    );
  }

  return runtime;
}

export function setAdminFrameworkRuntime(nextRuntime: AdminFrameworkRuntime) {
  runtime = nextRuntime;
}

export function getAdminFrameworkRuntime() {
  return assertRuntime();
}

export function getAdminRequestClient() {
  return assertRuntime().requestClient;
}

export function getAdminMenuSyncService() {
  return runtime?.menuSyncService;
}

export function getAdminI18nLabelSyncService() {
  return runtime?.i18nLabelSyncService;
}

export function getAdminUserMessageService() {
  return runtime?.userMessageService;
}

export function getAdminUserSecurityService() {
  return runtime?.userSecurityService;
}

// 通用传输不查询字段策略；页面读取会话快照，实际请求由服务端执行授权。
function agentRequestConfig(config?: Record<string, any>) {
  const raw = config?.headers;
  const headers: Record<string, any> = {};
  if (typeof raw?.forEach === 'function') raw.forEach((value: unknown, key: string) => { headers[key] = value; });
  else Object.assign(headers, typeof raw?.toJSON === 'function' ? raw.toJSON() : raw);
  for (const key of Object.keys(headers))
    if (key.toLowerCase() === 'x-levin-ai-operation') delete headers[key];
  if (isAiOperationMarked()) headers['X-Levin-AI-Operation'] = '1';
  if (!raw && !Object.keys(headers).length) return config;
  return { ...config, headers };
}
export const requestClient: AdminRequestClient = {
  async delete(url, config) {
    assertAgentRequest(url, 'DELETE', config?.baseURL);
    denyUnknownRequest();
    return getAdminRequestClient().delete(url, agentRequestConfig(config));
  },
  async get(url, config) {
    assertAgentRequest(url, 'GET', config?.baseURL);
    denyUnknownRequest();
    return getAdminRequestClient().get(url, agentRequestConfig(config));
  },
  async post(url, data, config) {
    assertAgentRequest(url, 'POST', config?.baseURL);
    denyUnknownRequest();
    return getAdminRequestClient().post(url, data, agentRequestConfig(config));
  },
  async put(url, data, config) {
    assertAgentRequest(url, 'PUT', config?.baseURL);
    denyUnknownRequest();
    return getAdminRequestClient().put(url, data, agentRequestConfig(config));
  },
  async request(urlOrConfig, config) {
    assertAgentRequest(urlOrConfig, (config as { method?: string })?.method || (urlOrConfig as { method?: string })?.method, config?.baseURL);
    return dispatchRequest(config, () => getAdminRequestClient().request(
      typeof urlOrConfig === 'string' ? urlOrConfig : agentRequestConfig(urlOrConfig)!,
      typeof urlOrConfig !== 'string' && config === undefined ? undefined : agentRequestConfig(config),
    ));
  },
  async upload(url, data, config) {
    assertAgentRequest(url, 'UPLOAD', config?.baseURL);
    denyUnknownRequest();
    const upload = getAdminRequestClient().upload;
    if (!upload) {
      throw new Error('The host requestClient does not support upload().');
    }

    return upload(url, data, agentRequestConfig(config));
  },
};
