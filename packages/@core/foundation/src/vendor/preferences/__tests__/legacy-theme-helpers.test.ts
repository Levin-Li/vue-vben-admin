import { expect, it } from 'vitest';
import { applyJadeLayout, jadeColors, JADE_PRESET, upgradeJadePreferences } from '../../../preferences';
import { PreferenceManager } from '../preferences';
import { defaultPreferences } from '../config';
import { createSystemThemePreset, isSystemThemePreset } from '../system-theme';

it('旧公开符号仍可导入，兼容函数不改写布局或恢复旧主题', () => {
  expect(JADE_PRESET).toBe('clear-blue');
  expect(jadeColors.primary).toBe('#008c7a');
  const snapshot = createSystemThemePreset(defaultPreferences, 'default');
  const before = JSON.stringify(snapshot);
  applyJadeLayout(snapshot);
  applyJadeLayout(snapshot, true);
  expect(JSON.stringify(snapshot)).toBe(before);
  const manager = new PreferenceManager();
  const state = manager.getPreferences();
  const previous = JSON.stringify(state);
  upgradeJadePreferences(state);
  expect(JSON.stringify(state)).toBe(previous);
  expect(isSystemThemePreset(JADE_PRESET)).toBe(false);
  expect(document.documentElement.hasAttribute('data-jade')).toBe(false);
});

it('保留的历史类型字段仍被统一迁移清理', () => {
  const manager = new PreferenceManager();
  manager.updatePreferences({ theme: { jadeVersion: 1 } });
  expect(Reflect.has(manager.getPreferences().theme, 'jadeVersion')).toBe(false);
});
