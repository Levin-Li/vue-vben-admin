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
  captureSystemTheme,
  createSystemThemePreset,
  migrateThemeLayoutStandard,
} from '../system-theme';

describe('系统主题配置', () => {
  it('渐变按系统主题隔离，恢复默认及载入旧偏好清空当前配置', () => {
    const manager = new PreferenceManager();
    const read = () => manager.getPreferences();
    const gradient = { angle: 45, enabled: true, end: '#123456', start: '#ffffff', transparency: 20 };
    const set = () => manager.updatePreferences({ theme: { surfaceGradients: { tableHover: gradient } } });
    set();
    manager.updatePreferences(buildSystemThemeUpdate(read(), defaultPreferences, 'cloud-blue')!);
    expect(read().theme.surfaceGradients?.tableHover).toBeUndefined();
    manager.updatePreferences(buildSystemThemeUpdate(read(), defaultPreferences, 'default')!);
    expect(read().theme.surfaceGradients?.tableHover).toEqual(gradient);
    manager.updatePreferences(buildSystemThemeResetUpdate(read(), defaultPreferences));
    expect(read().theme.surfaceGradients?.tableHover).toBeUndefined();
    set();
    const legacy = structuredClone(defaultPreferences);
    delete legacy.theme.surfaceGradients;
    manager.updatePreferences(legacy);
    expect(read().theme.surfaceGradients?.tableHover).toBeUndefined();
  });

  it('所有主题切换和恢复默认都保留统一字号，旧快照不能覆盖', () => {
    const manager = new PreferenceManager();
    const read = () => manager.getPreferences();
    const sizes = {
      fontSize: 17, remGrowthPercent: 60, remMaxPx: 24, antBodyMin: 14,
      headingFontSizeScale: 1.3, sidebarMenuFontSizeScale: 1.05,
      headerMenuFontSizeScale: 0.95, tabbarFontSizeScale: 1.1,
      breadcrumbFontSizeScale: 0.9, footerFontSizeScale: 0.8,
    };
    const old = createSystemThemePreset(defaultPreferences, 'classic');
    Object.assign(old.theme, { fontSize: 13, sidebarMenuFontSizeScale: 1.5 });
    manager.updatePreferences({ theme: { ...sizes, systemSnapshots: { classic: old } } });
    for (const target of [
      'classic', 'clear-blue', 'cloud-blue', 'sunny-orange', 'glacier-blue',
      'apricot-orange', 'morning-orange', 'galaxy-glass', 'galaxy-aurora',
      'galaxy-soft', 'default',
    ] as const) {
      manager.updatePreferences(buildSystemThemeUpdate(read(), defaultPreferences, target)!);
      expect(read().theme).toMatchObject(sizes);
      const snapshot = captureSystemTheme(read());
      for (const key of Object.keys(sizes)) expect(snapshot.theme).not.toHaveProperty(key);
      manager.updatePreferences(buildSystemThemeResetUpdate(read(), defaultPreferences));
      expect(read().theme).toMatchObject(sizes);
    }
  });

  it('仅迁移经典主题零间距，保留宽度、自定义间距和后续手动归零', () => {
    const old = structuredClone(defaultPreferences);
    old.theme.layoutStandardVersion = 5;
    old.sidebar.width = 295;
    const classic = createSystemThemePreset(old, 'classic');
    classic.sidebar.marginRight = 0;
    old.theme.systemSnapshots = { classic };
    const migrated = migrateThemeLayoutStandard(old);
    expect(migrated.sidebar).toEqual(old.sidebar);
    expect(migrated.theme.systemSnapshots?.classic?.sidebar.marginRight).toBe(8);
    old.theme.systemPreset = 'classic';
    old.sidebar.marginRight = 7;
    expect(migrateThemeLayoutStandard(old).sidebar.marginRight).toBe(7);
    old.sidebar.marginRight = 0;
    const current = migrateThemeLayoutStandard(old);
    expect(current.sidebar.marginRight).toBe(8);
    current.sidebar.marginRight = 0;
    expect(migrateThemeLayoutStandard(current).sidebar.marginRight).toBe(0);
  });

  it('经典主题当前值和快照只升级旧默认间距', () => {
    const old = structuredClone(defaultPreferences);
    old.theme.layoutStandardVersion = 6;
    old.theme.systemPreset = 'classic';
    old.sidebar.marginRight = 4;
    old.app.contentMarginTop = 0;
    const classic = captureSystemTheme(old);
    old.theme.systemSnapshots = { classic };
    const next = migrateThemeLayoutStandard(old);
    expect(next.sidebar.marginRight).toBe(8);
    expect(next.app.contentMarginTop).toBe(6);
    expect(next.theme.systemSnapshots?.classic?.sidebar.marginRight).toBe(8);
    expect(next.theme.systemSnapshots?.classic?.app.contentMarginTop).toBe(6);
    old.sidebar.marginRight = 0;
    old.app.contentMarginTop = 12;
    const custom = migrateThemeLayoutStandard(old);
    expect(custom.sidebar.marginRight).toBe(0);
    expect(custom.app.contentMarginTop).toBe(12);
  });

  it('仅经典预设使用经典式侧栏，其他主题默认卡片式', () => {
    const initial = structuredClone(defaultPreferences);
    initial.navigation.visualStyle = 'minimal';
    initial.sidebar.width = 197;
    for (const preset of [
      'default',
      'cloud-blue',
      'sunny-orange',
      'glacier-blue',
      'apricot-orange',
      'morning-orange',
    ] as const) {
      const value = createSystemThemePreset(initial, preset);
      expect(value.navigation.visualStyle).toBe('floating');
      expect(value.sidebar).toMatchObject({
        width: 260,
        marginTop: 6,
        marginRight: 8,
        marginBottom: 6,
        marginLeft: 6,
        radiusTopLeft: 6,
      });
      expect(value.theme.contentBackgroundColorCustom).toBe(false);
      expect(value.theme.contentBackgroundColor).toBe('#ffffff');
      expect(value.header).toMatchObject({
        marginTop: 6,
        marginRight: 6,
        marginLeft: 0,
        radiusTopLeft: 6,
        radiusTopRight: 6,
      });
      expect(value.footer).toMatchObject({
        enable: false,
        marginRight: 6,
        marginBottom: 6,
        radiusBottomLeft: 6,
        radiusBottomRight: 6,
      });
      expect(value.tabbar).toMatchObject({
        marginTop: 0,
        marginRight: 6,
        marginLeft: 0,
        radiusTopLeft: 6,
        height: 40,
        borderBottomWidth: 0,
      });
      expect(value.app).toMatchObject({
        contentMarginTop: 6,
        contentMarginRight: 6,
        contentMarginBottom: 6,
        contentMarginLeft: 0,
        contentRadiusTopLeft: 6,
      });
    }
    const classic = createSystemThemePreset(initial, 'classic');
    expect(classic.navigation.visualStyle).toBe('minimal');
    expect(classic.sidebar.radiusTopLeft).toBe(0);
    expect(classic.sidebar.width).toBe(260);
    expect(classic.sidebar.marginRight).toBe(8);
    expect(classic.header).toMatchObject({
      marginTop: 0,
      marginRight: 0,
      radiusTopLeft: 0,
    });
    expect(classic.app).toMatchObject({
      contentMarginTop: 6,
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
  it('旧主题布局只迁移一次并保留经典主题和配色', () => {
    const old = structuredClone(defaultPreferences);
    old.theme.layoutStandardVersion = undefined;
    old.theme.systemPreset = 'apricot-orange';
    old.theme.colorPrimary = '#123456';
    old.theme.systemSnapshots = {
      classic: createSystemThemePreset(old, 'classic'),
      'cloud-blue': createSystemThemePreset(old, 'cloud-blue'),
    };
    const migrated = migrateThemeLayoutStandard(old);
    expect(migrated.sidebar).toMatchObject({ marginTop: 6, radiusTopLeft: 6 });
    expect(migrated.theme.colorPrimary).toBe('#123456');
    expect(migrated.theme.systemSnapshots?.classic?.sidebar.radiusTopLeft).toBe(
      0,
    );
    expect(
      migrated.theme.systemSnapshots?.['cloud-blue']?.sidebar.radiusTopLeft,
    ).toBe(6);
    migrated.sidebar.marginTop = 17;
    expect(migrateThemeLayoutStandard(migrated).sidebar.marginTop).toBe(17);
  });
  it('升级已有布局时统一圆角和间距，主题切换保留迁移版本', () => {
    const old = structuredClone(defaultPreferences);
    old.theme.layoutStandardVersion = 1;
    old.theme.systemPreset = 'cloud-blue';
    old.sidebar.radiusTopLeft = 6;
    old.sidebar.marginLeft = 7;
    old.theme.systemSnapshots = {
      classic: createSystemThemePreset(old, 'classic'),
    };
    const result = migrateThemeLayoutStandard(old);
    expect(result.sidebar).toMatchObject({ radiusTopLeft: 6, marginLeft: 6 });
    expect(result.tabbar).toMatchObject({ height: 40, borderBottomWidth: 0 });
    expect(result.app.contentMarginTop).toBe(6);
    expect(
      buildSystemThemeUpdate(result, defaultPreferences, 'classic')?.theme
        .layoutStandardVersion,
    ).toBe(9);
  });
  it('只更新旧版非经典主题的标签栏上边距', () => {
    const old = structuredClone(defaultPreferences);
    old.theme.layoutStandardVersion = 3;
    old.theme.systemPreset = 'cloud-blue';
    old.tabbar.marginTop = 6;
    old.tabbar.height = 49;
    old.sidebar.marginLeft = 15;
    const classic = createSystemThemePreset(old, 'classic');
    classic.tabbar.marginTop = 3;
    const orange = createSystemThemePreset(old, 'apricot-orange');
    orange.tabbar.marginTop = 6;
    old.theme.systemSnapshots = { classic, 'apricot-orange': orange };
    const result = migrateThemeLayoutStandard(old);
    expect(result.tabbar).toMatchObject({ marginTop: 0, height: 49 });
    expect(result.sidebar.marginLeft).toBe(15);
    expect(result.theme.systemSnapshots?.classic?.tabbar.marginTop).toBe(3);
    expect(
      result.theme.systemSnapshots?.['apricot-orange']?.tabbar.marginTop,
    ).toBe(0);
    result.tabbar.marginTop = 7;
    expect(migrateThemeLayoutStandard(result).tabbar.marginTop).toBe(7);
  });
  it('经典主题当前设置不受标签栏上边距迁移影响', () => {
    const old = structuredClone(defaultPreferences);
    old.theme.layoutStandardVersion = 3;
    old.theme.systemPreset = 'classic';
    old.tabbar.marginTop = 9;
    const result = migrateThemeLayoutStandard(old);
    expect(result.tabbar.marginTop).toBe(9);
    expect(result.theme.systemPreset).toBe('classic');
  });
  it('所有已保存主题一次性设置宽度，保留其他值和后续自定义', () => {
    const old = structuredClone(defaultPreferences);
    old.theme.layoutStandardVersion = 4;
    old.theme.systemPreset = 'classic';
    old.sidebar.width = 301;
    old.sidebar.marginLeft = 13;
    const classic = createSystemThemePreset(old, 'classic');
    classic.sidebar.width = 210;
    classic.sidebar.marginLeft = 4;
    const blue = createSystemThemePreset(old, 'cloud-blue');
    blue.sidebar.width = 180;
    blue.sidebar.marginLeft = 17;
    old.theme.systemSnapshots = { classic, 'cloud-blue': blue };
    const result = migrateThemeLayoutStandard(old);
    expect(result.sidebar).toMatchObject({ width: 260, marginLeft: 13 });
    expect(result.theme.systemSnapshots?.classic?.sidebar).toMatchObject({
      width: 260,
      marginLeft: 4,
    });
    expect(result.theme.systemSnapshots?.['cloud-blue']?.sidebar).toMatchObject(
      { width: 260, marginLeft: 17 },
    );
    result.sidebar.width = 288;
    expect(migrateThemeLayoutStandard(result).sidebar.width).toBe(288);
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

  it('恢复每个主题后当前设置与预设一致，自定义标记应消失', () => {
    for (const preset of ['default', 'classic', 'cloud-blue', 'morning-orange'] as const) {
      const manager = new PreferenceManager();
      manager.updatePreferences({ theme: { systemPreset: preset, colorPrimary: '#123456' }, sidebar: { marginLeft: 31 } });
      manager.updatePreferences(buildSystemThemeResetUpdate(manager.getPreferences(), defaultPreferences));
      const current = captureSystemTheme(manager.getPreferences());
      const expected = createSystemThemePreset(defaultPreferences, preset);
      delete current.sidebar.styleSnapshots;
      delete expected.sidebar.styleSnapshots;
      expect(current).toEqual(expected);
    }
  });

  it('服务端序列化元数据不应让恢复后的主题被误判为自定义', () => {
    const manager = new PreferenceManager();
    manager.updatePreferences({
      theme: { systemPreset: 'morning-orange', colorPrimary: '#123456', '@type': 'java.util.LinkedHashMap' },
      sidebar: { marginLeft: 31, '@type': 'java.util.LinkedHashMap' },
      header: { '@type': 'java.util.LinkedHashMap' },
      footer: { '@type': 'java.util.LinkedHashMap' },
      breadcrumb: { '@type': 'java.util.LinkedHashMap' },
      navigation: { '@type': 'java.util.LinkedHashMap' },
      tabbar: { '@type': 'java.util.LinkedHashMap' },
      transition: { '@type': 'java.util.LinkedHashMap' },
    } as any);
    manager.updatePreferences(buildSystemThemeResetUpdate(manager.getPreferences(), defaultPreferences));
    const current = captureSystemTheme(manager.getPreferences());
    const expected = createSystemThemePreset(defaultPreferences, 'morning-orange');
    delete current.sidebar.styleSnapshots;
    delete expected.sidebar.styleSnapshots;
    expect(current).toEqual(expected);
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

it('所有新预设默认内容透明，不继承自定义底色或内容渐变，也不修改传入快照',()=>{
  const initial=structuredClone(defaultPreferences);
  initial.theme.contentBackgroundColorCustom=true;
  initial.theme.contentBackgroundColor='#123456';
  initial.theme.surfaceGradients={contentBackground:{enabled:true,start:'#111111',end:'#222222',angle:90,transparency:0}};
  for(const name of ['default','classic','cloud-blue','sunny-orange','glacier-blue','apricot-orange','clear-blue','morning-orange','galaxy-glass','galaxy-aurora','galaxy-soft'] as const){
    const result=createSystemThemePreset(initial,name);
    expect(result.theme.contentBackgroundColorCustom,name).toBe(false);
    expect(result.theme.surfaceGradients?.contentBackground?.enabled,name).not.toBe(true);
  }
  expect(initial.theme.contentBackgroundColorCustom).toBe(true);
  expect(initial.theme.surfaceGradients.contentBackground.enabled).toBe(true);
});

it('升级时关闭当前及各主题背景自定义，保留基础颜色、布局及后续主动设置', () => {
  const initial = structuredClone(defaultPreferences);
  initial.theme.layoutStandardVersion = 7;
  initial.theme.systemPreset = 'classic';
  initial.sidebar.marginRight = 0;
  initial.app.contentMarginTop = 0;
  initial.theme.baseBackgroundColor = '#123456';
  initial.theme.baseBackgroundTransparency = 27;
  initial.theme.baseBackgroundColorCustom = true;
  initial.theme.contentBackgroundColorCustom = true;
  initial.theme.surfaceGradients = {
    contentBackground: {
      enabled: true,
      start: '#111111',
      end: '#222222',
      angle: 90,
      transparency: 0,
    },
  };
  initial.theme.systemSnapshots = {};
  const themes = [
    'default',
    'classic',
    'cloud-blue',
    'sunny-orange',
    'glacier-blue',
    'apricot-orange',
    'clear-blue',
    'morning-orange',
    'galaxy-glass',
    'galaxy-aurora',
    'galaxy-soft',
  ] as const;
  for (const name of themes) {
    const snapshot = createSystemThemePreset(initial, name);
    snapshot.theme.baseBackgroundColor = '#345678';
    snapshot.theme.baseBackgroundColorCustom = true;
    snapshot.theme.contentBackgroundColorCustom = true;
    snapshot.theme.surfaceGradients = structuredClone(
      initial.theme.surfaceGradients,
    );
    initial.theme.systemSnapshots[name] = snapshot;
  }
  const migrated = migrateThemeLayoutStandard(initial);
  expect(migrated.theme).toMatchObject({
    layoutStandardVersion: 9,
    baseBackgroundColor: '#123456',
    baseBackgroundTransparency: 27,
    baseBackgroundColorCustom: false,
    contentBackgroundColorCustom: false,
  });
  expect(migrated.app.contentMarginTop).toBe(0);
  expect(migrated.sidebar.marginRight).toBe(0);
  for (const name of themes) {
    expect(migrated.theme.systemSnapshots[name]?.theme).toMatchObject({
      baseBackgroundColor: '#345678',
      baseBackgroundColorCustom: false,
      contentBackgroundColorCustom: false,
    });
    expect(
      migrated.theme.systemSnapshots[name]?.theme.surfaceGradients
        ?.contentBackground?.enabled,
    ).toBe(false);
  }
  expect(initial.theme.baseBackgroundColorCustom).toBe(true);
  migrated.theme.baseBackgroundColorCustom = true;
  expect(
    migrateThemeLayoutStandard(migrated).theme.baseBackgroundColorCustom,
  ).toBe(true);
});
