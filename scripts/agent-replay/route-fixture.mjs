import { createApp, h, reactive } from 'vue';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { initPreferences } from '../../packages/@core/foundation/src/vendor/preferences/index.ts';
import { useUserStore } from '../../packages/runtime/src/vendor/stores/modules/user';
import { useAccessStore } from '../../packages/runtime/src/vendor/stores/modules/access';
import { setAdminFrameworkRuntime } from '../../packages/business/admin-framework/src/framework-commons/runtime';
import {
  createBusinessAction,
  registerBusinessButtons,
} from '../../packages/business/admin-framework/src/framework-commons/shared/business-action';

import AgentPanel from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/agent-panel.vue';
import Host from '../../packages/business/admin-framework/src/framework-commons/shared/draggable-floating-panel-host.vue';
import { registerAdminAgentModelTransport } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/chat';
import { oakBrowserAgentTransport as transport } from '../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/ai-browser-agent-service';
await initPreferences({ namespace: 'isolated-metadata' });
const rec = (window.record = { events: [], writes: 0 });
import { createOakBaseAdminCrudRoutes } from '../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/admin-crud';
import { oakBaseAdminBackendRouteMappings } from '../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/backend-route-mappings';
import { localBusinessPages } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/business-discovery';
const groups = createOakBaseAdminCrudRoutes()[0].children;
const routes = [
  {
    path: '/start',
    meta: { title: '工作台' },
    component: { render: () => h('h2', '工作台') },
  },
  ...groups.flatMap((g) => g.children),
];
for (const route of routes) if (!route.alias) delete route.alias;
const menus = groups.map((g) => ({
  path: g.path,
  name: g.meta.title,
  children: g.children
    .filter((r) => !r.meta.hideInMenu)
    .map((r) => ({ path: r.path, name: r.meta.title })),
}));
menus.unshift({ path: '/start', name: '工作台' });
const router = createRouter({ history: createMemoryHistory(), routes });
const nav = reactive({
  menus,
  directory: () =>
    localBusinessPages(
      nav,
      [{ backendRouteMappings: oakBaseAdminBackendRouteMappings }],
      () => true,
    ),
  path: '/start',
  viewKey: '/start',
  scope: () => 'local',
  captureSessionGuard: () => async () => {},
  resolve(path) {
    const r = routes.find((p) => p.path === path);
    if (r) return { title: r.meta.title, path, resource: r.meta.crudResource };
  },
  selectSidebar: async (path, check) => {
    await check();
    await router.push(path);
  },
  open: (path) => router.push(path),
});
router.afterEach((to, from, err) => {
  if (!err) {
    nav.path = to.path;
    nav.viewKey = to.path;
    rec.events.push(to.meta.title);
    rec.resource = to.meta.crudResource;
    rec.path = to.path;
  }
});
const base = window.fetch.bind(window);
window.fetch = async (url, init) =>
  String(url).startsWith('https://model.invalid/')
    ? Response.json(await window.model(JSON.parse(init.body)))
    : base(url, init);
const empty = async (path) => {
  const url = String(path?.url || path).split('?')[0];
  if (/\/(create|save|update|delete|batch|publish|submit|approve)/i.test(url)) {
    rec.writes++;
    throw Error('隔离环境禁止写入');
  }
  return url.endsWith('/list')
    ? { items: [], total: 0, totals: 0, pageIndex: 1, pageSize: 20 }
    : [];
};
setAdminFrameworkRuntime({
  requestClient: {
    get: empty,
    post: empty,
    put: empty,
    request: empty,
    delete: empty,
  },
});
registerAdminAgentModelTransport(transport);
const pinia = createPinia();
const app = createApp({
  render: () =>
    h('div', [
      h(AgentPanel, {
        accessToken: 'isolated',
        userId: 'case',
        navigation: nav,
        initiallyOpen: true,
      }),
      h(Host),
      h('section', { id: 'probe-business' }, [h(RouterView)]),
    ]),
})
  .use(pinia)
  .use(router);
app.directive(
  'business-action',
  createBusinessAction(() => nav.path),
);
app.onUnmount(registerBusinessButtons(() => nav.path));
useUserStore(pinia).setUserInfo({
  id: 'local',
  userId: 'local',
  username: 'local',
  isSuperAdmin: true,
  superAdmin: true,
});
useAccessStore(pinia).setAccessToken('isolated');
await router.push('/start');
await router.isReady();
app.mount(document.querySelector('main'));
