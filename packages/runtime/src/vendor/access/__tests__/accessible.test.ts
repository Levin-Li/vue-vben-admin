import { defineComponent } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { describe, expect, it, vi } from 'vitest';

import { resetStaticRoutes } from '../../utils/helpers/reset-routes';
import { generateAccessible } from '../accessible';

describe('generateAccessible', () => {
  it('ignores invalid aliases in backend menu routes', async () => {
    const page = defineComponent({ template: '<div>page</div>' });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', name: 'root', component: page, children: [] }],
    });
    await generateAccessible('backend', {
      router,
      routes: [],
      pageMap: { '/page.vue': page },
      fetchMenuListAsync: async () => [
        {
          path: '/example',
          name: 'Example',
          component: '/page.vue',
          alias: null,
        } as any,
      ],
    });
    expect(router.resolve('/example').name).toBe('Example');
  });
  it('registers declared aliases only for authorized backend routes', async () => {
    const page = defineComponent({ template: '<div>page</div>' });
    const makeRouter = () =>
      createRouter({
        history: createMemoryHistory(),
        routes: [
          {
            path: '/',
            name: 'root',
            component: defineComponent({ template: '<router-view />' }),
            children: [],
          },
        ],
      });
    const staticRoutes: any[] = [
      { path: '/new', alias: '/old', component: page },
    ];
    const router = makeRouter();
    await generateAccessible('backend', {
      router,
      routes: staticRoutes,
      pageMap: { '/page.vue': page },
      fetchMenuListAsync: async () => [
        {
          path: '/new',
          name: 'New',
          component: '/views/page.vue',
          meta: { title: 'New' },
        },
      ],
    });
    const resolved = router.resolve('/old?x=1#section');
    expect(resolved.name).toBe('New');
    expect(resolved.query.x).toBe('1');
    expect(resolved.hash).toBe('#section');
    const denied = makeRouter();
    await generateAccessible('backend', {
      router: denied,
      routes: staticRoutes,
      pageMap: { '/page.vue': page },
      fetchMenuListAsync: async () => [],
    });
    expect(denied.resolve('/old').matched).toHaveLength(0);
  });
  it('preserves a top-level group route view when it owns a default child page', async () => {
    const rootComponent = defineComponent({ template: '<router-view />' });
    const routeView = defineComponent({ template: '<router-view />' });
    const groupPage = defineComponent({ template: '<div>group page</div>' });
    const rootRoute: any = {
      children: [],
      component: rootComponent,
      name: 'root',
      path: '/',
    };
    const router: any = {
      addRoute: vi.fn(),
      getRoutes: vi.fn(() => [rootRoute]),
      removeRoute: vi.fn(),
    };

    await generateAccessible('frontend', {
      router,
      routes: [
        {
          children: [
            {
              component: groupPage,
              meta: { hideInMenu: true, title: '国家地区' },
              name: 'NationIndex',
              path: '',
            },
          ],
          component: routeView,
          meta: {
            preserveComponentWhenChildren: true,
            title: '国家地区',
          },
          name: 'NationGroup',
          path: '/clob/V1/Nation',
        },
      ],
    });

    const nationRoute = rootRoute.children.find(
      (route: { name: string }) => route.name === 'NationGroup',
    );
    expect(nationRoute?.component).toBeDefined();
    expect(nationRoute?.children?.[0]?.name).toBe('NationIndex');
  });

  it('replaces a previous user 403 route when a super administrator reloads the same menu', async () => {
    // 使用真实路由器模拟同一 SPA 会话内普通用户切换为超级管理员。
    const rootComponent = defineComponent({ template: '<router-view />' });
    const pageComponent = defineComponent({
      template: '<div>management</div>',
    });
    const forbiddenComponent = defineComponent({ template: '<div>403</div>' });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          children: [],
          component: rootComponent,
          name: 'Root',
          path: '/',
        },
      ],
    });
    const createManagementMenu = (menuVisibleWithForbidden: boolean) => [
      {
        component: '/views/management.vue',
        meta: { menuVisibleWithForbidden, title: '管理页面' },
        name: 'Management',
        path: '/management',
      },
    ];
    const options = {
      forbiddenComponent,
      pageMap: {
        '/management.vue': pageComponent,
      },
      router,
      routes: [],
    };

    // 普通用户保留菜单入口但没有页面访问权限，组件应被替换为 403。
    await generateAccessible('backend', {
      ...options,
      fetchMenuListAsync: async () => createManagementMenu(true),
    });
    expect(
      router.getRoutes().find((route) => route.name === 'Management')
        ?.components.default,
    ).toBe(forbiddenComponent);

    // 切换账号时移除旧动态路由，再按超级管理员菜单重新装配同一路径。
    resetStaticRoutes(router, ['Root']);
    await generateAccessible('backend', {
      ...options,
      fetchMenuListAsync: async () => createManagementMenu(false),
    });

    expect(router.resolve('/management').name).toBe('Management');
    expect(
      router.getRoutes().find((route) => route.name === 'Management')
        ?.components.default,
    ).toBe(pageComponent);
  });

  it('does not retain a hidden forbidden route after an account switch', async () => {
    // 普通管理员缺少角色菜单时，菜单构造器会添加同路径的隐藏 403 路由。
    const rootComponent = defineComponent({ template: '<router-view />' });
    const pageComponent = defineComponent({ template: '<div>角色列表</div>' });
    const forbiddenComponent = defineComponent({ template: '<div>403</div>' });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          children: [
            {
              component: rootComponent,
              name: 'Static',
              path: '/static',
            },
          ],
          component: rootComponent,
          name: 'Root',
          path: '/',
        },
      ],
    });
    const options = {
      pageMap: { '/role.vue': pageComponent },
      router,
      routes: [],
    };

    await generateAccessible('backend', {
      ...options,
      fetchMenuListAsync: async () => [
        {
          component: '/forbidden.vue',
          meta: { hideInMenu: true, title: '角色管理' },
          name: '_clob_V1_Role',
          path: '/clob/V1/Role',
        },
      ],
      pageMap: { ...options.pageMap, '/forbidden.vue': forbiddenComponent },
    });
    expect(
      router.resolve('/clob/V1/Role').matched.at(-1)?.components?.default,
    ).toBe(forbiddenComponent);

    // 同一浏览器退出后重新装配超级管理员的分组与真实页面。
    resetStaticRoutes(router, ['Root', 'Static']);
    expect(
      router
        .getRoutes()
        .find((route) => route.name === 'Root')
        ?.children.map((route) => route.name),
    ).toEqual(['Static']);
    await generateAccessible('backend', {
      ...options,
      fetchMenuListAsync: async () => [
        {
          children: [
            {
              component: '/role.vue',
              meta: { title: '角色管理' },
              name: '_clob_V1_Role',
              path: '/clob/V1/Role',
            },
          ],
          meta: { title: '用户&权限' },
          name: '_clob_V1_System',
          path: '/clob/V1/System',
        },
      ],
    });

    expect(
      router.resolve('/clob/V1/Role').matched.at(-1)?.components?.default,
    ).toBe(pageComponent);
  });
});
