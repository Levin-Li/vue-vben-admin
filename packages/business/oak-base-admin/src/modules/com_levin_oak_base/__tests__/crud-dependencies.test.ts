import { expect, it } from 'vitest';
import { oakBaseAdminBackendRouteMappings as mappings } from '../backend-route-mappings';
it('客户列表权限包含关联选项和字典，导出独立', () => {
  const page = mappings.find((m) => m.path === '/clob/V1/Customer')!;
  expect(page.requireAuthorizations).toEqual(
    expect.arrayContaining([
      'com.levin.oak.base:业务数据-客户::查询列表',
      'com.levin.oak.base:通用数据-字典::通过编码查看详情',
      'com.levin.oak.base:业务数据-法律主体::查询列表',
    ]),
  );
  expect(
    page.operations?.find((op) => op.opName === 'export')
      ?.requireAuthorizations,
  ).toContain('com.levin.oak.base:业务数据-客户::查询列表');
  expect(page.requireAuthorizations?.some((s) => s.includes('导出'))).toBe(
    false,
  );
});

it('已同步的页面和未发布的依赖可以区分，歧义时不推测', async () => {
  const { auditMenuDependencies } =
    await import('@levin/admin-framework/framework-commons/shared/menu-dependency-audit');
  const page = mappings.find((m) => m.path === '/clob/V1/Customer')!;
  const menu = {
    id: 'test',
    name: 'test',
    nodeType: 'Menu' as const,
    remark: page.path,
  };
  const resourcePermissions = page.requireAuthorizations!.map(
    (permissionExpr) => ({ ...menu, permissionExpr }),
  );
  expect(auditMenuDependencies(menu, [], [page]).missing).toContain(
    'com.levin.oak.base:通用数据-字典::通过编码查看详情',
  );
  expect(
    auditMenuDependencies({ ...menu, resourcePermissions }, [], [page]),
  ).toEqual({ checked: true, source: page.sourceFilePath, missing: [] });
  const action = {
    ...menu,
    nodeType: 'Action' as const,
    permissionExpr: 'test:export',
  };
  expect(
    auditMenuDependencies({ ...menu, resourcePermissions }, [action], [page])
      .missing,
  ).toContain('com.levin.oak.base:业务数据-客户::查询列表');
  expect(auditMenuDependencies(menu, [], [page, page]).checked).toBe(false);
});

it('租户插件设置只登记一次，助手能核对服务插件查询依赖', async () => {
  const { auditMenuDependencies } =
    await import('@levin/admin-framework/framework-commons/shared/menu-dependency-audit');
  const path = '/clob/V1/TenantPluginSetting';
  expect(mappings.filter((item) => item.path === path)).toHaveLength(1);
  const result = auditMenuDependencies(
    { id: 'test', name: '_clob_V1_TenantPluginSetting', nodeType: 'Menu', remark: path },
    [],
    mappings,
  );
  expect(result.checked).toBe(true);
  expect(result.missing).toContain('com.levin.oak.base:专家数据-服务插件::查询列表');
});
