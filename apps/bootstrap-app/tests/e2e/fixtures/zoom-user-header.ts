import { createApp, defineComponent, h, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { preferences } from '@vben-core/foundation/preferences';
import { useUserStore } from '@vben/runtime/stores';
import LayoutHeader from '../../../../../packages/effects/layouts/src/basic/header/header.vue';
import UserDropdown from '../../../../../packages/effects/layouts/src/widgets/user-dropdown/user-dropdown.vue';
import InterfaceScaleControl from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import 'ant-design-vue/dist/reset.css';

Object.assign(preferences.widget, { globalSearch: false, themeToggle: false, languageToggle: false, timezone: false, fullscreen: false, notification: false });
const pinia = createPinia();
setActivePinia(pinia);
useUserStore().setUserInfo({id:'header-user',superAdmin:true,roles:[]} as any);
const Fixture = defineComponent({
  setup() {
    const selected = ref(false);
    return () => h('div', [h('header', {class: 'fixture-header'}, [h(LayoutHeader, {}, {
      'header-top-right': () => h(InterfaceScaleControl, {userId: 'header-user'}),
      'user-dropdown': () => h(UserDropdown, {text: '平台超管',enableShortcutKey: false, profileMenu: {text:'个人中心测试',handler:()=>{selected.value=true}}}),
    })]), h('span', {'data-testid':'header-selection'}, selected.value?'已选择':'未选择')]);
  },
});
createApp(Fixture).use(pinia).mount('#app');
