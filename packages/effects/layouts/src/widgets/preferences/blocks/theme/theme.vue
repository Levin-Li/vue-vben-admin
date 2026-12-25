<script setup lang="ts">
import type { Component } from 'vue';

import type { ThemeModeType } from '@vben/runtime/types';

import { watch } from 'vue';

import { MoonStar, Sun, SunMoon } from '@vben/runtime/icons';
import { $t } from '@vben/runtime/locales';
import { usePreferences } from '@vben-core/foundation/preferences';

import SwitchItem from '../switch-item.vue';
import NumberFieldItem from '../number-field-item.vue';
import BackgroundGroups from './background-groups.vue';
import SystemTheme from './system-theme.vue';

type ThemeColorTarget =
  | 'baseBackground'
  | 'contentBackground'
  | 'footerBackground'
  | 'gradientStart'
  | 'gradientEnd'
  | 'gradientTransition'
  | 'headerMenuBackground'
  | 'headerMenuTheme'
  | 'menuBackground'
  | 'menuHover'
  | 'tableHover'
  | 'tabbarBackground';

defineOptions({
  name: 'PreferenceTheme',
});

defineEmits<{
  openColorSettings: [target: 'header' | 'sidebar' | ThemeColorTarget];
}>();
const modelValue = defineModel<string>({ default: 'auto' });
const themeAnimationEnabled = defineModel<boolean>('themeAnimationEnabled');
const sidebarAnimationDuration = defineModel<number>(
  'sidebarAnimationDuration',
);
defineModel<string>('themeBaseBackgroundColor');
defineModel<boolean>('themeBaseBackgroundColorCustom');
defineModel<string>('themeContentBackgroundColor');
defineModel<boolean>('themeContentBackgroundColorCustom');
defineModel<string>('tabbarBackgroundColor');
defineModel<boolean>('tabbarBackgroundColorCustom');
defineModel<string>('footerBackgroundColor');
defineModel<boolean>('footerBackgroundColorCustom');
const themeSemiDarkSidebar = defineModel<boolean>('themeSemiDarkSidebar');
defineModel<string>('themeSemiDarkSidebarColor');
const themeSemiDarkSidebarSub = defineModel<boolean>('themeSemiDarkSidebarSub');
defineModel<boolean>('themeSemiDarkHeader');
defineModel<string>('themeSemiDarkHeaderColor');
defineModel<string>('themeHeaderMenuThemeColor');
defineModel<boolean>('themeHeaderMenuThemeColorCustom');
defineModel<string>('themeHeaderMenuBackgroundColor');
defineModel<boolean>('themeHeaderMenuBackgroundColorCustom');
defineModel<string>('themeSidebarMenuBackgroundColor');
defineModel<boolean>('themeSidebarMenuBackgroundColorCustom');
defineModel<boolean>('navigationGradientEnabled');
defineModel<string>('navigationGradientStartColor');
defineModel<boolean>('navigationGradientStartColorEnabled');
defineModel<string>('navigationGradientTransitionColor');
defineModel<boolean>('navigationGradientTransitionColorEnabled');
defineModel<string>('navigationGradientEndColor');
defineModel<boolean>('navigationGradientCrudToolbarEnabled');
defineModel<boolean>('navigationGradientCrudHeaderEnabled');
defineModel<boolean>('navigationGradientCrudTableEnabled');
defineModel<boolean>('navigationGradientCrudRowsEnabled');
defineModel<boolean>('navigationGradientSidebarEnabled');
defineModel<boolean>('navigationGradientHeaderEnabled');
defineModel<boolean>('navigationGradientTabbarEnabled');
defineModel<boolean>('navigationGradientCrudQueryEnabled');
defineModel<boolean>('navigationGradientCrudCreateFormEnabled');
defineModel<boolean>('navigationGradientCrudEditFormEnabled');
defineModel<boolean>('navigationGradientCrudDetailFormEnabled');

const { layout, isDark } = usePreferences();

// 子侧栏继承仍跟随主侧栏开关。
watch(
  () => themeSemiDarkSidebar.value,
  () => {
    if (!themeSemiDarkSidebar.value) {
      themeSemiDarkSidebarSub.value = themeSemiDarkSidebar.value;
    }
  },
);

const THEME_PRESET: Array<{ icon: Component; name: ThemeModeType }> = [
  {
    icon: Sun,
    name: 'light',
  },
  {
    icon: MoonStar,
    name: 'dark',
  },
  {
    icon: SunMoon,
    name: 'auto',
  },
];

function activeClass(theme: string): string[] {
  return theme === modelValue.value ? ['outline-box-active'] : [];
}

function nameView(name: string) {
  switch (name) {
    case 'auto': {
      return $t('preferences.followSystem');
    }
    case 'dark': {
      return $t('preferences.theme.dark');
    }
    case 'light': {
      return $t('preferences.theme.light');
    }
  }
}
</script>

<template>
  <div class="flex w-full flex-wrap justify-between">
    <template v-for="theme in THEME_PRESET" :key="theme.name">
      <div
        class="flex cursor-pointer flex-col"
        @click="modelValue = theme.name"
      >
        <div
          :class="activeClass(theme.name)"
          class="outline-box flex-center py-4"
        >
          <component :is="theme.icon" class="mx-9 size-5" />
        </div>
        <div class="text-muted-foreground mt-2 text-center text-xs">
          {{ nameView(theme.name) }}
        </div>
      </div>
    </template>

    <!-- 系统主题是一整套可编辑配置，与浅色或深色模式区分。 -->
    <SystemTheme />
    <!-- 动效开关和时长同时作用于侧栏及按钮。 -->
    <SwitchItem v-model="themeAnimationEnabled">开启动效</SwitchItem>
    <NumberFieldItem
      v-model="sidebarAnimationDuration"
      :disabled="!themeAnimationEnabled"
      :min="100"
      :max="1500"
      :step="50"
    >
      动效时长（毫秒）
    </NumberFieldItem>
    <!-- 所有背景统一使用互斥的单色和多色渐变选择。 -->
    <BackgroundGroups :disabled="isDark" />
    <!-- 混合导航的子侧栏继承规则保留，不与颜色选择混为一组。 -->
    <SwitchItem
      v-model="themeSemiDarkSidebarSub"
      :disabled="
        modelValue === 'dark' ||
        (layout !== 'header-mixed-nav' && layout !== 'sidebar-mixed-nav') ||
        !themeSemiDarkSidebar
      "
      :tip="$t('preferences.theme.darkSidebarSubTip')"
    >
      {{ $t('preferences.theme.darkSidebarSub') }}
    </SwitchItem>
  </div>
</template>
