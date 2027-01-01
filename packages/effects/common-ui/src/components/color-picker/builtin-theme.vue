<script setup lang="ts">
import type { BuiltinThemePreset } from '@vben-core/foundation/preferences';
import type { BuiltinThemeType } from '@vben/runtime/types';

import { computed, ref, watch } from 'vue';

import { UserRoundPen } from '@vben/runtime/icons';
import { $t } from '@vben/runtime/locales';
import { BUILT_IN_THEME_PRESETS } from '@vben-core/foundation/preferences';
import { convertToHsl, TinyColor } from '@vben/runtime/utils';

import { useThrottleFn } from '@vueuse/core';

defineOptions({
  name: 'PreferenceBuiltinTheme',
});

const props = defineProps<{ isDark: boolean; systemColor?: string }>();

const colorInput = ref();
const modelValue = defineModel<BuiltinThemeType>({ default: 'default' });
const themeColorPrimary = defineModel<string>('themeColorPrimary');

const updateThemeColorPrimary = useThrottleFn(
  (value: string) => {
    themeColorPrimary.value = value;
  },
  300,
  true,
  true,
);

// 跟随系统只记录选择状态，主题切换不会把实际色值写入上层草稿。
const isSystem = computed(
  () => !!props.systemColor && themeColorPrimary.value === 'SYSTEM',
);
const inputValue = computed(() => {
  if (isSystem.value) return props.systemColor;
  return new TinyColor(themeColorPrimary.value || '').toHexString();
});

const builtinThemePresets = computed(() => {
  return [...BUILT_IN_THEME_PRESETS];
});

function typeView(name: BuiltinThemeType) {
  switch (name) {
    case 'classic-blue': {
      return '经典蓝';
    }
    case 'custom': {
      return $t('preferences.theme.builtin.custom');
    }
    case 'mist-blue': {
      return '雾蓝';
    }
    case 'mint-green': {
      return '薄荷绿';
    }
    case 'lavender': {
      return '薰衣草';
    }
    case 'cream-yellow': {
      return '奶油黄';
    }
    case 'blush-pink': {
      return '樱雾粉';
    }
    case 'deep-blue': {
      return $t('preferences.theme.builtin.deepBlue');
    }
    case 'deep-green': {
      return $t('preferences.theme.builtin.deepGreen');
    }
    case 'default': {
      return $t('preferences.theme.builtin.default');
    }
    case 'gray': {
      return $t('preferences.theme.builtin.gray');
    }
    case 'green': {
      return $t('preferences.theme.builtin.green');
    }
    case 'neutral': {
      return $t('preferences.theme.builtin.neutral');
    }
    case 'orange': {
      return $t('preferences.theme.builtin.orange');
    }
    case 'pink': {
      return $t('preferences.theme.builtin.pink');
    }
    case 'rose': {
      return $t('preferences.theme.builtin.rose');
    }
    case 'sky-blue': {
      return $t('preferences.theme.builtin.skyBlue');
    }
    case 'slate': {
      return $t('preferences.theme.builtin.slate');
    }
    case 'violet': {
      return $t('preferences.theme.builtin.violet');
    }
    case 'yellow': {
      return $t('preferences.theme.builtin.yellow');
    }
    case 'zinc': {
      return $t('preferences.theme.builtin.zinc');
    }
  }
}

function handleSelect(theme: BuiltinThemePreset) {
  // 切回上一次预设时，内置主题名可能没有变化，需要直接恢复固定色。
  if (isSystem.value && modelValue.value === theme.type) {
    themeColorPrimary.value =
      (props.isDark && theme.darkPrimaryColor) ||
      theme.primaryColor ||
      theme.color;
  }
  modelValue.value = theme.type;
}

function handleInputChange(e: Event) {
  const target = e.target as HTMLInputElement;
  if (props.systemColor) themeColorPrimary.value = target.value;
  else updateThemeColorPrimary(convertToHsl(target.value));
}

function selectColor() {
  colorInput.value?.[0]?.click?.();
}

watch(
  () => [modelValue.value, props.isDark] as [BuiltinThemeType, boolean],
  ([themeType, isDark], [_, isDarkPrev]) => {
    if (isSystem.value && isDark !== isDarkPrev) return;
    const theme = builtinThemePresets.value.find(
      (item) => item.type === themeType,
    );
    if (theme) {
      const primaryColor = isDark
        ? theme.darkPrimaryColor || theme.primaryColor
        : theme.primaryColor;

      if (!(theme.type === 'custom' && isDark !== isDarkPrev)) {
        themeColorPrimary.value = primaryColor || theme.color;
      }
    }
  },
);
</script>

<template>
  <div class="flex w-full flex-wrap justify-between">
    <!-- 仅在调用方提供实时主色时显示，和同色的固定预设独立选择。 -->
    <button
      v-if="systemColor"
      type="button"
      aria-label="系统主题色"
      :aria-pressed="isSystem"
      class="flex cursor-pointer flex-col"
      @click="themeColorPrimary = 'SYSTEM'"
    >
      <span
        class="outline-box flex-center"
        :class="{ 'outline-box-active': isSystem }"
      >
        <span
          :style="{ backgroundColor: systemColor }"
          class="mx-9 my-2 size-5 rounded-md"
        ></span>
      </span>
      <span class="text-muted-foreground my-2 w-full text-center text-xs"
        >系统主题色</span
      >
    </button>
    <template v-for="theme in builtinThemePresets" :key="theme.type">
      <div class="flex cursor-pointer flex-col" @click="handleSelect(theme)">
        <div
          :class="{
            'outline-box-active': !isSystem && theme.type === modelValue,
          }"
          class="outline-box flex-center group cursor-pointer"
        >
          <template v-if="theme.type !== 'custom'">
            <div
              :style="{ backgroundColor: theme.color }"
              class="mx-9 my-2 size-5 rounded-md"
            ></div>
          </template>
          <template v-else>
            <div class="size-full px-9 py-2" @click.stop="selectColor">
              <div class="flex-center relative size-5 rounded-sm">
                <UserRoundPen
                  class="z-1 absolute size-5 opacity-60 group-hover:opacity-100"
                />
                <input
                  ref="colorInput"
                  :value="inputValue"
                  class="absolute inset-0 opacity-0"
                  type="color"
                  @input="handleInputChange"
                />
              </div>
            </div>
          </template>
        </div>
        <div class="text-muted-foreground my-2 text-center text-xs">
          {{ typeView(theme.type) }}
        </div>
      </div>
    </template>
  </div>
</template>
