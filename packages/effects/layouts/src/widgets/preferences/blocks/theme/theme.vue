<script setup lang="ts">
import type { Component } from 'vue';

import type { BuiltinThemeType, ThemeModeType } from '@vben/runtime/types';

import { computed, watch } from 'vue';

import { MoonStar, Sun, SunMoon } from '@vben/runtime/icons';
import { $t } from '@vben/runtime/locales';
import {
  BUILT_IN_THEME_PRESETS,
  preferences,
  updatePreferences,
  usePreferences,
} from '@vben-core/foundation/preferences';
import { TinyColor } from '@vben/runtime/utils';

import SwitchItem from '../switch-item.vue';
import NumberFieldItem from '../number-field-item.vue';
import NavigationVisualStyle from './navigation-visual-style.vue';
import SurfaceGradient from './surface-gradient.vue';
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

const emit = defineEmits<{
  openColorSettings: [target: 'header' | 'sidebar' | ThemeColorTarget];
}>();
const modelValue = defineModel<string>({ default: 'auto' });
const themeAnimationEnabled = defineModel<boolean>('themeAnimationEnabled');
const sidebarAnimationDuration = defineModel<number>(
  'sidebarAnimationDuration',
);
const themeBaseBackgroundColor = defineModel<string>(
  'themeBaseBackgroundColor',
);
const themeBaseBackgroundColorCustom = defineModel<boolean>(
  'themeBaseBackgroundColorCustom',
);
const themeContentBackgroundColor = defineModel<string>(
  'themeContentBackgroundColor',
);
const themeContentBackgroundColorCustom = defineModel<boolean>(
  'themeContentBackgroundColorCustom',
);
const tabbarBackgroundColor = defineModel<string>('tabbarBackgroundColor');
const tabbarBackgroundColorCustom = defineModel<boolean>(
  'tabbarBackgroundColorCustom',
);
const footerBackgroundColor = defineModel<string>('footerBackgroundColor');
const footerBackgroundColorCustom = defineModel<boolean>(
  'footerBackgroundColorCustom',
);
const themeSemiDarkSidebar = defineModel<boolean>('themeSemiDarkSidebar');
const themeSemiDarkSidebarColor = defineModel<string>(
  'themeSemiDarkSidebarColor',
);
const themeSemiDarkSidebarSub = defineModel<boolean>('themeSemiDarkSidebarSub');
const themeSemiDarkHeader = defineModel<boolean>('themeSemiDarkHeader');
const themeSemiDarkHeaderColor = defineModel<string>(
  'themeSemiDarkHeaderColor',
);
const themeHeaderMenuThemeColor = defineModel<string>(
  'themeHeaderMenuThemeColor',
);
const themeHeaderMenuThemeColorCustom = defineModel<boolean>(
  'themeHeaderMenuThemeColorCustom',
);
const themeHeaderMenuBackgroundColor = defineModel<string>(
  'themeHeaderMenuBackgroundColor',
);
const themeHeaderMenuBackgroundColorCustom = defineModel<boolean>(
  'themeHeaderMenuBackgroundColorCustom',
);
const themeSidebarMenuBackgroundColor = defineModel<string>(
  'themeSidebarMenuBackgroundColor',
);
const themeSidebarMenuBackgroundColorCustom = defineModel<boolean>(
  'themeSidebarMenuBackgroundColorCustom',
);
const navigationGradientEnabled = defineModel<boolean>(
  'navigationGradientEnabled',
);
const navigationGradientStartColor = defineModel<string>(
  'navigationGradientStartColor',
);
const navigationGradientStartColorEnabled = defineModel<boolean>(
  'navigationGradientStartColorEnabled',
);
const navigationGradientTransitionColor = defineModel<string>(
  'navigationGradientTransitionColor',
);
const navigationGradientTransitionColorEnabled = defineModel<boolean>(
  'navigationGradientTransitionColorEnabled',
);
const navigationGradientEndColor = defineModel<string>(
  'navigationGradientEndColor',
);
const navigationGradientCrudToolbarEnabled = defineModel<boolean>(
  'navigationGradientCrudToolbarEnabled',
);
const navigationGradientCrudHeaderEnabled = defineModel<boolean>(
  'navigationGradientCrudHeaderEnabled',
);
const navigationGradientCrudTableEnabled = defineModel<boolean>(
  'navigationGradientCrudTableEnabled',
);
const navigationGradientCrudRowsEnabled = defineModel<boolean>(
  'navigationGradientCrudRowsEnabled',
);
const navigationGradientSidebarEnabled = defineModel<boolean>(
  'navigationGradientSidebarEnabled',
);
const navigationGradientHeaderEnabled = defineModel<boolean>(
  'navigationGradientHeaderEnabled',
);
const navigationGradientTabbarEnabled = defineModel<boolean>(
  'navigationGradientTabbarEnabled',
);
const navigationGradientCrudQueryEnabled = defineModel<boolean>(
  'navigationGradientCrudQueryEnabled',
);
const navigationGradientCrudCreateFormEnabled = defineModel<boolean>(
  'navigationGradientCrudCreateFormEnabled',
);
const navigationGradientCrudEditFormEnabled = defineModel<boolean>(
  'navigationGradientCrudEditFormEnabled',
);
const navigationGradientCrudDetailFormEnabled = defineModel<boolean>(
  'navigationGradientCrudDetailFormEnabled',
);

