import './adaptive-setup';
import { createApp, h, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { useUserStore } from '@vben/runtime/stores';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import { setAdminFrameworkRuntime } from '../../../../../packages/business/admin-framework/src/framework-commons/runtime';
import Scale from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import Users from '../../../../../packages/business/admin-framework/src/framework-commons/shared/user-org-selector.vue';
import Panel from '../../../../../packages/business/admin-framework/src/framework-commons/shared/draggable-floating-panel.vue';
import Mobile from '../../../../../packages/business/admin-framework/src/framework-commons/app/global-org-selector.vue';
import { globalOrgSelectorRuntimeState } from '../../../../../packages/business/admin-framework/src/framework-commons/app/global-org-selector-runtime';
import Routes from '../../../../../packages/business/admin-framework/src/framework-commons/app/layouts/sync-menu-routes-modal.vue';
import Labels from '../../../../../packages/business/admin-framework/src/framework-commons/app/layouts/sync-i18n-labels-modal.vue';
import Domain from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/domain/dns-record-manager.vue';
import Site from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/tenant-site/dns-record-manager.vue';
import Buttons from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/menu/op-button-editor.vue';
import { domainService } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/domain-service';
import { tenantSiteService } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/tenant-site-service';

const pinia = createPinia();
setActivePinia(pinia);
useUserStore().setUserInfo({ id: 'layout', admin: true, roles: [] } as any);
const empty = async () => [] as any;
setAdminFrameworkRuntime({
  requestClient: {
    get: empty,
    post: empty,
    put: empty,
    delete: empty,
    request: empty,
  },
});
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { render: () => null } }],
});
await router.push('/');
await router.isReady();
const records = async () => [
  {
    id: '1',
    recordType: 'A',
    host: 'demo',
    value: '192.0.2.1',
    ttl: 60,
    priority: 1,
  },
];
domainService.listDnsRecords = records;
tenantSiteService.listDnsRecords = records;
const orgLoadApi = async () =>
  Array.from({ length: 80 }, (_, i) => ({
    id: 'org' + i,
    name: '示例组织' + i,
  }));
globalOrgSelectorRuntimeState.enabled = true;
globalOrgSelectorRuntimeState.valueContent = {
  orgLoadApi,
  selectableTypes: ['org'],
};
const mode = ref('panel');
const content = () => {
  switch (mode.value) {
    case 'routes':
      return h(Routes, { open: true });
    case 'labels':
      return h(Labels, { open: true });
    case 'domain':
      return h(Domain, {
        open: true,
        domain: { id: 'demo', name: 'example.test' } as any,
      });
    case 'site':
      return h(Site, {
        open: true,
        site: { id: 'demo', name: 'example.test' } as any,
      });
    case 'buttons':
      return h(Buttons, { value: [{ label: '示例', opName: 'demo' }] });
    case 'mobile':
      return h(Mobile, { mobileOnly: true });
    case 'org':
      return h(
        'div',
        { id: 'org', style: 'position:fixed;top:15%;left:15%;width:70%' },
        [
          h(Users, {
            orgLoadApi,
            selectableTypes: ['org'],
            placeholder: '组织选择',
          }),
        ],
      );
    default:
      return h(
        Panel,
        {
          name: '位置测试',
          storageKey: 'layout-panel',
          resizeMinimum: { width: 8, height: 5 },
          placementIndex: 1,
        },
        {
          default: () =>
            h(
              'div',
              {
                style:
                  'width:min(var(--floating-width,14rem),calc(var(--admin-interface-viewport-width,100vw) - 2rem));height:var(--floating-height,8rem);max-height:calc(var(--admin-interface-viewport-height,100vh) - 2rem);padding:2.5rem 0 0 2rem;overflow:auto',
              },
              '面板内容',
            ),
        },
      );
  }
};
createApp({
  render: () =>
    h('main', [
      h(Scale, { userId: 'control-sizes' }),
      h(
        'nav',
        {
          style:
            'position:fixed;bottom:0;z-index:5000;display:flex;flex-wrap:wrap',
        },
        [
          'panel',
          'org',
          'mobile',
          'routes',
          'labels',
          'domain',
          'site',
          'buttons',
        ].map((key) =>
          h(
            'button',
            { onClick: () => (mode.value = key), style: 'padding:.3rem' },
            key,
          ),
        ),
      ),
      content(),
    ]),
})
  .use(pinia)
  .use(router)
  .mount('#app');
