import type { Preferences } from './types';

import { preferencesManager } from './preferences';

export const {
  getPreferences,
  updatePreferences,
  resetPreferences,
  clearCache,
  initPreferences,
} = preferencesManager;

// 管理器运行时保持只读；公开结构沿用 Preferences，更新仍经由管理器执行。
export const preferences: Preferences = getPreferences() as Preferences;

export { preferencesManager };

export * from './background-color';
export * from './surface-gradients';
export * from './constants';
export * from './sidebar-display-style';
export * from './system-theme';
export * from './legacy-theme-helpers';
export type * from './types';
export * from './use-preferences';
