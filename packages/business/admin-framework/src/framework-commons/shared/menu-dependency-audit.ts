import type { AdminBackendRouteMapping } from '../module-contract';
import type { PermissionTreeNode } from './data-permission-types';

import { getEnabledFrontendModules } from '../app/options';
import { toPathRouteName } from '../page-registry';

// 本地声明只用于检查缺口，不能把服务器没有发布或当前管理员不可转授的权限直接并入角色。
export function auditMenuDependencies(
  menu: PermissionTreeNode,
  actions: PermissionTreeNode[] = [],
  mappings: AdminBackendRouteMapping[] = getEnabledFrontendModules().flatMap(
    (module) => module.backendRouteMappings || [],
  ),
) {
  const matches = mappings.filter(
    (item) =>
      item.path === menu.remark || toPathRouteName(item.path) === menu.name,
  );
  if (matches.length !== 1) return { checked: false, missing: [] as string[] };
  const mapping = matches[0]!;
  const missing = new Set<string>();
  function compare(owner: PermissionTreeNode, expected: string[] = []) {
    const present = new Set(
      owner.resourcePermissions?.map((node) => node.permissionExpr),
    );
    for (const expression of expected)
      if (!present.has(expression)) missing.add(expression);
  }
  compare(menu, mapping.requireAuthorizations);
  for (const action of actions) {
    const key = action.permissionExpr?.split(':').at(-1);
    const spec = mapping.operations?.find((item) => item.opName === key);
    if (spec) compare(action, spec.requireAuthorizations);
  }
  return {
    checked: true,
    source: mapping.sourceFilePath,
    missing: [...missing],
  };
}

export function staleMenuLabels(tree: PermissionTreeNode[]) {
  const result = new Set<string>();
  function visit(nodes: PermissionTreeNode[]) {
    for (const node of nodes) {
      if (
        node.nodeType === 'Menu' &&
        auditMenuDependencies(
          node,
          node.children?.filter((n) => n.nodeType === 'Action'),
        ).missing.length
      )
        result.add(node.label || node.name);
      if (node.children) visit(node.children);
    }
  }
  visit(tree);
  return [...result];
}
