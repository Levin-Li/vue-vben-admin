import type {
  PermissionTreeNode,
  RbacModuleNode,
} from './data-permission-types';

import { RbacPermissionMatchUtils } from '../rbac-permission-match';
import {
  parseApiScopedGrant,
  projectOperationPermission,
} from './api-scoped-grant';

export function mergeUnmappedPermissions(
  selected: string[],
  unmapped: string[],
) {
  return [...new Set([...selected, ...unmapped].filter(Boolean))];
}

export function removePermissionValue(
  permissions: string[],
  permissionToRemove: string,
) {
  return permissions.filter((item) => item !== permissionToRemove);
}

export function collectPermissionValues(checkedPermissions: string[]) {
  const scopedOperations = new Set(
    checkedPermissions.flatMap((permission) => {
      try {
        const grant = parseApiScopedGrant(permission);
        return grant ? [grant.operation] : [];
      } catch {
        return [];
      }
    }),
  );
  return [
    ...new Set(
      checkedPermissions.filter(
        (permission) => permission && !scopedOperations.has(permission),
      ),
    ),
  ];
}

export function collectKnownPermissionValues(modules: RbacModuleNode[]) {
  const values = new Set<string>();
  for (const moduleItem of modules) {
    for (const typeItem of moduleItem.typeList || []) {
      for (const resourceItem of typeItem.resList || []) {
        for (const actionItem of resourceItem.actionList || []) {
          if (actionItem.permissionExpr) values.add(actionItem.permissionExpr);
          for (const group of actionItem.attrGroups || []) {
            if (group.permissionExpr) values.add(group.permissionExpr);
          }
        }
      }
    }
  }
  return values;
}

export function collectKnownPermissionTreeValues(nodes: PermissionTreeNode[]) {
  const values = new Set<string>();
  for (const node of nodes) {
    if (node.permissionExpr) values.add(node.permissionExpr);
    if (node.wildcardOperation) values.add(node.wildcardOperation);
    for (const attribute of node.dataAttrs || []) {
      for (const value of attribute.values || []) {
        if (value.permissionExpr) values.add(value.permissionExpr);
      }
    }
    for (const group of node.attrGroups || []) {
      if (group.permissionExpr) values.add(group.permissionExpr);
      if (
        node.permissionExpr &&
        group.entityScope &&
        group.legacyPermissionExpr
      )
        values.add(group.legacyPermissionExpr);
    }
    for (const childValue of collectKnownPermissionTreeValues([
      ...(node.children || []),
      ...(node.resourcePermissions || []),
    ]))
      values.add(childValue);
  }
  return values;
}

export function splitMappedAndUnmappedPermissions(
  value: string[],
  modules: RbacModuleNode[],
  permissionTree: PermissionTreeNode[] = [],
) {
  const treeValues = collectKnownPermissionTreeValues(permissionTree);
  const knownValues =
    treeValues.size > 0 ? treeValues : collectKnownPermissionValues(modules);
  const scoped = value.filter((permission) => {
    try {
      const grant = parseApiScopedGrant(permission);
      return !!grant && knownValues.has(grant.operation);
    } catch {
      return false;
    }
  });
  const scopedPatterns = scoped.map((permission) =>
    projectOperationPermission(permission),
  );
  const projected = value.map((permission) =>
    projectOperationPermission(permission),
  );
  const known = [...knownValues];
  const direct = new Set(value);
  const scopedSet = new Set(scoped);
  const mapped = known.filter(
    (permissionExpr) =>
      RbacPermissionMatchUtils.simpleMatchList(permissionExpr, projected) &&
      (direct.has(permissionExpr) ||
        !scopedPatterns.some((pattern) =>
          RbacPermissionMatchUtils.simpleMatchList(permissionExpr, [pattern]),
        )),
  );
  const unmapped = value.filter(
    (permission) =>
      !scopedSet.has(permission) &&
      !known.some((permissionExpr) =>
        RbacPermissionMatchUtils.simpleMatchList(permissionExpr, [permission]),
      ),
  );
  return { mapped: [...new Set([...mapped, ...scoped])], unmapped };
}
