import '../packages/business/oak-base-admin/node_modules/ant-design-vue/dist/reset.css';
import '../packages/runtime/src/vendor/styles/index.ts';
import '../packages/runtime/src/vendor/styles/antd/index.css';

import { createApp, defineComponent, h, KeepAlive, ref } from 'vue';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter, RouterLink, RouterView } from 'vue-router';
import { ConfigProvider } from 'ant-design-vue';
import InterfaceScale from '../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import MenuView from '../packages/@core/ui/src/vendor/menu/menu.vue';

import { initPreferences } from '../packages/@core/foundation/src/vendor/preferences/index.ts';
import { useUserStore } from '../packages/runtime/src/vendor/stores/modules/user';
import { useAccessStore } from '../packages/runtime/src/vendor/stores/modules/access';
import { setAdminFrameworkRuntime } from '../packages/business/admin-framework/src/framework-commons/runtime';
import ReportCenter from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/index.vue';
import Designer from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-designer/index.vue';
import ReportView from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/index.vue';
import ReportSharedDataset from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-shared-dataset/index.vue';
import { setReportTenantView } from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/report-request-service';

// 仅供源码仓库隔离测试使用；两条路由指向实际报表管理和设计页面。
const router = createRouter({ history: createMemoryHistory(), routes: [
  { path: '/clob/V1/ReportDefinition', component: ReportCenter },
  { path: '/clob/V1/ReportDesigner', component: Designer },
  { path: '/clob/V1/ReportDataset', component: ReportSharedDataset },
] });
let simulateConcurrentUpdate = async () => {};
const simulatedStatus = ref('模拟并发修改');
const externalPreviewId = ref('');
const generatedMenuEnabled = ref(false);
const generatedMenu = ref<{ path: string; title: string }>();
const generatedMenuTree = ref<Array<{ path: string; name: string; children?: any[] }>>([]);
const keepAliveFixture = ref(false);
let loadGeneratedMenu = async () => {};
const shell = defineComponent({ setup: () => () => h(ConfigProvider, null, () => h('div', [
  h(InterfaceScale, { userId: 'isolated-report' }),
  h('button', { onClick: () => router.push('/fixture/report-view') }, '打开测试报表'),
  h('button', { onClick: () => router.push('/clob/V1/ReportDefinition') }, '返回测试管理'),
  h('button', { onClick: () => router.push('/clob/V1/ReportDataset') }, '共享数据集管理'),
  h('button', { onClick: () => setReportTenantView(true, true) }, '站点租户测试视角'),
  h('button', { onClick: () => void simulateConcurrentUpdate() }, simulatedStatus.value),
  externalPreviewId.value ? h('button', { onClick: () => router.push({ path: '/clob/V1/ReportDesigner', query: { reportId: externalPreviewId.value } }) }, '打开外部预览设计') : null,
  generatedMenuEnabled.value ? h('button', { onClick: () => void loadGeneratedMenu() }, '读取生成的报表菜单') : null,
  generatedMenu.value ? h('nav', { 'aria-label': '隔离报表菜单' }, [h(RouterLink, { to: generatedMenu.value.path }, () => generatedMenu.value!.title)]) : null,
  generatedMenuTree.value.length ? h('nav', { 'aria-label': '实际菜单组件' }, [h(MenuView, {
    menus: generatedMenuTree.value, defaultOpeneds: generatedMenuTree.value.flatMap((root) => [root.path, ...(root.children || []).map((child) => child.path)]),
    onSelect: (path: string) => void router.push(path),
  })]) : null,
  keepAliveFixture.value ? h(RouterView, null, { default: ({ Component }: any) => h(KeepAlive, null, () => Component) }) : h(RouterView),
])) });

