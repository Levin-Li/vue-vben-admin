import type { Router } from 'vue-router';

import { createMemoryHistory, createRouter } from 'vue-router';

import { generateAccess } from './access';
import { accessRoutes, resolveRestorablePath } from './routes';

/** 在独立匹配器生成菜单。跨身份的迟到结果不能注册到正在运行的路由。 */
export async function prepareAccessRefresh(roles: string[]) {
  const history = createMemoryHistory();
  const staging = createRouter({
    history,
    routes: [{ path: '/', name: 'PermissionPreviewRoot', children: [] }],
  });
  try {
    const { accessibleMenus, accessibleRoutes } = await generateAccess({
      roles, router: staging, routes: accessRoutes,
    });
    return {
      accessibleMenus,
      accessibleRoutes,
      install(router: Router, resetRoutes: () => void) {
        const current = router.currentRoute.value.fullPath;
        resetRoutes();
        const root = router.getRoutes().find(route => route.path === '/');
        for (const route of accessibleRoutes) {
          if (root?.name && !route.meta?.noBasicLayout) router.addRoute(root.name, route);
          else router.addRoute(route);
        }
        return resolveRestorablePath(current, router);
      },
    };
  } finally {
    history.destroy();
  }
}
