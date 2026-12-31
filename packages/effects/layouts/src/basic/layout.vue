<script lang="ts" setup>
import type { CSSProperties, SetupContext } from 'vue';
import type { RouteLocationNormalizedLoaded } from 'vue-router';

import type { MenuRecordRaw } from '@vben/runtime/types';

import { computed, nextTick, onMounted, ref, useSlots, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useRefresh } from '@vben/runtime/hooks';
import { $t, i18n } from '@vben/runtime/locales';
import {
  preferences,
  resolveBackgroundColor,
  updatePreferences,
  usePreferences,
} from '@vben-core/foundation/preferences';
import {
  useAccessStore,
  useTabbarStore,
  useUserStore,
  useTimezoneStore,
} from '@vben/runtime/stores';
import {
  cloneDeep,
  convertToHslCssVar,
  mapTree,
  TinyColor,
} from '@vben/runtime/utils';

import { DESIGN_ROOT_SIZE } from '@vben-core/foundation/shared/utils';
import { VbenAdminLayout } from '@vben-core/ui/layout';
import { VbenBackTop, VbenLogo } from '@vben-core/ui/shadcn';

import { Breadcrumb, CheckUpdates, Preferences } from '../widgets';
import { LayoutContent, LayoutContentSpinner } from './content';
import { LayoutFooter } from './footer';
import { LayoutHeader } from './header';
import {
  LayoutExtraMenu,
  LayoutMenu,
  LayoutMixedMenu,
  useExtraMenu,
  useMixedMenu,
} from './menu';
import {useResizeObserver} from '@vueuse/core';
import { usePageMode } from './page-mode';
import { LayoutTabbar } from './tabbar';
import LocalFavorites from './menu/local-favorites.vue';
import { nextSidebarState } from './menu/sidebar-toggle';
import { resolveSidebarMenuTheme } from './menu/sidebar-menu-theme';
import { automaticMenuHoverColor } from './menu/automatic-menu-hover-color';
import {
  mixedFavoritesEntry,
  mixedFavoritesPath,
  useMixedFavorites,
} from './menu/use-mixed-favorites';

defineOptions({ name: 'BasicLayout' });

const emit = defineEmits<{ clickLogo: [] }>();

const {
  isDark,
  isHeaderNav,
  isMixedNav,
  isMobile,
  isSideMixedNav,
  isHeaderMixedNav,
  isHeaderSidebarNav,
  layout,
  preferencesButtonPosition,
  sidebarCollapsed,
  theme,
} = usePreferences();
const accessStore = useAccessStore();
const userStore = useUserStore();
const timezoneStore = useTimezoneStore();
const { refresh } = useRefresh();

// 展示样式只决定菜单结构，几何和颜色均读取各自的实际设置。
const floatingSidebar = computed(
  () => preferences.navigation.visualStyle === 'floating' && !isMobile.value,
);

const sidebarTheme = computed(() => {
  if (isDark.value) return 'dark';
  if (preferences.theme.surfaceGradients?.sidebar?.mode === 'solid' && preferences.theme.semiDarkSidebar) return new TinyColor(preferences.theme.semiDarkSidebarColor).getLuminance() <= .179 ? 'dark' : 'light';
  return preferences.theme.semiDarkSidebar ? 'dark' : 'light';
});

const sidebarThemeSub = computed(() => {
  const theme = preferences.theme;
  const background = theme.sidebarMenuBackgroundColorCustom
    ? resolveBackgroundColor(
        theme.sidebarMenuBackgroundColor,
        theme.sidebarMenuBackgroundColorTransparency,
      )
    : theme.semiDarkSidebar
      ? resolveBackgroundColor(
          theme.semiDarkSidebarColor,
          theme.semiDarkSidebarColorTransparency,
        )
      : undefined;
  return resolveSidebarMenuTheme(
    isDark.value,
    background,
    theme.semiDarkSidebarSub,
  );
});

const headerTheme = computed(() => {
  if (isDark.value) return 'dark';
  if (preferences.theme.surfaceGradients?.header?.mode === 'solid' && preferences.theme.semiDarkHeader) return new TinyColor(preferences.theme.semiDarkHeaderColor).getLuminance() <= .179 ? 'dark' : 'light';
  return preferences.theme.semiDarkHeader ? 'dark' : 'light';
});

