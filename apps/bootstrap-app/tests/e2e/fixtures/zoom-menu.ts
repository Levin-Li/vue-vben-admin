import { createApp, h, ref } from 'vue';
import Menu from '../../../../../packages/@core/ui/src/vendor/menu/menu.vue';

createApp({
  setup() {
    const active = ref('/one');
    return () => h('div', { style: 'width:240px;padding:12px' }, [h(Menu, {
      menus: [{ path: '/one', name: '菜单一' }, { path: '/two', name: '菜单二' }],
      defaultActive: active.value,
      onSelect: (path: string) => { active.value = path; },
    })]);
  },
}).mount('#app');
