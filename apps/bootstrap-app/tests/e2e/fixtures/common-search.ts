import { createApp, h, ref, shallowRef } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createPinia, setActivePinia } from 'pinia';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import { setAdminFrameworkRuntime } from '../../../../../packages/business/admin-framework/src/framework-commons/runtime';
import {
  initializeDataAttrFieldGrants,
  registerDataAttrStaticIndex,
} from '../../../../../packages/business/admin-framework/src/framework-commons/data-attr-policy';
import {
  oakDataAttrIndex,
  oakDataAttrLoaders,
} from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/generated-data-attr-shards';

if (location.hostname !== '127.0.0.1') throw new Error('仅供本地浏览器验证');
const pinia = createPinia();
setActivePinia(pinia);
const actor = new URLSearchParams(location.search).get('actor') || 'admin';
useUserStore().setUserInfo({
  id: actor,
  platformUser: true,
  superAdmin: actor === 'admin',
  roles: [],
} as any);
useAccessStore().setAccessCodes([]);
registerDataAttrStaticIndex(oakDataAttrIndex, oakDataAttrLoaders);
initializeDataAttrFieldGrants({ version: 1, allowed: [] });
const pages = import.meta.glob(
  '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/*/index.vue',
);
const current = shallowRef();
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    {
      path: '/:resource',
      name: 'SearchFixture',
      component: { render: () => null },
    },
  ],
});
async function query(path: string, options: any = {}) {
  if (/\/Domain\/(emailReceiving\/|syncStatus|renewDomain)/.test(path)) {
    const response = await fetch('/__fixture__/domain-action', {
      method: 'POST',
      body: JSON.stringify({ path, id: options.data?.id }),
    });
    if (!response.ok) throw new Error('模拟域名请求失败');
    return response.json();
  }
  if (path.endsWith('/operationProfile')) {
    const allowed = { enabled: true, visible: true };
    return { operations: { dnsRecords: allowed, renew: allowed, syncStatus: allowed } } as any;
  }
  if (path.includes('/enums/'))
    return {
      fullName: decodeURIComponent(path.split('/').pop()!),
      options: decodeURIComponent(path).includes('EInvoice$Status')
        ? ['Draft', 'Applied', 'Processing', 'Issued', 'Failed', 'Cancelled'].map(
            (value, i) => ({
              value,
              label: ['草稿', '已申请', '处理中', '已开具', '开票失败', '已取消'][i],
            }),
          )
        : [],
    } as any;
  if (options.responseReturn === 'raw')
    return { status: 200, data: { itemList: [] } } as any;
  if (path.includes('providerSelectionModes')) return {} as any;
  if (!/\/(?:list|authorizedMenuList)$/.test(path)) return [] as any;
  const response = await fetch('/__fixture__/search', {
    method: 'POST',
    body: JSON.stringify({
      path,
      params: options.params,
      headers: options.headers,
    }),
  });
  if (!response.ok) throw new Error('隔离查询失败');
  return response.json();
}
const unused = async () => null as any;
setAdminFrameworkRuntime({
  requestClient: {
    get: query,
    post: unused,
    put: unused,
    delete: unused,
    request: (path, config) => query(String(path), config),
  },
});
async function openPage(name: string) {
  const entry = Object.entries(pages).find(([key]) =>
    key.endsWith('/' + name + '/index.vue'),
  );
  if (!entry) throw new Error('未找到页面 ' + name);
  current.value = undefined;
  await router.push('/' + name);
  const mod = (await entry[1]()) as any;
  current.value = mod.default;
}
Object.assign(window, { openPage });
const fixtureWidth=Number(new URLSearchParams(location.search).get('width'));
if(fixtureWidth>0)document.getElementById('app')!.style.maxWidth=fixtureWidth+'px';
const unified=new URLSearchParams(location.search).get('fixture')==='unified';
if(new URLSearchParams(location.search).get('fixture')==='list-sort'){
  await router.push('/sort-acceptance'); await router.isReady();
  const {mountListSort}=await import('./list-sort-acceptance');
  mountListSort(pinia,router);
}else if(new URLSearchParams(location.search).get('fixture')==='required-submit'){
  await router.push('/required-submit');await router.isReady();
  const {mountRequiredSubmit}=await import('./required-submit');
  mountRequiredSubmit(pinia,router);
}else if(new URLSearchParams(location.search).get('fixture') === 'form-choice'){
  await router.push('/form-choice'); await router.isReady();
  const { mountFormChoice } = await import('./form-choice-presentation');
  mountFormChoice(pinia, router);
}else if(unified){
  await router.push('/fixture');await router.isReady();
  const {mountUnifiedLayout}=await import('./unified-layout');
  mountUnifiedLayout(pinia,router);
}else{
await openPage(new URLSearchParams(location.search).get('page') || 'area');
await router.isReady();
createApp({ render: () => (current.value ? h(current.value) : null) })
  .provide('levin:single-page',ref(new URLSearchParams(location.search).get('single')==='true'))
  .use(pinia)
  .use(router)
  .mount('#app');
}
