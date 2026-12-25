import type { RequestClientOptions } from '@vben/runtime/request';
import { assertAgentRequest } from '../../agent-operation-policy';
import { isAiOperationMarked } from '../../ai-operation-marker';

import { useAppConfig } from '@vben/runtime/hooks';
import {
  errorMessageResponseInterceptor,
  RequestClient,
} from '@vben/runtime/request';
import { useAccessStore } from '@vben/runtime/stores';

import { preferences } from '@vben-core/foundation/preferences';

import { useAuthStore } from '@levin/admin-framework/framework-commons/app/store';

/**
 * 该文件可自行根据业务逻辑进行调整
 */
import {
  assertDataAttrSessionReady,
  dataAttrRequestPath,
  isDataAttrPolicyReady,
} from '../../data-attr-policy';
import {
  currentGlobalDomainIds,
  globalDomainContextMultiple,
} from '../global-domain-context-state';
import {
  currentGlobalOrgIds,
  currentGlobalOwnerIds,
  currentGlobalTenantId,
  globalOrgContextMultiple,
  isGlobalUserOrgContextEnabled,
} from '../global-org-context-state';
import { getApiErrorMessage, showApiErrorMessage } from './api-error-message';
import {
  createSessionRecheck,
  createSessionRecovery,
  isExplicitSessionExpired,
} from './auth-session-recheck';
import { createDynamicVerifyCodeInterceptor } from './dynamic-verify-code';
import { createMultipartRequestInterceptor } from './multipart-request';
import { emitApiRequestEvent } from './request-events';
import { unwrapServiceResp } from './service-resp';
import {
  importCryptoKey,
  isAnonymousRbacCryptoPath,
  rememberNegotiatedCryptoPath,
  rememberNegotiatedSignaturePath,
  resolveMinuteByNonce,
  shouldEncryptClientRequest,
  shouldRetryCryptoNegotiation,
  shouldRetrySignatureNegotiation,
  shouldSignClientRequest,
} from './url-acl-crypto';

const GLOBAL_CONTEXT_HEADERS = [
  'X-Oak-Tenant-Id',
  'X-Oak-Domain-Id',
  'X-Oak-Domain-Id-List',
  'X-Oak-Org-Id',
  'X-Oak-Org-Id-List',
  'X-Oak-Owner-Id',
  'X-Oak-Owner-Id-List',
] as const;

// 清理调用方提供的上下文头；HTTP 头名称不区分大小写。
function clearGlobalContextHeaders(headers: Record<string, any>) {
  const names = new Set(
    GLOBAL_CONTEXT_HEADERS.map((name) => name.toLowerCase()),
  );
  for (const key of Object.keys(headers)) {
    if (names.has(key.toLowerCase())) {
      if (typeof headers.delete === 'function') headers.delete(key);
      else Reflect.deleteProperty(headers, key);
    }
  }
}

function explicitContextIds(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error('请求上下文标识列表无效');
  const ids = value.map((item) => {
    if (
      typeof item !== 'string' ||
      !item ||
      /[,\s]/u.test(item) ||
      [...item].some(
        (char) =>
          (char.codePointAt(0) ?? 0) < 32 || char.codePointAt(0) === 127,
      )
    ) {
      throw new Error('请求上下文标识无效');
    }
    return item;
  });
  if (new Set(ids).size !== ids.length) throw new Error('请求上下文标识重复');
  return ids;
}

function setContextHeader(
  headers: Record<string, any>,
  single: string,
  list: string,
  values: string[],
  multiple: boolean,
  formatListValue: (values: string[]) => string = JSON.stringify,
) {
  Reflect.deleteProperty(headers, single);
  Reflect.deleteProperty(headers, list);
  if (values.length === 0) return;
  headers[multiple ? list : single] = multiple
    ? formatListValue(values)
    : values[0];
}

const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);
const REQUEST_TIMEOUT_MS = 180_000;

function isClientCryptoRequest(config: any) {
  return shouldEncryptClientRequest(config?.url, window.location.hostname);
}

function isClientSignatureRequest(config: any) {
  return shouldSignClientRequest(config?.url, window.location.hostname);
}

function base64(bytes: Uint8Array) {
  return btoa(String.fromCodePoint(...bytes));
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join(
    '',
  );
}

