import '../packages/business/oak-base-admin/node_modules/ant-design-vue/dist/reset.css';
import '../packages/runtime/src/vendor/styles/index.ts';
import '../packages/runtime/src/vendor/styles/antd/index.css';
import { createApp, defineComponent, h } from 'vue';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { ConfigProvider } from 'ant-design-vue';
import { initPreferences } from '../packages/@core/foundation/src/vendor/preferences/index.ts';
import { useUserStore } from '../packages/runtime/src/vendor/stores/modules/user';
import { useAccessStore } from '../packages/runtime/src/vendor/stores/modules/access';
import { setAdminFrameworkRuntime } from '../packages/business/admin-framework/src/framework-commons/runtime';
import ReportDataSource from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-data-source/index.vue';
import { initializeDataAttrFieldGrants } from '../packages/business/admin-framework/src/framework-commons/data-attr-policy';
import { registerOakDataAttrContract } from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/register-data-attr-contract';

// 仅供本机界面验证：虚构数据保存在内存，不连接数据库。
const sources: any[] = [{ id: '__system__', name: '本项目默认数据源', systemDefault: true, enable: true, passwordConfigured: false, connectionProperties: {} }];
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: ReportDataSource }] });
const shell = defineComponent({ setup: () => () => h(ConfigProvider, null, () => h('div', [h('div', '隔离体验 · 虚构数据仅保存在当前页面'), h(RouterView)])) });
void initPreferences({ namespace: 'report-datasource-preview' }).then(async () => {
  registerOakDataAttrContract();
  setAdminFrameworkRuntime({ requestClient: { async request(path: string, options: { method?: string; data?: any }) {
    if (path.includes('/ReportDataSourceManagement/list')) return structuredClone(sources);
    if (path.includes('/ReportDataSourceManagement/create')) { const item = { ...options.data, id: `fixture-${sources.length}`, optimisticLock: 0, systemDefault: false, passwordConfigured: !!options.data.password }; delete item.password; sources.push(item); return item.id; }
    if (path.includes('/ReportDataSourceManagement/update')) { const index = sources.findIndex((item) => item.id === options.data.id); if (index < 0) throw new Error('数据源不存在'); sources[index] = { ...sources[index], ...options.data, password: undefined, optimisticLock: sources[index].optimisticLock + 1 }; return sources[index].id; }
    return [];
  } } as any });
  const pinia = createPinia();
  const app = createApp(shell).use(pinia).use(router);
  useUserStore(pinia).setUserInfo({ userId: 'fixture', id: 'fixture', username: 'fixture', realName: '虚构用户', avatar: '', isSuperAdmin: true, roles: ['R_PLATFORM_SA'] });
  useAccessStore(pinia).setAccessToken('fixture');
  initializeDataAttrFieldGrants({ version: 1, allowed: [] });
  await router.push('/'); await router.isReady(); app.mount('#app');
});
