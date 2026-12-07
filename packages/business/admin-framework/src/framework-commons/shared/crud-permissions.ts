import type { ServiceMeta } from '../api-authorize';
import type { CrudPageConfig } from './types';

import {
  getExplicitResAuthorizeMeta,
  getResAuthorizeMeta,
  getServiceMeta,
  hasResAuthorizeMeta,
} from '../api-authorize';

/** 只解析方法明确声明的资源权限，不从服务元数据猜测新的权限。 */
export function resolveApiMethodResourceExpression(
  service: null | object | undefined,
  method: object | undefined,
) {
  if (!hasResAuthorizeMeta(method)) return undefined;
  const meta = getResAuthorizeMeta(method);
  if (meta.ignored) return undefined;
  if (![meta.domain, meta.type, meta.res, meta.action].some((v) => v?.trim()))
    return undefined;

  const explicit = getExplicitResAuthorizeMeta(method);
  const serviceMeta = getServiceMeta(service);
  const methodDomain = explicit?.domain;
  const domain = methodDomain || serviceMeta.domain || '';
  if (domain.length > 0 && !domain.trim())
    throw new Error('资源权限 domain 不能仅包含空白字符');
  const methodType = explicit?.type;
  const effectiveType = methodType || serviceMeta.type;
  let type: string;
  if (effectiveType && !effectiveType.trim()) {
    type = serviceMeta.title || '';
    if (!type.trim())
      throw new Error('空白资源类型需要配置后端控制器标签 Service.title');
  } else {
    type = resolvePermissionType(effectiveType, serviceMeta);
  }
  return [domain, type, meta.res, meta.action].join(':');
}

type CrudOperation = 'create' | 'delete' | 'list' | 'retrieve' | 'update';

export function resolvePermissionType(
  authorizeType: string | undefined,
  serviceMeta: ServiceMeta,
) {
  const type = String(authorizeType || '').trim();
  const serviceType = String(serviceMeta.type || '').trim();

  if (!type) {
    return serviceType;
  }

  if (type.endsWith('-')) {
    const tagName = String(serviceMeta.title || '').trim();

    if (tagName) {
      return `${type}${tagName}`;
    }

    if (serviceType.startsWith(type)) {
      return serviceType;
    }
  }

  return type;
}

export function buildCrudOperationPermissions(
  config: CrudPageConfig,
  operation: CrudOperation,
) {
  return buildApiMethodPermissions(config.apiService, operation);
}

export function buildApiMethodPermissions(
  service: null | object | undefined,
  methodName: string,
) {
  const method =
    service &&
    typeof (service as Record<string, unknown>)[methodName] === 'function'
      ? ((service as Record<string, unknown>)[methodName] as object)
      : undefined;
  if (!hasResAuthorizeMeta(method)) return [];
  const authorizeMeta = getResAuthorizeMeta(method);

  if (authorizeMeta.ignored || authorizeMeta.onlyRequireAuthenticated) {
    return [];
  }

  const expression = resolveApiMethodResourceExpression(service, method);
  return expression ? [expression] : [];
}