function responseHeader(headers: any, name: string) {
  if (typeof headers?.get === 'function') {
    return headers.get(name) || headers.get(name.toLowerCase());
  }
  return headers?.[name] || headers?.[name.toLowerCase()];
}

async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

async function cryptoKey(domain: string, minute: number, source: string) {
  return importCryptoKey(domain, source, minute);
}

function configuredAppId() {
  return import.meta.env.VITE_URL_ACL_APP_ID?.trim() || '';
}

function resolveClientCryptoSource(forceAnonymous = false) {
  const appSecret = import.meta.env.VITE_URL_ACL_APP_SECRET?.trim();
  if (appSecret) return appSecret;
  if (forceAnonymous) return navigator.userAgent;
  return useAccessStore().accessToken || navigator.userAgent;
}

/** 仅明确的邀请公开 POST 可免会话；相邻业务及 OAuth 绑定仍须已有会话。 */
function isPublicInvitationRequest(config: any) {
  if (String(config?.method || 'GET').toUpperCase() !== 'POST') return false;
  const path = String(config?.url || '');
  try {
    // Axios 对绝对 URL 忽略 baseURL；相对 URL 则受 baseURL 的目标源约束。
    const target = /^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(path)
      ? new URL(path, window.location.origin)
      : new URL(String(config?.baseURL || '/'), window.location.origin);
    if (target.origin !== window.location.origin) return false;
  } catch {
    return false;
  }
  const route = dataAttrRequestPath(path, config?.baseURL).split('?')[0];
  if (
    route === '/com.levin.oak.base/V1/api/InvitationRegister/preview' ||
    route === '/com.levin.oak.base/V1/api/InvitationRegister/redeem'
  )
    return true;
  if (
    route !== '/oauth/transactions' &&
    route !== '/oauth/invitationRedeemOAuth'
  )
    return false;
  // 只认可邀请用途的明确载荷；协商重试必须检查保留的原始明文。
  let payload = config?.__urlAclPlainData ?? config?.data;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      return false;
    }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    return false;
  return route === '/oauth/transactions'
    ? payload.purpose === 'INVITE' &&
        typeof payload.invitationToken === 'string' &&
        !!payload.invitationToken.trim()
    : typeof payload.token === 'string' &&
        !!payload.token.trim() &&
        typeof payload.transactionId === 'string' &&
        !!payload.transactionId.trim();
}

/** 仅精确匿名接口使用未登录材料；登录页的后续本人接口必须携带新签发的 token。 */
function isAnonymousCryptoContext(config: any) {
  return (
    isClientCryptoRequest(config) &&
    (isAnonymousRbacCryptoPath(config?.url) ||
      isPublicInvitationRequest(config))
  );
}

async function hmacSha256(keyBytes: Uint8Array<ArrayBuffer>, content: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(content)),
  );
}

async function verifyClientResponseSignature(response: any) {
  const headers = response?.headers || {};
  const timestamp = responseHeader(headers, 'X-UrlAcl-Timestamp');
  const nonce = responseHeader(headers, 'X-UrlAcl-Nonce');
  const bodyHash = responseHeader(headers, 'X-UrlAcl-Body-Sha256');
  const signature = responseHeader(headers, 'X-UrlAcl-Signature');
  if (!timestamp && !nonce && !bodyHash && !signature) return response;
  if (!timestamp || !nonce || !bodyHash || !signature) {
    throw new Error('响应签名字段不完整');
  }
  const domain = window.location.hostname.toLowerCase();
  const rawBody =
    typeof response.data === 'string'
      ? response.data
      : JSON.stringify(response.data);
  const actualHash = hex(await sha256(new TextEncoder().encode(rawBody)));
  if (actualHash !== bodyHash) throw new Error('响应签名摘要不匹配');
  const minute = Math.floor(Number(timestamp) / 60_000);
  const source =
    response?.config?.__urlAclSignatureSource ||
    response?.config?.__urlAclCryptoSource ||
    resolveClientCryptoSource(isAnonymousCryptoContext(response?.config));
  const signingKey = await sha256(
    new TextEncoder().encode(`${domain}\n${source}\n${minute}`),
  );
  const expected = hex(
    await hmacSha256(signingKey, `${timestamp}\n${nonce}\n${bodyHash}`),
  );
  if (expected !== signature) throw new Error('响应签名校验失败');
  return response;
}

