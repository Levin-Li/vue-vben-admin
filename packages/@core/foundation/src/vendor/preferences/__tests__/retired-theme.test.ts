import { expect, it } from 'vitest';
import { PreferenceManager } from '../preferences';
import { defaultPreferences } from '../config';
import { createSystemThemePreset, isSystemThemePreset } from '../system-theme';

it('废弃主题回到已保存默认快照，保留其他主题、字号和渐变列表', () => {
  const manager = new PreferenceManager();
  const saved = createSystemThemePreset(defaultPreferences, 'default');
  saved.theme.colorPrimary = '#112233';
  const classic = createSystemThemePreset(defaultPreferences, 'classic');
  classic.theme.colorPrimary = '#abcdef';
  manager.updatePreferences({
    theme: {
      systemPreset: 'clear-blue',
      fontSize: 19,
      gradientPresets: [],
      systemSnapshots: { default: saved, classic, 'clear-blue': saved },
    },
  } as never);
  const state = manager.getPreferences();
  expect(state.theme.systemPreset).toBe('default');
  expect(state.theme.colorPrimary).toBe('#112233');
  expect(state.theme.fontSize).toBe(19);
  expect(state.theme.gradientPresets).toEqual([]);
  expect(state.theme.systemSnapshots?.classic?.theme.colorPrimary).toBe(
    '#abcdef',
  );
  expect(Reflect.has(state.theme.systemSnapshots ?? {}, 'clear-blue')).toBe(
    false,
  );
  expect(document.documentElement.hasAttribute('data-jade')).toBe(false);
});

it('废弃主题未保存默认快照时使用正常默认，不再接受旧预设', () => {
  const manager = new PreferenceManager();
  manager.updatePreferences({
    theme: { systemPreset: 'clear-blue', colorPrimary: '#008c7a' },
  } as never);
  expect(manager.getPreferences().theme.systemPreset).toBe('default');
  expect(manager.getPreferences().theme.colorPrimary).toBe(
    createSystemThemePreset(defaultPreferences, 'default').theme.colorPrimary,
  );
  expect(isSystemThemePreset('clear-blue')).toBe(false);
});
