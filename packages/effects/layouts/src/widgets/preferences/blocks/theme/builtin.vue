<script setup lang="ts">
import type { BuiltinThemeType } from '@vben/runtime/types';
import { BuiltinColorPalette } from '@vben/common-ui/color-picker';
// 保持原偏好入口的模型名称，颜色面板由公共组件统一实现。
defineProps<{ isDark: boolean }>();
const modelValue = defineModel<BuiltinThemeType>({ default: 'default' });
const themeColorPrimary = defineModel<string>('themeColorPrimary');
</script>
<template>
  <BuiltinColorPalette
    v-model="modelValue"
    v-model:theme-color-primary="themeColorPrimary"
    :is-dark="isDark"
  />
</template>
