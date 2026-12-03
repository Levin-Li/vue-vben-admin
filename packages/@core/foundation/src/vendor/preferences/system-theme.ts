import type {
  AppPreferences,
  BreadcrumbPreferences,
  FooterPreferences,
  HeaderPreferences,
  NavigationPreferences,
  Preferences,
  SidebarPreferences,
  TabbarPreferences,
  ThemePreferences,
  TransitionPreferences,
} from './types';
import { SIDEBAR_STYLE_PRESETS } from './sidebar-display-style';

export type SystemThemePreset =
  | 'default'
  | 'classic'
  | 'cloud-blue'
  | 'sunny-orange'
  | 'glacier-blue'
  | 'apricot-orange'
  | 'clear-blue'
  | 'morning-orange';
export function isSystemThemePreset(
  value: unknown,
): value is SystemThemePreset {
  return (
    value === 'default' ||
    value === 'classic' ||
    value === 'cloud-blue' ||
    value === 'sunny-orange' ||
    value === 'glacier-blue' ||
    value === 'apricot-orange' ||
    value === 'clear-blue' ||
    value === 'morning-orange'
  );
}
const APP_LAYOUT_KEYS = [
  'layout',
  'contentCompact',
  'contentCompactWidth',
  'contentPadding',
  'contentMarginTop',
  'contentMarginRight',
  'contentMarginBottom',
  'contentMarginLeft',
  'contentRadiusTopLeft',
  'contentRadiusTopRight',
  'contentRadiusBottomRight',
  'contentRadiusBottomLeft',
  'contentBorderTopWidth',
  'contentBorderRightWidth',
  'contentBorderBottomWidth',
  'contentBorderLeftWidth',
] as const;
type AppLayoutSettings = Pick<AppPreferences, (typeof APP_LAYOUT_KEYS)[number]>;
export interface SystemThemeSnapshot {
  app: AppLayoutSettings;
  breadcrumb: BreadcrumbPreferences;
  footer: FooterPreferences;
  header: HeaderPreferences;
  navigation: NavigationPreferences;
  sidebar: SidebarPreferences;
  tabbar: TabbarPreferences;
  theme: Omit<ThemePreferences, 'systemPreset' | 'systemSnapshots'>;
  transition: TransitionPreferences;
}

// 只保存外观、布局和交互；账号、权限、语言、品牌和业务数据不属于主题。
export function captureSystemTheme(
  preferences: Preferences,
): SystemThemeSnapshot {
  const {
    systemPreset: _preset,
    systemSnapshots: _snapshots,
    ...theme
  } = preferences.theme;
  const app = Object.fromEntries(
    APP_LAYOUT_KEYS.map((key) => [key, preferences.app[key]]),
  ) as AppLayoutSettings;
  return JSON.parse(
    JSON.stringify({
      app,
      breadcrumb: preferences.breadcrumb,
      footer: preferences.footer,
      header: preferences.header,
      navigation: preferences.navigation,
      sidebar: preferences.sidebar,
      tabbar: preferences.tabbar,
      theme,
      transition: preferences.transition,
    }),
  ) as SystemThemeSnapshot;
}

