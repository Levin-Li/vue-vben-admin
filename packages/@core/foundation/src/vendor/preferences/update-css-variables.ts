import {
  applySurfaceGradients,
  activeSurfaceGradients,
} from './surface-gradients';
import type { Preferences } from './types';

import {
  brightenColor,
  convertToHslCssVar,
  generatorColorVariables,
} from '@vben-core/foundation/shared/color';
import { updateCSSVariables as executeUpdateCSSVariables } from '@vben-core/foundation/shared/utils';

import {
  normalizeRemGrowth,
  normalizeRemMax,
  toDesignRem,
  toFixedPx,
} from '../shared/utils/design-length';
import { resolveBackgroundColor } from './background-color';
import { BUILT_IN_THEME_PRESETS } from './constants';
import { isGalaxyPreset } from './system-theme';

/**
 * 更新主题的 CSS 变量以及其他 CSS 变量
 * @param preferences - 当前偏好设置对象，它的主题值将被用来设置文档的主题。
 */
function updateCSSVariables(preferences: Preferences) {
  // 当修改到颜色变量时，更新 css 变量
  const root = document.documentElement;
  if (!root) {
    return;
  }

  // 侧栏的选中与折叠动画共享用户设置的时长。
  const duration = Number(preferences.sidebar?.animationDuration);
  const animationEnabled = preferences.theme?.animationEnabled !== false;
  root.classList.toggle('interaction-motion-enabled', animationEnabled);
  root.style.setProperty(
    '--sidebar-animation-duration',
    `${animationEnabled ? (Number.isFinite(duration) ? Math.max(100, Math.min(1500, duration)) : 560) : 1}ms`,
  );

  const theme = preferences?.theme ?? {};

  const { builtinType, mode, radius, systemPreset } = theme;
  // 弹层挂载在 body 下，与布局共用标记；切回原主题时清除。
  if (isGalaxyPreset(systemPreset)) {
    if (!root.dataset.galaxy) {
      // 仅首次进入 Galaxy 时加载；模块缓存负责复用，加载失败仍可用基础配色。
      void import('../design/css/galaxy.css').catch((error) => {
        console.error('Galaxy 主题样式加载失败', error);
      });
    }
    root.dataset.galaxy = systemPreset;
  } else {
    delete root.dataset.galaxy;
  }

  // html 设置 dark 类
  if (Reflect.has(theme, 'mode')) {
    const dark = isDarkTheme(mode);
    root.classList.toggle('dark', dark);
  }

  // 公共配色与 --surface-* 位于同一节点，避免继承自 html 的变量无法读取子级配色。
  const navigation = preferences.navigation;
  const gradientEnd = navigation.gradientEndColor || '#fff4f5';
  if (navigation.gradientStartColorEnabled) {
    root.style.setProperty(
      '--navigation-gradient-start-color',
      navigation.gradientStartColor || '#ffffff',
    );
  } else root.style.removeProperty('--navigation-gradient-start-color');
  root.style.setProperty('--navigation-gradient-end-color', gradientEnd);
  root.style.setProperty(
    '--navigation-gradient-transition-color',
    navigation.gradientTransitionColorEnabled
      ? navigation.gradientTransitionColor || gradientEnd
      : gradientEnd,
  );
  root.style.setProperty(
    '--navigation-gradient-transition-position',
    navigation.gradientTransitionColorEnabled ? '52%' : '100%',
  );
  root.style.setProperty(
    '--navigation-gradient-tabbar-base',
    preferences.tabbar.backgroundColorCustom
      ? resolveBackgroundColor(
          preferences.tabbar.backgroundColor,
          preferences.tabbar.backgroundTransparency,
        )
      : 'hsl(var(--background))',
  );
  root.style.setProperty(
    '--navigation-gradient-content-base',
    theme.contentBackgroundColorCustom
      ? resolveBackgroundColor(
          theme.contentBackgroundColor,
          theme.contentBackgroundTransparency,
        )
      : 'hsl(var(--background))',
  );
  applySurfaceGradients(
    root,
    root.classList.contains('dark')
      ? undefined
      : activeSurfaceGradients(preferences),
  );

  // html 设置 data-theme=[builtinType]
  if (Reflect.has(theme, 'builtinType')) {
    const rootTheme = root.dataset.theme;
    if (rootTheme !== builtinType) {
      root.dataset.theme = builtinType;
    }
  }

  // 获取当前的内置主题
  const currentBuiltType = [...BUILT_IN_THEME_PRESETS].find(
    (item) => item.type === builtinType,
  );

  let builtinTypeColorPrimary: string | undefined = '';

  if (currentBuiltType) {
    const isDark = isDarkTheme(preferences.theme.mode);
    // 设置不同主题的主要颜色
    const color = isDark
      ? currentBuiltType.darkPrimaryColor || currentBuiltType.primaryColor
      : currentBuiltType.primaryColor;
    builtinTypeColorPrimary = color || currentBuiltType.color;
  }

  // 如果内置主题颜色和自定义颜色都不存在，则不更新主题颜色
  if (
    builtinTypeColorPrimary ||
    Reflect.has(theme, 'colorPrimary') ||
    Reflect.has(theme, 'colorDestructive') ||
    Reflect.has(theme, 'colorSuccess') ||
    Reflect.has(theme, 'colorWarning')
  ) {
    // preferences.theme.colorPrimary = builtinTypeColorPrimary || colorPrimary;
    updateMainColorVariables(preferences);
  }

  // 更新圆角
  if (Reflect.has(theme, 'radius')) {
    document.documentElement.style.setProperty('--radius', `${radius}rem`);
  }

  // 更新字体大小
  if (Reflect.has(theme, 'fontSize')) {
    const fontSize = theme.fontSize;
    const headingFontSizeScale = theme.headingFontSizeScale ?? 1.125;
    const pageHeadingFontSize = theme.pageHeadingFontSize ?? 24;
    const sidebarMenuFontSizeScale = theme.sidebarMenuFontSizeScale ?? 0.875;
    const headerMenuFontSizeScale = theme.headerMenuFontSizeScale ?? 0.875;
    const tabbarFontSizeScale = theme.tabbarFontSizeScale ?? 0.875;
    const breadcrumbFontSizeScale = theme.breadcrumbFontSizeScale ?? 0.875;
    const footerFontSizeScale = theme.footerFontSizeScale ?? 0.875;

    document.documentElement.style.setProperty(
      '--font-size-base',
      toFixedPx(fontSize),
    );
    // 视口增量已有长度单位，乘数使用基础字号与增长比例的乘积。
    root.style.setProperty(
      '--rem-growth',
      String((fontSize * normalizeRemGrowth(theme.remGrowthPercent)) / 100),
    );
    const maxPx = normalizeRemMax(theme.remMaxPx);
    if (maxPx) root.style.setProperty('--rem-max', toFixedPx(maxPx));
    else root.style.removeProperty('--rem-max');
    document.documentElement.style.setProperty(
      '--font-size-heading',
      `calc(1rem * ${headingFontSizeScale})`,
    );
    document.documentElement.style.setProperty(
      '--font-size-page-heading',
      toDesignRem(pageHeadingFontSize),
    );
    document.documentElement.style.setProperty(
      '--font-size-sidebar-menu',
      `calc(1rem * ${sidebarMenuFontSizeScale})`,
    );
    document.documentElement.style.setProperty(
      '--font-size-header-menu',
      `calc(1rem * ${headerMenuFontSizeScale})`,
    );
    document.documentElement.style.setProperty(
      '--font-size-tabbar',
      `calc(1rem * ${tabbarFontSizeScale})`,
    );
    document.documentElement.style.setProperty(
      '--font-size-breadcrumb',
      `calc(1rem * ${breadcrumbFontSizeScale})`,
    );
    document.documentElement.style.setProperty(
      '--font-size-footer',
      `calc(1rem * ${footerFontSizeScale})`,
    );
    document.documentElement.style.setProperty(
      '--menu-font-size',
      'var(--font-size-sidebar-menu)',
    );
  }

  if (Reflect.has(theme, 'fontFamily')) {
    root.style.setProperty(
      '--font-family-custom',
      theme.fontFamily || 'inherit',
    );
  }

  // 表格悬停色仅在启用自定义时覆盖组件默认值。
  root.classList.toggle(
    'custom-table-row-hover',
    !isDarkTheme(theme.mode) && theme.tableRowHoverColorCustom === true,
  );
  if (
    !isDarkTheme(theme.mode) &&
    theme.tableRowHoverColorCustom &&
    theme.tableRowHoverColor
  ) {
    root.style.setProperty(
      '--custom-table-row-hover-color',
      theme.tableRowHoverColor,
    );
  } else {
    root.style.removeProperty('--custom-table-row-hover-color');
  }

  updateHeaderMenuThemeVariables(preferences);
  updateFooterBackgroundVariable(preferences);
}

