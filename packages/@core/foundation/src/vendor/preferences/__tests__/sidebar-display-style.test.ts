import { describe, expect, it } from 'vitest';

import { defaultPreferences } from '../config';
import { migrateSidebarPreferences } from '../migrate-sidebar-preferences';
import { PreferenceManager } from '../preferences';
import {
  buildSidebarStyleUpdate,
  isSidebarStyleCustomized,
} from '../sidebar-display-style';

describe('侧边栏展示样式', () => {
  it('来回切换时恢复各自配置，颜色和渐变不变', () => {
    const manager = new PreferenceManager();
    manager.updatePreferences({
      navigation: {
        visualStyle: 'floating',
        gradientEnabled: true,
        accordion: false,
      },
      sidebar: { marginLeft: 19, expandOnHover: false },
      theme: { colorPrimary: '#123456' },
    });
    manager.updatePreferences(
      buildSidebarStyleUpdate(manager.getPreferences(), 'minimal')!,
    );
    expect(manager.getPreferences().sidebar.marginLeft).toBe(0);
    manager.updatePreferences({ sidebar: { marginLeft: 7 } });
    expect(isSidebarStyleCustomized(manager.getPreferences())).toBe(true);
    manager.updatePreferences(
      buildSidebarStyleUpdate(manager.getPreferences(), 'floating')!,
    );
    expect(manager.getPreferences().sidebar.marginLeft).toBe(19);
    expect(manager.getPreferences().sidebar.expandOnHover).toBe(false);
    expect(manager.getPreferences().navigation.accordion).toBe(false);
    expect(manager.getPreferences().theme.colorPrimary).toBe('#123456');
    expect(manager.getPreferences().navigation.gradientEnabled).toBe(true);
    manager.updatePreferences(
      buildSidebarStyleUpdate(manager.getPreferences(), 'minimal')!,
    );
    expect(manager.getPreferences().sidebar.marginLeft).toBe(7);
  });

  it('迁移旧渐变主题并保留区域开关', () => {
    const result = migrateSidebarPreferences({
      navigation: {
        visualStyle: 'brand-gradient',
        gradientHeaderEnabled: false,
      },
      sidebar: {},
      theme: {},
    });
    expect(result.navigation).toMatchObject({
      visualStyle: 'minimal',
      gradientEnabled: true,
      gradientHeaderEnabled: false,
    });
  });

  it('将旧浮动覆盖物化成可编辑设置并保留自定义几何', () => {
    const legacy = {
      navigation: { visualStyle: 'floating' as const },
      sidebar: { marginTop: 0, marginLeft: 0 },
      theme: {
        semiDarkSidebar: false,
        semiDarkSidebarColor: 'hsl(222 10% 12%)',
      },
    };
    expect(migrateSidebarPreferences(legacy)).toMatchObject({
      sidebar: { marginTop: 12, marginLeft: 12 },
      theme: {
        semiDarkSidebar: true,
        semiDarkSidebarColor: 'hsl(222 39% 18%)',
      },
    });
    expect(
      migrateSidebarPreferences({ ...legacy, sidebar: { marginLeft: 23 } })
        .sidebar?.marginLeft,
    ).toBe(23);
  });

  it('新配置的默认几何与展示样式一致', () => {
    expect(isSidebarStyleCustomized(defaultPreferences)).toBe(false);
  });
});
