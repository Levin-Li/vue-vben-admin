import { createApp, h } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { useUserStore } from '@vben/runtime/stores';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import Resize from '../../../../../packages/effects/common-ui/src/components/resize/resize.vue';
import Selector from '../../../../../packages/business/admin-framework/src/framework-commons/shared/user-org-selector.vue';
import '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
const query = new URLSearchParams(location.search);
const z = Number(query.get('scale')),
  local = Number(query.get('local') || 1);
const root = document.documentElement;
root.style.zoom = String(z);
root.toggleAttribute('data-admin-interface-scale', z !== 1);
root.style.setProperty('--admin-interface-scale', String(z));
root.style.setProperty(
  '--admin-interface-viewport-width',
  innerWidth / z + 'px',
);
root.style.setProperty(
  '--admin-interface-viewport-height',
  innerHeight / z + 'px',
);
window.addEventListener('resize', () => {
  root.style.setProperty(
    '--admin-interface-viewport-height',
    innerHeight / z + 'px',
  );
  root.style.setProperty(
    '--admin-interface-viewport-width',
    innerWidth / z + 'px',
  );
});
const pinia = createPinia();
setActivePinia(pinia);
const orgLoadApi = async () =>
  Array.from({ length: 24 }, (_, i) => ({
    name: '示例组织' + (i + 1),
    id: String(i + 1),
  }));
async function mount() {
  if (query.has('mobile')) {
    const { globalOrgSelectorRuntimeState } =
      await import('../../../../../packages/business/admin-framework/src/framework-commons/app/global-org-selector-runtime');
    const { default: Mobile } =
      await import('../../../../../packages/business/admin-framework/src/framework-commons/app/global-org-selector.vue');
    useUserStore().setUserInfo({ id: 'fixture', admin: true } as any);
    globalOrgSelectorRuntimeState.enabled = true;
    globalOrgSelectorRuntimeState.valueContent = {
      orgLoadApi,
      selectableTypes: ['org'],
    };
    createApp({ render: () => h(Mobile, { mobileOnly: true }) })
      .use(pinia)
      .mount('#app');
    return;
  }
  createApp({
    render: () =>
      h('main', [
        h(
          'div',
          {
            style: {
              position: 'relative',
              width: '560px',
              height: '360px',
              transform: 'scale(' + local + ')',
              transformOrigin: 'top left',
            },
          },
          [
            h(
              Resize,
              {
                x: 36,
                y: 40,
                w: 160,
                h: 120,
                isActive: true,
                parentScaleX: local,
                parentScaleY: local,
              },
              {
                default: () =>
                  h(
                    'div',
                    { style: 'width:100%;height:100%;background:#ddd' },
                    '拖动',
                  ),
              },
            ),
          ],
        ),
        ...['top', 'bottom'].map((side) =>
          h(
            'div',
            {
              id: side,
              style: 'position:fixed;right:8px;width:250px;' + side + ':24px',
            },
            [
              h(Selector, {
                placeholder: '选择组织',
                selectableTypes: ['org'],
                orgLoadApi,
              }),
            ],
          ),
        ),
      ]),
  })
    .use(pinia)
    .mount('#app');
}
void mount();