async function encryptClientRequest(config: any) {
  // 保存原始业务载荷，协商响应触发重发时不能复用 Axios 已转换的字符串请求体。
  if (!Reflect.has(config, '__urlAclPlainData')) {
    config.__urlAclPlainData = config.data;
  }

  if (!isClientCryptoRequest(config) || config.__urlAclCrypto) return config;
  const domain = window.location.hostname.toLowerCase();
  const minute = Math.floor(Date.now() / 60_000);
  const anonymousCryptoContext = isAnonymousCryptoContext(config);
  const source = resolveClientCryptoSource(anonymousCryptoContext);
  const encoder = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = encoder.encode(JSON.stringify(config.data ?? {}));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await cryptoKey(domain, minute, source),
    body,
  );
  config.data = base64(new Uint8Array(cipher));
  config.headers ||= {};
  // 登录、注册和匿名租户上下文不能携带历史登录态；否则服务端会按 token、
  // 客户端却按匿名 User-Agent 派生密钥，造成 AES-GCM 校验失败。
  if (anonymousCryptoContext) {
    Reflect.deleteProperty(config.headers, 'Authorization');
    Reflect.deleteProperty(config.headers, 'authorization');
  }
  config.headers['Content-Type'] = 'text/plain';
  config.headers['X-UrlAcl-Crypto-Algorithm'] = 'AES_GCM';
  config.headers['X-UrlAcl-Crypto-Iv'] = base64(iv);
  config.headers['X-UrlAcl-Crypto-Nonce'] = hex(
    await sha256(encoder.encode(`${minute}\n${domain}`)),
  );
  const appId = configuredAppId();
  if (appId) config.headers['X-UrlAcl-App-Id'] = appId;
  config.__urlAclCrypto = true;
  config.__urlAclCryptoSource = source;
  return config;
}

/** 对协商命中的请求生成与服务端原始明文体一致的 URL ACL 签名。 */
async function signClientRequest(config: any) {
  if (!isClientSignatureRequest(config) || config.__urlAclSignature) {
    return config;
  }

  // 加密与签名同时要求时，签名绑定解密后会交给 URL ACL 的原始 JSON 正文。
  const bodyData = config.__urlAclCrypto
    ? config.__urlAclPlainData
    : config.data;
  const body =
    typeof bodyData === 'string' ? bodyData : JSON.stringify(bodyData ?? {});
  const domain = window.location.hostname.toLowerCase();
  const source = resolveClientCryptoSource(
    isAnonymousCryptoContext(config) || isPublicInvitationRequest(config),
  );
  const timestamp = String(Date.now());
  const nonce = crypto.randomUUID();
  const bodyHash = hex(await sha256(new TextEncoder().encode(body)));
  const minute = Math.floor(Number(timestamp) / 60_000);
  const signingKey = await sha256(
    new TextEncoder().encode(`${domain}\n${source}\n${minute}`),
  );

  config.headers ||= {};
  const appId = configuredAppId();
  if (appId) config.headers['X-UrlAcl-App-Id'] = appId;
  config.headers['X-UrlAcl-Timestamp'] = timestamp;
  config.headers['X-UrlAcl-Nonce'] = nonce;
  config.headers['X-UrlAcl-Body-Sha256'] = bodyHash;
  config.headers['X-UrlAcl-Signature'] = hex(
    await hmacSha256(signingKey, `${timestamp}\n${nonce}\n${bodyHash}`),
  );
  config.__urlAclSignature = true;
  config.__urlAclSignatureSource = source;
  return config;
}

/** 加密完成后再按原始明文体签名，两个协商路径始终复用这一个公共入口。 */
async function secureClientRequest(config: any) {
  assertAgentRequest(config.url, config.method, config.baseURL);
  if (config.headers) {
    for (const key of Object.keys(config.headers))
      if (key.toLowerCase() === 'x-levin-ai-operation') Reflect.deleteProperty(config.headers, key);
  }
  if (isAiOperationMarked()) {
    config.headers ||= {};
    config.headers['X-Levin-AI-Operation'] = '1';
  }
  // 登录初始化只检查会话是否就绪，不为业务请求重复查询字段策略。
  const path = String(config.url || '');
  const route = dataAttrRequestPath(path, config.baseURL).split('?')[0] || '';
  // 只开放后端明确公开的登录目录，其他 OAuth 接口仍检查会话策略。
  const publicLoginCatalog =
    String(config.method || 'GET').toUpperCase() === 'GET' &&
    route === '/oauth/getSupportedPlatforms';
  const bootstrap =
    !isDataAttrPolicyReady() &&
    [
      'userInfo',
      'authorizedPermissionList',
      'logout',
      'completeInitialPasswordChange',
    ].some((name) => route === `/com.levin.oak.base/V1/api/rbac/${name}`);
  if (
    !bootstrap &&
    !publicLoginCatalog &&
    !isPublicInvitationRequest(config) &&
    !isAnonymousCryptoContext(config)
  ) {
    assertDataAttrSessionReady();
  }
  if (isPublicInvitationRequest(config) && config.headers) {
    Reflect.deleteProperty(config.headers, 'Authorization');
    Reflect.deleteProperty(config.headers, 'authorization');
  }
  return signClientRequest(await encryptClientRequest(config));
}

