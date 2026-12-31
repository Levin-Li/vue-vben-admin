<script setup lang="ts">
import { ref } from 'vue';
import type { MenuRecordRaw } from '@vben-core/foundation/typings';

import type { MenuProps } from './types';

import { useForwardProps } from '@vben-core/foundation/composables';

import { Menu } from './components';
import SubMenu from './sub-menu.vue';

interface Props extends MenuProps {
  menus: MenuRecordRaw[];
}

defineOptions({
  name: 'MenuView',
});

const props = withDefaults(defineProps<Props>(), {
  collapse: false,
});

const forward = useForwardProps(props);
const menuRef=ref<{clickVisible:(path:string,check:()=>Promise<void>)=>Promise<void>}>();
defineExpose({clickVisible(path:string,check:()=>Promise<void>){
 if(!menuRef.value)throw Object.assign(Error('侧栏尚未就绪'), { menuFailure: 'menu_not_ready' });
 return menuRef.value.clickVisible(path,check);
}});
</script>

<template>
  <Menu ref="menuRef" v-bind="forward">
    <template v-for="menu in menus" :key="menu.path">
      <SubMenu :menu="menu" />
    </template>
  </Menu>
</template>
