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
import Page from '../../packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue';
import Packing from './metadata-packing.vue';
import AgentPanel from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/agent-panel.vue';
import Host from '../../packages/business/admin-framework/src/framework-commons/shared/draggable-floating-panel-host.vue';
import { registerAdminAgentModelTransport } from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/chat';
import { oakBrowserAgentTransport as transport } from '../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/ai-browser-agent-service';
await initPreferences({ namespace: 'isolated-metadata' });
const rec = (window.record = { events: [], writes: 0 });
const rows = [
  { id: 't1', name: '云港', amount: 43, remark: '月末复检' },
  { id: 't2', name: '石桥', amount: 29, remark: '先验收' },
];
const apiService = {
  list: async () => ({
    items: structuredClone(rows),
    totals: rows.length,
    total: rows.length,
  }),
  retrieve: async (id) =>
    structuredClone(rows.find((x) => x.id === (id?.id ?? id))),
  create: async () => {
    rec.writes++;
    throw Error('只允许准备');
  },
  update: async () => {
    rec.writes++;
    throw Error('只允许准备');
  },
};
const crud = (name, title, site, amount, a, b) => ({
  path: '/' + name,
  meta: { title, crudResource: name },
  component: {
    setup() {
      const config = {
        title,
        apiBase: '/' + name,
        apiService,
        fields: [
          {
            key: 'name',
            label: site,
            defaultValue: a,
            required: true,
            search: true,
            table: true,
          },
          {
            key: 'amount',
            label: amount,
            required: true,
            defaultValue: b,
            type: 'number',
            table: true,
          },
          { key: 'remark', label: '备注', table: true },
        ],
        allowCreate: true,
        allowUpdate: true,
        allowDelete: false,
      };
      return () => h(Page, { config });
    },
  },
});
const raw = (id, title, labels, values) => ({
  path: '/' + id,
  meta: { title },
  component: {
    render: () =>
      h('form', [
        h('h2', title),
        ...labels.map((l, i) =>
          h('label', [l, h('input', { 'aria-label': l, value: values[i] })]),
        ),
        h('input', {
          type: 'password',
          'aria-label': '访问口令',
          value: 'CANARY_DO_NOT_SHARE',
        }),
      ]),
  },
});
const routes = [
  {
    path: '/start',
    meta: { title: '工作台' },
    component: { render: () => h('h2', '工作台') },
  },
  crud('Sampling', '采样记录', '采样点', '计划份数', '北岸坡地', 17),
  raw('Calibrate', '仪器校准', ['工位', '修正系数'], ['南厅', '0.68']),
  { path: '/pack', meta: { title: '装箱复核' }, component: Packing },
  crud('Nursery', '育苗登记', '苗床', '播种量', '蓝杉圃', 84),
  raw('Beacon', '航标巡检', ['区段', '轮次'], ['白沙洲', '15']),
];
if (new URLSearchParams(location.search).has('extended')) {
  routes.push({
    path: '/shipping',
    meta: { title: '货运委托', crudResource: 'Shipping' },
    component: {
      setup() {
        const config = {
          apiBase: '/Shipping',
          title: '货运委托',
          apiService,
          fields: [
            {
              key: 'mode',
              label: '运输方式',
              type: 'select',
              required: true,
              options: [
                { label: '陆运', value: 'land' },
                { label: '海运', value: 'sea' },
                { label: '快运', disabled: true, value: 'rush' },
              ],
              defaultValue: 'land',
            },
            {
              key: 'origin',
              label: '起运地',
              defaultValue: '江湾',
              required: true,
            },
            {
              key: 'wharf',
              label: '码头',
              formVisibleWhen: (state) => state.mode === 'sea',
              required: true,
              defaultValue: '海榆码头',
            },
            { key: 'note', label: '附言' },
          ],
        };
        return () => h(Page, { config });
      },
    },
  });
  routes.push({
    path: '/wind',
    meta: { title: '风洞标定' },
    component: {
      render: () =>
        h('form', [
          h('h2', '风洞标定'),
          h('input', { 'aria-label': '基准风速', readonly: true, value: '31' }),
          h('input', { 'aria-label': '检定周期', disabled: true, value: '18' }),
          h('input', {
            'aria-label': '访问凭据',
            type: 'password',
            value: 'CANARY_DO_NOT_SHARE',
          }),
        ]),
    },
  });
}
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
      h(RouterView),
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