/** 重发时清除上次请求的协议状态，确保公共安全入口重新生成随机材料。 */
function resetSecurityRequestForRetry(config: any) {
  const headers = { ...config.headers };
  [
    'X-UrlAcl-Crypto-Algorithm',
    'X-UrlAcl-Crypto-Iv',
    'X-UrlAcl-Crypto-Nonce',
    'X-UrlAcl-Timestamp',
    'X-UrlAcl-Nonce',
    'X-UrlAcl-Body-Sha256',
    'X-UrlAcl-Signature',
  ].forEach((header) => Reflect.deleteProperty(headers, header));

  return {
    ...config,
    data: config.__urlAclPlainData,
    headers,
    __urlAclCrypto: false,
    __urlAclSignature: false,
  };
}

/** 协商只允许重发一次，避免服务端配置异常或中间代理篡改响应时形成请求循环。 */
function addCryptoNegotiationInterceptor(client: RequestClient) {
  client.addResponseInterceptor({
    rejected: async (error: any) => {
      const response = error?.response;
      const config = error?.config || response?.config;
      const required = responseHeader(
        response?.headers,
        'X-UrlAcl-Crypto-Required',
      );

      if (
        !shouldRetryCryptoNegotiation(
          required,
          config?.url,
          Boolean(config?.__urlAclCryptoNegotiationRetry),
        )
      ) {
        throw error;
      }

      // 仅以服务端协商头建立页面内记忆；密钥仍按每次请求的当前上下文重新派生。
      rememberNegotiatedCryptoPath(config.url, window.location.hostname);

      return client.instance.request({
        ...resetSecurityRequestForRetry(config),
        __urlAclCryptoNegotiationRetry: true,
      });
    },
  });
}

/** 签名协商与加密协商都优先于登录态处理，避免 428 被误判为会话过期。 */
function addSignatureNegotiationInterceptor(client: RequestClient) {
  client.addResponseInterceptor({
    rejected: async (error: any) => {
      const response = error?.response;
      const config = error?.config || response?.config;
      const required = responseHeader(
        response?.headers,
        'X-UrlAcl-Signature-Required',
      );

      if (
        !shouldRetrySignatureNegotiation(
          required,
          config?.url,
          Boolean(config?.__urlAclSignatureNegotiationRetry),
        )
      ) {
        throw error;
      }

      // 只记忆服务端明确协商的路径；每次重试都会重新生成时间戳和随机串。
      rememberNegotiatedSignaturePath(config.url, window.location.hostname);
      return client.instance.request({
        ...resetSecurityRequestForRetry(config),
        __urlAclSignatureNegotiationRetry: true,
      });
    },
  });
}

async function decryptClientResponse(response: any) {
  await verifyClientResponseSignature(response);
  const headers = response?.headers || {};
  const algorithm = responseHeader(headers, 'X-UrlAcl-Crypto-Algorithm');
  const nonce = responseHeader(headers, 'X-UrlAcl-Crypto-Nonce');
  const ivText = responseHeader(headers, 'X-UrlAcl-Crypto-Iv');
  if (
    !algorithm ||
    !nonce ||
    !ivText ||
    !response?.data ||
    typeof response.data.data !== 'string'
  )
    return response;
  const domain = window.location.hostname.toLowerCase();
  const minute = await resolveMinuteByNonce(nonce, domain);
  const source =
    response?.config?.__urlAclCryptoSource ||
    resolveClientCryptoSource(isAnonymousCryptoContext(response?.config));
  const decode = (text: string) =>
    Uint8Array.from(atob(text), (char) => char.codePointAt(0) ?? 0);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(ivText) },
    await cryptoKey(domain, minute, source),
    decode(response.data.data),
  );
  response.data.data = JSON.parse(new TextDecoder().decode(plain));
  return response;
}

