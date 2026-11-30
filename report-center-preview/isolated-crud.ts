import '../packages/business/oak-base-admin/node_modules/ant-design-vue/dist/reset.css';
import '../packages/runtime/src/vendor/styles/index.ts';
import '../packages/runtime/src/vendor/styles/antd/index.css';

import { createApp, defineComponent, h, ref } from 'vue';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { ConfigProvider } from 'ant-design-vue';

import { initPreferences } from '../packages/@core/foundation/src/vendor/preferences/index.ts';
import { useUserStore } from '../packages/runtime/src/vendor/stores/modules/user';
import { useAccessStore } from '../packages/runtime/src/vendor/stores/modules/access';
import { setAdminFrameworkRuntime } from '../packages/business/admin-framework/src/framework-commons/runtime';
import ReportCenter from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/index.vue';
import Designer from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-designer/index.vue';
import ReportView from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/index.vue';

// 仅供源码仓库隔离测试使用；两条路由指向实际报表管理和设计页面。
const router = createRouter({ history: createMemoryHistory(), routes: [
  { path: '/clob/V1/ReportDefinitionManagement', component: ReportCenter },
  { path: '/clob/V1/ReportDesigner', component: Designer },
] });
let simulateConcurrentUpdate = async () => {};
const simulatedStatus = ref('模拟并发修改');
const shell = defineComponent({ setup: () => () => h(ConfigProvider, null, () => h('div', [
  h('button', { onClick: () => router.push('/fixture/report-view') }, '打开测试报表'),
  h('button', { onClick: () => router.push('/clob/V1/ReportDefinitionManagement') }, '返回测试管理'),
  h('button', { onClick: () => void simulateConcurrentUpdate() }, simulatedStatus.value),
  h(RouterView),
])) });

// 测试会话只从回环夹具获取；报表接口走真实 HTTP，其他外围接口使用空替身。
void initPreferences({ namespace: 'report-real-crud-fixture' }).then(async () => {
  const sessionResponse = await fetch('/isolated-api/fixture/session', { cache: 'no-store' });
  if (!sessionResponse.ok) throw new Error('隔离会话不可用');
  const session = await sessionResponse.json();
  simulateConcurrentUpdate = async () => {
    const base = '/isolated-api/com.levin.oak.base/V1/api/ReportDefinitionManagement/';
    const post = async (path: string, data: unknown) => {
      const response = await fetch(base + path, { method: 'POST', credentials: 'omit',
        headers: { 'Content-Type': 'application/json', [session.header]: session.token }, body: JSON.stringify(data) });
      if (!response.ok) throw new Error('隔离并发修改失败');
      return (await response.json()).data;
    };
    try {
      const current = await post('getDraft', { reportId: session.reportId });
      await post('updateBasic', { reportId: session.reportId, expectedLock: current.optimisticLock,
        expectedDefinitionVersion: current.definitionVersion, name: '隔离并发修改' });
      simulatedStatus.value = '并发修改已完成';
    } catch { simulatedStatus.value = '并发修改失败'; }
  };
  router.addRoute({ path: '/fixture/report-view', component: ReportView,
    meta: { title: '隔离报表', fixedQuery: { reportId: session.reportId } } });
  setAdminFrameworkRuntime({ requestClient: { async request(path: string, options: { method?: string; data?: unknown }) {
    if (!path.includes('/ReportDefinitionManagement/') && !path.includes('/ReportDefinition/use/')) return [];
    const response = await fetch(`/isolated-api${path}`, { method: options.method || 'GET', credentials: 'omit',
      headers: { 'Content-Type': 'application/json', [session.header]: session.token },
      ...(options.data === undefined ? {} : { body: JSON.stringify(options.data) }) });
    if (!response.ok) throw new Error(`隔离请求失败 (${response.status})`);
    return (await response.json()).data;
  } } as any });
  const pinia = createPinia();
  const app = createApp(shell).use(pinia).use(router);
  useUserStore(pinia).setUserInfo({ userId: 'fixture', id: 'fixture', username: 'fixture', realName: '虚构用户', avatar: '', isSuperAdmin: true });
  useAccessStore(pinia).setAccessToken(session.token);
  await router.push('/clob/V1/ReportDefinitionManagement');
  await router.isReady();
  app.mount('#app');
});
