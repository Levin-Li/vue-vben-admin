import '../packages/business/oak-base-admin/node_modules/ant-design-vue/dist/reset.css';
import '../packages/runtime/src/vendor/styles/index.ts';
import '../packages/runtime/src/vendor/styles/antd/index.css';
import { createApp, defineComponent, h, ref } from 'vue';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { Button, ConfigProvider } from 'ant-design-vue';
import { initPreferences } from '../packages/@core/foundation/src/vendor/preferences/index.ts';
import { useUserStore } from '../packages/runtime/src/vendor/stores/modules/user';
import { useAccessStore } from '../packages/runtime/src/vendor/stores/modules/access';
import { setAdminFrameworkRuntime } from '../packages/business/admin-framework/src/framework-commons/runtime';
import { initializeDataAttrFieldGrants } from '../packages/business/admin-framework/src/framework-commons/data-attr-policy';
import { registerOakDataAttrContract } from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/register-data-attr-contract';
import { reportDataSourceService } from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/report-data-source-service';
import { rbacService } from '../packages/business/admin-framework/src/framework-commons/app/api/rbac-service';
import Picker from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-external-dataset-picker.vue';
import ReportDataSource from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-data-source/index.vue';

// 仅源码仓库隔离验收：创建和列表走虚构会话与真实回环接口，元数据使用非业务替身。
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] });
void initPreferences({ namespace: 'report-source-browser-fixture' }).then(async () => {
  const response = await fetch('/isolated-api/fixture/session', { cache: 'no-store' });
  if (!response.ok) throw new Error('隔离会话不可用');
  const session = await response.json();
  (window as any).__reportFixtureOrg = { id: session.fixtureOrgId, name: '虚构授权组织', tenantId: session.fixtureTenantId };
  // 仅隔离宿主替代组织候选；来源创建仍由真实后端复核当前主体和组织范围。
  const fixtureOrg = { id: session.fixtureOrgId, name: '虚构授权组织', tenantId: session.fixtureTenantId,
    label: '虚构授权组织', value: session.fixtureOrgId, children: [] };
  rbacService.fetchAuthorizedOrgTree = async () => [fixtureOrg] as any;
  rbacService.fetchAuthorizedOrgOptions = async () => [fixtureOrg] as any;
  registerOakDataAttrContract();
  const fixtureRequest = async (path: string, options: { method?: string; data?: unknown; params?: Record<string, unknown>; headers?: Record<string, string> } = {}) => {
    if (!path.includes('/ReportDataSourceManagement/') && !path.includes('/ReportDataSource/')) return [];
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(options.params || {})) if (value != null) query.append(key, String(value));
    const result = await fetch(`/isolated-api${path}${query.size ? `?${query}` : ''}`, { method: options.method || 'GET', credentials: 'omit',
      headers: { ...(options.headers || {}), 'Content-Type': 'application/json', [session.header]: session.token },
      ...(options.data === undefined ? {} : { body: JSON.stringify(options.data) }) });
    if (!result.ok) throw { response: { data: await result.json() } };
    return (await result.json()).data;
  };
  setAdminFrameworkRuntime({ requestClient: {
    request: fixtureRequest,
    get: (path: string, options = {}) => fixtureRequest(path, { ...options, method: 'GET' }),
    post: (path: string, data?: unknown, options = {}) => fixtureRequest(path, { ...options, method: 'POST', data }),
    put: (path: string, data?: unknown, options = {}) => fixtureRequest(path, { ...options, method: 'PUT', data }),
    delete: (path: string, options = {}) => fixtureRequest(path, { ...options, method: 'DELETE' }),
  } as any });
  const provider = { list: async () => (await reportDataSourceService.list()).items.flatMap((item) =>
    !item.systemDefault && item.databaseType ? [{ id: item.id, name: item.name, databaseType: item.databaseType }] : []),
    metadata: async (id: string) => ({ dataSourceId: id, tables: [{ id: 'fixture_table', name: '虚构表', fields: [] }] }) };
  const shell = defineComponent({ setup() {
    const open = ref(false); const selected = ref('');
    const management = new URLSearchParams(location.search).get('mode') === 'management';
    return () => h(ConfigProvider, null, () => h('div', [h('p', '隔离测试：真实创建接口，虚构元数据'),
      ...(management ? [h(ReportDataSource)] : [
      h(Button, { onClick: () => { open.value = true; } }, () => '选择数据源'),
      h('output', { 'aria-label': '选择结果' }, selected.value),
      h(Picker, { open: open.value, allowCreate: true, supportedTypes: ['PostgreSQL'], contextKey: 'fixture', provider,
        onCancel: () => { open.value = false; }, onSelect: (metadata: { dataSourceId: string }) => { selected.value = metadata.dataSourceId; open.value = false; } })])]));
  } });
  const pinia = createPinia(); const app = createApp(shell).use(pinia).use(router);
  const actorId = session.actorId || 'fixture';
  useUserStore(pinia).setUserInfo({ userId: actorId, id: actorId, username: 'fixture', realName: '虚构用户', avatar: '', tenantId: session.fixtureTenantId, isSuperAdmin: false, roles: session.nonSuperAdmin ? [] : ['R_ORG_ADMIN'] });
  const access = useAccessStore(pinia);
  access.setAccessToken(session.token);
  access.setAccessCodes(session.accessCodes || ['com.levin.oak.base:平台数据-报表数据源::新增', 'com.levin.oak.base:平台数据-报表数据源::更新', 'com.levin.oak.base:平台数据-报表数据源::查询列表']);
  initializeDataAttrFieldGrants({ version: 1, allowed: session.fieldGrants || [] });
  await router.push('/'); await router.isReady(); app.mount('#app');
});
