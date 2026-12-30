import type { BackendMenuInfo } from '../menu-route';

import { describe, expect, it } from 'vitest';

import { buildMenuRoutes, convertMenuNodeForTest } from '../menu-route';

const testBackendRouteMappings = [
  {
    icon: 'lucide:shield-check',
    keepAlive: true,
    description: '角色管理',
    sourceFilePath: 'modules/com_levin_oak_base/views/role/index.vue',
    resource: 'Role',
    path: '/clob/V1/Role',
    title: '角色管理',
    viewPath: '/system/com_levin_oak_base/role/index.vue',
  },
  {
    icon: 'lucide:file-text',
    description: '文章管理',
    sourceFilePath: 'modules/com_levin_oak_base/views/article/index.vue',
    resource: 'Article',
    path: '/clob/V1/Article',
    title: '文章管理',
    viewPath: '/system/com_levin_oak_base/article/index.vue',
  },
  {
    icon: 'lucide:shield',
    description: '权限项定义',
    sourceFilePath:
      'modules/com_levin_oak_base/views/rbac-permission-item/index.vue',
    resource: 'RbacPermissionItem',
    path: '/clob/V1/RbacPermissionItem',
    title: '权限项定义',
    viewPath: '/system/com_levin_oak_base/rbac-permission-item/index.vue',
  },
  {
    icon: 'lucide:settings',
    description: '租户系统设置',
    sourceFilePath:
      'modules/com_levin_oak_base/views/setting-for-tenant/index.vue',
    resource: 'SettingForTenant',
    path: '/clob/V1/SettingForTenant',
    title: '租户系统设置',
    viewPath: '/system/com_levin_oak_base/setting-for-tenant/index.vue',
  },
];

