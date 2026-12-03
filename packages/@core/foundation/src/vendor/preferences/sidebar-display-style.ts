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

const DEFAULT_SIDEBAR_INTERACTION = {
  expandOnHover: true,
  collapsedShowTitle: false,
  autoActivateChild: false,
  accordion: true,
};

export const SIDEBAR_STYLE_PRESETS: Record<
  SidebarDisplayStyle,
  SidebarGeometry
> = {
  floating: {
    marginTop: 12,
    marginRight: 8,
    marginBottom: 12,
    marginLeft: 12,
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

/** 切换前保存当前布局与菜单交互，不碰颜色和渐变。 */
export function buildSidebarStyleUpdate(
  preferences: Preferences,
  target: SidebarDisplayStyle,
) {
  const current: SidebarDisplayStyle =
    preferences.navigation.visualStyle === 'floating' ? 'floating' : 'minimal';
  if (current === target) return null;
  const snapshots = {
    ...preferences.sidebar.styleSnapshots,
    [current]: {
      ...getSidebarGeometry(preferences.sidebar),
      expandOnHover: preferences.sidebar.expandOnHover,
      collapsedShowTitle: preferences.sidebar.collapsedShowTitle,
      autoActivateChild: preferences.sidebar.autoActivateChild,
      accordion: preferences.navigation.accordion,
    },
  };
  const next = {
    ...SIDEBAR_STYLE_PRESETS[target],
    ...DEFAULT_SIDEBAR_INTERACTION,
    ...snapshots[target],
  };
  const { accordion, ...sidebar } = next;
  return {
    navigation: { visualStyle: target, accordion },
    sidebar: { ...sidebar, styleSnapshots: snapshots },
  };
}

export function isSidebarStyleCustomized(preferences: Preferences) {
  const style: SidebarDisplayStyle =
    preferences.navigation.visualStyle === 'floating' ? 'floating' : 'minimal';
  return (
    SIDEBAR_GEOMETRY_KEYS.some(
      (key) => preferences.sidebar[key] !== SIDEBAR_STYLE_PRESETS[style][key],
    ) ||
    preferences.sidebar.expandOnHover !==
      DEFAULT_SIDEBAR_INTERACTION.expandOnHover ||
    preferences.sidebar.collapsedShowTitle !==
      DEFAULT_SIDEBAR_INTERACTION.collapsedShowTitle ||
    preferences.sidebar.autoActivateChild !==
      DEFAULT_SIDEBAR_INTERACTION.autoActivateChild ||
    preferences.navigation.accordion !== DEFAULT_SIDEBAR_INTERACTION.accordion
  );
}