const semiDarkSidebarStyleColor = computed(() => {
  if (isDark.value || !preferences.theme.semiDarkSidebar) {
    return undefined;
  }

  return convertToHslCssVar(
    resolveBackgroundColor(
      preferences.theme.semiDarkSidebarColor,
      preferences.theme.semiDarkSidebarColorTransparency,
    ),
  );
});

const semiDarkHeaderStyleColor = computed(() => {
  if (isDark.value || !preferences.theme.semiDarkHeader) {
    return undefined;
  }

  return convertToHslCssVar(
    resolveBackgroundColor(
      preferences.theme.semiDarkHeaderColor,
      preferences.theme.semiDarkHeaderColorTransparency,
    ),
  );
});

// 菜单背景和交互色与顶栏本体解耦，按实际颜色选择可读文字。
const headerMenuPopupStyle = computed((): CSSProperties => {
  if (isDark.value) return {};
  const theme = preferences.theme;
  const backgroundEnabled = theme.semiDarkHeader || theme.headerMenuBackgroundColorCustom;
  const activeEnabled = theme.semiDarkHeader || theme.headerMenuThemeColorCustom;
  const foreground = (color: string) => new TinyColor(color).getLuminance() > .179 ? '#172033' : '#ffffff';
  const normalForeground = theme.headerMenuBackgroundColorCustom ? foreground(theme.headerMenuBackgroundColor) : headerTheme.value === 'dark' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))';
  const activeForeground = theme.headerMenuThemeColorCustom ? foreground(theme.headerMenuThemeColor) : 'hsl(var(--primary-foreground))';
  return {
    ...(backgroundEnabled ? {
      '--menu-background-color': 'hsl(var(--header-menu-background))',
      '--sidebar-menu-background-color': 'var(--header-menu-background)',
      '--menu-item-color': normalForeground,
    } : {}),
    ...(activeEnabled ? {
      '--menu-item-active-background-color': 'hsl(var(--header-menu-theme-color, var(--primary)))',
      '--menu-item-hover-background-color': 'hsl(var(--header-menu-theme-color, var(--primary)))',
      '--menu-submenu-active-background-color': 'hsl(var(--header-menu-theme-color, var(--primary)))',
      '--menu-submenu-hover-background-color': 'hsl(var(--header-menu-theme-color, var(--primary)))',
      '--menu-item-active-color': activeForeground,
      '--menu-item-hover-color': activeForeground,
      '--menu-submenu-active-color': activeForeground,
      '--menu-submenu-hover-color': activeForeground,
    } : {}),
  };
});
const headerMenuStyle = computed((): CSSProperties => ({
  '--menu-font-size': 'var(--font-size-header-menu)',
  ...headerMenuPopupStyle.value,
  ...(!isDark.value && preferences.theme.headerMenuBackgroundColorCustom
    ? { backgroundColor: 'hsl(var(--header-menu-background))' }
    : preferences.theme.semiDarkHeader && !isDark.value ? { '--menu-background-color': 'transparent' } : {}),
}));

const sidebarMenuStyleColors = computed(() => {
  // 用户自定义优先，自动模式基于实际菜单底色与主题选中色。
  // 显式订阅主题参数，确保主题色或模式变化后重新计算。
  void preferences.theme.colorPrimary;
  void preferences.theme.builtinType;
  void preferences.theme.mode;
  const rootColors = getComputedStyle(document.documentElement);
  const automaticBackground =
    !isDark.value && preferences.theme.sidebarMenuBackgroundColorCustom
      ? resolveBackgroundColor(
          preferences.theme.sidebarMenuBackgroundColor,
          preferences.theme.sidebarMenuBackgroundColorTransparency,
        )
      : !isDark.value && preferences.theme.semiDarkSidebar
        ? resolveBackgroundColor(
            preferences.theme.semiDarkSidebarColor,
            preferences.theme.semiDarkSidebarColorTransparency,
          )
        : `hsl(${rootColors.getPropertyValue('--sidebar').trim()})`;
  const effectivePrimary = `hsl(${rootColors.getPropertyValue('--primary').trim()})`;
  // 侧栏的明暗和文字色独立于页面，浅色页面也可能使用深色侧栏。
  const isDarkMenu = new TinyColor(automaticBackground.replace(/deg\b/g, '')).getLuminance() <= .179;
  const menuForeground = isDarkMenu
    ? '#ffffff'
    : `hsl(${rootColors.getPropertyValue('--foreground').trim()})`;
  const hoverBackground = !isDark.value && preferences.theme.sidebarMenuHoverColorCustom
    ? convertToHslCssVar(preferences.theme.sidebarMenuHoverColor)
    : automaticMenuHoverColor(automaticBackground, effectivePrimary, isDarkMenu, menuForeground);
  if (
    isDark.value ||
    (!preferences.theme.semiDarkSidebar &&
      !preferences.theme.sidebarMenuBackgroundColorCustom)
  ) {
    return { hoverBackground };
  }

  const menuBackgroundColor = preferences.theme.sidebarMenuBackgroundColorCustom
    ? resolveBackgroundColor(
        preferences.theme.sidebarMenuBackgroundColor,
        preferences.theme.sidebarMenuBackgroundColorTransparency,
      )
    : resolveBackgroundColor(
        preferences.theme.semiDarkSidebarColor,
        preferences.theme.semiDarkSidebarColorTransparency,
      );

  return {
    background: convertToHslCssVar(menuBackgroundColor),
    hoverBackground,
    darkBackground: new TinyColor(menuBackgroundColor).getLuminance() <= .179,
  };
});

