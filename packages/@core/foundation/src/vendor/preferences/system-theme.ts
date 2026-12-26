import { migrateSurfaceGradients } from './surface-gradients';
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

// Galaxy 只增加可选预设，保留旧标识和历史快照结构。
const galaxyPresets = {
  'galaxy-glass': { mode: 'light', colorPrimary: '#594bdd' },
  'galaxy-aurora': { mode: 'dark', colorPrimary: '#8366ed' },
  'galaxy-soft': { mode: 'light', colorPrimary: '#345fe1' },
} as const;

export function isGalaxyPreset(
  value: unknown,
): value is keyof typeof galaxyPresets {
  return typeof value === 'string' && Object.hasOwn(galaxyPresets, value);
}

export type SystemThemePreset =
  | 'apricot-orange'
  | 'classic'
  | 'cloud-blue'
  | 'default'
  | 'glacier-blue'
  | 'morning-orange'
  | 'sunny-orange'
  | keyof typeof galaxyPresets;
export function isSystemThemePreset(
  value: unknown,
): value is SystemThemePreset {
  return (
    isGalaxyPreset(value) ||
    value === 'default' ||
    value === 'classic' ||
    value === 'cloud-blue' ||
    value === 'sunny-orange' ||
    value === 'glacier-blue' ||
    value === 'apricot-orange' ||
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
// 字号跨主题共享，快照不持有副本，也不参与主题自定义状态比较。
const SIZE_KEYS = [
  'gradientPresets',
  'fontSize',
  'remGrowthPercent',
  'remMaxPx',
  'antBodyMin',
  'headingFontSizeScale',
  'pageHeadingFontSize',
  'sidebarMenuFontSizeScale',
  'headerMenuFontSizeScale',
  'tabbarFontSizeScale',
  'breadcrumbFontSizeScale',
  'footerFontSizeScale',
] as const satisfies readonly (keyof ThemePreferences)[];
type SizeKey = (typeof SIZE_KEYS)[number];

function globalSizes(theme: ThemePreferences) {
  return Object.fromEntries(SIZE_KEYS.map((key) => [key, theme[key]])) as Pick<
    ThemePreferences,
    SizeKey
  >;
}

export interface SystemThemeSnapshot {
  app: AppLayoutSettings;
  breadcrumb: BreadcrumbPreferences;
  footer: FooterPreferences;
  header: HeaderPreferences;
  navigation: NavigationPreferences;
  sidebar: SidebarPreferences;
  tabbar: TabbarPreferences;
  theme: Omit<ThemePreferences, 'systemPreset' | 'systemSnapshots' | SizeKey>;
  transition: TransitionPreferences;
}

// 只保存外观、布局和交互；排除服务端序列化类型元数据及账号、权限等非主题数据。
export function captureSystemTheme(
  preferences: Preferences,
): SystemThemeSnapshot {
  const {
    systemPreset: _preset,
    systemSnapshots: _snapshots,
    ...theme
  } = preferences.theme;
  for (const key of SIZE_KEYS) Reflect.deleteProperty(theme, key);
  const app = Object.fromEntries(
    APP_LAYOUT_KEYS.map((key) => [key, preferences.app[key]]),
  ) as AppLayoutSettings;
  return JSON.parse(
    JSON.stringify(
      {
        app,
        breadcrumb: preferences.breadcrumb,
        footer: preferences.footer,
        header: preferences.header,
        navigation: preferences.navigation,
        sidebar: preferences.sidebar,
        tabbar: preferences.tabbar,
        theme,
        transition: preferences.transition,
      },
      (key, value) => (key === '@type' ? undefined : value),
    ),
  ) as SystemThemeSnapshot;
}

/** 未保存的主题使用工程默认值，经典主题还原原有的浅色菜单与经典蓝。 */
export function createSystemThemePreset(
  initial: Preferences,
  target: SystemThemePreset,
): SystemThemeSnapshot {
  const snapshot = captureSystemTheme(initial);
  const card = target !== 'classic';
  const outer = card ? 6 : 0;
  const radius = card ? 6 : 0;
  const gap = card ? 6 : 0;
  snapshot.header = {
    ...snapshot.header,
    marginTop: gap,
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
    ...(card
      ? { height: 40, borderBottomWidth: 0 }
      : { height: 38, borderBottomWidth: 1 }),
    marginTop: 0,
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
    contentMarginTop: 6,
    contentMarginRight: outer,
    contentMarginBottom: gap,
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
    marginBottom: gap,
    marginLeft: 0,
    radiusTopLeft: radius,
    radiusTopRight: radius,
    radiusBottomRight: radius,
    radiusBottomLeft: radius,
  };
  // 各主题的新预设/恢复默认统一透明，不能从工程默认的自定义底色继承。
  snapshot.theme = {
    ...snapshot.theme,
    contentBackgroundColor: '#ffffff',
    contentBackgroundColorCustom: false,
    contentBackgroundTransparency: 0,
  };
  if (snapshot.theme.surfaceGradients?.contentBackground) {
    snapshot.theme.surfaceGradients.contentBackground.enabled = false;
  }
  if (target !== 'classic') {
    snapshot.sidebar = {
      ...snapshot.sidebar,
      ...SIDEBAR_STYLE_PRESETS.floating,
      marginTop: 6,
      marginBottom: 6,
      marginLeft: 6,
      radiusTopLeft: 6,
      radiusTopRight: 6,
      radiusBottomRight: 6,
      radiusBottomLeft: 6,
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
      marginRight: SIDEBAR_STYLE_PRESETS.floating.marginRight,
      styleSnapshots: {},
    };
    snapshot.navigation = {
      ...snapshot.navigation,
      visualStyle: 'minimal',
      gradientEnabled: false,
    };
  }
  if (isGalaxyPreset(target)) {
    // 用语义表面叠加材质，避免浅色内容底遮住背景或污染暗色模式。
    snapshot.theme = {
      ...snapshot.theme,
      ...galaxyPresets[target],
      builtinType: 'custom',
      baseBackgroundColorCustom: false,
      contentBackgroundColorCustom: false,
      sidebarMenuBackgroundColorCustom: false,
      headerMenuBackgroundColorCustom: false,
      semiDarkHeader: false,
      semiDarkSidebar: false,
      semiDarkSidebarSub: false,
      radius: '0.625',
    };
    snapshot.navigation.gradientEnabled = false;
    snapshot.tabbar.backgroundColorCustom = false;
  }
  if (
    target === 'cloud-blue' ||
    target === 'sunny-orange' ||
    target === 'glacier-blue' ||
    target === 'apricot-orange' ||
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
  // 所有系统主题共享侧栏默认宽度，其他样式仍由各主题独立决定。
  snapshot.sidebar.width = 260;
  snapshot.theme.baseBackgroundColorCustom = false;
  if ((initial.theme.layoutStandardVersion ?? 0) < 9)
    migrateSurfaceGradients(snapshot);
  return snapshot;
}

// 按版本迁移主题布局，完成后保留用户的后续自定义。
export function migrateThemeLayoutStandard(
  preferences: Preferences,
): Preferences {
  const version = preferences.theme.layoutStandardVersion ?? 0;
  if (version >= 9) return preferences;
  const standard = createSystemThemePreset(preferences, 'default');
  const geometryKeys = [
    'marginTop',
    'marginRight',
    'marginBottom',
    'marginLeft',
    'radiusTopLeft',
    'radiusTopRight',
    'radiusBottomRight',
    'radiusBottomLeft',
  ] as const;
  const appKeys = [
    'contentMarginTop',
    'contentMarginRight',
    'contentMarginBottom',
    'contentMarginLeft',
    'contentRadiusTopLeft',
    'contentRadiusTopRight',
    'contentRadiusBottomRight',
    'contentRadiusBottomLeft',
  ] as const;
  const apply = (
    value: SystemThemeSnapshot,
    classic: boolean,
  ): SystemThemeSnapshot => {
    const result = structuredClone(value);
    if (!classic && version < 3) {
      for (const key of appKeys) result.app[key] = standard.app[key];
      for (const section of [
        'sidebar',
        'header',
        'tabbar',
        'footer',
      ] as const) {
        for (const key of geometryKeys)
          result[section][key] = standard[section][key];
      }
    }
    if (!classic && version < 3) {
      result.app.contentMarginTop = 6;
      result.app.contentMarginRight = 6;
      result.header.marginRight = 6;
      result.tabbar.marginRight = 6;
      result.footer.marginRight = 6;
      result.tabbar.height = 40;
      result.tabbar.borderBottomWidth = 0;
    }
    if (!classic && version < 4) result.tabbar.marginTop = 0;
    if (version < 5) result.sidebar.width = 260;
    if (classic && version < 7) {
      // 版本 6 已允许用户把右间距手动调回零。
      const previousGap = version < 6 ? 0 : 4;
      if (result.sidebar.marginRight === previousGap) {
        result.sidebar.marginRight = standard.sidebar.marginRight;
      }
      if (result.app.contentMarginTop === 0) {
        result.app.contentMarginTop = standard.app.contentMarginTop;
      }
    }
    if (version < 8) {
      result.theme.baseBackgroundColorCustom = false;
      result.theme.contentBackgroundColorCustom = false;
      if (result.theme.surfaceGradients?.contentBackground) {
        result.theme.surfaceGradients.contentBackground.enabled = false;
      }
    }
    migrateSurfaceGradients(result);
    return result;
  };
  const snapshots = { ...preferences.theme.systemSnapshots };
  for (const key of Object.keys(snapshots) as SystemThemePreset[]) {
    if (!isSystemThemePreset(key)) {
      Reflect.deleteProperty(snapshots, key);
      continue;
    }
    if (snapshots[key])
      snapshots[key] = apply(snapshots[key]!, key === 'classic');
  }
  const current = apply(
    captureSystemTheme(preferences),
    preferences.theme.systemPreset === 'classic',
  );
  return {
    ...preferences,
    ...current,
    app: { ...preferences.app, ...current.app },
    theme: {
      ...current.theme,
      ...globalSizes(preferences.theme),
      systemPreset: preferences.theme.systemPreset,
      systemSnapshots: snapshots,
      layoutStandardVersion: 9,
    },
  };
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
  const validCurrent = isSystemThemePreset(preferences.theme.systemPreset);
  if (validCurrent && current === target) return null;
  const snapshots = { ...preferences.theme.systemSnapshots };
  if (validCurrent) snapshots[current] = captureSystemTheme(preferences);
  for (const key of Object.keys(snapshots)) {
    if (!isSystemThemePreset(key)) Reflect.deleteProperty(snapshots, key);
  }
  const next = snapshots[target] || createSystemThemePreset(initial, target);
  return {
    ...next,
    theme: {
      // 旧主题快照没有新增颜色字段时，使用默认值而非继承上一个主题。
      ...next.theme,
      ...globalSizes(preferences.theme),
      sidebarMenuHoverColor:
        next.theme.sidebarMenuHoverColor ?? initial.theme.sidebarMenuHoverColor,
      sidebarMenuHoverColorCustom:
        next.theme.sidebarMenuHoverColorCustom ?? false,
      tableRowHoverColor:
        next.theme.tableRowHoverColor ?? initial.theme.tableRowHoverColor,
      tableRowHoverColorCustom: next.theme.tableRowHoverColorCustom ?? false,
      layoutStandardVersion: preferences.theme.layoutStandardVersion,
      systemPreset: target,
      systemSnapshots: snapshots,
    },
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
      ...globalSizes(preferences.theme),
      layoutStandardVersion: preferences.theme.layoutStandardVersion,
      systemPreset: current,
      systemSnapshots: snapshots,
    },
  };
}
