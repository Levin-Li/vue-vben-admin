import { describe, expect, it } from 'vitest';

import {
  getNavigationVisualThemeClass,
  getNavigationGradientClasses,
  resolveNavigationVisualStyle,
} from '../navigation-visual-theme';

describe('导航视觉主题', () => {
  it('渐变独立于侧栏样式且关闭时不输出区域类', async () => {
    const { preferencesManager } =
      await import('@vben-core/foundation/preferences');
    const nav = structuredClone(
      preferencesManager.getInitialPreferences().navigation,
    );
    nav.visualStyle = 'floating';
    nav.gradientEnabled = true;
    expect(getNavigationGradientClasses(nav)).toContain(
      'admin-navigation-theme-gradient-crud-header',
    );
    nav.visualStyle = 'minimal';
    expect(getNavigationGradientClasses(nav)).toContain(
      'admin-navigation-theme-gradient-crud-header',
    );
    nav.gradientEnabled = false;
    expect(getNavigationGradientClasses(nav)).toEqual([]);
    expect(nav.gradientSidebarEnabled).toBe(true);
  });

  it('保留受支持的主题值', () => {
    expect(resolveNavigationVisualStyle('brand-gradient')).toBe(
      'brand-gradient',
    );
    expect(resolveNavigationVisualStyle('minimal')).toBe('minimal');
    expect(resolveNavigationVisualStyle('floating')).toBe('floating');
    expect(resolveNavigationVisualStyle('unsupported')).toBe('minimal');
  });

  it('将未知主题安全回退到默认主题', () => {
    expect(resolveNavigationVisualStyle('legacy-theme')).toBe('minimal');
    expect(getNavigationVisualThemeClass(undefined)).toBe(
      'admin-navigation-theme-minimal',
    );
  });
});
