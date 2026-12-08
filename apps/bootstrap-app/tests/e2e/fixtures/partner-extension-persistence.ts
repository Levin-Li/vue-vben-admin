import { createApp, h } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import { setAdminFrameworkRuntime } from '@levin/admin-framework';
import { requestClient } from '@levin/admin-framework/framework-commons/app/api/request';
import CrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { partnerCommonFields } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/partner/config';

const port = new URLSearchParams(location.search).get('port') || '';
if (!/^\d{2,5}$/.test(port)) throw new Error('仅允许显式回环隔离夹具端口');
// 浏览器访问同源路径；测试进程将该路径透明转发至独立回环 H2 服务。
const base = '/fixture/partner';
const request = async (path: string, options?: RequestInit) => {
  const response = await fetch(`${base}${path}`, options);
  if (!response.ok) throw new Error(`隔离夹具失败 ${response.status}`);
  return response.json();
};
const extensionField = partnerCommonFields.find((field) => field.key === 'exInfo');
const editorField = partnerCommonFields.find((field) => field.key === 'exInfoEditor');
if (!editorField) throw new Error('伙伴编辑器配置字段缺失');
if (!extensionField) throw new Error('伙伴扩展字段缺失');
const config = {
  apiBase: '/FixturePartner', title: '伙伴扩展验收', allowCreate: false, allowDelete: false,
  apiService: {
    list: async () => request('/list'),
    retrieve: async () => request('/detail'),
    update: async (body: unknown) => request('/update', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  },
  fields: [
    { key: 'name', label: '伙伴名称', type: 'text', table: true, form: true },
    editorField,
    extensionField,
  ],
};
const pinia = createPinia(); setActivePinia(pinia);
useUserStore().setUserInfo({ id: 'fixture', superAdmin: true, tenantId: 'fixture-tenant', roles: [] } as any);
useAccessStore().setAccessCodes([]); setAdminFrameworkRuntime({ requestClient });
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] });
await router.push('/'); await router.isReady();
createApp({ render: () => h(CrudPage as any, { config }) }).use(pinia).use(router).mount('#app');