// 悬停颜色属于当前主题，随主题快照保存和恢复。
const menuHoverCustom = computed({
  get: () => !isDark.value && preferences.theme.sidebarMenuHoverColorCustom === true,
  set: (value: boolean) =>
    !isDark.value && updatePreferences({ theme: { sidebarMenuHoverColorCustom: value } }),
});
const tableHoverCustom = computed({
  get: () => !isDark.value && preferences.theme.tableRowHoverColorCustom === true,
  set: (value: boolean) =>
    !isDark.value && updatePreferences({ theme: { tableRowHoverColorCustom: value } }),
});
const menuHoverColor = computed({
  get: () =>
    new TinyColor(
      preferences.theme.sidebarMenuHoverColor || '#dbeafe',
    ).toHexString(),
  set: (value: string) =>
    updatePreferences({ theme: { sidebarMenuHoverColor: value } }),
});
const tableHoverColor = computed({
  get: () =>
    new TinyColor(
      preferences.theme.tableRowHoverColor || '#f5f5f5',
    ).toHexString(),
  set: (value: string) =>
    updatePreferences({ theme: { tableRowHoverColor: value } }),
});

const { layout, isDark } = usePreferences();

// 深色模式暂停浅色背景，切回浅色时保留用户配置。
function lightBackgroundSetting(setting: { value: boolean | undefined }) {
  return computed({
    get: () => !isDark.value && setting.value === true,
    set: (value: boolean) => { if (!isDark.value) setting.value = value; },
  });
}
const lightBaseBackground = lightBackgroundSetting(themeBaseBackgroundColorCustom);
const lightContentBackground = lightBackgroundSetting(themeContentBackgroundColorCustom);
const lightTabbarBackground = lightBackgroundSetting(tabbarBackgroundColorCustom);
const lightFooterBackground = lightBackgroundSetting(footerBackgroundColorCustom);
const lightMenuBackground = lightBackgroundSetting(themeSidebarMenuBackgroundColorCustom);
const lightGradientEnabled = lightBackgroundSetting(navigationGradientEnabled);

const semiDarkSidebarColorName = computed(() =>
  getColorPresetName(themeSemiDarkSidebarColor.value),
);
const semiDarkHeaderColorName = computed(() =>
  getColorPresetName(themeSemiDarkHeaderColor.value),
);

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

function builtinThemeName(name: BuiltinThemeType) {
  switch (name) {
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
    default: {
      return $t('preferences.theme.builtin.default');
    }
  }
}

function getColorPresetName(value?: string) {
  const valueColor = new TinyColor(value || '');

  if (!valueColor.isValid) {
    return $t('preferences.theme.builtin.custom');
  }

  const valueHex = valueColor.toHexString();
  const preset = BUILT_IN_THEME_PRESETS.find((item) => {
    if (!item.color) {
      return false;
    }
    return new TinyColor(item.color).toHexString() === valueHex;
  });

  return preset
    ? builtinThemeName(preset.type)
    : $t('preferences.theme.builtin.custom');
}

