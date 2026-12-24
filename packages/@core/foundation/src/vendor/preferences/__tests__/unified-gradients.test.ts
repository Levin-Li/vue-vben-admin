import { expect, it } from 'vitest';
import { defaultPreferences } from '../config';
import { PreferenceManager } from '../preferences';
import {
  activeSurfaceGradients,
  gradientImage,
  surfaceGradientValue,
} from '../surface-gradients';
import {
  createSystemThemePreset,
  migrateThemeLayoutStandard,
} from '../system-theme';

it('上下入口与旧兼容入口共享区域配置，总开关暂停后不丢配色', () => {
  const manager = new PreferenceManager();
  manager.updatePreferences({
    navigation: { gradientEnabled: true, gradientSidebarEnabled: false },
  });
  const state = manager.getPreferences();
  expect(surfaceGradientValue(state, 'sidebar').enabled).toBe(false);
  manager.updatePreferences({
    theme: {
      surfaceGradients: {
        sidebar: {
          enabled: true,
          palette: 'custom',
          start: '#123456',
          end: '#ffffff',
          angle: 75,
          transparency: 25,
        },
      },
    },
  });
  expect(surfaceGradientValue(manager.getPreferences(), 'sidebar').start).toBe(
    '#123456',
  );
  manager.updatePreferences({ navigation: { gradientEnabled: false } });
  expect(activeSurfaceGradients(manager.getPreferences())).toBeUndefined();
  manager.updatePreferences({ navigation: { gradientEnabled: true } });
  expect(activeSurfaceGradients(manager.getPreferences())?.sidebar?.start).toBe(
    '#123456',
  );
  manager.updatePreferences({ navigation: { gradientEndColor: '#abcdef' } });
  expect(
    surfaceGradientValue(manager.getPreferences(), 'sidebar').palette,
  ).toBe('navigation');
});

it('旧配置优先保留显式关闭与独立颜色，覆盖当前及全部主题快照', () => {
  const old = structuredClone(defaultPreferences);
  old.theme.layoutStandardVersion = 8;
  old.theme.baseBackgroundColorCustom = true;
  old.navigation.gradientEnabled = true;
  old.theme.surfaceGradients = {
    sidebar: {
      enabled: false,
      start: '#123456',
      end: '#ffffff',
      angle: 70,
      transparency: 30,
    },
  };
  old.theme.systemSnapshots = {};
  const presets = [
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
  for (const name of presets) {
    const snapshot = createSystemThemePreset(old, name);
    snapshot.navigation.gradientEnabled = true;
    snapshot.theme.surfaceGradients = structuredClone(
      old.theme.surfaceGradients,
    );
    old.theme.systemSnapshots[name] = snapshot;
  }
  const result = migrateThemeLayoutStandard(old);
  expect(result.theme.layoutStandardVersion).toBe(9);
  expect(result.theme.baseBackgroundColorCustom).toBe(true);
  for (const value of [
    result,
    ...Object.values(result.theme.systemSnapshots ?? {}),
  ]) {
    expect(value?.theme.surfaceGradients?.sidebar).toEqual(
      old.theme.surfaceGradients.sidebar,
    );
    expect(value?.theme.surfaceGradients?.header?.palette).toBe('navigation');
  }
  expect(migrateThemeLayoutStandard(result)).toBe(result);
});

it('总开关关闭但旧独立渐变开启时保留其效果，不顺带启用其它区域', () => {
  const old = structuredClone(defaultPreferences);
  old.theme.layoutStandardVersion = 8;
  old.navigation.gradientEnabled = false;
  old.theme.surfaceGradients = {
    tableHover: {
      enabled: true,
      start: '#123456',
      end: '#ffffff',
      angle: 90,
      transparency: 0,
    },
  };
  const result = migrateThemeLayoutStandard(old);
  expect(result.navigation.gradientEnabled).toBe(true);
  expect(result.navigation.gradientCrudHeaderEnabled).toBe(false);
  expect(result.theme.surfaceGradients?.sidebar?.enabled).toBe(false);
  expect(gradientImage(activeSurfaceGradients(result)?.tableHover)).toContain(
    '90deg',
  );
});