function updateFooterBackgroundVariable(preferences: Preferences) {
  const root = document.documentElement;
  const footer = preferences.footer;

  setOptionalLength(root, '--footer-margin-top', footer.marginTop);
  setOptionalLength(root, '--footer-margin-right', footer.marginRight);
  setOptionalLength(root, '--footer-margin-bottom', footer.marginBottom);
  setOptionalLength(root, '--footer-margin-left', footer.marginLeft);
  setOptionalLength(root, '--footer-radius-top-left', footer.radiusTopLeft);
  setOptionalLength(root, '--footer-radius-top-right', footer.radiusTopRight);
  setOptionalLength(
    root,
    '--footer-radius-bottom-right',
    footer.radiusBottomRight,
  );
  setOptionalLength(
    root,
    '--footer-radius-bottom-left',
    footer.radiusBottomLeft,
  );

  if (isDarkTheme(preferences.theme.mode) || !footer.backgroundColorCustom) {
    root.style.removeProperty('--footer-background');
    return;
  }

  root.style.setProperty(
    '--footer-background',
    resolveBackgroundColor(
      footer.backgroundColor,
      footer.backgroundTransparency,
    ),
  );
}

function setOptionalLength(
  root: HTMLElement,
  name: string,
  value: number | undefined,
) {
  if (value !== undefined && Number.isFinite(value)) {
    root.style.setProperty(name, toDesignRem(value));
    return;
  }

  root.style.removeProperty(name);
}

