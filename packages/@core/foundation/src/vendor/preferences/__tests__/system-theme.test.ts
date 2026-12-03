import { describe, expect, it } from 'vitest';
import { defaultPreferences } from '../config';
import {
  migrateSidebarPreferences,
  migrateSystemThemePreferences,
} from '../migrate-sidebar-preferences';
import { PreferenceManager } from '../preferences';
import {
  buildSystemThemeResetUpdate,
  buildSystemThemeUpdate,
} from '../system-theme';

describe('系统主题配置', () => {
  it('在默认和经典主题之间保存并恢复完整的外观布局交互', () => {
    const manager = new PreferenceManager();
    manager.updatePreferences({
      app: { locale: 'en-US', contentMarginLeft: 17 },
      theme: {
        systemPreset: 'default',
        colorPrimary: '#aa1122',
        animationEnabled: false,
      },
      sidebar: {
        marginLeft: 23,
        styleSnapshots: { floating: { marginLeft: 18 } },
      },
      navigation: {
        visualStyle: 'floating',
        accordion: false,
        gradientEnabled: true,
      },
    });
    manager.updatePreferences(
      buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        'classic',
      )!,
    );
    expect(manager.getPreferences().theme.colorPrimary).toBe(
      'hsl(212 100% 45%)',
    );
    expect(manager.getPreferences().sidebar.marginLeft).toBe(0);
    expect(manager.getPreferences().sidebar.styleSnapshots).toEqual({});
    expect(manager.getPreferences().navigation.gradientEnabled).toBe(false);
    expect(manager.getPreferences().app.locale).toBe('en-US');
    manager.updatePreferences({
      theme: { colorPrimary: '#009966', animationEnabled: true },
      sidebar: { marginLeft: 7 },
      navigation: { gradientEnabled: false, accordion: true },
    });
    manager.updatePreferences(
      buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        'default',
      )!,
    );
    expect(manager.getPreferences().theme).toMatchObject({
      colorPrimary: '#aa1122',
      animationEnabled: false,
    });
    expect(manager.getPreferences().sidebar.marginLeft).toBe(23);
    expect(
      manager.getPreferences().sidebar.styleSnapshots?.floating?.marginLeft,
    ).toBe(18);
    expect(manager.getPreferences().navigation).toMatchObject({
      gradientEnabled: true,
      accordion: false,
    });
    expect(manager.getPreferences().app.contentMarginLeft).toBe(17);
    manager.updatePreferences(
      buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        'classic',
      )!,
    );
    expect(manager.getPreferences().theme).toMatchObject({
      colorPrimary: '#009966',
      animationEnabled: true,
    });
    expect(manager.getPreferences().sidebar.marginLeft).toBe(7);
    expect(manager.getPreferences().app.locale).toBe('en-US');
  });

  it('清空当前主题自定义，不影响另一主题和非主题配置', () => {
    const manager = new PreferenceManager();
    manager.updatePreferences({
      app: { locale: 'en-US' },
      theme: { systemPreset: 'default', colorPrimary: '#ee0000' },
      sidebar: { marginLeft: 25 },
    });
    manager.updatePreferences(
      buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        'classic',
      )!,
    );
    manager.updatePreferences({
      theme: { colorPrimary: '#00aa00' },
      sidebar: { marginLeft: 7 },
    });
    manager.updatePreferences(
      buildSystemThemeResetUpdate(manager.getPreferences(), defaultPreferences),
    );
    expect(manager.getPreferences().theme).toMatchObject({
      systemPreset: 'classic',
      colorPrimary: 'hsl(212 100% 45%)',
    });
    expect(manager.getPreferences().sidebar.marginLeft).toBe(0);
    expect(manager.getPreferences().app.locale).toBe('en-US');
    manager.updatePreferences(
      buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        'default',
      )!,
    );
    expect(manager.getPreferences().theme.colorPrimary).toBe('#ee0000');
    expect(manager.getPreferences().sidebar.marginLeft).toBe(25);
  });

  it('旧偏好按既有导航风格归属系统主题，数值不丢失', () => {
    const legacy = {
      navigation: {
        visualStyle: 'brand-gradient' as const,
        gradientHeaderEnabled: false,
      },
      sidebar: { marginLeft: 5 },
      theme: { colorPrimary: '#123456' },
    };
    const migrated = migrateSystemThemePreferences(
      migrateSidebarPreferences(legacy),
    );
    expect(migrated.theme).toMatchObject({
      systemPreset: 'classic',
      colorPrimary: '#123456',
    });
    expect(migrated.navigation).toMatchObject({
      visualStyle: 'minimal',
      gradientEnabled: true,
      gradientHeaderEnabled: false,
    });
    expect(migrated.sidebar?.marginLeft).toBe(5);
  });
});
