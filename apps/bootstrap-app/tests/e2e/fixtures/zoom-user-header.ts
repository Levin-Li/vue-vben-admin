import { computed, createApp, defineComponent, h, provide, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { preferences } from '@vben-core/foundation/preferences';
import { useUserStore } from '@vben/runtime/stores';
import LayoutHeader from '../../../../../packages/effects/layouts/src/basic/header/header.vue';
import UserDropdown from '../../../../../packages/effects/layouts/src/widgets/user-dropdown/user-dropdown.vue';
import { isPlatformUser } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/user-identity';
import InterfaceScaleControl from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import 'ant-design-vue/dist/reset.css';

Object.assign(preferences.widget, {
  globalSearch: true,
  themeToggle: false,
  languageToggle: false,
  timezone: false,
  fullscreen: false,
  notification: false,
});
const pinia = createPinia();
setActivePinia(pinia);
const role = location.hash.slice(1) || 'super';
const user = useUserStore();
user.setUserInfo({
  id: 'header-user',
  superAdmin: role === 'super',
  platformUser: role === 'platform',
  roles: [],
} as any);
const Fixture = defineComponent({
  setup() {
    provide(
      'vben:showGlobalSearch',
      computed(() => isPlatformUser(user.userInfo)),
    );
    const target = ref<HTMLElement | null>(null);
    const selected = ref(false);
    return () =>
      h('div', [
        h('header', { class: 'fixture-header' }, [
          h(
            LayoutHeader,
            {},
            {
              'user-dropdown': () =>
                h(
                  UserDropdown,
                  {
                    text: '平台超管',
                    enableShortcutKey: false,
                    profileMenu: {
                      text: '个人中心测试',
                      handler: () => {
                        selected.value = true;
                      },
                    },
                  },
                  {
                    afterProfile: () =>
                      h('div', {
                        ref: target,
                        style: 'position:relative;width:14rem',
                      }),
                  },
                ),
            },
          ),
        ]),
        h(InterfaceScaleControl, {
          userId: 'header-user',
          menuTarget: target.value,
        }),
        h(
          'span',
          { 'data-testid': 'header-selection' },
          selected.value ? '已选择' : '未选择',
        ),
      ]);
  },
});
createApp(Fixture).use(pinia).mount('#app');