const sidebarMenuPopupStyle = computed(() => {
  const { background, hoverBackground, darkBackground } =
    sidebarMenuStyleColors.value;

  return {
    ...(floatingSidebar.value
      ? {
          borderRadius: '0.75rem',
          boxShadow: `0 0.75rem 1.75rem rgb(13 23 46 / 28%)`,
          border: '1px solid hsl(var(--border))',
        }
      : {}),
    ...(background ? { '--sidebar-menu-background-color': background } : {}),
    ...(hoverBackground
      ? { '--sidebar-menu-hover-background-color': hoverBackground }
      : {}),
    ...(background
      ? {
          '--menu-item-color': darkBackground
            ? 'rgb(239 243 255)'
            : 'rgb(30 41 59)',
          '--menu-item-hover-color': darkBackground
            ? 'rgb(255 255 255)'
            : 'rgb(15 23 42)',
          '--menu-submenu-hover-color': darkBackground
            ? 'rgb(255 255 255)'
            : 'rgb(15 23 42)',
        }
      : {}),
    ...(sidebarTheme.value === 'dark'
      ? {
          '--sidebar-menu-active-background-color': 'hsl(var(--primary))',
          '--sidebar-menu-active-color': 'hsl(var(--primary-foreground))',
        }
      : {
          '--sidebar-menu-active-background-color': 'hsl(var(--primary) / 15%)',
          '--sidebar-menu-active-color': 'hsl(var(--primary))',
        }),
  } as CSSProperties;
});

const sidebarMainMenuStyle = computed((): CSSProperties => {
  if (isDark.value || !['sidebar','menuBackground'].some(target => preferences.theme.surfaceGradients?.[target as 'sidebar' | 'menuBackground']?.mode === 'solid')) return {};
  const vars = Object.fromEntries(Object.entries(sidebarMenuPopupStyle.value).filter(([key]) => key.startsWith('--')));
  const background = sidebarMenuStyleColors.value.background;
  const dark = background ? new TinyColor(`hsl(${background})`).getLuminance() <= .179 : sidebarTheme.value === 'dark';
  return { ...vars, '--foreground': dark ? '0 0% 95%' : '222 47% 11%', '--accent-foreground': dark ? '0 0% 95%' : '222 47% 11%' };
});

const baseBackgroundColor = computed(() => {
  if (isDark.value) {
    return 'hsl(var(--background-deep))';
  }

  return preferences.theme.baseBackgroundColorCustom
    ? resolveBackgroundColor(
        preferences.theme.baseBackgroundColor,
        preferences.theme.baseBackgroundTransparency,
      )
    : 'hsl(var(--background-deep))';
});

const contentBackgroundColor = computed(() => {
  if (isDark.value || !preferences.theme.contentBackgroundColorCustom) {
    return 'transparent';
  }

  return resolveBackgroundColor(
    preferences.theme.contentBackgroundColor,
    preferences.theme.contentBackgroundTransparency,
  );
});

const tabbarBackgroundColor = computed(() => {
  if (isDark.value || !preferences.tabbar.backgroundColorCustom) {
    return 'hsl(var(--background))';
  }

  return resolveBackgroundColor(
    preferences.tabbar.backgroundColor,
    preferences.tabbar.backgroundTransparency,
  );
});

