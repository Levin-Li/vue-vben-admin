import { it, expect } from 'vitest';
import type { PermissionTreeNode } from '@levin/admin-framework/framework-commons/shared/data-permission-types';
import {
  changeSet,
  fieldPlan,
  pagePlan,
  scopeToken,
  missingReadBack,
} from '../agent-authorization-plan';

const read = 'oak:客户::查询列表',
  operate = 'oak:页面操作:customer:新增',
  menu = 'oak:系统菜单:customer:展示';
const tree: PermissionTreeNode[] = [
  {
    nodeType: 'Menu',
    id: 'm',
    name: '客户管理',
    permissionExpr: menu,
    resourcePermissions: [
      { nodeType: 'Action', id: 'r', name: '查询', permissionExpr: read },
    ],
    children: [
      {
        nodeType: 'Action',
        id: 'c',
        name: '新增',
        permissionExpr: operate,
        resourcePermissions: [
          {
            nodeType: 'Action',
            id: 'w',
            name: '新增',
            permissionExpr: 'oak:客户::新增',
          },
        ],
      },
    ],
  },
  {
    nodeType: 'Resource',
    id: 'resource',
    name: '客户',
    children: [
      {
        nodeType: 'Action',
        id: 'read',
        name: '查询',
        permissionExpr: read,
        attrGroups: [
          { name: '联系方式', attributes: ['phone'], permissionExpr: 'group' },
        ],
        dataAttrs: [
          {
            name: '状态',
            attribute: 'state',
            sourceKind: 'enum',
            sourceKey: 'State',
            entityClass: 'Customer',
            values: [
              { name: 'Normal', label: '正常', permissionExpr: 'value' },
            ],
          },
        ],
      },
    ],
  },
];
it('只补已选目标的依赖，保留原授权，不擅自增加操作', () => {
  expect(
    pagePlan(tree, { page: '客户管理', mode: 'repair' }, [menu, 'old']).values,
  ).toEqual([menu, 'old', read]);
  expect(() =>
    pagePlan(tree, { page: '客户管理', mode: 'repair', operations: '新增' }, [
      menu,
    ]),
  ).toThrow();
  expect(
    pagePlan(tree, { page: '客户管理', operations: '新增' }, []).values,
  ).toEqual([menu, operate, read, 'oak:客户::新增']);
  expect(
    pagePlan(tree, { page: '客户管理', operations: '新增', mode: 'remove' }, [
      menu,
      operate,
      read,
    ]).values,
  ).toEqual([menu, read]);
  expect(() =>
    pagePlan([...tree, ...tree], { page: '客户管理' }, []),
  ).toThrow();
});
it('字段组和允许值仅使用明确操作的真实目录，已有字段规则不扩大', () => {
  const a = {
    resource: '客户',
    operation: '查询',
    field: '联系方式',
    kind: 'group',
  };
  expect(() => fieldPlan(tree, a, [])).toThrow();
  const groups = fieldPlan(tree, a, [read]);
  expect(groups[0]).toContain('联系方式');
  const values = fieldPlan(
    tree,
    { ...a, kind: 'values', field: '状态', value: '正常' },
    groups,
  );
  expect(values[0]).toContain('enum#State#state@Normal');
  expect(values[0]).toContain('联系方式');
  expect(() => fieldPlan(tree, { ...a, field: '密码' }, groups)).toThrow();
});
it('数据范围限定明确起点，拒绝通配和脚本，复制保留原角色', () => {
  expect(scopeToken({ kind: 'org', value: '123' })).toBe('123|Self');
  expect(scopeToken({ kind: 'org', value: '123', children: true })).toBe(
    '123|SelfAndAllChild',
  );
  for (const value of ['*', '_ALL_', '123|Groovy', ''])
    expect(() => scopeToken({ value })).toThrow();
  expect(changeSet(['x'], ['y', 'x'], false)).toEqual(['x', 'y']);
});

it('复查只补已确认的查询，不覆盖并发改动或新增写权限', () => {
  expect(missingReadBack([menu, read], [menu], [read])).toEqual([read]);
  expect(missingReadBack([menu, read], [menu, 'other'], [read])).toEqual([]);
  expect(missingReadBack([menu, read], [menu], [])).toEqual([]);
  expect(missingReadBack([menu, operate], [menu], [operate])).toEqual([]);
  expect(
    missingReadBack([menu, 'oak:客户::删除'], [menu], ['oak:客户::删除']),
  ).toEqual([]);
});
