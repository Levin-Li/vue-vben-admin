import type { DataAttrPolicy, DataAttrTarget } from './data-attr-policy';

import { computed, isReactive } from 'vue';

import { useAccessStore, useUserStore } from '@vben/runtime/stores';

import {
  fieldAllowed,
  getDataAttrPolicyEpoch,
  isDataAttrPolicyReady,
  loadDataAttrPolicyByOperation,
} from './data-attr-policy';
import { buildApiMethodPermissions } from './shared/crud-permissions';
import { useRbacAccess } from './rbac-access';
import {
  allowedFieldValues,
  assertValueScopeContract,
} from './shared/crud-field-value-scope';

export interface OperationPermission {
  canReadField(path: string): boolean;
  canWriteField(path: string): boolean;
  getAllowedValues(
    path: string,
    values?: Record<string, unknown>,
    requireCompleteContext?: boolean,
  ): Set<string> | undefined;
}

/** 业务页按操作异步准备一次，模板通过返回的句柄同步判断。不将前端结果用作服务端授权。 */
export function usePermission() {
  const access = useAccessStore();
  const user = useUserStore();
  const {
    hasPermission,
    hasAllPermissions,
    hasRole: matchesRole,
  } = useRbacAccess();
  let epoch = -1;
  let token: null | string | undefined;
  const cache = new Map<string, Promise<DataAttrPolicy>>();

  function hasRole(code: string) {
    return Boolean(access.accessToken && matchesRole(code));
  }

  function can(operation: string) {
    return Boolean(
      operation?.trim() &&
      access.accessToken &&
      user.userInfo &&
      hasPermission(operation),
    );
  }

  // 分配等敏感入口必须有明确的操作声明。无元数据不能按空权限配置处理。
  function canCall(service: object, method: string) {
    const [operation] = buildApiMethodPermissions(service, method);
    return !!operation && can(operation);
  }

  async function forMethod(service: object, method: string, target?: DataAttrTarget) {
    const [operation] = buildApiMethodPermissions(service, method);
    if (!operation || !can(operation)) throw new Error('当前操作未授权或缺少权限声明');
    return forOperation(operation, target);
  }

  async function forOperation(
    operation: string,
    target?: DataAttrTarget,
  ): Promise<OperationPermission> {
    const generation = getDataAttrPolicyEpoch();
    const identity = access.accessToken;
    if (generation !== epoch || token !== identity) {
      cache.clear();
      epoch = generation;
      token = identity;
    }
    // 一次准备后可供整张表复用。响应式依赖变化时重新匹配操作，仍逐次核对授权世代。
    const permitted =
      isReactive(access) && isReactive(user)
        ? computed(() => can(operation))
        : undefined;
    const active = () =>
      identity === access.accessToken &&
      generation === getDataAttrPolicyEpoch() &&
      isDataAttrPolicyReady() &&
      (permitted?.value ?? can(operation));
    let policy: DataAttrPolicy | undefined;
    if (active()) {
      const key = JSON.stringify([
        operation,
        target?.method.toUpperCase(),
        target?.path.split('?')[0],
        target?.contentType,
      ]);
      let pending = cache.get(key);
      if (!pending) {
        // 含动态记录 ID 的目标不能让长驻页面无限增长。
        if (cache.size >= 128) cache.clear();
        pending = loadDataAttrPolicyByOperation(operation, target);
        cache.set(key, pending);
        pending.catch(() => {
          if (cache.get(key) === pending) cache.delete(key);
        });
      }
      policy = await pending;
      if (!active()) throw new Error('当前授权已变化，请重新获取字段权限');
      if (!policy || policy.operation !== operation)
        throw new Error('接口目标与字段授权操作不一致');
    }
    let inputChecked = false;
    function allowed(direction: 'input' | 'output', path: string) {
      if (!policy || !path.trim() || !active()) return false;
      if (direction === 'input' && !inputChecked) {
        assertValueScopeContract(policy);
        inputChecked = true;
      }
      return fieldAllowed(policy, direction, path, true);
    }
    return {
      canReadField: (path) => allowed('output', path),
      canWriteField: (path) => allowed('input', path),
      getAllowedValues(path, values = {}, requireCompleteContext = false) {
        if (!policy || !allowed('input', path)) return new Set<string>();
        return allowedFieldValues(policy, path, values, requireCompleteContext);
      },
    };
  }

  return {
    // 只用于失效监听。授权决定始终由操作权限入口执行。
    permissionContext: () => JSON.stringify(access.accessCodes ?? []),
    can,
    canCall,
    forMethod,
    hasRole,
    hasPermission,
    hasAllPermissions,
    forOperation,
    async canReadField(
      operation: string,
      path: string,
      target?: DataAttrTarget,
    ) {
      return (await forOperation(operation, target)).canReadField(path);
    },
    async canWriteField(
      operation: string,
      path: string,
      target?: DataAttrTarget,
    ) {
      return (await forOperation(operation, target)).canWriteField(path);
    },
    async getAllowedValues(
      operation: string,
      path: string,
      values: Record<string, unknown> = {},
      requireCompleteContext = false,
      target?: DataAttrTarget,
    ) {
      return (await forOperation(operation, target)).getAllowedValues(
        path,
        values,
        requireCompleteContext,
      );
    },
  };
}