describe('menu route conversion', () => {
  it('保留文档中心后台菜单和无菜单路由的页签复用配置', () => {
    const helpMapping = {
      description: '随包文档阅读',
      fullPathKey: false,
      icon: 'lucide:book-open',
      onlyRequireAuthenticated: true,
      path: '/clob/V1/HelpCenter',
      resource: 'HelpCenter',
      sourceFilePath: 'modules/com_levin_oak_base/views/help-center/index.vue',
      title: '文档中心',
      viewPath: '/system/com_levin_oak_base/help-center/index.vue',
    };
    const menuRoute = buildMenuRoutes(
      [{ pageType: 'LocalPage', path: helpMapping.path }],
      [helpMapping],
    ).find((route) => route.path === helpMapping.path);
    const fallbackRoute = buildMenuRoutes([], [helpMapping]).find(
      (route) => route.path === helpMapping.path,
    );

    expect(menuRoute?.meta?.fullPathKey).toBe(false);
    expect(fallbackRoute?.meta?.fullPathKey).toBe(false);
    expect(
      buildMenuRoutes([], testBackendRouteMappings).find(
        (route) => route.path === '/clob/V1/Article',
      )?.meta?.fullPathKey,
    ).toBeUndefined();
  });

  it('preserves declared CRUD tab caching without enabling it for other pages', () => {
    const role = convertMenuNodeForTest(
      { pageType: 'LocalPage', path: '/clob/V1/Role' },
      testBackendRouteMappings,
    );
    const article = convertMenuNodeForTest(
      { pageType: 'LocalPage', path: '/clob/V1/Article' },
      testBackendRouteMappings,
    );

    expect(role?.meta?.keepAlive).toBe(true);
    expect(article?.meta?.keepAlive).toBeUndefined();
  });

  it('保留路由显式关闭缓存，避免标准 CRUD 默认值覆盖', () => {
    const mapping = { ...testBackendRouteMappings[0]!, keepAlive: false };
    const route = convertMenuNodeForTest(
      { pageType: 'LocalPage', path: mapping.path }, [mapping],
    );
    expect(route?.meta?.keepAlive).toBe(false);
  });

  it('caches the parent RouteView of a cached CRUD page', () => {
    const root = convertMenuNodeForTest(
      {
        children: [
          {
            children: [{ pageType: 'LocalPage', path: '/clob/V1/Role' }],
            path: '/clob/V1/index',
          },
        ],
        path: '/',
      },
      testBackendRouteMappings,
    );
    const parent = root?.children?.[0];

    expect(parent?.component).toBe('RouteView');
    expect(parent?.meta?.keepAlive).toBe(true);
    expect(parent?.children?.[0]?.meta?.keepAlive).toBe(true);
  });

  it('routes LocalPage to local Vue mapping when available', () => {
    expect(
      convertMenuNodeForTest(
        {
          name: '角色管理',
          pageType: 'LocalPage-本地页面',
          path: '/clob/V1/Role',
        },
        testBackendRouteMappings,
      )?.component,
    ).toBe('/system/com_levin_oak_base/role/index.vue');
  });

  it('uses a custom menu label as the mapped local page title', () => {
    const route = convertMenuNodeForTest(
      {
        name: '自定义菜单',
        pageType: 'LocalPage-本地页面',
        path: '/clob/V1/Role',
      },
      testBackendRouteMappings,
    );

    expect(route?.meta?.title).toBe('自定义菜单');
  });

  it('allows one renamed page to prefer its local display title without changing the path', () => {
    const mapping = {
      ...testBackendRouteMappings[0],
      preferLocalTitle: true,
      title: '工作流通知渠道',
    };
    const route = convertMenuNodeForTest(
      {
        name: '工作流通知路由',
        pageType: 'LocalPage-本地页面',
        path: mapping.path,
      },
      [mapping],
    );

    expect(route?.meta?.title).toBe('工作流通知渠道');
    expect(route?.path).toBe(mapping.path);
  });

  it('falls back to the local page title when the menu label is empty', () => {
    const route = convertMenuNodeForTest(
      {
        name: '',
        pageType: 'LocalPage-本地页面',
        path: '/clob/V1/Role',
      },
      testBackendRouteMappings,
    );

    expect(route?.meta?.title).toBe('角色管理');
  });

  it('uses local mapping icon when backend still stores the old generic leaf icon', () => {
    const route = convertMenuNodeForTest(
      {
        icon: 'lucide:panel-right-open',
        name: '文章管理',
        pageType: 'LocalPage-本地页面',
        path: '/clob/V1/Article',
      },
      testBackendRouteMappings,
    );

    expect(route?.meta?.icon).toBe('lucide:file-text');
  });

  it('uses the generic leaf icon when an unmapped backend leaf has no explicit icon', () => {
    const route = convertMenuNodeForTest({
      icon: 'lucide:panel-right-open',
      name: '合同签署记录',
      pageType: 'LocalPage-本地页面',
      path: '/contract/V1/SignLog',
    });

    expect(route?.meta?.icon).toBe('lucide:panel-right-open');
  });

  it('preserves explicit backend icons', () => {
    const route = convertMenuNodeForTest({
      icon: 'lucide:star',
      name: '商品订单',
      pageType: 'LocalPage-本地页面',
      path: '/trade/V1/ProductOrder',
    });

    expect(route?.meta?.icon).toBe('lucide:star');
  });

  it('routes removed backend menu paths to the 404 page', () => {
    const route = convertMenuNodeForTest(
      {
        name: '权限管理',
        pageType: 'LocalPage-本地页面',
        path: '/clob/V1/Permission',
      },
      testBackendRouteMappings,
    );

    expect(route?.path).toBe('/clob/V1/Permission');
    expect(route?.component).toBe('/_core/fallback/not-found.vue');
    expect(route?.meta?.menuRouteMissingPage).toBe(true);
    expect(route?.meta?.hideInMenu).toBe(true);
  });

  it('routes tenant setting path to the tenant setting local page', () => {
    expect(
      convertMenuNodeForTest(
        {
          name: '租户系统设置',
          pageType: 'LocalPage-本地页面',
          path: '/clob/V1/SettingForTenant',
        },
        testBackendRouteMappings,
      )?.component,
    ).toBe('/system/com_levin_oak_base/setting-for-tenant/index.vue');
  });

  it('routes unmapped LocalPage backend menus to the 404 page', () => {
    const route = convertMenuNodeForTest(
      {
        name: '用户扩展信息',
        pageType: 'LocalPage-本地页面',
        path: '/cvf/V1/UserExt',
      },
      testBackendRouteMappings,
    );

    expect(route?.component).toBe('/_core/fallback/not-found.vue');
    expect(route?.path).toBe('/cvf/V1/UserExt');
    expect(route?.meta?.backendIframeSrc).toBeUndefined();
    expect(route?.meta?.menuRouteMissingPage).toBe(true);
    expect(route?.meta?.hideInMenu).toBe(true);
  });

  it('routes unmapped old backend page types to the 404 page', () => {
    const route = convertMenuNodeForTest(
      {
        name: '旧 AMIS 页面',
        pageType: 'AmisPage-Amis页面',
        path: '/cvf/merchant',
      },
      testBackendRouteMappings,
    );

    expect(route?.component).toBe('/_core/fallback/not-found.vue');
    expect(route?.path).toBe('/cvf/merchant');
    expect(route?.meta?.backendIframeSrc).toBeUndefined();
    expect(route?.meta?.menuRouteMissingPage).toBe(true);
    expect(route?.meta?.hideInMenu).toBe(true);
  });

  it('routes HtmlPage to iframe view', () => {
    const route = convertMenuNodeForTest({
      name: '外部页面',
      pageType: 'HtmlPage-Html页面',
      path: 'https://example.com',
    });

    expect(route?.component).toBe('IFrameView');
    expect(route?.meta?.link).toBe('https://example.com');
  });

  it('normalizes TabPanelIFrame to TabPanel behavior', () => {
    const route = convertMenuNodeForTest({
      actionType: 'TabPanelIFrame-Tab栏Iframe',
      name: '文章管理',
      pageType: 'LocalPage-本地页面',
      path: '/clob/V1/Article',
    });

    expect(route?.meta?.menuActionType).toBe('TabPanel');
  });

  it('routes ModalWindow action to modal page before pageType', () => {
    const route = convertMenuNodeForTest({
      actionType: 'ModalWindow-模态窗口',
      name: '弹窗页面',
      pageType: 'HtmlPage-Html页面',
      path: '/clob/V1/Article',
    });

    expect(route?.component).toBe('/system/shared/menu-modal-page.vue');
    expect(route?.meta?.menuActionType).toBe('ModalWindow');
  });

  it('routes ServerSideAction to server action page before pageType', () => {
    const route = convertMenuNodeForTest({
      actionType: 'ServerSideAction-服务端动作',
      name: '服务端动作',
      pageType: 'LocalPage-本地页面',
      path: '/clob/V1/Article',
    });

    expect(route?.component).toBe('/system/shared/server-action-page.vue');
    expect(route?.meta?.menuActionType).toBe('ServerSideAction');
  });

  it('uses actionType before pageType for NewWindow', () => {
    const route = convertMenuNodeForTest({
      actionType: 'NewWindow-新浏览器窗口',
      name: '外部链接',
      pageType: 'LocalPage-本地页面',
      path: 'https://example.com',
    });

    expect(route?.component).toBe('IFrameView');
    expect(route?.meta?.link).toBe('https://example.com');
    expect(route?.meta?.openInNewWindow).toBe(true);
  });

  it('仅显式登录页面在空授权菜单下可访问，其余页面仍拒绝', () => {
    const routes = buildMenuRoutes(
      [],
      [
        ...testBackendRouteMappings,
        {
          description: '登录后测试访问控制。',
          icon: 'lucide:shield-check',
          name: 'AclTest',
          onlyRequireAuthenticated: true,
          path: '/clob/V1/aclTest',
          resource: 'AclTest',
          sourceFilePath: 'modules/com_levin_oak_base/views/acl-test/index.vue',
          title: '访问控制测试',
          viewPath: '/system/com_levin_oak_base/acl-test/index.vue',
        },
      ],
    );
    const testPage = routes.find((route) => route.path === '/clob/V1/aclTest');
    expect(testPage?.component).toBe(
      '/system/com_levin_oak_base/acl-test/index.vue',
    );
    expect(testPage?.meta?.hideInMenu).toBe(true);
    expect(testPage?.meta?.menuRouteForbidden).toBe(false);
    expect(testPage?.meta?.ignoreAccess).toBeUndefined();
    expect(testPage?.name).toBe('_clob_V1_aclTest');
    expect(
      routes.find((route) => route.path === '/clob/V1/Role')?.component,
    ).toBe('/_core/fallback/forbidden.vue');
  });

  it('routes pages absent from backend menus to the forbidden page', () => {
    const routes = buildMenuRoutes([], testBackendRouteMappings);
    const roleRoute = routes.find((route) => route.path === '/clob/V1/Role');

    expect(routes.every((route) => route.meta?.hideInMenu)).toBe(true);
    expect(roleRoute?.component).toBe('/_core/fallback/forbidden.vue');
    expect(roleRoute?.meta?.menuRouteForbidden).toBe(true);
  });

  it('keeps a custom-layout leaf on its mapped page instead of adding a forbidden duplicate', () => {
    const routes = buildMenuRoutes(
      [
        {
          children: [
            {
              name: '自定义菜单',
              pageType: 'LocalPage-本地页面',
              path: '/clob/V1/TenantCustomMenu',
            },
          ],
          id: 'custom-layout-group',
          name: '测试分组',
        },
      ],
      [
        {
          icon: 'lucide:waypoints',
          resource: 'TenantCustomMenu',
          path: '/clob/V1/TenantCustomMenu',
          title: '自定义菜单',
          viewPath: '/system/com_levin_oak_base/tenant-custom-menu/index.vue',
        },
      ],
    );

    expect(routes).toHaveLength(1);
    expect(routes[0]?.children?.[0]?.component).toBe(
      '/system/com_levin_oak_base/tenant-custom-menu/index.vue',
    );
    expect(routes[0]?.children?.[0]?.meta?.menuRouteForbidden).toBeUndefined();
  });

  it('does not redirect a pure group to its first leaf page', () => {
    const route = convertMenuNodeForTest(
      {
        children: [
          {
            name: '角色管理',
            pageType: 'LocalPage-本地页面',
            path: '/clob/V1/Role',
          },
        ],
        id: 'user-permission-group',
        name: '用户&权限',
      },
      testBackendRouteMappings,
    );

    expect(route?.meta?.navigateOnClick).toBe(false);
    expect(route?.redirect).toBeUndefined();
  });

  it('uses virtual-group ids to keep Chinese-named custom groups from replacing each other', () => {
    const routes = buildMenuRoutes(
      [
        {
          children: [
            {
              name: '自定义菜单',
              pageType: 'LocalPage-本地页面',
              path: '/clob/V1/TenantCustomMenu',
            },
          ],
          id: 'tenant-custom-menu:root:0',
          name: '测试分组',
        },
        {
          children: [
            {
              name: '用户管理',
              pageType: 'LocalPage-本地页面',
              path: '/clob/V1/User',
            },
          ],
          id: 'tenant-custom-menu:root:1',
          name: '系统管理',
        },
      ],
      [
        {
          icon: 'lucide:waypoints',
          resource: 'TenantCustomMenu',
          path: '/clob/V1/TenantCustomMenu',
          title: '自定义菜单',
          viewPath: '/system/com_levin_oak_base/tenant-custom-menu/index.vue',
        },
        {
          icon: 'lucide:users',
          resource: 'User',
          path: '/clob/V1/User',
          title: '用户管理',
          viewPath: '/system/com_levin_oak_base/user/index.vue',
        },
      ],
    );

    expect(routes.map((route) => route.name)).toEqual([
      '_menu_tenant-custom-menu:root:0',
      '_menu_tenant-custom-menu:root:1',
    ]);
    expect(routes[0]?.children?.[0]?.component).toBe(
      '/system/com_levin_oak_base/tenant-custom-menu/index.vue',
    );
    expect(routes[1]?.children?.[0]?.component).toBe(
      '/system/com_levin_oak_base/user/index.vue',
    );
  });

  it('keeps a virtual-group route name stable when its editable label changes', () => {
    const buildGroupRoute = (name: string) =>
      convertMenuNodeForTest({
        children: [
          {
            name: '用户管理',
            pageType: 'LocalPage-本地页面',
            path: '/clob/V1/User',
          },
        ],
        id: 'tenant-custom-menu:root:0',
        name,
      });

    expect(buildGroupRoute('测试分组')?.name).toBe(
      '_menu_tenant-custom-menu:root:0',
    );
    expect(buildGroupRoute('已修改的分组')?.name).toBe(
      '_menu_tenant-custom-menu:root:0',
    );
  });

  it('routes backend root menu to the default frontend home page', () => {
    const route = convertMenuNodeForTest({
      name: '首页',
      pageType: 'LocalPage-本地页面',
      path: '/',
    });

    expect(route?.name).toBe('_index');
    expect(route?.path).toBe('/index');
    expect(route?.component).toBe('/_core/home/index.vue');
  });

  it('keeps disabled backend menus as disabled menu routes for display fallback', () => {
    const route = convertMenuNodeForTest({
      enable: false,
      name: '项目系统',
      pageType: 'LocalPage-本地页面',
      path: '/cvf/merchant',
    });

    expect(route).toBeTruthy();
    expect(route?.meta?.disabled).toBe(true);
  });

  it('uses a lightweight route view for nested backend menu groups', () => {
    const route = convertMenuNodeForTest(
      {
        children: [
          {
            children: [
              {
                name: '店铺商品',
                pageType: 'LocalPage-本地页面',
                path: '/clob/V1/Article',
              },
            ],
            name: '线上店铺',
            path: '/cvf/online-shops',
          },
        ],
        name: '项目系统',
        path: '/cvf',
      },
      testBackendRouteMappings,
    );
    const nestedGroup = route?.children?.[0];

    expect(route?.component).toBe('BasicLayout');
    expect(nestedGroup?.component).toBe('RouteView');
    expect(nestedGroup?.children?.[0]?.component).toBe(
      '/system/com_levin_oak_base/article/index.vue',
    );
  });

  it('keeps a group page accessible while preserving its child menus', () => {
    const route = convertMenuNodeForTest(
      {
        children: [
          {
            name: '角色管理',
            pageType: 'LocalPage-本地页面',
            path: '/clob/V1/Role',
          },
        ],
        id: 'group:country',
        name: '国家地区',
        pageType: 'LocalPage-本地页面',
        path: '/clob/V1/Article',
      },
      testBackendRouteMappings,
    );

    expect(route?.component).toBe('RouteView');
    expect(route?.redirect).toBeUndefined();
    expect(route?.meta?.navigateOnClick).toBe(true);
    expect(route?.meta?.preserveComponentWhenChildren).toBe(true);
    expect(route?.children?.[0]).toMatchObject({
      component: '/system/com_levin_oak_base/article/index.vue',
      meta: { hideInMenu: true },
      path: '',
    });
    expect(route?.children?.[0]?.name).not.toBe(route?.name);
    expect(route?.children?.[1]?.path).toBe('/clob/V1/Role');
  });

  it('keeps an unmapped group as an expand-only menu', () => {
    const route = convertMenuNodeForTest(
      {
        children: [
          {
            name: '角色管理',
            pageType: 'LocalPage-本地页面',
            path: '/clob/V1/Role',
          },
        ],
        name: '旧页面分组',
        pageType: 'AmisPage-Amis页面',
        path: '/cvf/legacy-group',
      },
      testBackendRouteMappings,
    );

    expect(route?.component).toBe('BasicLayout');
    expect(route?.meta?.navigateOnClick).toBe(false);
    expect(route?.meta?.preserveComponentWhenChildren).toBe(false);
    expect(route?.children).toHaveLength(1);
    expect(route?.children?.[0]?.path).toBe('/clob/V1/Role');
  });

  it('keeps an action-based group navigable without a local page mapping', () => {
    const route = convertMenuNodeForTest({
      actionType: 'ModalWindow-模态窗口',
      children: [
        {
          name: '角色管理',
          pageType: 'LocalPage-本地页面',
          path: '/clob/V1/Role',
        },
      ],
      name: '弹窗分组',
      pageType: 'LocalPage-本地页面',
      path: '/cvf/group-dialog',
    });

    expect(route?.meta?.navigateOnClick).toBe(true);
    expect(route?.children?.[0]).toMatchObject({
      component: '/system/shared/menu-modal-page.vue',
      path: '',
    });
  });

  it('keeps third-level menu groups from creating another basic layout', () => {
    const route = convertMenuNodeForTest(
      {
        children: [
          {
            children: [
              {
                children: [
                  {
                    name: '门店管理',
                    pageType: 'LocalPage-本地页面',
                    path: '/clob/V1/Role',
                  },
                ],
                name: '门店资料',
                path: '/cvf/offline/stores',
              },
            ],
            name: '线下门店',
            path: '/cvf/offline',
          },
        ],
        name: '项目系统',
        path: '/cvf',
      },
      testBackendRouteMappings,
    );
    const secondLevelGroup = route?.children?.[0];
    const thirdLevelGroup = secondLevelGroup?.children?.[0];

    expect(route?.component).toBe('BasicLayout');
    expect(secondLevelGroup?.component).toBe('RouteView');
    expect(thirdLevelGroup?.component).toBe('RouteView');
    expect(thirdLevelGroup?.children?.[0]?.component).toBe(
      '/system/com_levin_oak_base/role/index.vue',
    );
  });

  it('keeps fourth-level menu groups from creating another basic layout', () => {
    const route = convertMenuNodeForTest(
      {
        children: [
          {
            children: [
              {
                children: [
                  {
                    children: [
                      {
                        name: '终端管理',
                        pageType: 'LocalPage-本地页面',
                        path: '/clob/V1/SettingForTenant',
                      },
                    ],
                    name: '终端设备',
                    path: '/cvf/offline/stores/terminals',
                  },
                ],
                name: '门店资料',
                path: '/cvf/offline/stores',
              },
            ],
            name: '线下门店',
            path: '/cvf/offline',
          },
        ],
        name: '项目系统',
        path: '/cvf',
      },
      testBackendRouteMappings,
    );
    const secondLevelGroup = route?.children?.[0];
    const thirdLevelGroup = secondLevelGroup?.children?.[0];
    const fourthLevelGroup = thirdLevelGroup?.children?.[0];

    expect(route?.component).toBe('BasicLayout');
    expect(secondLevelGroup?.component).toBe('RouteView');
    expect(thirdLevelGroup?.component).toBe('RouteView');
    expect(fourthLevelGroup?.component).toBe('RouteView');
    expect(fourthLevelGroup?.children?.[0]?.component).toBe(
      '/system/com_levin_oak_base/setting-for-tenant/index.vue',
    );
  });
});

