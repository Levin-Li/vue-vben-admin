import type { SelectOption } from '../../api';

import { fetchOptions } from '../../api';
import {
  currentGlobalDomainIds,
  globalDomainContextMultiple,
  onGlobalDomainContextChange,
} from '../global-domain-context-state';
import {
  currentGlobalOrgIds,
  currentGlobalOwnerIds,
  currentGlobalTenantId,
  globalOrgContextMultiple,
  isGlobalUserOrgContextEnabled,
  onGlobalUserOrgContextChange,
} from '../global-org-context-state';
import { registerAdminSessionInitializer } from '../session-resources';

let generation = 0;

// 与 HTTP 注入规则一致：领域始终生效，租户、组织和个人范围只在开关启用时生效。
function contextKey() {
  const enabled = isGlobalUserOrgContextEnabled();
  const header = (values: readonly unknown[], multiple: boolean) =>
    values.length > 0 ? [multiple, multiple ? values : values[0]] : null;
  return JSON.stringify([
    enabled ? currentGlobalTenantId.value || null : null,
    header(currentGlobalDomainIds.value, globalDomainContextMultiple.value),
    enabled
      ? header(currentGlobalOrgIds.value, globalOrgContextMultiple.value)
      : null,
    enabled
      ? header(currentGlobalOwnerIds.value, globalOrgContextMultiple.value)
      : null,
  ]);
}

// 范围变化撤销在途结果，不触发请求。
let context = contextKey();
let contextGeneration = 0;
function syncContext() {
  const current = contextKey();
  if (current !== context) {
    context = current;
    contextGeneration++;
  }
  return current;
}
onGlobalDomainContextChange(syncContext);
onGlobalUserOrgContextChange(syncContext);

registerAdminSessionInitializer('role-options', {
  // 角色不在登录时预取；此登记只负责退出和换号时撤销页面缓存。
  load: () => Promise.resolve(),
  clear: () => {
    ++generation;
  },
});

/** 每个 Vue 页面实例创建独立加载器；仅合并本实例内相同的在途请求。 */
export function createPageRoleOptionsLoader() {
  const pendingOptions = new Map<string, Promise<SelectOption[]>>();
  return (keyword?: string, pageKey?: string, moduleBase?: string) =>
    loadRoleOptions(keyword, pageKey, moduleBase, pendingOptions);
}

/** 无页面实例的调用不跨调用保留角色结果。 */
export function getSessionRoleOptions(
  keyword?: string,
  pageKey?: string,
  moduleBase?: string,
) {
  return loadRoleOptions(keyword, pageKey, moduleBase, new Map());
}

async function loadRoleOptions(
  keyword?: string,
  pageKey = typeof window === 'undefined' ? '/' : window.location.pathname,
  moduleBase = '/com.levin.oak.base/V1/api',
  pageOptions = new Map<string, Promise<SelectOption[]>>(),
) {
  const request = generation;
  const scope = syncContext();
  const scopeGeneration = contextGeneration;
  const search = String(keyword || '').trim();
  const params = {
    codeForKey: false,
    pageIndex: 1,
    pageSize: 500,
    ...(search ? { containsName: search } : {}),
  };
  const normalizedModuleBase = moduleBase.trim().replace(/\/$/, '');
  const cacheKey = JSON.stringify([
    pageKey,
    normalizedModuleBase,
    params,
    scope,
    request,
    scopeGeneration,
  ]);
  let pending = pageOptions.get(cacheKey);
  if (!pending) {
    pending = Promise.resolve()
      .then(() => {
        syncContext();
        if (request !== generation || scopeGeneration !== contextGeneration) {
          if (pageOptions.get(cacheKey) === pending)
            pageOptions.delete(cacheKey);
          return [];
        }
        return fetchOptions(
          '/Role/listUserRoleCode',
          'label',
          'value',
          params,
          normalizedModuleBase,
        );
      })
      .then(
        (options) => {
          syncContext();
          if (request === generation && scopeGeneration === contextGeneration)
            return options;
          // HTTP 安全拦截器是异步的，切换中发出的请求不能归入旧范围缓存。
          if (pageOptions.get(cacheKey) === pending)
            pageOptions.delete(cacheKey);
          return [];
        },
        // 失败本次返回空值；结束后释放在途项，允许下次重试。
        () => {
          syncContext();
          if (
            (request !== generation || scopeGeneration !== contextGeneration) &&
            pageOptions.get(cacheKey) === pending
          )
            pageOptions.delete(cacheKey);
          return [];
        },
      )
      .finally(() => {
        if (pageOptions.get(cacheKey) === pending) pageOptions.delete(cacheKey);
      });
    pageOptions.set(cacheKey, pending);
  }
  const options = await pending;
  syncContext();
  if (request !== generation || scopeGeneration !== contextGeneration)
    return [];
  return options.map((item) => ({ ...item }));
}
