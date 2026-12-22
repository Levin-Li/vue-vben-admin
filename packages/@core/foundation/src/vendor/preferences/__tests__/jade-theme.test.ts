import { describe, expect, it } from 'vitest';

import { defaultPreferences } from '../config';
import { PreferenceManager } from '../preferences';
import {
  buildSystemThemeUpdate,
  createSystemThemePreset,
} from '../system-theme';

describe('墨韵青主题', () => {
  it('沿用旧键并独立应用墨青侧栏', () => {
    const manager = new PreferenceManager();
    const select = (target: 'clear-blue' | 'default' | 'galaxy-glass') => {
      const update = buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        target,
      );
      if (update) manager.updatePreferences(update);
    };
    select('clear-blue');
    const pref = manager.getPreferences();
    expect(pref.theme.colorPrimary).toBe('#008c7a');
    expect(pref.sidebar.marginLeft).toBe(0);
    expect(document.documentElement.dataset.jade).toBe('');
    manager.updatePreferences({ theme: { colorPrimary: '#295711' } });
    select('galaxy-glass');
    expect(document.documentElement.dataset.jade).toBeUndefined();
    select('clear-blue');
    expect(manager.getPreferences().theme.colorPrimary).toBe('#295711');
    select('default');
    expect(document.documentElement.dataset.jade).toBeUndefined();
  });
  it('只迁移旧预设默认值，保留个性化色值和宽度', () => {
    const manager = new PreferenceManager();
    const prev = createSystemThemePreset(defaultPreferences, 'cloud-blue');
    Object.assign(prev.theme, {
      colorPrimary: '#1769e0',
      baseBackgroundColor: '#e8f1fc',
      sidebarMenuBackgroundColor: '#f2f7ff',
    });
    prev.sidebar.width = 310;
    manager.updatePreferences({
      ...prev,
      theme: {
        ...prev.theme,
        systemPreset: 'clear-blue',
        systemSnapshots: {
          'clear-blue': {
            ...prev,
            theme: { ...prev.theme, colorPrimary: '#123456' },
          },
        },
      },
    });
    const { theme, sidebar } = manager.getPreferences();
    expect(theme.colorPrimary).toBe('#008c7a');
    expect(theme.sidebarMenuBackgroundColor).toBe('#102e32');
    expect(sidebar.width).toBe(310);
    expect(theme.systemSnapshots?.['clear-blue']?.theme.colorPrimary).toBe(
      '#123456',
    );
    expect(
      theme.systemSnapshots?.['clear-blue']?.theme.baseBackgroundColor,
    ).toBe('#f0f6f5');
  });
});
