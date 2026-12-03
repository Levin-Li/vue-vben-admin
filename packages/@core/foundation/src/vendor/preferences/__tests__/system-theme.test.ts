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
  createSystemThemePreset,
} from '../system-theme';

describe('系统主题配置', () => {
  it('仅经典预设使用经典式侧栏，其他主题默认卡片式', () => {
    const initial = structuredClone(defaultPreferences);
    initial.navigation.visualStyle = 'minimal';
    for (const preset of [
      'default',
      'cloud-blue',
      'sunny-orange',
      'glacier-blue',
      'apricot-orange',
      'clear-blue',
      'morning-orange',
    ] as const) {
      const value = createSystemThemePreset(initial, preset);
      expect(value.navigation.visualStyle).toBe('floating');
      expect(value.sidebar.radiusTopLeft).toBe(14);
      expect(value.theme.contentBackgroundColorCustom).toBe(true);
      expect(value.theme.contentBackgroundColor).toBe('#ffffff');
      expect(value.header).toMatchObject({
        marginTop: 8,
        marginRight: 8,
        marginLeft: 0,
        radiusTopLeft: 14,
        radiusTopRight: 14,
      });
      expect(value.footer).toMatchObject({
        enable: false,
        marginRight: 8,
        marginBottom: 8,
        radiusBottomLeft: 14,
        radiusBottomRight: 14,
      });
      expect(value.tabbar).toMatchObject({
        marginTop: 8,
        marginRight: 8,
        marginLeft: 0,
        radiusTopLeft: 14,
      });
      expect(value.app).toMatchObject({
        contentMarginTop: 8,
        contentMarginRight: 8,
        contentMarginBottom: 8,
        contentMarginLeft: 0,
        contentRadiusTopLeft: 14,
      });
    }
    const classic = createSystemThemePreset(initial, 'classic');
    expect(classic.navigation.visualStyle).toBe('minimal');
    expect(classic.sidebar.radiusTopLeft).toBe(0);
    expect(classic.header).toMatchObject({
      marginTop: 0,
      marginRight: 0,
      radiusTopLeft: 0,
    });
    expect(classic.app).toMatchObject({
      contentMarginBottom: 0,
      contentMarginRight: 0,
      contentRadiusTopLeft: 0,
    });
    expect(
      createSystemThemePreset(initial, 'glacier-blue').theme.colorPrimary,
    ).toBe('#2675c8');
    expect(
      createSystemThemePreset(initial, 'apricot-orange').theme.colorPrimary,
    ).toBe('#db772f');
  });
  it('浅蓝和晴空橙分别保存配色，重置不影响其他主题', () => {
    const manager = new PreferenceManager();
    manager.updatePreferences(
      buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        'cloud-blue',
      )!,
    );
    expect(manager.getPreferences().theme).toMatchObject({
      systemPreset: 'cloud-blue',
      colorPrimary: '#4165bf',
      sidebarMenuBackgroundColor: '#e8eff9',
      semiDarkSidebar: false,
    });
    manager.updatePreferences({ theme: { colorPrimary: '#123456' } });
    manager.updatePreferences(
      buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        'sunny-orange',
      )!,
    );
    expect(manager.getPreferences().theme).toMatchObject({
      systemPreset: 'sunny-orange',
      colorPrimary: '#f59a3d',
      sidebarMenuBackgroundColor: '#f5f8fc',
    });
    manager.updatePreferences({ theme: { colorPrimary: '#de7600' } });
    manager.updatePreferences(
      buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        'cloud-blue',
      )!,
    );
    expect(manager.getPreferences().theme.colorPrimary).toBe('#123456');
    manager.updatePreferences(
      buildSystemThemeResetUpdate(manager.getPreferences(), defaultPreferences),
    );
    expect(manager.getPreferences().theme.colorPrimary).toBe('#4165bf');
    manager.updatePreferences(
      buildSystemThemeUpdate(
        manager.getPreferences(),
        defaultPreferences,
        'sunny-orange',
      )!,
    );
    expect(manager.getPreferences().theme.colorPrimary).toBe('#de7600');
  });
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
