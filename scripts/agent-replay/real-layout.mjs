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

import Layout from '../../packages/effects/layouts/src/basic/layout.vue';
import { updatePreferences } from '../../packages/@core/foundation/src/vendor/preferences/index.ts';
import { openSidebar } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/page';
let layout;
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
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    {
      path: '/',
      component: {
        render: () => h(Layout, { ref: (value) => (layout = value) }),
      },
      children: routes,
    },
  ],
});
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
  captureSessionGuard() {
    const id = useUserStore().userInfo?.id;
    return async () => {
      if (
        !id ||
        useUserStore().userInfo?.id !== id ||
        !useAccessStore().accessToken
      )
        throw Error('会话已变化');
    };
  },
  resolve(path) {
    const r = routes.find((p) => p.path === path);
    if (r) return { title: r.meta.title, path, resource: r.meta.crudResource };
  },
  selectSidebar: (path, check) => layout.selectSidebar(path, check),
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
const created = [];
const empty = async (path, config) => {
  const url = String(path?.url || path).split('?')[0];
  if (
    url.endsWith('/draft') &&
    created.length &&
    config?.data?.id === created[0].id
  )
    return { ...created[0], definition: null, supportEvents: [] };
  if (url.endsWith('/createBasic')) {
    const data = config?.data;
    if (data?.name !== '验收草稿' || created.length)
      throw Error('隔离环境拒绝未知写入');
    created.push({
      ...data,
      id: 'offline-1',
      definitionVersion: 1,
      optimisticLock: 0,
      draftReviewStatus: 'Draft',
      editable: true,
    });
    rec.created = created.length;
    return 'offline-1';
  }
  if (/\/(create|save|update|delete|batch|publish|submit|approve)/i.test(url)) {
    rec.writes++;
    throw Error('隔离环境禁止写入');
  }
  return url.endsWith('/list')
    ? {
        items: created,
        total: created.length,
        totals: created.length,
        pageIndex: 1,
        pageSize: 20,
      }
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
const pinia = createPinia();
const app = createApp({ render: () => h(RouterView) })
  .use(pinia)
  .use(router);
useAccessStore(pinia).setAccessMenus(menus);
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
app.use((await import('../../packages/runtime/src/locales.ts')).i18n);
app.mount(document.querySelector('#app'));
document.addEventListener(
  'click',
  (e) => {
    const item = e.target.closest?.('[data-menu-path]');
    if (item) rec.clicked = item.dataset.menuPath;
  },
  true,
);
window.exercise = async (title, mode, collapsed) => {
  updatePreferences({ app: { layout: mode }, sidebar: { collapsed } });
  await new Promise((resolve) => setTimeout(resolve, 450));
  rec.clicked = null;
  try {
    return { result: await openSidebar(() => nav, title), ...rec };
  } catch (e) {
    return { error: e.message, ...rec };
  }
};

import { operationTools } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/operation-tools';
import { executionGoal } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/mission';
import { createTaskAuthorization } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/authorization';
const tools = operationTools({
  authorization: createTaskAuthorization({
    global: () => true,
    scope: nav.scope,
    signal: new AbortController().signal,
  }),
  navigate: () => nav,
  signal: () => undefined,
  checkpoint: async () => true,
  stop: (reason) => (rec.stop = reason),
  trace: () => {},
  redact: (x) => x,
  goal: executionGoal('核验授权操作', () => {}),
});
window.invoke = async (name, args) => {
  const tool = tools.find((t) => t.name === name);
  const out = await tool.invoke({}, JSON.stringify(args));
  return out.startsWith('{') ? JSON.parse(out) : out;
};
