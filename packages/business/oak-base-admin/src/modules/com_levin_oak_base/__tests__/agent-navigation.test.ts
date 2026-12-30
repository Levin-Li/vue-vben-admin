import { expect, it } from 'vitest';
import { localBusinessPages } from '../../../../../admin-framework/src/framework-commons/app/ai-agent/business-discovery';
import {
  openSidebar,
  type Navigation,
} from '../../../../../admin-framework/src/framework-commons/app/ai-agent/page';
import {
  menuOverview,
  runtimeDirectory,
  searchMenus,
} from '../../../../../admin-framework/src/framework-commons/app/ai-agent/runtime-directory';
import { isAgentTenant } from '../../../../../admin-framework/src/framework-commons/agent-operation-policy';
import { oakBaseAdminBackendRouteMappings as mappings } from '../backend-route-mappings';
import { createOakBaseAdminCrudRoutes } from '../admin-crud';

it('业务目录按新增、修改和查阅目标发现，逐个复核侧栏解析结果，禁止访问的资源不参与', async () => {
  const groups = createOakBaseAdminCrudRoutes()[0]!.children!;
  const routes = groups
    .flatMap((group) => group.children!)
    .filter((route) => !route.meta?.hideInMenu);
  const nav: Navigation = {
    menus: groups.map((group) => ({
      name: String(group.meta?.title),
      path: group.path,
      children: group
        .children!.filter((r) => routes.includes(r))
        .map((r) => ({ path: r.path, name: String(r.meta?.title) })),
    })),
    path: '/start',
    resolve(path) {
      const route = routes.find((r) => r.path === path);
      if (route)
        return {
          path,
          title: String(route.meta?.title),
          resource: String(route.meta?.crudResource),
        };
    },
    directory: () =>
      localBusinessPages(
        nav,
        [{ name: 'base', title: '基础', backendRouteMappings: mappings }],
        () => true,
      ),
    open: async () => {
      throw Error('不应直接跳路由');
    },
    captureSessionGuard: () => async () => {},
    selectSidebar: async (path, check) => {
      await check();
      nav.path = path;
    },
  };
  const pages = runtimeDirectory(nav);
  const failures: string[] = [];
  let tasks = 0;
  for (const route of routes) {
    const resource = String(route.meta?.crudResource);
    if (isAgentTenant(resource)) {
      expect(pages.some((page) => page.path === route.path)).toBe(false);
      continue;
    }
    const mapping = mappings.find((m) => m.path === route.path);
    const verbs = (mapping?.operations ?? []).flatMap((op) =>
      op.opName === 'create'
        ? ['添加']
        : op.opName === 'update'
          ? ['修改']
          : [],
    );
    const subject = String(route.meta?.title).replace(/管理$/, '');
    for (const verb of ['查看', ...new Set(verbs)]) {
      nav.path = '/start';
      tasks++;
      const goal = '帮我' + verb + subject;
      const names = new Set(
        menuOverview(nav, goal).candidates.map((item) => item.menu),
      );
      for (const item of searchMenus(pages, goal)) names.add(item.title);
      if (names.size !== 1) {
        failures.push(goal + ' 候选 ' + [...names].join('、'));
        continue;
      }
      await openSidebar(() => nav, [...names][0]!);
      if (nav.path !== route.path) failures.push(goal + ' 导航错误');
    }
  }
  console.info({ pages: pages.length, tasks });
  expect(tasks).toBeGreaterThan(0);
  expect(failures).toEqual([]);
});
