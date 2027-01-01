import { describe, expect, it } from 'vitest';
import { buildMenuRoutes } from '@levin/admin-framework/framework-commons/app/api/core/menu-route';

import { oakBaseAdminBackendRouteMappings } from '../backend-route-mappings';
import { createOakBaseAdminModule } from '../module';
import { oakBaseAdminPageMap } from '../page-map';
import { omitReportMenu } from '../views/report-view/report-menu-visibility';

describe('报表中心导航', () => {
  it.each([
    ['ReportDataSource', '报表数据源', { export:'查询列表', create: '新增', update: '更新', delete: '删除',
      syncMetadata: '更新', tableModel: '查看详情', testConnection: '查看详情' }],
    ['ReportDataset', '报表数据集', { draft:'查看详情', history:'查看详情', export:'查询列表', createBasic: '新增', updateBasic: '更新', save: '更新', delete: '删除',
      submit: '提交审核', approve: '审核通过', reject: '审核拒绝', offline: '下线', online: '发布', restore: '发布' }],
    ['ReportDefinition', '报表定义', { getDraft:'查看详情', createBasic: '新增', updateBasic: '更新', saveDraft: '更新', deleteDraft: '删除',
      startDraft: '更新', history: '历史版本', saveAndSubmit: '提交审核', approveAndOnline: '审核通过', submitReview: '提交审核', approveReview: '审核通过', rejectReview: '审核拒绝', offline: '下线', online: '发布', rollbackPublished: '发布' }],
  ] as const)('%s 路由从真实服务登记业务操作和对应权限', (resource, type, actions) => {
    const mapping = oakBaseAdminBackendRouteMappings.find((item) => item.path === `/clob/V1/${resource}`);
    const ops = mapping?.operations ?? [];
    expect(ops.map((op) => op.opName).sort()).toEqual(Object.keys(actions).sort());
    for (const [method, action] of Object.entries(actions)) {
      expect(ops.find((op) => op.opName === method)).toMatchObject({
        apiMethods: [method === 'export' ? 'list' : method],
        requireAuthorizations: [`com.levin.oak.base:平台数据-${type}::${action}`,
          ...(resource === 'ReportDataset' && method === 'updateBasic' ? [`com.levin.oak.base:平台数据-${type}::查看详情`] : [])],
      });
    }
  });

  it('标准管理路由不注册旧页面地址', () => {
    const group = createOakBaseAdminModule().routes?.[0]?.children?.find((item) => item.meta?.title === '报表中心');
    for (const path of [
      '/clob/V1/ReportDataSource',
      '/clob/V1/ReportDataset',
      '/clob/V1/ReportDefinition',
    ]) {
      expect(group?.children?.find((item) => item.path === path)?.alias).toBeUndefined();
    }
  });
  it('共享数据集归属报表中心并使用独立页面', () => {
    const mapping = oakBaseAdminBackendRouteMappings.find((item) => item.path === '/clob/V1/ReportDataset');
    expect(mapping).toMatchObject({ resource: 'ReportDataset', title: '数据集管理', menuGroup: { title: '报表中心' }, viewPath: '/system/com_levin_oak_base/report-shared-dataset/index.vue' });
    expect(oakBaseAdminPageMap['/system/com_levin_oak_base/report-shared-dataset/index.vue']).toBeTypeOf('function');
  });
  it('数据源管理作为独立页面归属报表中心', () => {
    const mapping = oakBaseAdminBackendRouteMappings.find((item) => item.path === '/clob/V1/ReportDataSource');
    expect(mapping).toMatchObject({ resource: 'ReportDataSource', title: '数据源管理', menuGroup: { title: '报表中心' }, viewPath: '/system/com_levin_oak_base/report-data-source/index.vue' });
    expect(oakBaseAdminPageMap['/system/com_levin_oak_base/report-data-source/index.vue']).toBeTypeOf('function');
  });
  it('独立设计页面归属报表中心且不作为普通菜单展示', () => {
    const path = '/clob/V1/ReportDesigner';
    const mapping = oakBaseAdminBackendRouteMappings.find((item) => item.path === path);
    expect(mapping).toMatchObject({ hideInMenu: true, onlyRequireAuthenticated: true,
      menuGroup: { title: '报表中心', path: '/clob/V1/index/groups/报表中心' },
      sourceFilePath: 'modules/com_levin_oak_base/views/report-designer/index.vue',
      viewPath: '/system/com_levin_oak_base/report-designer/index.vue' });
    const group = createOakBaseAdminModule().routes?.[0]?.children?.find((item) => item.meta?.title === '报表中心');
    const route = group?.children?.find((item) => item.path === path);
    expect(route?.name).toBe(path.replaceAll('/', '_'));
    expect(route?.meta?.hideInMenu).toBe(true);
    expect(oakBaseAdminPageMap['/system/com_levin_oak_base/report-designer/index.vue']).toBeTypeOf('function');
  });
  it('使用独立分组和准确的页面源码映射', () => {
    const path = '/clob/V1/ReportDefinition';
    const root = createOakBaseAdminModule().routes?.[0];
    const group = root?.children?.find(
      (item) => item.meta?.title === '报表中心',
    );
    expect(group?.children?.find((item) => item.path === path)?.name).toBe(
      path.replaceAll('/', '_'),
    );
    const mapping = oakBaseAdminBackendRouteMappings.find(
      (item) => item.path === path,
    );
    expect(mapping).toMatchObject({
      resource: 'ReportDefinition',
      sourceFilePath:
        'modules/com_levin_oak_base/views/report-center/index.vue',
      viewPath: '/system/com_levin_oak_base/report-center/index.vue',
      menuGroup: { title: '报表中心', path: '/clob/V1/index/groups/报表中心' },
    });
    expect(mapping).not.toHaveProperty('name');
    expect(
      oakBaseAdminPageMap['/system/com_levin_oak_base/report-center/index.vue'],
    ).toBeTypeOf('function');
  });

  it('具体报表菜单复用隐藏的运行页映射并保留报表中心归属', () => {
    const mapping = oakBaseAdminBackendRouteMappings.find(
      (item) => item.path === '/clob/V1/ReportView',
    );
    expect(mapping).toMatchObject({
      hideInMenu: true,
      onlyRequireAuthenticated: true,
      sourceFilePath: 'modules/com_levin_oak_base/views/report-view/index.vue',
      viewPath: '/system/com_levin_oak_base/report-view/index.vue',
      menuGroup: { parentPath: '/clob/V1/index/groups/报表中心', path: '/clob/V1/index/groups/报表中心/报表', title: '报表' },
      menuInstancePath: { prefix: '/menu/report', parameter: 'reportId' },
    });
    expect(oakBaseAdminPageMap['/system/com_levin_oak_base/report-view/index.vue']).toBeTypeOf('function');
  });

  it('服务端生成的报表菜单可按实际路由精确隐藏，其他菜单保留', () => {
    const mapping = oakBaseAdminBackendRouteMappings.find((item) => item.path === '/clob/V1/ReportView')!;
    const menus = buildMenuRoutes([{ id: 'reports', path: '/reports', children: [
      { id: 'report-a', path: '/clob/V1/ReportView/0123456789abcdef0123456789abcdef',
        viewPath: mapping.viewPath, params: { reportId: 'a' }, pageType: 'LocalPage', actionType: 'TabPanel' },
      { id: 'report-b', path: '/clob/V1/ReportView/abcdef0123456789abcdef0123456789',
        viewPath: mapping.viewPath, params: { reportId: 'b' }, pageType: 'LocalPage', actionType: 'TabPanel' },
    ] }], [mapping]);
    const group = menus.find((item) => item.path === '/reports')!;
    expect(group.children?.map((item) => item.path)).toEqual(['/menu/report/a', '/menu/report/b']);
    type RouteNode = { path: string; children?: RouteNode[] };
    const filtered = omitReportMenu<RouteNode>([{ path: '/reports', children: group.children!.map((item) => ({ path: item.path })) }], '/menu/report/a');
    expect(filtered[0]?.children?.map((item) => item.path)).toEqual(['/menu/report/b']);
  });

  it('同一报表被多个菜单绑定时不注册可访问的实例路由', () => {
    const mapping = oakBaseAdminBackendRouteMappings.find((item) => item.path === '/clob/V1/ReportView')!;
    const routes = buildMenuRoutes([{ id: 'reports', path: '/reports', children: [
      { id: 'one', path: '/clob/V1/ReportView/0123456789abcdef0123456789abcdef', viewPath: mapping.viewPath,
        params: { reportId: 'same' }, pageType: 'LocalPage', actionType: 'TabPanel' },
      { id: 'two', path: '/clob/V1/ReportView/abcdef0123456789abcdef0123456789', viewPath: mapping.viewPath,
        params: { reportId: 'same' }, pageType: 'LocalPage', actionType: 'TabPanel' },
    ] }], [mapping]);
    const children = routes.find((item) => item.path === '/reports')!.children!;
    expect(children.every((item) => item.path !== '/menu/report/same' && item.meta?.hideInMenu === true)).toBe(true);
  });
});
