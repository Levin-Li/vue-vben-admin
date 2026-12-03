import type { DeepPartial } from '@vben-core/foundation/typings';
import type { Preferences } from './types';

import { SIDEBAR_STYLE_PRESETS } from './sidebar-display-style';

/** 将旧导航主题迁移为展示样式与独立渐变，不修改新格式配置。 */
export function migrateSidebarPreferences(
  input: DeepPartial<Preferences>,
): DeepPartial<Preferences> {
  const nav = input.navigation;
  if (!nav || nav.gradientEnabled !== undefined) return input;
  const oldStyle = nav.visualStyle;
  const navigation = {
    ...nav,
    gradientEnabled: oldStyle === 'brand-gradient',
    visualStyle:
      oldStyle === 'floating' ? ('floating' as const) : ('minimal' as const),
  };
  let sidebar = input.sidebar ? { ...input.sidebar } : undefined;
  let theme = input.theme ? { ...input.theme } : undefined;
  if (
    oldStyle === 'floating' &&
    sidebar &&
    sidebar.styleSnapshots === undefined
  ) {
    // 老版本强制应用浮动几何，只有旧配置全为零时才物化这些值。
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
    if (geometryKeys.every((key) => !sidebar?.[key])) {
      sidebar = {
        ...sidebar,
        ...SIDEBAR_STYLE_PRESETS.floating,
        // 旧版悬浮几何固定为 12px；迁移应保留旧界面，而非套用新预设。
        marginTop: 12,
        marginBottom: 12,
        marginLeft: 12,
        menuItemGap:
          sidebar.menuItemGap ?? SIDEBAR_STYLE_PRESETS.floating.menuItemGap,
      };
    }
    if (
      theme &&
      !theme.semiDarkSidebar &&
      (!theme.semiDarkSidebarColor ||
        theme.semiDarkSidebarColor === 'hsl(222 10% 12%)')
    ) {
      theme = {
        ...theme,
        semiDarkSidebar: true,
        semiDarkSidebarColor: 'hsl(222 39% 18%)',
      };
    }
    if (
      theme &&
      theme.builtinType === 'default' &&
      theme.colorPrimary === 'hsl(212 100% 45%)'
    ) {
      theme = { ...theme, colorPrimary: 'hsl(230 46% 55%)' };
    }
  }
  return {
    ...input,
    navigation,
    ...(sidebar ? { sidebar } : {}),
    ...(theme ? { theme } : {}),
  };
}

/** 旧版没有系统主题标识时按其当时的导航选择归属，不改写已有值。 */
export function migrateSystemThemePreferences(
  input: DeepPartial<Preferences>,
): DeepPartial<Preferences> {
  if (
    !input.theme ||
    input.theme.systemPreset !== undefined ||
    !input.navigation
  )
    return input;
  return {
    ...input,
    theme: {
      ...input.theme,
      systemPreset:
        input.navigation.visualStyle === 'minimal' ||
        input.navigation.visualStyle === 'brand-gradient'
          ? 'classic'
          : 'default',
      systemSnapshots: {},
    },
  };
}