describe('菜单固定查询条件', () => {
  it('同页面不同菜单使用独立路径并保留页面配置来源', () => {
    const routes = ['success', 'failure'].map((id, index) =>
      convertMenuNodeForTest(
        {
          id,
          path: '/clob/V1/Role',
          params: { enable: index === 0 },
        },
        testBackendRouteMappings,
      ),
    );
    expect(routes.map((route) => route?.path)).toEqual([
      '/menu/success',
      '/menu/failure',
    ]);
    for (const route of routes) {
      expect(route?.name).toBe(route?.path.replaceAll('/', '_'));
      expect(route?.component).toBe(testBackendRouteMappings[0]?.viewPath);
      expect(route?.meta?.sourcePagePath).toBe('/clob/V1/Role');
    }
    expect(routes[1]?.meta?.fixedQuery).toEqual({ enable: false });
  });

  it('选择页面注册路径可复用目标组件', () => {
    const route = convertMenuNodeForTest(
      {
        id: 'custom',
        path: '/custom-role',
        viewPath: testBackendRouteMappings[0]?.viewPath,
        params: { enable: false },
      },
      testBackendRouteMappings,
    );
    expect(route?.path).toBe('/menu/custom');
    expect(route?.component).toBe(testBackendRouteMappings[0]?.viewPath);
    expect(route?.meta?.sourcePagePath).toBe('/clob/V1/Role');
  });

  it.each([[], '{"enable":true}', { x: {} }, JSON.parse('{"__proto__":true}')])(
    '非法条件 %s 不加载业务页面',
    (params) => {
      const route = convertMenuNodeForTest(
        {
          id: 'bad',
          path: '/clob/V1/Role',
          params: params as BackendMenuInfo['params'],
        },
        testBackendRouteMappings,
      );
      expect(route?.component).toBe('/_core/fallback/not-found.vue');
      expect(route?.meta?.fixedQueryError).toBeTruthy();
    },
  );

  it('空条件保留原页面路由', () => {
    const route = convertMenuNodeForTest(
      { id: 'empty', path: '/clob/V1/Role', params: {} },
      testBackendRouteMappings,
    );
    expect(route?.path).toBe('/clob/V1/Role');
    expect(route?.meta?.fixedQuery).toBeUndefined();
  });

  it('不把查询字符串注册为页面路径', () => {
    const route = convertMenuNodeForTest(
      { id: 'url', path: '/clob/V1/Role?enable=true' },
      testBackendRouteMappings,
    );
    expect(route?.path).toBe('/menu/url');
    expect(route?.meta?.fixedQueryError).toBeTruthy();
  });

  it('只有固定菜单时原页面仍禁止无条件访问', () => {
    const routes = buildMenuRoutes(
      [{ id: 'fixed', path: '/clob/V1/Role', params: { enable: true } }],
      testBackendRouteMappings,
    );
    expect(
      routes.find((route) => route.path === '/clob/V1/Role')?.meta
        ?.menuRouteForbidden,
    ).toBe(true);
  });
});

