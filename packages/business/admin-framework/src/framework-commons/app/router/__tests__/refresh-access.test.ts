import { createMemoryHistory, createRouter } from 'vue-router';
import { expect, it, vi } from 'vitest';

import { prepareAccessRefresh } from '../refresh-access';

vi.mock('../routes', async () => ({
  accessRoutes: [],
  ...(await vi.importActual('../routes/root-redirect')),
}));
vi.mock('../access', () => ({
  generateAccess: async () => ({
    accessibleMenus: [{ name: '列表' }],
    accessibleRoutes: [{ path: '/list', name: 'list', component: {} }],
  }),
}));

it('新目录就绪以前不修改活动匹配器，原路径仍可用时不导航', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ name: 'root', path: '/', children: [
      { path: '/list', name: 'list', component: {} },
      { path: '/previous', name: 'previous', component: {} },
    ] }],
  });
  await router.push('/list?search=keep');
  const current = router.currentRoute.value;
  const next = await prepareAccessRefresh([]);
  expect(router.hasRoute('previous')).toBe(true);
  const target = next.install(router, () => {
    router.removeRoute('previous');
    router.removeRoute('list');
  });
  expect(router.hasRoute('previous')).toBe(false);
  expect(router.hasRoute('list')).toBe(true);
  expect(target).toBe('/list?search=keep');
  expect(router.currentRoute.value).toBe(current);
});
