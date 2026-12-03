import { describe, expect, it } from 'vitest';

import { defaultPreferences } from '../config';
import { migrateSidebarPreferences } from '../migrate-sidebar-preferences';
import { PreferenceManager } from '../preferences';
import {
  buildSidebarStyleUpdate,
  isSidebarStyleCustomized,
} from '../sidebar-display-style';

describe('侧边栏展示样式', () => {
  it('切换菜单样式时保留侧栏布局、颜色和交互', () => {
    const manager = new PreferenceManager();
    manager.updatePreferences({
      navigation: {
        visualStyle: 'floating',
        gradientEnabled: true,
        accordion: false,
      },
      sidebar: {
        marginTop: 3,
        marginLeft: 19,
        radiusTopLeft: 11,
        borderLeftWidth: 2,
        menuItemGap: 9,
        expandOnHover: false,
      },
      theme: { colorPrimary: '#123456' },
    });
    const before = JSON.parse(JSON.stringify(manager.getPreferences().sidebar));
    manager.updatePreferences(
      buildSidebarStyleUpdate(manager.getPreferences(), 'minimal')!,
    );
    expect(manager.getPreferences().sidebar).toEqual(before);
    expect(manager.getPreferences().navigation).toMatchObject({
      visualStyle: 'minimal',
      accordion: false,
      gradientEnabled: true,
    });
    manager.updatePreferences(
      buildSidebarStyleUpdate(manager.getPreferences(), 'floating')!,
    );
    expect(manager.getPreferences().sidebar).toEqual(before);
    expect(manager.getPreferences().theme.colorPrimary).toBe('#123456');
    expect(
      buildSidebarStyleUpdate(manager.getPreferences(), 'floating'),
    ).toBeNull();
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
