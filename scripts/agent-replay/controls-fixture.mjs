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
import Probe from './interaction-probe.vue';
const choices = {
  direction: '运输方向',
  labels: '分拣标签',
  files: '巡检附件',
  line: '流程图',
  range: '巡检统计',
  goods: '物料清单',
  switches: '展台设置',
  group: '物资分类',
  panel: '检修计划',
};
const routes = [
  {
    path: '/start',
    meta: { title: '工作台' },
    component: { render: () => h('h2', '工作台') },
  },
  ...Object.entries(choices).map(([kind, title]) => ({
    path: '/' + kind,
    meta: { title },
    component: { render: () => h(Probe, { kind }) },
  })),
];
const router = createRouter({ history: createMemoryHistory(), routes });
const menus = routes.map((r) => ({ name: r.meta.title, path: r.path }));
const nav = reactive({
  menus,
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
  }
});
const base = window.fetch.bind(window);
window.fetch = async (url, init) =>
  String(url).startsWith('https://model.invalid/')
    ? Response.json(await window.model(JSON.parse(init.body)))
    : base(url, init);
const empty = async () => [];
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
