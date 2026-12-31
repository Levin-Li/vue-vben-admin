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
import contract from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/report-data-attr-contract.json';
import { registerOakDataAttrContract } from '../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/register-data-attr-contract';

// 仅供本机界面验证：虚构数据保存在内存，不连接数据库。
const sources: any[] = [{ id: '__system__', name: '本系统数据源', databaseType: 'PostgreSQL', systemDefault: true, enable: true, passwordConfigured: false, connectionProperties: {} }];
sources.push({ id: 'fixture-pg', name: '示例外部来源', databaseType: 'PostgreSQL', optimisticLock: 0, systemDefault: false, enable: true });
// 只验收历史类型展示，不建立任何外部连接。
for (const databaseType of ['MySQL','Oracle','MariaDB','SQLServer','ClickHouse','Dameng']) {
  sources.push({id:'fixture-'+databaseType,name:databaseType+' 示例',databaseType,systemDefault:false,enable:false,editable:false});
}
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: ReportDataSource }] });
const shell = defineComponent({ setup: () => () => h(ConfigProvider, null, () => h('div', [h('div', '隔离体验 · 虚构数据仅保存在当前页面'), h(RouterView)])) });
void initPreferences({ namespace: 'report-datasource-preview' }).then(async () => {
  registerOakDataAttrContract();
  setAdminFrameworkRuntime({ requestClient: { async get() { return []; }, async request(path: string, options: { method?: string; data?: any }) {
    if (path.includes('/ReportDataSource/list')) return { items: structuredClone(sources), totals: sources.length };
    if (path.includes('/ReportDataSource/testConnection')) return sources.some((item) => !item.systemDefault && item.enable && item.id === options.data.id && item.optimisticLock === options.data.optimisticLock);
    if (path.includes('/ReportDataSource/create')) { const item = { ...options.data, id: `fixture-${sources.length}`, optimisticLock: 0, systemDefault: false, passwordConfigured: !!options.data.password }; delete item.password; sources.push(item); return item.id; }
    if (path.includes('/ReportDataSource/update')) { const index = sources.findIndex((item) => item.id === options.data.id); if (index < 0) throw new Error('数据源不存在'); sources[index] = { ...sources[index], ...options.data, password: undefined, optimisticLock: sources[index].optimisticLock + 1 }; return sources[index].id; }
    return [];
  } } as any });
  const pinia = createPinia();
  const app = createApp(shell).use(pinia).use(router);
  useUserStore(pinia).setUserInfo({ userId: 'fixture', id: 'fixture', username: 'fixture', realName: '虚构用户', avatar: '', isSuperAdmin: true, roles: ['R_PLATFORM_SA'] });
  useAccessStore(pinia).setAccessToken('fixture');
  const allowed = contract.policies.flatMap((policy) => {
    const group = policy.groups.find((item) => item.name === '连接配置');
    return group && policy.operation ? [{ operation: policy.operation, groupKeys: [group.id] }] : [];
  });
  initializeDataAttrFieldGrants({ version: 1, allowed });
  await router.push('/'); await router.isReady(); app.mount('#app');
});
