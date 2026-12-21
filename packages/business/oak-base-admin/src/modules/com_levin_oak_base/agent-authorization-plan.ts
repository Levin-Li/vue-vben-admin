import { auditMenuDependencies } from '@levin/admin-framework/framework-commons/shared/menu-dependency-audit';
import type { PermissionTreeNode as Node } from '@levin/admin-framework/framework-commons/shared/data-permission-types';
import {
  projectOperationPermission,
  updateApiScopedGrant,
} from '@levin/admin-framework/framework-commons/shared/api-scoped-grant';

export type Inputs = Record<string, unknown>;
export const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
export const same = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

export function changeSet(current: string[], items: string[], remove: boolean) {
  if (!items.length || items.some((x) => !x)) throw Error('没有明确的授权项');
  return remove
    ? current.filter((x) => !items.includes(x))
    : [...new Set([...current, ...items])];
}

export function unique<T>(items: T[], name: string): T {
  if (items.length !== 1)
    throw Error(
      items.length
        ? name + '不唯一，请指定准确 ID'
        : name + '不存在或当前账号不可见',
    );
  return items[0]!;
}
export function treeRows(
  tree: Node[],
  parents: Node[] = [],
): { node: Node; parents: Node[] }[] {
  return tree.flatMap((node) => [
    { node, parents },
    ...treeRows(node.children || [], [...parents, node]),
  ]);
}
const named = (n: Node, name: string) =>
  [n.id, n.name, n.label, n.remark].includes(name);
const exact = (x: string) =>
  !!x && x.split(':').length === 4 && !/[*\r\n]/.test(x) && !x.startsWith('@');
export function safeRead(expression: string) {
  const action = expression.split(':')[3] ?? '';
  if (expression === 'com.levin.oak.base:通用数据-字典::通过编码查看详情') return true;
  return (
    exact(expression) &&
    /^(查询|查看|读取|获取|选择|搜索|通过编码查看)/.test(action) &&
    !/[|,]|删除|导出|凭据|密码|密钥|授权码/.test(action)
  );
}
export function missingReadBack(
  expected: string[],
  observed: string[],
  approved: string[],
) {
  const absent = expected.filter((value) => !observed.includes(value));
  if (
    !absent.length ||
    observed.some((value) => !expected.includes(value)) ||
    !absent.every((value) => approved.includes(value) && safeRead(value))
  )
    return [];
  return absent;
}
const deps = (node: Node) =>
  (node.resourcePermissions || []).map((n) => n.permissionExpr || '');
export function pagePlan(tree: Node[], args: Inputs, original: string[]) {
  const rows = treeRows(tree);
  const page = str(args.page);
  const { node, parents } = unique(
    rows.filter(
      (r) =>
        r.node.nodeType === 'Menu' &&
        r.node.permissionExpr &&
        page &&
        named(r.node, page),
    ),
    '菜单',
  );
  const actions = (node.children || []).filter(
    (c) => c.nodeType === 'Action' && c.permissionExpr,
  );
  const names = str(args.operations)
    .split(/[,，、]/)
    .map((x) => x.trim())
    .filter(Boolean);
  const selected = names.map((name) =>
    unique(
      actions.filter((n) => named(n, name)),
      '页面操作 ' + name,
    ),
  );
  const audit = auditMenuDependencies(node,selected);
  if(audit.missing.length && args.mode !== 'remove' && args.mode !== 'inspect')
    throw Error('当前页面有 '+audit.missing.length+' 项依赖没有同步或不可转授。请先在上传页面路由中合并权限依赖，再核对目标角色');
  const owners = [
    ...parents.filter((p) => p.permissionExpr && p.nodeType === 'Menu'),
    node,
    ...selected,
  ];
  const primary = owners.map((n) => n.permissionExpr!);
  const dependencies = [...new Set(owners.flatMap(deps))];
  if (![...primary, ...dependencies].every(exact))
    throw Error('权限依赖不完整或包含通配权限，请在角色管理中核对');
  const projection = original.map(projectOperationPermission);
  const missing = dependencies.filter((x) => !projection.includes(x));
  const removing = args.mode === 'remove';
  if (removing) {
    // 仅移除明确指定的入口，保留共享接口和来源不明的历史授权。
    const drop = selected.length
      ? selected.map((n) => n.permissionExpr!)
      : [node.permissionExpr!];
    return {
      values: changeSet(original, drop, true),
      missing: [],
      audit,
      menuId: node.id,
      expected: drop,
      actions,
      dependencies,
    };
  }
  const additions = primary.filter((x) => !projection.includes(x));
  if (args.mode === 'repair' && missing.some((x) => !safeRead(x)))
    throw Error('仅自动补齐已登记的必要读取，其他权限请单独分配');
  if (args.mode === 'repair' && additions.length)
    throw Error('目标尚未获授该入口，修复不能新增未指定的业务操作');
  return {
    values: [...new Set([...original, ...additions, ...missing])],
    missing,
    audit,
    menuId: node.id,
    expected: [...primary, ...dependencies],
    actions,
    dependencies,
  };
}

export function fieldPlan(tree: Node[], args: Inputs, original: string[]) {
  const resource = str(args.resource),
    action = str(args.operation),
    field = str(args.field);
  if (!resource || !action || !field)
    throw Error('请指定资源、接口操作和字段组或枚举字段');
  const candidates = treeRows(tree).filter(
    ({ node, parents }) =>
      node.nodeType === 'Action' &&
      node.permissionExpr &&
      !parents.some((p) => p.nodeType === 'Menu') &&
      named(node, action) &&
      parents.some((p) => named(p, resource)),
  );
  const node = unique(candidates, '接口操作').node;
  const op = node.permissionExpr!;
  if (!exact(op) || !original.some((x) => projectOperationPermission(x) === op))
    throw Error('请先单独授予具体接口操作，不能通过字段配置增加操作权限');
  const remove = args.mode === 'remove';
  return updateApiScopedGrant(original, op, (grant) => {
    if (args.kind === 'group') {
      const group = unique(
        (node.attrGroups || []).filter((g) => g.name === field),
        '字段组',
      );
      return {
        ...grant,
        groups: changeSet(
          grant.groups,
          [group.name.replaceAll(/\s+/gu, '')],
          remove,
        ),
      };
    }
    const attr = unique(
      (node.dataAttrs || []).filter(
        (a) =>
          [a.name, a.attribute].includes(field) && a.sourceKind && a.sourceKey,
      ),
      '受控字段',
    );
    const value = unique(
      attr.values.filter((v) => [v.name, v.label].includes(str(args.value))),
      '允许值',
    );
    const key = attr.sourceKind + '#' + attr.sourceKey + '#' + attr.attribute;
    const values = changeSet(grant.values[key] || [], [value.name], remove);
    if (!values.length)
      throw Error('移除最后一个允许值可能扩大范围，请在原页面核对');
    return { ...grant, values: { ...grant.values, [key]: values } };
  });
}

export function scopeToken(args: Inputs) {
  const id = str(args.value);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(id))
    throw Error('仅支持明确的组织、租户或领域 ID，不接受通配和脚本');
  return args.kind === 'org'
    ? id + '|' + (args.children === true ? 'SelfAndAllChild' : 'Self')
    : id;
}