function applyCommonInterceptors(client: RequestClient) {
  client.addRequestInterceptor({ fulfilled: secureClientRequest });
  client.addRequestInterceptor(createMultipartRequestInterceptor());
  client.addResponseInterceptor(createDynamicVerifyCodeInterceptor(client));

  client.addResponseInterceptor({
    fulfilled: (response: any) => {
      // 协商重试会在内部重新经过本响应链；外层收到的已解包结果无需重复解密。
      if (!response?.config) return response;

      return decryptClientResponse(response).then((decryptedResponse) => {
        response = decryptedResponse;
        const { config, data: responseData, status } = response;
        const revision = responseHeader(response.headers, 'X-Oak-Permission-Revision');
        const sentToken = config.headers?.Authorization;
        if (revision && sentToken && sentToken === useAccessStore().accessToken) {
          // 不等待刷新，避免本人信息请求在响应拦截器内等待自己。
          void useAuthStore().observePermissionRevision(sentToken, String(revision))
            ?.catch(() => console.warn('权限刷新未完成，将在后续响应重试'));
        }

        if (config.__dynamicVerifyKeepRaw) {
          emitApiRequestEvent({
            config,
            data: response,
            rawData: responseData,
            response,
          });
          return response;
        }
        if (config.responseReturn === 'raw') {
          emitApiRequestEvent({
            config,
            data: response,
            rawData: responseData,
            response,
          });
          return response;
        }

        try {
          if (status >= 200 && status < 400) {
            const data = unwrapServiceResp(responseData);
            emitApiRequestEvent({
              config,
              data,
              rawData: responseData,
              response,
            });
            return data;
          }

          throw Object.assign({}, response, { response });
        } catch (error) {
          // 解包业务失败时保留请求配置，以继承静默与单次提示覆盖设置。
          if (error && typeof error === 'object') {
            Object.assign(error, { config });
          }
          emitApiRequestEvent({
            config,
            error,
            rawData: responseData,
            response,
          });
          throw error;
        }
      });
    },
    rejected: (error: any) => {
      // 后端拒绝直接交给调用方，不清空会话快照或自动重放业务请求。
      emitApiRequestEvent({
        config: error?.config ?? error?.response?.config,
        error,
        rawData: error?.response?.data,
        response: error?.response,
      });
      return Promise.reject(error);
    },
  });

  client.addResponseInterceptor(
    errorMessageResponseInterceptor((_msg: string, error) => {
      if (
        error?.config?.__silentError ||
        error?.response?.config?.__silentError
      ) {
        return;
      }

      showApiErrorMessage(getApiErrorMessage(error), error);
    }),
  );
}