it('目录内固定菜单使用绝对独立路径', () => {
  const route = convertMenuNodeForTest(
    {
      id: 'group',
      path: '/group',
      children: [
        { id: 'active', path: '/clob/V1/Role', params: { enable: true } },
        { id: 'inactive', path: '/clob/V1/Role', params: { enable: false } },
      ],
    },
    testBackendRouteMappings,
  );
  expect(route?.children?.map((child) => child.path)).toEqual([
    '/menu/active',
    '/menu/inactive',
  ]);
  for (const child of route?.children || []) {
    expect(child.name).toBe(child.path.replaceAll('/', '_'));
  }
});

describe('复制菜单清除固定条件', () => {
  const buildCopiedMenu = (id: string, params: { enable?: boolean } = {}) =>
    convertMenuNodeForTest(
      {
        id,
        path: `/custom/${id}`,
        viewPath: testBackendRouteMappings[0]?.viewPath,
        params,
      },
      testBackendRouteMappings,
    );

  it('清除条件后保留独立入口和源页面设置', () => {
    const before = buildCopiedMenu('role', { enable: false });
    const after = buildCopiedMenu('role');
    expect(after?.path).toBe(before?.path);
    expect(after?.path).toBe('/menu/role');
    expect(after?.meta?.sourcePagePath).toBe('/clob/V1/Role');
    expect(after?.meta?.fixedQuery).toEqual({});
  });

  it('两个空条件复制菜单仍有不同路由和页签标识', () => {
    const routes = [buildCopiedMenu('first'), buildCopiedMenu('second')];
    expect(routes.map((route) => route?.path)).toEqual([
      '/menu/first',
      '/menu/second',
    ]);
    for (const route of routes) {
      expect(route?.name).toBe(route?.path.replaceAll('/', '_'));
      expect(route?.component).toBe(testBackendRouteMappings[0]?.viewPath);
    }
  });

  it('空条件独立菜单缺少标识时明确阻断', () => {
    const route = buildCopiedMenu('');
    expect(route?.meta?.fixedQueryError).toBeTruthy();
    expect(route?.component).toBe('/_core/fallback/not-found.vue');
  });

  it('同源无条件菜单保留原路由', () => {
    const route = convertMenuNodeForTest(
      {
        id: 'original',
        path: '/clob/V1/Role',
        viewPath: testBackendRouteMappings[0]?.viewPath,
      },
      testBackendRouteMappings,
    );
    expect(route?.path).toBe('/clob/V1/Role');
  });
});

