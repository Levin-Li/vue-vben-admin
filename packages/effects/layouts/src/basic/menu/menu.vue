<script lang="ts" setup>
import { ref } from 'vue';
import type { StyleValue } from 'vue';

import type { MenuRecordRaw, ThemeModeType } from '@vben/runtime/types';

import { Menu } from '@vben-core/ui/menu';

interface Props {
  accordion?: boolean;
  collapse?: boolean;
  collapseShowTitle?: boolean;
  defaultActive?: string;
  defaultOpeneds?: string[];
  menus?: MenuRecordRaw[];
  mode?: 'horizontal' | 'vertical';
  popupStyle?: StyleValue;
  rounded?: boolean;
  scrollToActive?: boolean;
  theme?: ThemeModeType;
}

const props = withDefaults(defineProps<Props>(), {
  accordion: true,
  menus: () => [],
});

const emit = defineEmits<{
  open: [string, string[]];
  select: [string, string?];
}>();

function handleMenuSelect(key: string) {
  emit('select', key, props.mode);
}

function handleMenuOpen(key: string, path: string[]) {
  emit('open', key, path);
}
const menuRef=ref<{clickVisible:(path:string,check:()=>Promise<void>)=>Promise<void>}>();
defineExpose({clickVisible(path:string,check:()=>Promise<void>){
 if(!menuRef.value)throw Object.assign(Error('侧栏尚未就绪'), { menuFailure: 'menu_not_ready' });
 return menuRef.value.clickVisible(path,check);
}});
</script>

<template>
  <Menu ref="menuRef"
    :accordion="accordion"
    :collapse="collapse"
    :collapse-show-title="collapseShowTitle"
    :default-active="defaultActive"
    :menus="menus"
    :mode="mode"
    :popup-style="popupStyle"
    :rounded="rounded"
    scroll-to-active
    :theme="theme"
    @open="handleMenuOpen"
    @select="handleMenuSelect"
  />
</template>