const baseLayoutStyle = computed((): CSSProperties => {
  void preferences.theme.builtinType;
  void preferences.theme.mode;
  const colors = getComputedStyle(document.documentElement);
  const background = `hsl(${colors.getPropertyValue('--background').trim()})`;
  const foreground = `hsl(${colors.getPropertyValue('--foreground').trim()})`;
  // 表格自动色按与菜单一致的对比度规则计算，保留较低的提亮幅度。
  return {
    backgroundColor: baseBackgroundColor.value,
    ...(isDark.value ? { '--dark-table-row-hover-color': `hsl(${automaticMenuHoverColor(background, background, true, foreground, 4)})` } : {}),
  };
});

const logoClass = computed(() => {
  const { collapsedShowTitle } = preferences.sidebar;
  const classes: string[] = [];

  if (collapsedShowTitle && sidebarCollapsed.value && !isMixedNav.value) {
    classes.push('mx-auto');
  }

  if (isSideMixedNav.value) {
    classes.push('flex-center');
  }

  return classes.join(' ');
});

const isMenuRounded = computed(() => {
  return preferences.navigation.styleType === 'rounded';
});

const logoCollapsed = computed(() => {
  if (isMobile.value && sidebarCollapsed.value) {
    return true;
  }
  if (isHeaderNav.value || isMixedNav.value || isHeaderSidebarNav.value) {
    return false;
  }
  return (
    sidebarCollapsed.value || isSideMixedNav.value || isHeaderMixedNav.value
  );
});

const showHeaderNav = computed(() => {
  return (
    !isMobile.value &&
    (isHeaderNav.value || isMixedNav.value || isHeaderMixedNav.value)
  );
});

