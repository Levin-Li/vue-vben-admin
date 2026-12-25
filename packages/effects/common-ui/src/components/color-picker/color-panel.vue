<script setup lang="ts">
import type { BuiltinThemeType } from '@vben/runtime/types';
import { ref } from 'vue';
import { TinyColor } from '@vben/runtime/utils';
import { Input } from 'ant-design-vue';
import BuiltinTheme from './builtin-theme.vue';

// 复用原有内置色板与原生颜色、HEX 输入，不依赖任何业务存储。
withDefaults(defineProps<{ isDark?: boolean }>(), { isDark: false });
const color = defineModel<string>({ default: '#ffffff' });
const builtin = ref<BuiltinThemeType>('custom');
function change(value: string | undefined) {
  if (!value) return;
  const parsed = new TinyColor(value);
  if (parsed.isValid) color.value = parsed.toHexString();
}
</script>

<template>
  <!-- 原有色板负责预设选择，颜色值统一输出精确 HEX。 -->
  <div class="space-y-4">
    <BuiltinTheme
      v-model="builtin"
      :theme-color-primary="color"
      :is-dark="isDark"
      @update:theme-color-primary="change"
    />
    <label class="flex items-center gap-3 text-sm">
      <span>颜色</span>
      <input
        :value="color"
        type="color"
        aria-label="选择单色"
        class="h-9 w-12 cursor-pointer rounded border"
        @input="change(($event.target as HTMLInputElement).value)"
      />
      <Input
        :value="color"
        aria-label="颜色值"
        class="min-w-0 flex-1"
        @update:value="change"
      />
    </label>
  </div>
</template>