describe('自定义菜单入口替换', () => {
  it('含子菜单的分组也保留隐藏和替换入口设置', () => {
    const routes = buildMenuRoutes(
      [
        {
          children: [
            {
              id: 'custom-role-child',
              path: '/clob/V1/Role',
              viewPath: testBackendRouteMappings[0]?.viewPath,
            },
          ],
          hidden: true,
          id: 'custom-group',
          path: '/menu/custom-group',
          replacePath: '/clob/V1/Article',
        },
      ],
      testBackendRouteMappings,
    );

    expect(
      routes.find((route) => route.path === '/menu/custom-group')?.meta,
    ).toMatchObject({ hideInMenu: true, replacePath: '/clob/V1/Article' });
    expect(
      routes.find((route) => route.path === '/clob/V1/Article')?.redirect,
    ).toBe('/menu/custom-group');
  });

  it('含自身页面的分组替换入口指向分组完整路径', () => {
    const routes = buildMenuRoutes(
      [
        {
          children: [
            {
              id: 'custom-role-child',
              path: '/clob/V1/Article',
              viewPath: testBackendRouteMappings[1]?.viewPath,
            },
          ],
          id: 'role-group',
          path: '/clob/V1/Role',
          replacePath: '/',
          viewPath: testBackendRouteMappings[0]?.viewPath,
        },
      ],
      testBackendRouteMappings,
    );

    expect(routes.find((route) => route.path === '/')?.redirect).toBe(
      '/clob/V1/Role',
    );
    const group = routes.find((route) => route.path === '/clob/V1/Role');
    expect(group?.children?.[0]?.path).toBe('');
    expect(group?.children?.[0]?.meta?.replacePath).toBeUndefined();
  });

  it('保留目标授权路由并为被替换路径生成隐藏重定向', () => {
    const routes = buildMenuRoutes(
      [
        {
          hidden: true,
          id: 'custom-role',
          path: '/menu/custom-role',
          replacePath: '/clob/V1/Role',
          viewPath: testBackendRouteMappings[0]?.viewPath,
        },
      ],
      testBackendRouteMappings,
    );
    expect(
      routes.find((route) => route.path === '/menu/custom-role')?.meta
        ?.hideInMenu,
    ).toBe(true);
    expect(
      routes.find((route) => route.path === '/clob/V1/Role')?.redirect,
    ).toBe('/menu/custom-role');
    expect(routes.find((route) => route.path === '/clob/V1/Role')?.name).toBe(
      '_clob_V1_Role',
    );
  });

  it('空展示对象仍标识另存页面，未配置时沿用普通实例地址', () => {
    const mapping = testBackendRouteMappings[0]!;
    const menu = {
      id: 'copy',
      name: 'RoleCopy',
      pageType: 'LocalPage',
      path: '/clob/V1/Role_copy',
      viewPath: mapping.viewPath,
    } as const;
    const resolve = (displaySettings: null | Record<string, unknown>) =>
      buildMenuRoutes([{ ...menu, displaySettings }], testBackendRouteMappings)
        .find((item) => item.meta?.pageMenuId === menu.id);
    expect(resolve({})?.path).toBe(menu.path);
    expect(resolve({})?.meta?.displayDerived).toBe(true);
    expect(resolve(null)?.path).toBe('/menu/copy');
    expect(resolve(null)?.meta?.displayDerived).toBeUndefined();
  });

  it('异路径页面仅凭自身展示设置保留独立地址和覆盖值', () => {
    const root = {
      id: 'root-menu',
      name: 'Role',
      pageType: 'LocalPage',
      path: '/clob/V1/Role',
      viewPath: testBackendRouteMappings[0]!.viewPath,
      displaySettings: { list: { headers: [{ key: 'name', width: 240 }] } },
    };
    const child = {
      id: 'child-menu',
      name: 'Role',
      pageType: 'LocalPage',
      parentId: 'root-menu',
      path: '/clob/V1/Role_sales_lite',
      viewPath: testBackendRouteMappings[0]!.viewPath,
      displaySettings: { list: { headers: [{ key: 'name', hidden: true }] } },
    } as any;
    const route = buildMenuRoutes([root as any, child], testBackendRouteMappings)
      .find((item) => item.meta?.pageMenuId === 'child-menu');
    expect(route?.path).toBe('/clob/V1/Role_sales_lite');
    expect(route?.meta?.displaySettings).toEqual(child.displaySettings);
    expect(route?.meta?.displayDerived).toBe(true);
    expect(route?.meta?.displayBaseSettingCode).toBe('/clob/V1/Role');
  });
});

describe('标准菜单更名', () => {
  const mapping = { ...testBackendRouteMappings[0]!, previousPath: '/clob/V1/OldRole' };
  it.each([mapping.path, mapping.previousPath])('已授权菜单 %s 使用新路径，并保留旧链接', (path) => {
    const routes = buildMenuRoutes([{ id: 'r', path, viewPath: mapping.viewPath }], [mapping]);
    expect(routes.find((route) => route.path === mapping.path)?.component).toBe(mapping.viewPath);
    expect(routes.find((route) => route.path === mapping.previousPath)).toMatchObject({ redirect: mapping.path });
  });
  it('新旧标准菜单并存时使用新菜单的授权和标识，不重复挂载', () => {
    const routes = buildMenuRoutes([
      { id: 'old', path: mapping.previousPath, viewPath: mapping.viewPath },
      { id: 'new', path: mapping.path, viewPath: mapping.viewPath },
    ], [mapping]);
    expect(routes.filter((r) => r.path === mapping.path).map((r) => r.meta?.pageMenuId)).toEqual(['new']);
  });
  it('没有授权菜单时旧路径不增加授权入口', () => {
    expect(buildMenuRoutes([], [mapping]).some((route) => route.path === mapping.previousPath)).toBe(false);
  });
});
