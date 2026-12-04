import { createApp, h } from 'vue';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import { setAdminFrameworkRuntime } from '@levin/admin-framework';
import { requestClient } from '@levin/admin-framework/framework-commons/app/api/request';
import CrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { setCurrentGlobalUserOrgRecords } from '@levin/admin-framework/framework-commons/app/global-org-context-state';

const pinia = createPinia();
setActivePinia(pinia);
useUserStore().setUserInfo({ id: 'fixture', superAdmin: true, tenantId: 'tenant-a', roles: [] } as any);
useAccessStore().setAccessCodes([]);
setAdminFrameworkRuntime({ requestClient });
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] });
await router.push('/');
await router.isReady();
const records = [
  { id: '1', name: '已授权记录', tenantId: 'tenant-a', businessOrgId: 'org-a', businessUserId: 'user-a' },
  { id: '2', name: '未返回摘要', tenantId: 'tenant-a', businessOrgId: 'org-missing', businessUserId: 'user-missing' },
];
const config = {
  apiBase: '/Fixture', title: '摘要测试', allowCreate: false, allowEdit: false, allowDelete: false,
  apiService: { list: async (params: { pageSize?: number }) => { const items = (params.pageSize || 0) > 10 ? [...records, { id: '3', name: '仅导出记录', tenantId: 'tenant-a', businessOrgId: 'org-export', businessUserId: 'user-export' }] : records; return { items, totals: items.length }; }, retrieve: async ({ id }: { id: string }) => records.find((item) => item.id === id) },
  fields: [
    { key: 'name', label: '名称', type: 'text', table: true },
    { key: 'businessOrgId', label: '组织', type: 'org-tree-select', table: true },
    { key: 'businessUserId', label: '用户', type: 'user-tree-select', table: true },
  ],
};
createApp({ render: () => h('div', [h('button', { 'data-testid': 'change-scope', onClick: () => setCurrentGlobalUserOrgRecords([{ id: 'org-a', orgId: 'org-a', tenantId: 'tenant-a', kind: 'org', name: '测试组织' }], true) }, '切换测试范围'), h(CrudPage as any, { config })]) }).use(pinia).use(router).mount('#app');
