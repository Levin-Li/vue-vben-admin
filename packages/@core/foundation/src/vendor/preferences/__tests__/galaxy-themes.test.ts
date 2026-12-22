import { describe, expect, it } from 'vitest';

import { defaultPreferences } from '../config';
import { PreferenceManager } from '../preferences';
import {
  buildSystemThemeResetUpdate,
  buildSystemThemeUpdate,
  captureSystemTheme,
  isSystemThemePreset,
} from '../system-theme';

describe('系统主题隔离 · Galaxy', () => {
  it.each([
    ['galaxy-glass', 'light'],
    ['galaxy-aurora', 'dark'],
    ['galaxy-soft', 'light'],
  ] as const)('%s 独立保留自定义并可恢复', (name, mode) => {
    expect(isSystemThemePreset(name)).toBe(true);
    const manager = new PreferenceManager();
    const root = document.documentElement;
    const current = () => manager.getPreferences();
    const select = (target: 'default' | typeof name) => {
      const update = buildSystemThemeUpdate(
        current(),
        defaultPreferences,
        target,
      );
      if (!update) throw new Error('未切换主题');
      manager.updatePreferences(update);
    };
    manager.updatePreferences({
      theme: { systemPreset: 'default', colorPrimary: '#754223' },
    });
    select(name);
    expect(root.dataset.galaxy).toBe(name);
    expect(current().theme.mode).toBe(mode);
    const original = current().theme.colorPrimary;
    manager.updatePreferences({
      theme: { colorPrimary: '#307777', animationEnabled: false },
    });
    expect(root.classList.contains('interaction-motion-enabled')).toBe(false);
    select('default');
    expect(root.dataset.galaxy).toBeUndefined();
    expect(current().theme.colorPrimary).toBe('#754223');
    select(name);
    expect(current().theme.colorPrimary).toBe('#307777');
    manager.updatePreferences(
      buildSystemThemeResetUpdate(current(), defaultPreferences),
    );
    expect(current().theme.colorPrimary).toBe(original);
    select('default');
    expect(current().theme.colorPrimary).toBe('#754223');
  });

  it('切入与切出后立即重建管理器仍能恢复选择', async () => {
    const options = { namespace: 'galaxy-refresh-test' };
    const manager = new PreferenceManager();
    await manager.initPreferences(options);
    for (const target of [
      'galaxy-glass',
      'galaxy-aurora',
      'classic',
    ] as const) {
      const update = buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        target,
      );
      if (!update) throw new Error('未切换主题');
      manager.updatePreferences(update);
      const refreshed = new PreferenceManager();
      await refreshed.initPreferences(options);
      expect(refreshed.getPreferences().theme.systemPreset).toBe(target);
    }
    manager.clearCache();
  });

  it('保留默认选择，拒绝未知的 Galaxy 标识', () => {
    expect(defaultPreferences.theme.systemPreset).toBe('default');
    expect(isSystemThemePreset('galaxy-unknown')).toBe(false);
  });

  // 逐项修改外观，验证来回切换和只重置一方时不会覆盖另一方的独立快照。
  for (const original of [
    'default',
    'classic',
    'cloud-blue',
    'sunny-orange',
    'glacier-blue',
    'apricot-orange',
    'clear-blue',
    'morning-orange',
  ] as const) {
    it.each(['galaxy-glass', 'galaxy-aurora', 'galaxy-soft'] as const)(
      `${original} 与 %s 反复切换后完整恢复`,
      (galaxy) => {
        const manager = new PreferenceManager();
        const current = () => manager.getPreferences();
        const select = (target: typeof galaxy | typeof original) => {
          const update = buildSystemThemeUpdate(
            current(),
            defaultPreferences,
            target,
          );
          if (update) manager.updatePreferences(update);
          expect(current().theme.systemPreset).toBe(target);
        };
        select(original);
        manager.updatePreferences({
          theme: {
            colorPrimary: '#cd4531',
            radius: '0.75',
            fontSize: 18,
            animationEnabled: false,
          },
          sidebar: { width: 307, animationDuration: 820 },
          navigation: { gradientEnabled: true },
        });
        const before = captureSystemTheme(current());
        select(galaxy);
        manager.updatePreferences({
          theme: {
            colorPrimary: '#198567',
            fontSize: 15,
            animationEnabled: true,
          },
          sidebar: { width: 203 },
        });
        const after = captureSystemTheme(current());
        for (let round = 0; round < 3; round++) {
          select(original);
          expect(document.documentElement.dataset.galaxy).toBeUndefined();
          expect(captureSystemTheme(current())).toEqual(before);
          select(galaxy);
          expect(document.documentElement.dataset.galaxy).toBe(galaxy);
          expect(captureSystemTheme(current())).toEqual(after);
        }
        manager.updatePreferences(
          buildSystemThemeResetUpdate(current(), defaultPreferences),
        );
        select(original);
        expect(captureSystemTheme(current())).toEqual(before);
      },
    );
  }
});