function openColorSettings(target: 'header' | 'sidebar' | ThemeColorTarget) {
  emit('openColorSettings', target);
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
    <NavigationVisualStyle
      :disabled="isDark"
      v-model:navigation-gradient-enabled="lightGradientEnabled"
      v-model:navigation-gradient-start-color="navigationGradientStartColor"
      v-model:navigation-gradient-start-color-enabled="
        navigationGradientStartColorEnabled
      "
      v-model:navigation-gradient-transition-color="
        navigationGradientTransitionColor
      "
      v-model:navigation-gradient-transition-color-enabled="
        navigationGradientTransitionColorEnabled
      "
      v-model:navigation-gradient-end-color="navigationGradientEndColor"
      v-model:navigation-gradient-crud-toolbar-enabled="
        navigationGradientCrudToolbarEnabled
      "
      v-model:navigation-gradient-crud-header-enabled="
        navigationGradientCrudHeaderEnabled
      "
      v-model:navigation-gradient-crud-table-enabled="
        navigationGradientCrudTableEnabled
      "
      v-model:navigation-gradient-crud-rows-enabled="
        navigationGradientCrudRowsEnabled
      "
      v-model:navigation-gradient-sidebar-enabled="
        navigationGradientSidebarEnabled
      "
      v-model:navigation-gradient-header-enabled="
        navigationGradientHeaderEnabled
      "
      v-model:navigation-gradient-tabbar-enabled="
        navigationGradientTabbarEnabled
      "
      v-model:navigation-gradient-crud-query-enabled="
        navigationGradientCrudQueryEnabled
      "
      v-model:navigation-gradient-crud-create-form-enabled="
        navigationGradientCrudCreateFormEnabled
      "
      v-model:navigation-gradient-crud-edit-form-enabled="
        navigationGradientCrudEditFormEnabled
      "
      v-model:navigation-gradient-crud-detail-form-enabled="
        navigationGradientCrudDetailFormEnabled
      "
      @open-color-settings="openColorSettings"
    />

    <SurfaceGradient target="baseBackground" :label="$t('preferences.theme.baseBackgroundColor')" :color="themeBaseBackgroundColor" :disabled="isDark">
      <SwitchItem
        v-model="lightBaseBackground"
        :disabled="isDark"
        shortcut-class="semi-dark-shortcut"
      >
        {{ $t('preferences.theme.baseBackgroundColor') }}
        <template #before-switch>
          <span class="semi-dark-color-name">
            {{ $t('preferences.theme.builtin.custom') }}
          </span>
        </template>
        <template #shortcut>
          <button
            :aria-label="$t('preferences.theme.baseBackgroundColor')"
            :disabled="isDark || !themeBaseBackgroundColorCustom"
            class="navigation-menu-color-preview"
            type="button"
            @click.stop="openColorSettings('baseBackground')"
          >
            <span :style="{ backgroundColor: themeBaseBackgroundColor }"></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>

    <SurfaceGradient target="contentBackground" :label="$t('preferences.theme.contentBackgroundColor')" :color="themeContentBackgroundColor" :disabled="isDark">
      <SwitchItem
        v-model="lightContentBackground"
        :disabled="isDark"
        shortcut-class="semi-dark-shortcut"
      >
        {{ $t('preferences.theme.contentBackgroundColor') }}
        <template #before-switch>
          <span class="semi-dark-color-name">
            {{ $t('preferences.theme.builtin.custom') }}
          </span>
        </template>
        <template #shortcut>
          <button
            :aria-label="$t('preferences.theme.contentBackgroundColor')"
            :disabled="isDark || !themeContentBackgroundColorCustom"
            class="navigation-menu-color-preview"
            type="button"
            @click.stop="openColorSettings('contentBackground')"
          >
            <span
              :style="{ backgroundColor: themeContentBackgroundColor }"
            ></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>

    <SurfaceGradient target="tabbarBackground" :label="$t('preferences.tabbar.backgroundColor')" :color="tabbarBackgroundColor" :disabled="isDark">
      <SwitchItem
        v-model="lightTabbarBackground"
        :disabled="isDark"
        shortcut-class="semi-dark-shortcut"
      >
        {{ $t('preferences.tabbar.backgroundColor') }}
        <template #before-switch>
          <span class="semi-dark-color-name">
            {{ $t('preferences.theme.builtin.custom') }}
          </span>
        </template>
        <template #shortcut>
          <button
            :aria-label="$t('preferences.tabbar.backgroundColor')"
            :disabled="isDark || !tabbarBackgroundColorCustom"
            class="navigation-menu-color-preview"
            type="button"
            @click.stop="openColorSettings('tabbarBackground')"
          >
            <span :style="{ backgroundColor: tabbarBackgroundColor }"></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>

    <SurfaceGradient target="sidebar" :label="$t('preferences.theme.darkSidebar')" :color="themeSemiDarkSidebar ? themeSemiDarkSidebarColor : '#ffffff'" :disabled="isDark">
      <SwitchItem
        v-model="themeSemiDarkSidebar"
        :disabled="
          modelValue === 'dark' ||
          layout === 'header-nav' ||
          layout === 'full-content'
        "
        :tip="$t('preferences.theme.darkSidebarTip')"
        class="mt-6"
        shortcut-class="semi-dark-shortcut"
      >
        {{ $t('preferences.theme.darkSidebar') }}
        <template #before-switch>
          <span class="semi-dark-color-name">
            {{ semiDarkSidebarColorName }}
          </span>
        </template>
        <template #shortcut>
          <button
            :aria-label="$t('preferences.theme.darkSidebarColor')"
            :disabled="!themeSemiDarkSidebar || modelValue === 'dark'"
            class="semi-dark-color-button semi-dark-color-preview-button"
            type="button"
            @click.stop="openColorSettings('sidebar')"
          >
            <span
              :style="{ backgroundColor: themeSemiDarkSidebarColor }"
              class="semi-dark-color-preview"
            ></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>
    <!-- 菜单默认跟随主题色；表格默认沿用原有悬停样式。 -->
    <SurfaceGradient target="menuHover" label="菜单项悬停颜色" :color="menuHoverCustom ? menuHoverColor : themeSemiDarkSidebar ? themeSemiDarkSidebarColor : menuHoverColor" :disabled="isDark">
      <SwitchItem v-model="menuHoverCustom" :disabled="isDark" shortcut-class="semi-dark-shortcut">
        菜单项悬停颜色
        <template #before-switch
          ><span class="semi-dark-color-name">自定义</span></template
        >
        <template #shortcut>
          <button
            type="button"
            aria-label="菜单项悬停颜色"
            :disabled="!menuHoverCustom"
            class="navigation-menu-color-preview"
            @click.stop="openColorSettings('menuHover')"
          >
            <span :style="{ backgroundColor: menuHoverColor }"></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>
    <SurfaceGradient target="tableHover" label="表格行悬停颜色" :color="tableHoverColor" :disabled="isDark">
      <SwitchItem v-model="tableHoverCustom" :disabled="isDark" shortcut-class="semi-dark-shortcut">
        表格行悬停颜色
        <template #before-switch
          ><span class="semi-dark-color-name">自定义</span></template
        >
        <template #shortcut>
          <button
            type="button"
            aria-label="表格行悬停颜色"
            :disabled="!tableHoverCustom"
            class="navigation-menu-color-preview"
            @click.stop="openColorSettings('tableHover')"
          >
            <span :style="{ backgroundColor: tableHoverColor }"></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>
    <SurfaceGradient target="menuBackground" :label="$t('preferences.theme.navigationMenuBackgroundColor')" :color="themeSidebarMenuBackgroundColorCustom ? themeSidebarMenuBackgroundColor : themeSemiDarkSidebar ? themeSemiDarkSidebarColor : '#ffffff'" :disabled="isDark">
      <SwitchItem
        v-model="lightMenuBackground"
        :disabled="isDark"
        shortcut-class="semi-dark-shortcut"
      >
        {{ $t('preferences.theme.navigationMenuBackgroundColor') }}
        <template #before-switch>
          <span class="semi-dark-color-name">
            {{ $t('preferences.theme.builtin.custom') }}
          </span>
        </template>
        <template #shortcut>
          <button
            :aria-label="$t('preferences.theme.navigationMenuBackgroundColor')"
            :disabled="isDark || !themeSidebarMenuBackgroundColorCustom"
            class="navigation-menu-color-preview"
            type="button"
            @click.stop="openColorSettings('menuBackground')"
          >
            <span
              :style="{ backgroundColor: themeSidebarMenuBackgroundColor }"
            ></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>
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
    <SurfaceGradient target="header" :label="$t('preferences.theme.darkHeader')" :color="themeSemiDarkHeader ? themeSemiDarkHeaderColor : '#ffffff'" :disabled="isDark">
      <SwitchItem
        v-model="themeSemiDarkHeader"
        :disabled="modelValue === 'dark'"
        shortcut-class="semi-dark-shortcut"
      >
        {{ $t('preferences.theme.darkHeader') }}
        <template #before-switch>
          <span class="semi-dark-color-name">
            {{ semiDarkHeaderColorName }}
          </span>
        </template>
        <template #shortcut>
          <button
            :aria-label="$t('preferences.theme.darkHeaderColor')"
            :disabled="!themeSemiDarkHeader || modelValue === 'dark'"
            class="semi-dark-color-button semi-dark-color-preview-button"
            type="button"
            @click.stop="openColorSettings('header')"
          >
            <span
              :style="{ backgroundColor: themeSemiDarkHeaderColor }"
              class="semi-dark-color-preview"
            ></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>
    <SurfaceGradient target="headerMenuTheme" :label="$t('preferences.theme.headerThemeColor')" :color="themeSemiDarkHeader && !themeHeaderMenuThemeColorCustom ? themeSemiDarkHeaderColor : themeHeaderMenuThemeColor" :disabled="isDark">
      <SwitchItem
        v-model="themeHeaderMenuThemeColorCustom"
        :disabled="modelValue === 'dark' || !themeSemiDarkHeader"
        shortcut-class="semi-dark-shortcut"
      >
        {{ $t('preferences.theme.headerThemeColor') }}
        <template #before-switch>
          <span class="semi-dark-color-name">
            {{ $t('preferences.theme.builtin.custom') }}
          </span>
        </template>
        <template #shortcut>
          <button
            :aria-label="$t('preferences.theme.headerThemeColor')"
            :disabled="
              !themeHeaderMenuThemeColorCustom ||
              !themeSemiDarkHeader ||
              modelValue === 'dark'
            "
            class="semi-dark-color-button semi-dark-color-preview-button"
            type="button"
            @click.stop="openColorSettings('headerMenuTheme')"
          >
            <span
              :style="{ backgroundColor: themeHeaderMenuThemeColor }"
              class="semi-dark-color-preview"
            ></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>
    <SurfaceGradient target="headerMenuBackground" :label="$t('preferences.theme.headerNavigationMenuBackgroundColor')" :color="themeSemiDarkHeader ? themeHeaderMenuBackgroundColor : '#ffffff'" :disabled="isDark">
      <SwitchItem
        v-model="themeHeaderMenuBackgroundColorCustom"
        :disabled="modelValue === 'dark' || !themeSemiDarkHeader"
        shortcut-class="semi-dark-shortcut"
      >
        {{ $t('preferences.theme.headerNavigationMenuBackgroundColor') }}
        <template #before-switch>
          <span class="semi-dark-color-name">
            {{ $t('preferences.theme.builtin.custom') }}
          </span>
        </template>
        <template #shortcut>
          <button
            :aria-label="
              $t('preferences.theme.headerNavigationMenuBackgroundColor')
            "
            :disabled="
              !themeHeaderMenuBackgroundColorCustom ||
              !themeSemiDarkHeader ||
              modelValue === 'dark'
            "
            class="semi-dark-color-button semi-dark-color-preview-button"
            type="button"
            @click.stop="openColorSettings('headerMenuBackground')"
          >
            <span
              :style="{ backgroundColor: themeHeaderMenuBackgroundColor }"
              class="semi-dark-color-preview"
            ></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>

    <SurfaceGradient target="footerBackground" :label="$t('preferences.footer.backgroundColor')" :color="footerBackgroundColor" :disabled="isDark">
      <SwitchItem
        v-model="lightFooterBackground"
        :disabled="isDark"
        shortcut-class="semi-dark-shortcut"
      >
        {{ $t('preferences.footer.backgroundColor') }}
        <template #before-switch>
          <span class="semi-dark-color-name">
            {{ $t('preferences.theme.builtin.custom') }}
          </span>
        </template>
        <template #shortcut>
          <button
            :disabled="isDark || !footerBackgroundColorCustom"
            class="navigation-menu-color-preview"
            type="button"
            @click.stop="openColorSettings('footerBackground')"
          >
            <span :style="{ backgroundColor: footerBackgroundColor }"></span>
          </button>
        </template>
      </SwitchItem>
    </SurfaceGradient>
  </div>
</template>

<style scoped>
:deep(.semi-dark-shortcut) {
  display: flex;
  flex: 0 0 auto;
  justify-content: flex-end;
  margin-left: 0.375rem;
  margin-right: 0;
  min-width: 0;
}

.semi-dark-color-button {
  align-items: center;
  color: hsl(var(--foreground));
  cursor: pointer;
  display: inline-flex;
  gap: 0.5rem;
  justify-content: flex-end;
  max-width: 9.375rem;
  min-width: 7rem;
}

.semi-dark-color-button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.semi-dark-color-preview {
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  flex: 0 0 auto;
  height: 1.75rem;
  width: 2rem;
}

.semi-dark-color-preview-button {
  min-width: 2rem;
}

.semi-dark-color-name {
  font-size: 0.75rem;
  max-width: 4.5rem;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.navigation-menu-color-preview {
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  height: 1.75rem;
  overflow: hidden;
  width: 2rem;
}

.navigation-menu-color-preview:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.navigation-menu-color-preview span {
  display: block;
  height: 100%;
  min-width: 0;
  width: 100%;
}
</style>
