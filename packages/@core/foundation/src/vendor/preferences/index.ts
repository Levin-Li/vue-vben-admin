import type { Preferences } from './types';

import { preferencesManager } from './preferences';

export const {
  getPreferences,
  updatePreferences,
  resetPreferences,
  clearCache,
  initPreferences,
} = preferencesManager;

export const preferences: Preferences = getPreferences();

export { preferencesManager };

export * from './background-color';
export * from './surface-gradients';
export * from './constants';
export * from './sidebar-display-style';
export * from './system-theme';
export type * from './types';
export * from './use-preferences';
