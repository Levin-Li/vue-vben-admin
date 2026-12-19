import { describe, expect, it } from 'vitest';
import { oakBaseAdminBackendRouteMappings as mappings } from '../backend-route-mappings';
import scan from '../generated-menu-permissions.json';

describe('编译扫描与菜单权限', () => {
  it('使用真实资源声明，不把只需登录的组织查询或角色分配加入基本权限', () => {
    const user = mappings.find((m) => m.path === '/clob/V1/User')!;
    expect(user.requireAuthorizations?.toSorted()).toEqual(
      [
        'com.levin.oak.base:通用数据-字典::通过编码查看详情',
        'com.levin.oak.base:系统数据-用户::查询列表',
        'com.levin.oak.base:系统数据-工作岗位::查询列表',
      ].toSorted(),
    );
    expect(
      user.operations?.find((op) => op.apiMethods.includes('assignRoles'))
        ?.requireAuthorizations,
    ).toContain('com.levin.oak.base:系统数据-用户::分配角色');
  });
  it('新增表单的专用下拉不影响基本权限', () => {
    const page = mappings.find((m) => m.path === '/clob/V1/EContract')!;
    expect(page.requireAuthorizations?.some((p) => /主体|模板/.test(p))).toBe(
      false,
    );
    expect(
      page.operations?.find((op) => op.apiMethods.includes('create'))
        ?.requireAuthorizations.length,
    ).toBeGreaterThan(1);
  });
  it('输出实际上传覆盖情况', () => {
    const pages = mappings.filter((m) => !m.hideInMenu);
    const report = pages.map((m) => ({
      path: m.path,
      source: m.sourceFilePath,
      basic: m.requireAuthorizations || [],
      ops:
        m.operations?.map((op) => [op.opName, op.requireAuthorizations]) || [],
    }));
    console.log(
      '路由统计',
      pages.length,
      report.filter((m) => m.basic.length).length,
      report.filter((m) => m.ops.length).length,
    );
    for (const m of pages) {
      const scanned = (scan as Record<string, Record<string, string[]>>)[
        m.sourceFilePath
      ];
      if (!m.onlyRequireAuthenticated && scanned?.basic?.length)
        expect(m.requireAuthorizations?.length, m.path).toBeGreaterThan(0);
      const grants = m.requireAuthorizations ?? [];
      expect(new Set(grants).size).toBe(grants.length);
    }
  });
});
