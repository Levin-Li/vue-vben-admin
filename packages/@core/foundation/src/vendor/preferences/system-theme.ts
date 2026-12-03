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

export type SystemThemePreset = 'default' | 'classic';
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
  return snapshot;
}

/** 先保存当前系统主题，再恢复目标主题上次的配置或其默认值。 */
export function buildSystemThemeUpdate(
  preferences: Preferences,
  initial: Preferences,
  target: SystemThemePreset,
) {
  const current =
    preferences.theme.systemPreset === 'classic' ? 'classic' : 'default';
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
  const current: SystemThemePreset =
    preferences.theme.systemPreset === 'classic' ? 'classic' : 'default';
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
