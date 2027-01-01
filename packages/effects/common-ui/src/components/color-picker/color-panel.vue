<script setup lang="ts">
import type { BuiltinThemeType } from '@vben/runtime/types';
import { computed, ref } from 'vue';
import { TinyColor } from '@vben/runtime/utils';
import { Input } from 'ant-design-vue';
import BuiltinTheme from './builtin-theme.vue';

// 复用原有内置色板与原生颜色、HEX 输入，不依赖任何业务存储。
const props = withDefaults(
  defineProps<{ isDark?: boolean; systemColor?: string }>(),
  { isDark: false },
);
const color = defineModel<string>({ default: '#ffffff' });
const builtin = ref<BuiltinThemeType>('custom');
// 取色框显示当前实际颜色，只有选择固定色时才替换动态标识。
const displayColor = computed(() =>
  color.value === 'SYSTEM' && props.systemColor
    ? props.systemColor
    : color.value,
);
function change(value: string | undefined) {
  if (value === 'SYSTEM' && props.systemColor) {
    color.value = value;
    return;
  }
  if (!value) return;
  const parsed = new TinyColor(value);
  if (parsed.isValid) color.value = parsed.toHexString();
}
</script>

<template>
  <!-- 预设和手动输入仍输出 HEX，跟随系统的选项保留标识。 -->
  <div class="space-y-4">
    <BuiltinTheme
      v-model="builtin"
      :theme-color-primary="color"
      :system-color="systemColor"
      :is-dark="isDark"
      @update:theme-color-primary="change"
    />
    <label class="flex items-center gap-3 text-sm">
      <span>颜色</span>
      <input
        :value="displayColor"
        type="color"
        aria-label="选择单色"
        class="h-9 w-12 cursor-pointer rounded border"
        @input="change(($event.target as HTMLInputElement).value)"
      />
      <Input
        :value="displayColor"
        aria-label="颜色值"
        class="min-w-0 flex-1"
        @update:value="change"
      />
    </label>
  </div>
</template>
