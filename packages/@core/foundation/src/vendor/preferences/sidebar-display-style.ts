import type { Preferences, SidebarPreferences } from './types';

/** 只包含展示样式负责的几何参数，不包含任何颜色。 */
export const SIDEBAR_GEOMETRY_KEYS = [
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'radiusTopLeft',
  'radiusTopRight',
  'radiusBottomRight',
  'radiusBottomLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'menuItemGap',
] as const;
export type SidebarDisplayStyle = 'floating' | 'minimal';
export type SidebarGeometry = Pick<
  SidebarPreferences,
  (typeof SIDEBAR_GEOMETRY_KEYS)[number]
>;
export type SidebarStyleSnapshot = SidebarGeometry &
  Pick<
    SidebarPreferences,
    'expandOnHover' | 'collapsedShowTitle' | 'autoActivateChild'
  > & { accordion: boolean };

export const SIDEBAR_STYLE_PRESETS: Record<
  SidebarDisplayStyle,
  SidebarGeometry
> = {
  floating: {
    marginTop: 8,
    marginRight: 8,
    marginBottom: 8,
    marginLeft: 8,
    radiusTopLeft: 14,
    radiusTopRight: 14,
    radiusBottomRight: 14,
    radiusBottomLeft: 14,
    borderTopWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderLeftWidth: 0,
    menuItemGap: 8,
  },
  minimal: {
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
    radiusTopLeft: 0,
    radiusTopRight: 0,
    radiusBottomRight: 0,
    radiusBottomLeft: 0,
    borderTopWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderLeftWidth: 0,
    menuItemGap: 4,
  },
};

export function getSidebarGeometry(
  sidebar: SidebarPreferences,
): SidebarGeometry {
  return Object.fromEntries(
    SIDEBAR_GEOMETRY_KEYS.map((key) => [key, sidebar[key]]),
  ) as SidebarGeometry;
}

/** 菜单展示样式独立于侧栏几何、颜色及交互偏好。 */
export function buildSidebarStyleUpdate(
  preferences: Preferences,
  target: SidebarDisplayStyle,
) {
  const current: SidebarDisplayStyle =
    preferences.navigation.visualStyle === 'floating' ? 'floating' : 'minimal';
  if (current === target) return null;
  return { navigation: { visualStyle: target } };
}

/** @deprecated 展示样式不再包含侧栏的独立几何和交互参数。 */
export function isSidebarStyleCustomized(_preferences: Preferences) {
  return false;
}
