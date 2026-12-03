import type { NavigationPreferences } from '@vben-core/foundation/preferences';
import type { NavigationVisualStyleType } from '@vben/runtime/types';

const NAVIGATION_VISUAL_STYLES = new Set<NavigationVisualStyleType>([
  'brand-gradient',
  'floating',
  'minimal',
]);

export function resolveNavigationVisualStyle(
  value: unknown,
): NavigationVisualStyleType {
  // 服务端或历史本地缓存可能包含未知值，统一回退不带额外装饰的默认主题。
  return NAVIGATION_VISUAL_STYLES.has(value as NavigationVisualStyleType)
    ? (value as NavigationVisualStyleType)
    : 'minimal';
}

export function getNavigationVisualThemeClass(value: unknown) {
  return `admin-navigation-theme-${resolveNavigationVisualStyle(value)}`;
}

// 渐变开关独立于展示样式，关闭时保留所有区域的偏好值。
export function getNavigationGradientClasses(
  navigation: NavigationPreferences,
): string[] {
  if (!navigation.gradientEnabled) return [];
  const mappings: Array<[boolean, string]> = [
    [navigation.gradientSidebarEnabled !== false, 'sidebar'],
    [navigation.gradientHeaderEnabled !== false, 'header'],
    [!!navigation.gradientTabbarEnabled, 'tabbar'],
    [navigation.gradientCrudHeaderEnabled !== false, 'crud-header'],
    [!!navigation.gradientCrudToolbarEnabled, 'crud-toolbar'],
    [!!navigation.gradientCrudTableEnabled, 'crud-table'],
    [!!navigation.gradientCrudRowsEnabled, 'crud-rows'],
    [!!navigation.gradientCrudQueryEnabled, 'crud-query'],
    [!!navigation.gradientCrudCreateFormEnabled, 'crud-create-form'],
    [!!navigation.gradientCrudEditFormEnabled, 'crud-edit-form'],
    [!!navigation.gradientCrudDetailFormEnabled, 'crud-detail-form'],
  ];
  return mappings
    .filter(([enabled]) => enabled)
    .map(([, name]) => `admin-navigation-theme-gradient-${name}`);
}