const {
  handleMenuSelect,
  handleMenuOpen,
  headerActive,
  headerMenus,
  sidebarActive,
  sidebarMenus,
  mixHeaderMenus,
  sidebarVisible,
} = useMixedMenu();
const sidebarRef=ref<{clickVisible:(path:string,check:()=>Promise<void>)=>Promise<void>}>();
const menuRouter = useRouter();
function menuFailure(code: string): never {
  throw Object.assign(new Error(code), { menuFailure: code });
}
function authorizedEntry(path: string) {
  if (!/^\/(?!\/)[^?#\\]+$/.test(path)) menuFailure('invalid_route');
  const matches: MenuRecordRaw[] = [];
  const visit = (items: MenuRecordRaw[]) => {
    for (const item of items) {
      if (item.show === false || item.disabled) continue;
      if (item.path === path) matches.push(item);
      if (item.children) visit(item.children);
    }
  };
  visit(accessStore.accessMenus);
  if (matches.length !== 1 || (matches[0]!.children?.length && !matches[0]!.navigateOnClick))
    menuFailure('menu_unavailable');
  const target = menuRouter.resolve(path);
  const record = target.matched.at(-1);
  if (!record || record.redirect || record.path.includes(':') || target.meta.link ||
      target.meta.openInNewWindow || target.meta.hideInMenu)
    menuFailure('invalid_route');
}
async function selectSidebar(path: string, check: () => Promise<void>) {
  await nextTick();
  authorizedEntry(path);
  const recheck = async () => {
    await check();
    authorizedEntry(path);
  };
  // 常规展开侧栏保留真实点击。其它布局使用快捷收藏与竖向菜单共享的选择入口。
  if (layout.value === 'sidebar-nav' && sidebarVisible.value &&
      !sidebarCollapsed.value && !isMobile.value && sidebarRef.value) {
    return sidebarRef.value.clickVisible(path, recheck);
  }
  await recheck();
  await handleMenuSelect(path, 'vertical');
}
defineExpose({ selectSidebar });

// 侧边多列菜单
const {
  extraActiveMenu,
  extraMenus,
  handleDefaultSelect,
  handleMenuMouseEnter,
  handleMixedMenuSelect,
  handleSideMouseLeave,
  sidebarExtraVisible,
} = useExtraMenu(mixHeaderMenus);

/**
 * 包装菜单，翻译菜单名称
 * @param menus 原始菜单数据
 * @param deep 是否深度包装。对于双列布局，只需要包装第一层，因为更深层的数据会在扩展菜单中重新包装
 */
function wrapperMenus(menus: MenuRecordRaw[], deep: boolean = true) {
  const wrapMenu = (item: MenuRecordRaw) => {
    const { navigateOnClick: _navigateOnClick, ...menu } = cloneDeep(item);
    return {
      ...menu,
      name: $t(item.name),
    };
  };

  return deep
    ? mapTree(menus, (item) => {
        return wrapMenu(item);
      })
    : menus.map((item) => {
        return wrapMenu(item);
      });
}

function toggleSidebar() {
  updatePreferences({
    sidebar: nextSidebarState(preferences.sidebar),
  });
}

function clickLogo() {
  emit('clickLogo');
}

function autoCollapseMenuByRouteMeta(route: RouteLocationNormalizedLoaded) {
  // 只在双列模式下生效
  if (
    ['header-mixed-nav', 'sidebar-mixed-nav'].includes(
      preferences.app.layout,
    ) &&
    route.meta &&
    route.meta.hideInMenu
  ) {
    sidebarExtraVisible.value = false;
  }
}

const route = useRoute();
const {
  mixedFavoritesOpen,
  mixedSidebarExtraVisible,
  selectMixedMenu,
  enterMixedMenu,
  leaveMixedMenu,
} = useMixedFavorites(
  sidebarExtraVisible,
  () => route.path,
  handleMixedMenuSelect,
  handleMenuMouseEnter,
  handleSideMouseLeave,
);

onMounted(() => {
  autoCollapseMenuByRouteMeta(route);
});

watch(
  () => preferences.app.layout,
  async (val) => {
    mixedFavoritesOpen.value = false;
    if (val === 'sidebar-mixed-nav' && preferences.sidebar.hidden) {
      updatePreferences({
        sidebar: {
          hidden: false,
        },
      });
    }
  },
);

const tabbarStore = useTabbarStore();
const showTabs = usePageMode();
// 布局接收设计单位，再由 LayoutContent 统一换算为 rem。
const singlePageMargin = 1.3 * DESIGN_ROOT_SIZE;
const pageViewport=ref<HTMLElement>();
// Page 使用局部可用高度，排除标题和多行描述，不改变外层遮罩的尺寸。
useResizeObserver(pageViewport,()=>{
  const el=pageViewport.value;
  if(el?.clientHeight)el.style.setProperty('--vben-content-height',el.clientHeight+'px');
});

function refreshAll() {
  tabbarStore.cachedTabs.clear();
  refresh();
}

// 语言更新后，刷新页面
// i18n.global.locale会在preference.app.locale变更之后才会更新，因此watchpreference.app.locale是不合适的，刷新页面时可能语言配置尚未完全加载完成
watch(i18n.global.locale, refreshAll, { flush: 'post' });

// 时区更新后，刷新页面
watch(() => timezoneStore.timezone, refreshAll, { flush: 'post' });

const slots: SetupContext['slots'] = useSlots();
const headerSlots = computed(() => {
  return Object.keys(slots).filter((key) => key.startsWith('header-'));
});
</script>

<template>
  <VbenAdminLayout
    class="galaxy-layout"
    :class="{
      'custom-menu-hover': !isDark && preferences.theme.sidebarMenuHoverColorCustom,
    }"
    v-model:sidebar-extra-visible="mixedSidebarExtraVisible"
    :style="baseLayoutStyle"
    :base-background-color="baseBackgroundColor"
    :content-compact="preferences.app.contentCompact"
    :content-compact-width="preferences.app.contentCompactWidth"
    :content-background-color="contentBackgroundColor"
    :content-padding="preferences.app.contentPadding"
    :content-margin-bottom="showTabs ? preferences.app.contentMarginBottom : singlePageMargin"
    :content-margin-left="showTabs ? preferences.app.contentMarginLeft : singlePageMargin"
    :content-margin-right="showTabs ? preferences.app.contentMarginRight : singlePageMargin"
    :content-margin-top="showTabs ? preferences.app.contentMarginTop : singlePageMargin"
    :content-radius-top-left="preferences.app.contentRadiusTopLeft"
    :content-radius-top-right="preferences.app.contentRadiusTopRight"
    :content-radius-bottom-right="preferences.app.contentRadiusBottomRight"
    :content-radius-bottom-left="preferences.app.contentRadiusBottomLeft"
    :content-border-top-width="preferences.app.contentBorderTopWidth"
    :content-border-right-width="preferences.app.contentBorderRightWidth"
    :content-border-bottom-width="preferences.app.contentBorderBottomWidth"
    :content-border-left-width="preferences.app.contentBorderLeftWidth"
    :footer-enable="preferences.footer.enable"
    :footer-fixed="preferences.footer.fixed"
    :footer-height="preferences.footer.height"
    :footer-border-top-width="preferences.footer.borderTopWidth"
    :footer-border-right-width="preferences.footer.borderRightWidth"
    :footer-border-bottom-width="preferences.footer.borderBottomWidth"
    :footer-border-left-width="preferences.footer.borderLeftWidth"
    :header-height="preferences.header.height"
    :header-margin-top="preferences.header.marginTop"
    :header-margin-right="preferences.header.marginRight"
    :header-margin-bottom="preferences.header.marginBottom"
    :header-margin-left="preferences.header.marginLeft"
    :header-radius-top-left="preferences.header.radiusTopLeft"
    :header-radius-top-right="preferences.header.radiusTopRight"
    :header-radius-bottom-right="preferences.header.radiusBottomRight"
    :header-radius-bottom-left="preferences.header.radiusBottomLeft"
    :header-border-top-width="preferences.header.borderTopWidth"
    :header-border-right-width="preferences.header.borderRightWidth"
    :header-border-bottom-width="preferences.header.borderBottomWidth"
    :header-border-left-width="preferences.header.borderLeftWidth"
    :header-hidden="preferences.header.hidden"
    :header-mode="preferences.header.mode"
    :header-theme="headerTheme"
    :header-theme-color="semiDarkHeaderStyleColor"
    :header-toggle-sidebar-button="preferences.widget.sidebarToggle"
    :header-visible="preferences.header.enable"
    :is-mobile="preferences.app.isMobile"
    :layout="layout"
    :sidebar-collapse="preferences.sidebar.collapsed"
    :sidebar-collapse-show-title="preferences.sidebar.collapsedShowTitle"
    :sidebar-enable="sidebarVisible"
    :sidebar-collapsed-button="preferences.sidebar.collapsedButton"
    :sidebar-fixed-button="preferences.sidebar.fixedButton"
    :sidebar-expand-on-hover="preferences.sidebar.expandOnHover"
    :sidebar-extra-collapse="preferences.sidebar.extraCollapse"
    :sidebar-extra-collapsed-width="preferences.sidebar.extraCollapsedWidth"
    :sidebar-extra-menu-visible="mixedFavoritesOpen || extraMenus.length > 0"
    :sidebar-hidden="preferences.sidebar.hidden"
    :sidebar-mixed-width="preferences.sidebar.mixedWidth"
    :sidebar-mixed-menu-gap="preferences.sidebar.mixedMenuGap"
    :sidebar-menu-item-gap="preferences.sidebar.menuItemGap"
    :sidebar-menu-background-color="sidebarMenuStyleColors.background"
    :sidebar-menu-hover-background-color="
      sidebarMenuStyleColors.hoverBackground
    "
    :sidebar-menu-use-primary-active-color="!isDark"
    :sidebar-theme="sidebarTheme"
    :sidebar-theme-color="semiDarkSidebarStyleColor"
    :sidebar-theme-sub="sidebarThemeSub"
    :sidebar-theme-sub-color="semiDarkSidebarStyleColor"
    :sidebar-width="Math.min(480, preferences.sidebar.width)"
    :sidebar-margin-top="preferences.sidebar.marginTop"
    :sidebar-margin-right="preferences.sidebar.marginRight"
    :sidebar-margin-bottom="preferences.sidebar.marginBottom"
    :sidebar-margin-left="preferences.sidebar.marginLeft"
    :sidebar-radius-top-left="preferences.sidebar.radiusTopLeft"
    :sidebar-radius-top-right="preferences.sidebar.radiusTopRight"
    :sidebar-radius-bottom-right="preferences.sidebar.radiusBottomRight"
    :sidebar-radius-bottom-left="preferences.sidebar.radiusBottomLeft"
    :sidebar-border-top-width="preferences.sidebar.borderTopWidth"
    :sidebar-border-right-width="preferences.sidebar.borderRightWidth"
    :sidebar-border-bottom-width="preferences.sidebar.borderBottomWidth"
    :sidebar-border-left-width="preferences.sidebar.borderLeftWidth"
    :side-collapse-width="preferences.sidebar.collapseWidth"
    :tabbar-enable="showTabs"
    :tabbar-background-color="tabbarBackgroundColor"
    :tabbar-height="preferences.tabbar.height"
    :tabbar-margin-top="preferences.tabbar.marginTop"
    :tabbar-margin-right="preferences.tabbar.marginRight"
    :tabbar-margin-bottom="preferences.tabbar.marginBottom"
    :tabbar-margin-left="preferences.tabbar.marginLeft"
    :tabbar-radius-top-left="preferences.tabbar.radiusTopLeft"
    :tabbar-radius-top-right="preferences.tabbar.radiusTopRight"
    :tabbar-radius-bottom-right="preferences.tabbar.radiusBottomRight"
    :tabbar-radius-bottom-left="preferences.tabbar.radiusBottomLeft"
    :tabbar-border-top-width="preferences.tabbar.borderTopWidth"
    :tabbar-border-right-width="preferences.tabbar.borderRightWidth"
    :tabbar-border-bottom-width="preferences.tabbar.borderBottomWidth"
    :tabbar-border-left-width="preferences.tabbar.borderLeftWidth"
    :z-index="preferences.app.zIndex"
    @side-mouse-leave="leaveMixedMenu"
    @toggle-sidebar="toggleSidebar"
    @resize-sidebar="
      (width: number) => updatePreferences({ sidebar: { width } })
    "
    @update:sidebar-collapse="
      (value: boolean) => updatePreferences({ sidebar: { collapsed: value } })
    "
    @update:sidebar-enable="
      (value: boolean) => updatePreferences({ sidebar: { enable: value } })
    "
    @update:sidebar-expand-on-hover="
      (value: boolean) =>
        updatePreferences({ sidebar: { expandOnHover: value } })
    "
    @update:sidebar-extra-collapse="
      (value: boolean) =>
        updatePreferences({ sidebar: { extraCollapse: value } })
    "
  >
    <!-- logo -->
    <template #logo>
      <VbenLogo
        v-if="preferences.logo.enable"
        :fit="preferences.logo.fit"
        class="layout-sidebar-brand"
        :class="logoClass"
        :collapsed="logoCollapsed"
        :src="preferences.logo.source"
        :src-dark="preferences.logo.sourceDark"
        :text="preferences.app.name"
        :theme="showHeaderNav ? headerTheme : theme"
        @click="clickLogo"
      >
        <template v-if="$slots['logo-text']" #text>
          <slot name="logo-text"></slot>
        </template>
      </VbenLogo>
    </template>
    <!-- 头部区域 -->
    <template #header>
      <LayoutHeader :theme="theme">
        <template
          v-if="!showHeaderNav && preferences.breadcrumb.enable"
          #breadcrumb
        >
          <Breadcrumb
            :hide-when-only-one="preferences.breadcrumb.hideOnlyOne"
            :show-home="preferences.breadcrumb.showHome"
            :show-icon="preferences.breadcrumb.showIcon"
            :type="preferences.breadcrumb.styleType"
          />
        </template>
        <template v-if="showHeaderNav" #menu>
          <LayoutMenu
            :default-active="headerActive"
            :menus="wrapperMenus(headerMenus)"
            :popup-style="headerMenuPopupStyle"
            :rounded="isMenuRounded"
            :theme="headerTheme"
            :style="headerMenuStyle"
            class="w-full"
            mode="horizontal"
            @select="handleMenuSelect"
          />
        </template>
        <template #user-dropdown>
          <slot name="user-dropdown"></slot>
        </template>
        <template #notification>
          <slot name="notification"></slot>
        </template>
        <template #timezone>
          <slot name="timezone"></slot>
        </template>
        <template v-for="item in headerSlots" #[item]>
          <slot :name="item"></slot>
        </template>
      </LayoutHeader>
    </template>
    <!-- 侧边菜单区域 -->
    <template #menu>
      <!-- 快捷收藏仅在展开状态显示，数据只保存在当前浏览器。 -->
      <LocalFavorites
        v-if="!preferences.sidebar.collapsed"
        :active-path="route.path"
        :menus="wrapperMenus(accessStore.accessMenus)"
        :user-id="String(userStore.userInfo?.userId || '')"
        :tenant-id="
          String(
            userStore.userInfo?.tenantId ||
              userStore.userInfo?.tenant?.id ||
              'platform',
          )
        "
        @select="(path) => handleMenuSelect(path, 'vertical')"
      />
      <LayoutMenu
        ref="sidebarRef"
        :style="sidebarMainMenuStyle"
        :accordion="preferences.navigation.accordion"
        :collapse="preferences.sidebar.collapsed"
        :collapse-show-title="preferences.sidebar.collapsedShowTitle"
        :default-active="sidebarActive"
        :menus="wrapperMenus(sidebarMenus)"
        :popup-style="sidebarMenuPopupStyle"
        :rounded="isMenuRounded"
        :theme="sidebarTheme"
        mode="vertical"
        @open="handleMenuOpen"
        @select="handleMenuSelect"
      />
    </template>
    <template #mixed-menu>
      <LayoutMixedMenu
        :active-path="mixedFavoritesOpen ? mixedFavoritesPath : extraActiveMenu"
        :collapse="isHeaderMixedNav"
        :class="{ 'is-header-mixed-icon-only': isHeaderMixedNav }"
        :menus="
          userStore.userInfo?.userId
            ? [...wrapperMenus(mixHeaderMenus, false), mixedFavoritesEntry]
            : wrapperMenus(mixHeaderMenus, false)
        "
        :rounded="isMenuRounded"
        :theme="sidebarTheme"
        @default-select="handleDefaultSelect"
        @enter="enterMixedMenu"
        @select="selectMixedMenu"
      />
    </template>
    <!-- 侧边额外区域 -->
    <template #side-extra>
      <LocalFavorites
        v-if="mixedFavoritesOpen"
        :active-path="route.path"
        :menus="wrapperMenus(accessStore.accessMenus)"
        :user-id="String(userStore.userInfo?.userId || '')"
        :tenant-id="
          String(
            userStore.userInfo?.tenantId ||
              userStore.userInfo?.tenant?.id ||
              'platform',
          )
        "
        @select="(path) => handleMenuSelect(path, 'vertical')"
      />
      <LayoutExtraMenu
        v-else
        :accordion="preferences.navigation.accordion"
        :collapse="preferences.sidebar.extraCollapse"
        :menus="wrapperMenus(extraMenus)"
        :popup-style="sidebarMenuPopupStyle"
        :rounded="isMenuRounded"
        :theme="sidebarThemeSub"
      />
    </template>
    <template #side-extra-title>
      <VbenLogo
        v-if="preferences.logo.enable"
        :fit="preferences.logo.fit"
        :text="preferences.app.name"
        :theme="theme"
      >
        <template v-if="$slots['logo-text']" #text>
          <slot name="logo-text"></slot>
        </template>
      </VbenLogo>
    </template>

    <template #tabbar>
      <LayoutTabbar
        v-if="showTabs"
        :show-icon="preferences.tabbar.showIcon"
        :theme="theme"
      />
    </template>

    <!-- 主体内容 -->
    <template #content>
      <div class="flex h-full min-h-0 flex-col">
        <div v-show="!showTabs" class="shrink-0"><slot name="page-heading" /></div>
        <div ref="pageViewport" class="min-h-0 flex-1"><LayoutContent /></div>
      </div>
    </template>

    <template v-if="preferences.transition.loading" #content-overlay>
      <LayoutContentSpinner />
    </template>

    <!-- 页脚 -->
    <template v-if="preferences.footer.enable && $slots.footer" #footer>
      <LayoutFooter>
        <slot name="footer"></slot>
      </LayoutFooter>
    </template>

    <template #extra>
      <slot name="extra"></slot>
      <CheckUpdates
        v-if="preferences.app.enableCheckUpdates"
        :check-updates-interval="preferences.app.checkUpdatesInterval"
      />

      <Transition v-if="preferences.widget.lockScreen" name="slide-up">
        <slot v-if="accessStore.isLockScreen" name="lock-screen"></slot>
      </Transition>

      <template
        v-if="
          preferencesButtonPosition.fixed &&
          userStore.userInfo?.superAdmin === true
        "
      >
        <Preferences
          class="z-100 fixed right-0 top-1/2 -translate-y-1/2 transform"
        />
      </template>
      <VbenBackTop />
    </template>
  </VbenAdminLayout>
</template>
