import { createApp, h } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import { setAdminFrameworkRuntime } from '@levin/admin-framework';
import { requestClient } from '@levin/admin-framework/framework-commons/app/api/request';
import CrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { customerPageCrudConfig } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/customer/config';
import { supplierPartnerPageCrudConfig } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/supplier-partner/config';
import { channelPartnerPageCrudConfig } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/channel-partner/config';
import { legalSubjectPageCrudConfig } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/legal-subject/config';

const variants = { customer: customerPageCrudConfig, supplier: supplierPartnerPageCrudConfig, channel: channelPartnerPageCrudConfig, legal: legalSubjectPageCrudConfig };
const page = new URLSearchParams(location.search).get('page') as keyof typeof variants;
if (!Object.hasOwn(variants, page)) throw new Error('未知隔离业务页面');
const source = variants[page];
const fieldNames = new Set(['name', 'subjectName', 'subjectOrgId', 'subjectUserId']);
const fields = source.fields.filter((field) => fieldNames.has(field.key)).map((field) => ({ ...field, table: true, form: false, search: false }));
const record = { id: 'business-1', name: '测试业务主体', subjectName: '测试业务主体', tenantId: 'tenant-a', subjectOrgId: 'org-a', subjectUserId: 'user-a' };
const config = { ...source, allowCreate: false, allowEdit: false, allowDelete: false, fields, detailFields: undefined,
  apiService: { list: async () => ({ items: [record], totals: 1 }), retrieve: async () => record }, listPath: undefined, detailPath: undefined,
};
const pinia = createPinia(); setActivePinia(pinia);
useUserStore().setUserInfo({ id: 'fixture', superAdmin: true, tenantId: 'tenant-a', roles: [] } as any);
useAccessStore().setAccessCodes([]); setAdminFrameworkRuntime({ requestClient });
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] });
await router.push('/'); await router.isReady();
createApp({ render: () => h(CrudPage as any, { config }) }).use(pinia).use(router).mount('#app');