function createRequestClient(baseURL: string, options?: RequestClientOptions) {
  const client = new RequestClient({
    ...options,
    baseURL,
  });

  /**
   * 重新认证逻辑
   */
  async function doReAuthenticate() {
    console.warn('Access token or refresh token is invalid or expired. ');
    const accessStore = useAccessStore();
    const authStore = useAuthStore();
    accessStore.setAccessToken(null);
    if (
      preferences.app.loginExpiredMode === 'modal' &&
      accessStore.isAccessChecked
    ) {
      accessStore.setLoginExpired(true);
    } else {
      await authStore.logout(true, false, true);
    }
  }

  function formatToken(token: null | string) {
    return token || null;
  }

  // 只在会话确认失效后按既有配置尝试刷新。
  const recoverSession = createSessionRecovery({
    currentToken: () => useAccessStore().accessToken,
    refreshEnabled: () => preferences.app.enableRefreshToken,
    refresh: async () => {
      const { refreshTokenApi } = await import('./core/auth');
      const resp = await refreshTokenApi();
      return typeof resp === 'string'
        ? resp
        : resp?.data || resp?.accessToken || '';
    },
    setToken: (token) => useAccessStore().setAccessToken(token),
    reauthenticate: doReAuthenticate,
  });

  // 使用当前可信全局上下文，保持与本人信息正常请求一致。
  const probeSession = async (token: string) => {
    const headers: Record<string, any> = {
      Authorization: token,
      'Accept-Language': preferences.app.locale,
    };
    setContextHeader(
      headers,
      'X-Oak-Domain-Id',
      'X-Oak-Domain-Id-List',
      currentGlobalDomainIds.value,
      globalDomainContextMultiple.value,
    );
    if (isGlobalUserOrgContextEnabled()) {
      if (currentGlobalTenantId.value)
        headers['X-Oak-Tenant-Id'] = currentGlobalTenantId.value;
      setContextHeader(
        headers,
        'X-Oak-Org-Id',
        'X-Oak-Org-Id-List',
        currentGlobalOrgIds.value,
        globalOrgContextMultiple.value,
        (values) => values.join(','),
      );
      setContextHeader(
        headers,
        'X-Oak-Owner-Id',
        'X-Oak-Owner-Id-List',
        currentGlobalOwnerIds.value,
        globalOrgContextMultiple.value,
        (values) => values.join(','),
      );
    }
    try {
      return await baseRequestClient.instance.get('/rbac/userInfo', {
        headers,
        __silentError: true,
      } as any);
    } catch (error: any) {
      // Axios 的错误响应不会进入成功分支，必须先验证签名并解密后才能判定登录失效。
      if (error?.response) await decryptClientResponse(error.response);
      throw error;
    }
  };

  // 探测走独立客户端，避免用户信息 401 再次进入本拦截器。
  const recheck = createSessionRecheck({
    currentToken: () => useAccessStore().accessToken,
    probe: probeSession,
    reauthenticate: recoverSession,
  });

  // 重试再遇 401 时仍核验会话，但不能第二次刷新或重复重放。
  const recheckAfterRetry = createSessionRecheck({
    currentToken: () => useAccessStore().accessToken,
    probe: probeSession,
    reauthenticate: async (token) => {
      if (useAccessStore().accessToken === token) await doReAuthenticate();
      return undefined;
    },
  });

  // 请求头处理
  client.addRequestInterceptor({
    fulfilled: async (config) => {
      const accessStore = useAccessStore();

      // 匿名认证入口必须保持无 token：它们按 User-Agent 派生 URL ACL 密钥，
      // 不能在加密后又由公共认证拦截器补回历史 Authorization。
      if (
        isAnonymousCryptoContext(config) ||
        isPublicInvitationRequest(config)
      ) {
        Reflect.deleteProperty(config.headers, 'Authorization');
        Reflect.deleteProperty(config.headers, 'authorization');
      } else {
        config.headers.Authorization = formatToken(accessStore.accessToken);
      }
      config.headers['Accept-Language'] = preferences.app.locale;
      clearGlobalContextHeaders(config.headers);
      // 领域上下文独立于组织/用户覆盖，仍由全局状态提供。
      setContextHeader(
        config.headers,
        'X-Oak-Domain-Id',
        'X-Oak-Domain-Id-List',
        currentGlobalDomainIds.value,
        globalDomainContextMultiple.value,
      );
      // 组织范围是框架自定义请求选项，继续逐个校验来源标识。
      const scoped: typeof config & {
        __skipGlobalUserOrgContext?: boolean;
        __globalUserOrgContext?: { tenantId?:unknown;orgIds?:unknown;ownerIds?:unknown };
      } = config;
      const context = scoped.__globalUserOrgContext;
      const hasExplicitContext =
        context &&
        typeof context === 'object' &&
        ['tenantId', 'orgIds', 'ownerIds'].some((key) =>
          Object.hasOwn(context, key),
        );
      if (!scoped.__skipGlobalUserOrgContext && hasExplicitContext) {
        // 显式范围不继承顶部租户、组织或用户；服务端必须逐项授权。
        if (context.tenantId !== undefined) {
          config.headers['X-Oak-Tenant-Id'] = explicitContextIds([
            context.tenantId,
          ])[0];
        }
        if (context.orgIds !== undefined) {
          const orgIds = explicitContextIds(context.orgIds);
          if (orgIds.length > 0)
            config.headers['X-Oak-Org-Id-List'] = orgIds.join(',');
        }
        if (context.ownerIds !== undefined) {
          const ownerIds = explicitContextIds(context.ownerIds);
          if (ownerIds.length > 0)
            config.headers['X-Oak-Owner-Id-List'] = ownerIds.join(',');
        }
      } else if (
        !scoped.__skipGlobalUserOrgContext &&
        isGlobalUserOrgContextEnabled()
      ) {
        if (currentGlobalTenantId.value) {
          config.headers['X-Oak-Tenant-Id'] = currentGlobalTenantId.value;
        }
        setContextHeader(
          config.headers,
          'X-Oak-Org-Id',
          'X-Oak-Org-Id-List',
          currentGlobalOrgIds.value,
          globalOrgContextMultiple.value,
          (values) => values.join(','),
        );
        setContextHeader(
          config.headers,
          'X-Oak-Owner-Id',
          'X-Oak-Owner-Id-List',
          currentGlobalOwnerIds.value,
          globalOrgContextMultiple.value,
          (values) => values.join(','),
        );
      }
      return config;
    },
  });

  // 必须早于 401 登录态处理，协商加密不表示 token 失效。
  addCryptoNegotiationInterceptor(client);
  addSignatureNegotiationInterceptor(client);

  // 无令牌的并发请求共享同一次登录跳转。
  let anonymousRecovery: Promise<void> | undefined;
  // 业务 401 不是会话失效的充分证据；探测失败保持原请求错误。
  client.addResponseInterceptor({
    rejected: async (error: any) => {
      const config = error?.config ?? error?.response?.config;
      const current = useAccessStore().accessToken;
      const header =
        config?.headers?.get?.('Authorization') ??
        config?.headers?.Authorization ??
        config?.headers?.authorization;
      const path =
        dataAttrRequestPath(String(config?.url || ''), config?.baseURL).split(
          '?',
        )[0] || '';
      const publicPath =
        isAnonymousRbacCryptoPath(path) ||
        isAnonymousCryptoContext(config) ||
        isPublicInvitationRequest(config) ||
        /\/rbac\/(?:logout|refresh|login|loginVerifyChallenge)(?:\/|$)/.test(
          path,
        );
      if (
        error?.response?.status === 401 &&
        !current &&
        !header &&
        !publicPath
      ) {
        anonymousRecovery ??= doReAuthenticate().finally(() => {
          anonymousRecovery = undefined;
        });
        await anonymousRecovery;
      }
      if (
        error?.response?.status === 401 &&
        current &&
        header === current &&
        !isAnonymousRbacCryptoPath(path) &&
        !isAnonymousCryptoContext(config) &&
        !isPublicInvitationRequest(config)
      ) {
        let refreshed: string | undefined;
        if (/\/rbac\/userInfo$/.test(path)) {
          // 本人信息自身的错误响应同样必须先通过响应签名及解密校验。
          try {
            await decryptClientResponse(error.response);
          } catch {
            throw error;
          }
          if (
            isExplicitSessionExpired(error) &&
            useAccessStore().accessToken === current
          )
            refreshed = config.__isRetryRequest
              ? await recheckAfterRetry(current)
              : await recoverSession(current);
        } else if (
          !/\/rbac\/(?:logout|refresh|login|loginVerifyChallenge)(?:\/|$)/.test(
            path,
          )
        ) {
          refreshed = config.__isRetryRequest
            ? await recheckAfterRetry(current)
            : await recheck(current);
        }
        // 仅保留原有显式开启 refresh 的重试能力；不把旧会话请求发给新账号。
        if (
          refreshed &&
          useAccessStore().accessToken === refreshed &&
          !config.__isRetryRequest
        ) {
          // 加密或签名请求必须恢复明文并重新生成随机数，普通请求保留原始正文。
          const retry =
            config.__urlAclCrypto || config.__urlAclSignature
              ? resetSecurityRequestForRetry(config)
              : { ...config };
          retry.__isRetryRequest = true;
          return client.request(config.url, retry);
        }
      }
      throw error;
    },
  });

  applyCommonInterceptors(client);

  return client;
}

export const requestClient = createRequestClient(apiURL, {
  paramsSerializer: 'repeat',
  responseReturn: 'data',
  timeout: REQUEST_TIMEOUT_MS,
});

export const baseRequestClient = new RequestClient({
  baseURL: apiURL,
  paramsSerializer: 'repeat',
  responseReturn: 'data',
  timeout: REQUEST_TIMEOUT_MS,
});

addCryptoNegotiationInterceptor(baseRequestClient);
addSignatureNegotiationInterceptor(baseRequestClient);
applyCommonInterceptors(baseRequestClient);
