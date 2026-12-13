import { useAccessStore, useUserStore } from '@vben/runtime/stores';

import RbacPermissionMatchUtils from './rbac-permission-match';
import { isSuperAdminUser } from './shared/user-identity';

type PermissionValue = null | string | string[] | undefined;

function normalizePermissionValue(permission: PermissionValue): string[] {
  if (!permission) {
    return [];
  }

  return (Array.isArray(permission) ? permission : [permission])
    .map((item) => String(item || '').trim())
    .filter(Boolean);
}

function deduplicate(list: string[]) {
  return [...new Set(list.filter(Boolean))];
}

export function matchRbacPermissionList(
  requirePermission: string,
  ownerPermissions: string[],
) {
  if (!String(requirePermission || '').trim()) {
    return true;
  }

  return RbacPermissionMatchUtils.simpleMatchList(
    requirePermission,
    ownerPermissions,
  );
}

export function isPageReloadNavigation() {
  if (typeof window === 'undefined' || !window.performance) {
    return false;
  }

  const [navigationEntry] = performance.getEntriesByType(
    'navigation',
  ) as PerformanceNavigationTiming[];

  return navigationEntry?.type === 'reload';
}

export function shouldRefreshAuthorizedPermissions(accessCodes: string[]) {
  return accessCodes.length === 0 || isPageReloadNavigation();
}

export function useRbacAccess() {
  const accessStore = useAccessStore();
  const userStore = useUserStore();

  function hasRole(code: string) {
    if (!code?.trim()) return false;
    const user = userStore.userInfo;
    return [user?.roles, user?.roleList].some(
      (roles) =>
        Array.isArray(roles) &&
        roles.some((role) =>
          typeof role === 'string'
            ? role === code
            : (role?.code ?? role?.roleCode) === code,
        ),
    );
  }

  function hasPermission(permission: PermissionValue) {
    const permissions = deduplicate(normalizePermissionValue(permission));

    if (permissions.length === 0) {
      return true;
    }

    if (isSuperAdminUser(userStore.userInfo)) {
      return true;
    }

    const ownerPermissions = accessStore.accessCodes || [];

    return permissions.some((item) => {
      return matchRbacPermissionList(item, ownerPermissions);
    });
  }

  function hasAllPermissions(permission: PermissionValue) {
    const permissions = deduplicate(normalizePermissionValue(permission));

    if (permissions.length === 0) {
      return true;
    }

    return permissions.every((item) => hasPermission(item));
  }

  return {
    hasAllPermissions,
    hasPermission,
    hasRole,
  };
}
