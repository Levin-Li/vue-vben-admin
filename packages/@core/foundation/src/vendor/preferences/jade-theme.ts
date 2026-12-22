import type { SystemThemeSnapshot } from './system-theme';
import type { Preferences } from './types';

// 沿用已有持久化键，避免偏好上传、缓存和独立快照丢失。
export const JADE_PRESET = 'clear-blue';
export const jadeColors = {
  primary: '#008c7a',
  sidebar: '#102e32',
  base: '#f0f6f5',
};

export function applyJadeLayout(
  snapshot: SystemThemeSnapshot,
  upgrade = false,
) {
  // 升级已有配置时只替换旧预设的默认尺寸。
  for (const section of [snapshot.header, snapshot.tabbar, snapshot.sidebar]) {
    if (!section) continue;
    for (const key of [
      'marginTop',
      'marginLeft',
      'marginBottom',
      'marginRight',
      'radiusTopLeft',
      'radiusTopRight',
      'radiusBottomLeft',
      'radiusBottomRight',
    ] as const) {
      const previous =
        key === 'marginRight' && section === snapshot.sidebar ? 8 : 6;
      if (!upgrade || section[key] === previous) section[key] = 0;
    }
  }
  if (snapshot.sidebar && (!upgrade || snapshot.sidebar.menuItemGap === 8))
    snapshot.sidebar.menuItemGap = 0;
  if (snapshot.header && (!upgrade || snapshot.header.height === 50))
    snapshot.header.height = 64;
  if (snapshot.tabbar && (!upgrade || snapshot.tabbar.height === 40))
    snapshot.tabbar.height = 46;
  if (!upgrade || snapshot.theme.contentBackgroundColor === '#ffffff')
    snapshot.theme.contentBackgroundColorCustom = false;
  if (!upgrade || snapshot.theme.radius === '0.5')
    snapshot.theme.radius = '0.625';
}

// 基础配色和历史快照分别升级，不修改用户已选的其他颜色或布局。
function upgradeJade(snapshot?: SystemThemeSnapshot) {
  const theme = snapshot?.theme;
  if (!snapshot || !theme || theme.jadeVersion === 1) return;
  if (theme.colorPrimary === '#1769e0') theme.colorPrimary = jadeColors.primary;
  if (theme.baseBackgroundColor === '#e8f1fc')
    theme.baseBackgroundColor = jadeColors.base;
  if (theme.sidebarMenuBackgroundColor === '#f2f7ff') {
    theme.sidebarMenuBackgroundColor = jadeColors.sidebar;
    theme.semiDarkSidebar = true;
  }
  applyJadeLayout(snapshot, true);
  theme.jadeVersion = 1;
}

export function upgradeJadePreferences(state: Preferences) {
  if (state.theme.systemPreset === JADE_PRESET) upgradeJade(state);
  else delete state.theme.jadeVersion;
  upgradeJade(state.theme.systemSnapshots?.[JADE_PRESET]);
}
