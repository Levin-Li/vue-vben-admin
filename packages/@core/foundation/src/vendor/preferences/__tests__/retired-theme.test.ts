import { expect, it } from 'vitest';
import { PreferenceManager } from '../preferences';
import { defaultPreferences } from '../config';
import { createSystemThemePreset, isSystemThemePreset } from '../system-theme';

it.each(['clear-blue', 'theme-not-in-code', ''])(
  '%s 不存在时回到已保存默认快照，保留有效主题与字号',
  (missing) => {
    const manager = new PreferenceManager();
    const saved = createSystemThemePreset(defaultPreferences, 'default');
    saved.theme.colorPrimary = '#112233';
    const classic = createSystemThemePreset(defaultPreferences, 'classic');
    classic.theme.colorPrimary = '#abcdef';
    manager.updatePreferences({
      theme: {
        systemPreset: missing,
        fontSize: 19,
        gradientPresets: [],
        systemSnapshots: { default: saved, classic, [missing]: saved },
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
    expect(Reflect.has(state.theme.systemSnapshots ?? {}, missing)).toBe(false);
    expect(document.documentElement.hasAttribute('data-jade')).toBe(false);
  },
);

it.each(['clear-blue', 'theme-not-in-code', ''])(
  '%s 未保存默认快照时使用代码默认',
  (missing) => {
    const manager = new PreferenceManager();
    manager.updatePreferences({
      theme: { systemPreset: missing, colorPrimary: '#008c7a' },
    } as never);
    expect(manager.getPreferences().theme.systemPreset).toBe('default');
    expect(manager.getPreferences().theme.colorPrimary).toBe(
      createSystemThemePreset(defaultPreferences, 'default').theme.colorPrimary,
    );
    expect(isSystemThemePreset(missing)).toBe(false);
  },
);
