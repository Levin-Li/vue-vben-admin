import { surfaceGradientValue } from '@vben-core/foundation/preferences';
import type {
  Preferences,
  GradientTarget,
  NavigationPreferences,
} from '@vben-core/foundation/preferences';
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
  state?: Preferences,
): string[] {
  // 独立背景不再受旧全局开关门控，单色和渐变共用区域类。
  if (state) {
    const regions: [GradientTarget, string][] = [
      ['crudHeader', 'crud-header'],
      ['crudToolbar', 'crud-toolbar'],
      ['crudRows', 'crud-rows'],
      ['crudQuery', 'crud-query'],
      ['crudCreateForm', 'crud-create-form'],
      ['crudEditForm', 'crud-edit-form'],
      ['crudDetailForm', 'crud-detail-form'],
    ];
    return regions
      .filter(([target]) => {
        const value = surfaceGradientValue(state, target);
        return value.enabled || value.solidEnabled;
      })
      .map(([, name]) => `admin-navigation-theme-gradient-${name}`);
  }
  if (!navigation.gradientEnabled) return [];
  const mappings: Array<[boolean, string]> = [
    [navigation.gradientCrudHeaderEnabled !== false, 'crud-header'],
    [!!navigation.gradientCrudToolbarEnabled, 'crud-toolbar'],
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