// 测试会话只从回环夹具获取；报表接口走真实 HTTP，其他外围接口使用空替身。
void initPreferences({ namespace: 'report-real-crud-fixture' }).then(async () => {
  const demoSessionKey = 'report-isolated-demo-session-v1';
  let session: any;
  try {
    const cached = JSON.parse(sessionStorage.getItem(demoSessionKey) || 'null');
    if (cached?.allowReload === true && typeof cached.token === 'string' && typeof cached.header === 'string'
      && typeof cached.reportId === 'string') session = cached;
  } catch { /* 会话存储不可用时继续使用一次性会话。 */ }
  if (!session) {
    const sessionResponse = await fetch('/isolated-api/fixture/session', { cache: 'no-store' });
    if (!sessionResponse.ok) throw new Error('隔离会话不可用');
    session = await sessionResponse.json();
    if (session.allowReload === true) {
      try { sessionStorage.setItem(demoSessionKey, JSON.stringify(session)); } catch { /* 保持一次性会话。 */ }
    }
  }
  keepAliveFixture.value = session.keepAliveFixture === true;
  if (session.externalPreview) externalPreviewId.value = session.reportId;
  if (session.generatedMenuFixture) {
    generatedMenuEnabled.value = true;
    loadGeneratedMenu = async () => {
      const response = await fetch('/isolated-api/fixture/generated-menu', { cache: 'no-store', headers: { [session.header]: session.token } });
      if (!response.ok) throw new Error('隔离菜单不可用');
      const menu = await response.json();
      const [{ buildMenuRoutes }, { reportMenuRoute }] = await Promise.all([
        import('../packages/business/admin-framework/src/framework-commons/app/api/core/menu-route'),
        import('../packages/business/oak-base-admin/src/modules/com_levin_oak_base/report-menu-route'),
      ]);
      const route = buildMenuRoutes([menu], [{ ...reportMenuRoute, resource: 'ReportView', title: '报表',
        description: '隔离报表菜单', icon: 'lucide:chart-no-axes-combined' }])
        .find((item) => item.path.startsWith('/menu/report/'));
      if (!route || route.meta?.fixedQueryError) throw new Error('隔离菜单路由无效');
      router.addRoute({ path: route.path, component: ReportView, meta: route.meta });
      if (menu.tenantSession) {
        session.token = menu.tenantSession.token;
        setReportTenantView(false, true);
        useUserStore(pinia).setUserInfo({ userId: menu.tenantSession.actorId, id: menu.tenantSession.actorId,
          username: 'fixture', realName: '虚构租户用户', avatar: '', tenantId: menu.tenantSession.tenantId, isSuperAdmin: false });
        const access = useAccessStore(pinia);
        access.setAccessCodes(menu.tenantSession.accessCodes);
        access.setAccessToken(session.token);
        const authorized = await fetch('/isolated-api/fixture/authorized-menu', { cache: 'no-store',
          headers: { [session.header]: session.token } });
        if (!authorized.ok) throw new Error('隔离授权菜单不可用');
      }
      generatedMenu.value = { path: route.path, title: String(route.meta?.title || menu.label || menu.name) };
      if (!Array.isArray(menu.parents) || menu.parents.length !== 2 || menu.parents.some((parent: any) => !parent.path || !parent.name))
        throw new Error('隔离菜单父链无效');
      const [root, group] = menu.parents;
      generatedMenuTree.value = [{ path: root.path, name: root.name, children: [{ path: group.path, name: group.name,
        children: [{ path: route.path, name: generatedMenu.value.title }] }] }];
    };
  }
  simulateConcurrentUpdate = async () => {
    const base = '/isolated-api/com.levin.oak.base/V1/api/ReportDefinition/';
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
  const fixtureRequest = async (path: string, options: { method?: string; data?: unknown; params?: Record<string, unknown>; headers?: Record<string, string> } = {}) => {
    // 隔离库不含个人设置表，仅模拟首次进入时没有已保存方案的列表。
    if (path.endsWith('/UserPersonalSetting/list') && (!options.method || options.method === 'GET'))
      return { items: [], totals: 0 };
    if (!path.includes('/ReportDataset/') && !path.includes('/ReportDataSource/')
      && !path.includes('/ReportDefinitionManagement/') && !path.includes('/ReportDefinition/')
      && !path.includes('/ReportSharedDatasetManagement/') && !path.includes('/ReportDataSourceManagement/')) return [];
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(options.params || {})) if (value != null) query.append(key, String(value));
    const suffix = query.size ? `${path.includes('?') ? '&' : '?'}${query}` : '';
    const response = await fetch(`/isolated-api${path}${suffix}`, { method: options.method || 'GET', credentials: 'omit',
      headers: { ...(options.headers || {}), 'Content-Type': 'application/json', [session.header]: session.token },
      ...(options.data === undefined ? {} : { body: JSON.stringify(options.data) }) });
    if (!response.ok) throw { response: { data: await response.json() } };
    const data = (await response.json()).data;
    // 外部报表入口尚未开放，仅该隔离夹具向页面提供已启用的测试能力。
    if (session.externalPreview && (path.endsWith('/capabilities') || path.endsWith('/designCapabilities')))
      return { ...data, externalDatasetAvailable: true, externalDatasetTypes: ['PostgreSQL'] };
    return data;
  };
  setAdminFrameworkRuntime({ requestClient: {
    request: fixtureRequest,
    get: (path: string, options = {}) => fixtureRequest(path, { ...options, method: 'GET' }),
    post: (path: string, data?: unknown, options = {}) => fixtureRequest(path, { ...options, method: 'POST', data }),
    put: (path: string, data?: unknown, options = {}) => fixtureRequest(path, { ...options, method: 'PUT', data }),
    delete: (path: string, options = {}) => fixtureRequest(path, { ...options, method: 'DELETE' }),
  } as any });
  const pinia = createPinia();
  const app = createApp(shell).use(pinia).use(router);
  const actorId = session.nonSuperAdmin ? session.actorId : 'fixture';
  useUserStore(pinia).setUserInfo({ userId: actorId, id: actorId, username: 'fixture', realName: '虚构用户', avatar: '', tenantId: session.fixtureTenantId, isSuperAdmin: !session.nonSuperAdmin });
  const access = useAccessStore(pinia);
  if (session.nonSuperAdmin) access.setAccessCodes(session.accessCodes || []);
  access.setAccessToken(session.token);
  await router.push('/clob/V1/ReportDefinition');
  await router.isReady();
  app.mount('#app');
}).catch(() => {
  const root = document.querySelector('#app');
  if (root) {
    root.setAttribute('role', 'alert');
    root.textContent = '隔离演示无法打开：会话可能已在其他标签页使用，或演示服务已停止。请在原标签页继续，或重新启动隔离演示。';
  }
});

// 供回环验收脚本进入实际设计器，权限和租约仍由页面重新获取。
Object.assign(window, {returnToReports:()=>router.push("/clob/V1/ReportDefinition"),async openFixtureDesigner(reportId:string){
  await router.push({path:'/clob/V1/ReportDesigner',query:{reportId}});
}});