/** 未保存的主题使用工程默认值，经典主题还原原有的浅色菜单与经典蓝。 */
export function createSystemThemePreset(
  initial: Preferences,
  target: SystemThemePreset,
): SystemThemeSnapshot {
  const snapshot = captureSystemTheme(initial);
  const card = target !== 'classic';
  const outer = card ? 8 : 0;
  const radius = card ? 14 : 0;
  const gap = card ? 8 : 0;
  snapshot.header = {
    ...snapshot.header,
    marginTop: outer,
    marginRight: outer,
    marginBottom: 0,
    marginLeft: 0,
    radiusTopLeft: radius,
    radiusTopRight: radius,
    radiusBottomRight: radius,
    radiusBottomLeft: radius,
  };
  snapshot.tabbar = {
    ...snapshot.tabbar,
    marginTop: gap,
    marginRight: outer,
    marginBottom: 0,
    marginLeft: 0,
    radiusTopLeft: radius,
    radiusTopRight: radius,
    radiusBottomRight: radius,
    radiusBottomLeft: radius,
  };
  snapshot.app = {
    ...snapshot.app,
    contentMarginTop: gap,
    contentMarginRight: outer,
    contentMarginBottom: outer,
    contentMarginLeft: 0,
    contentRadiusTopLeft: radius,
    contentRadiusTopRight: radius,
    contentRadiusBottomRight: radius,
    contentRadiusBottomLeft: radius,
  };
  snapshot.footer = {
    ...snapshot.footer,
    marginTop: 0,
    marginRight: outer,
    marginBottom: outer,
    marginLeft: 0,
    radiusTopLeft: radius,
    radiusTopRight: radius,
    radiusBottomRight: radius,
    radiusBottomLeft: radius,
  };
  if (card) {
    snapshot.theme = {
      ...snapshot.theme,
      contentBackgroundColor: '#ffffff',
      contentBackgroundColorCustom: true,
      contentBackgroundTransparency: 0,
    };
  }
  if (target !== 'classic') {
    snapshot.sidebar = {
      ...snapshot.sidebar,
      ...SIDEBAR_STYLE_PRESETS.floating,
      styleSnapshots: {},
    };
    snapshot.navigation = {
      ...snapshot.navigation,
      visualStyle: 'floating',
    };
  }
  if (target === 'classic') {
    snapshot.theme = {
      ...snapshot.theme,
      builtinType: 'classic-blue',
      colorPrimary: 'hsl(212 100% 45%)',
      semiDarkSidebar: false,
    };
    snapshot.sidebar = {
      ...snapshot.sidebar,
      ...SIDEBAR_STYLE_PRESETS.minimal,
      styleSnapshots: {},
    };
    snapshot.navigation = {
      ...snapshot.navigation,
      visualStyle: 'minimal',
      gradientEnabled: false,
    };
  }
  if (
    target === 'cloud-blue' ||
    target === 'sunny-orange' ||
    target === 'glacier-blue' ||
    target === 'apricot-orange' ||
    target === 'clear-blue' ||
    target === 'morning-orange'
  ) {
    const colors = {
      'cloud-blue': { primary: '#4165bf', sidebar: '#e8eff9', base: '#f0f4fa' },
      'sunny-orange': {
        primary: '#f59a3d',
        sidebar: '#f5f8fc',
        base: '#f3f6fb',
      },
      'glacier-blue': {
        primary: '#2675c8',
        sidebar: '#eef5ff',
        base: '#eaf3fc',
      },
      'apricot-orange': {
        primary: '#db772f',
        sidebar: '#fff5ea',
        base: '#fcf4ec',
      },
      'clear-blue': { primary: '#1769e0', sidebar: '#f2f7ff', base: '#e8f1fc' },
      'morning-orange': {
        primary: '#ed7c1c',
        sidebar: '#fffaf4',
        base: '#fff2e5',
      },
    }[target];
    snapshot.theme = {
      ...snapshot.theme,
      mode: 'light',
      builtinType: 'custom',
      colorPrimary: colors.primary,
      baseBackgroundColor: colors.base,
      baseBackgroundColorCustom: true,
      semiDarkSidebar: false,
      semiDarkSidebarSub: false,
      sidebarMenuBackgroundColorCustom: true,
      sidebarMenuBackgroundColor: colors.sidebar,
      sidebarMenuBackgroundColorTransparency: 0,
    };
  }
  return snapshot;
}

/** 先保存当前系统主题，再恢复目标主题上次的配置或其默认值。 */
export function buildSystemThemeUpdate(
  preferences: Preferences,
  initial: Preferences,
  target: SystemThemePreset,
) {
  const current = isSystemThemePreset(preferences.theme.systemPreset)
    ? preferences.theme.systemPreset
    : 'default';
  if (current === target) return null;
  const snapshots = {
    ...preferences.theme.systemSnapshots,
    [current]: captureSystemTheme(preferences),
  };
  const next = snapshots[target] || createSystemThemePreset(initial, target);
  return {
    ...next,
    theme: { ...next.theme, systemPreset: target, systemSnapshots: snapshots },
  };
}

/** 清空当前主题的自定义，另一套主题的历史配置保留。 */
export function buildSystemThemeResetUpdate(
  preferences: Preferences,
  initial: Preferences,
) {
  const current: SystemThemePreset = isSystemThemePreset(
    preferences.theme.systemPreset,
  )
    ? preferences.theme.systemPreset
    : 'default';
  const snapshots = { ...preferences.theme.systemSnapshots };
  delete snapshots[current];
  const preset = createSystemThemePreset(initial, current);
  return {
    ...preset,
    theme: {
      ...preset.theme,
      systemPreset: current,
      systemSnapshots: snapshots,
    },
  };
}