/**
 * 将顶栏交互主题与下拉面板背景放在根节点，保证 teleport 到 body 的通知和下拉菜单也能使用同一来源。
 */
function updateHeaderMenuThemeVariables(preferences: Preferences) {
  const root = document.documentElement;
  const theme = preferences.theme;
  // 两个菜单设置独立生效；深色模式才统一暂停浅色自定义。
  if (isDarkTheme(theme.mode)) {
    root.style.removeProperty('--header-menu-background');
    root.style.removeProperty('--header-menu-theme-color');
    return;
  }
  if (theme.semiDarkHeader || theme.headerMenuBackgroundColorCustom) {
    const menuBackgroundColor = theme.headerMenuBackgroundColorCustom
      ? resolveBackgroundColor(
          theme.headerMenuBackgroundColor,
          theme.headerMenuBackgroundColorTransparency,
        )
      : theme.sidebarMenuBackgroundColorCustom
        ? resolveBackgroundColor(
            theme.sidebarMenuBackgroundColor,
            theme.sidebarMenuBackgroundColorTransparency,
          )
        : resolveBackgroundColor(
            theme.semiDarkSidebarColor,
            theme.semiDarkSidebarColorTransparency,
          );
    root.style.setProperty(
      '--header-menu-background',
      convertToHslCssVar(menuBackgroundColor),
    );
  } else root.style.removeProperty('--header-menu-background');
  if (theme.semiDarkHeader || theme.headerMenuThemeColorCustom) {
    const color = theme.headerMenuThemeColorCustom
      ? resolveBackgroundColor(
          theme.headerMenuThemeColor,
          theme.headerMenuThemeColorTransparency,
        )
      : theme.baseBackgroundColorCustom
        ? theme.baseBackgroundColor
        : brightenColor(theme.semiDarkHeaderColor, 40);
    root.style.setProperty(
      '--header-menu-theme-color',
      convertToHslCssVar(color),
    );
  } else root.style.removeProperty('--header-menu-theme-color');
}

/**
 * 更新主要的 CSS 变量
 * @param  preference - 当前偏好设置对象，它的颜色值将被转换成 HSL 格式并设置为 CSS 变量。
 */
function updateMainColorVariables(preference: Preferences) {
  if (!preference.theme) {
    return;
  }
  const { colorDestructive, colorSuccess, colorWarning } = preference.theme;
  // 主题色始终来自用户的颜色配置，展示样式不覆盖它。
  const colorPrimary = preference.theme.colorPrimary;

  const colorVariables = generatorColorVariables([
    { color: colorPrimary, name: 'primary' },
    { alias: 'warning', color: colorWarning, name: 'yellow' },
    { alias: 'success', color: colorSuccess, name: 'green' },
    { alias: 'destructive', color: colorDestructive, name: 'red' },
  ]);

  // 要设置的 CSS 变量映射
  const colorMappings = {
    '--green-500': '--success',
    '--primary-500': '--primary',
    '--red-500': '--destructive',
    '--yellow-500': '--warning',
  };

  // 统一处理颜色变量的更新
  Object.entries(colorMappings).forEach(([sourceVar, targetVar]) => {
    const colorValue = colorVariables[sourceVar];
    if (colorValue) {
      document.documentElement.style.setProperty(targetVar, colorValue);
    }
  });

  executeUpdateCSSVariables(colorVariables);
}

function isDarkTheme(theme: string) {
  let dark = theme === 'dark';
  if (theme === 'auto') {
    dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return dark;
}

export { isDarkTheme, updateCSSVariables };
