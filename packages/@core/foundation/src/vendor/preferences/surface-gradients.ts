import type { GradientColor } from '@vben-core/foundation/shared/color-gradient';
import { colorGradientImage } from '@vben-core/foundation/shared/color-gradient';
export * from '@vben-core/foundation/shared/color-gradient';
import type { DeepPartial } from '@vben-core/foundation/typings';
import type { NavigationPreferences, Preferences } from './types';
import { TinyColor } from '@vben-core/foundation/shared/color';

const targets = [
  'baseBackground',
  'contentBackground',
  'tabbarBackground',
  'sidebar',
  'menuHover',
  'tableHover',
  'menuBackground',
  'header',
  'headerMenuTheme',
  'headerMenuBackground',
  'footerBackground',
  'crudToolbar',
  'crudHeader',
  'crudTable',
  'crudRows',
  'crudQuery',
  'crudCreateForm',
  'crudEditForm',
  'crudDetailForm',
] as const;

export type GradientTarget = (typeof targets)[number];
export interface SurfaceGradient {
  mode?: 'theme' | 'solid' | 'gradient';
  colors?: GradientColor[];
  solidColor?: string;
  solidTransparency?: number;
  solidEnabled?: boolean;

  palette?: 'custom' | 'navigation';
  middle?: string;
  angle: number;
  enabled: boolean;
  end: string;
  start: string;
  transparency: number;
}
export type SurfaceGradients = Partial<Record<GradientTarget, SurfaceGradient>>;

export function gradientImage(
  value?: Partial<SurfaceGradient>,
  target?: GradientTarget,
) {
  if (value?.enabled !== true) return '';
  // 多色配置由公共算法处理，不拼接用户提供的任意样式。
  if (value.colors)
    return colorGradientImage({
      colors: value.colors,
      angle: value.angle ?? 90,
      transparency: value.transparency ?? 0,
    });
  if (value.palette === 'navigation') {
    const base =
      target === 'sidebar'
        ? 'hsl(var(--sidebar))'
        : target === 'header'
          ? 'hsl(var(--header))'
          : target === 'tabbarBackground'
            ? 'var(--navigation-gradient-tabbar-base, hsl(var(--background)))'
            : 'var(--navigation-gradient-content-base, hsl(var(--background)))';
    return (
      'linear-gradient(165deg, var(--navigation-gradient-start-color, ' +
      base +
      ') 0%, var(--navigation-gradient-transition-color) var(--navigation-gradient-transition-position), var(--navigation-gradient-end-color) 100%)'
    );
  }
  const { start, end, angle, transparency } = value;
  const valid = (color: unknown): color is string =>
    typeof color === 'string' && /^#[\da-f]{6}$/i.test(color);
  if (!valid(start) || !valid(end)) return '';
  const degrees = Number.isFinite(angle)
    ? Math.min(360, Math.max(0, angle!))
    : 90;
  const alpha = Number.isFinite(transparency)
    ? 1 - Math.min(100, Math.max(0, transparency!)) / 100
    : 1;
  const stop = (color: string) =>
    new TinyColor(color).setAlpha(alpha).toRgbString();
  return `linear-gradient(${degrees}deg, ${stop(start)}, ${valid(value.middle) ? stop(value.middle) + ', ' : ''}${stop(end)})`;
}

export function applySurfaceGradients(
  root: HTMLElement,
  values?: SurfaceGradients,
) {
  const active = [];
  for (const key of targets) {
    const image = surfaceBackgroundImage(values?.[key], key);
    const property = `--surface-${key}`;
    if (image) {
      active.push(key);
      root.style.setProperty(property, image);
    } else {
      root.style.removeProperty(property);
    }
  }
  const solids = targets.filter(
    (key) => values?.[key]?.mode === 'solid' && !values?.[key]?.enabled,
  );
  if (solids.length) root.dataset.surfaceSolids = solids.join(' ');
  else delete root.dataset.surfaceSolids;
  if (active.length) root.dataset.surfaceGradients = active.join(' ');
  else delete root.dataset.surfaceGradients;
}

export const layoutGradientFields = {
  sidebar: 'gradientSidebarEnabled',
  header: 'gradientHeaderEnabled',
  tabbarBackground: 'gradientTabbarEnabled',
  crudToolbar: 'gradientCrudToolbarEnabled',
  crudHeader: 'gradientCrudHeaderEnabled',
  crudTable: 'gradientCrudTableEnabled',
  crudRows: 'gradientCrudRowsEnabled',
  crudQuery: 'gradientCrudQueryEnabled',
  crudCreateForm: 'gradientCrudCreateFormEnabled',
  crudEditForm: 'gradientCrudEditFormEnabled',
  crudDetailForm: 'gradientCrudDetailFormEnabled',
} as const;
type GradientState = {
  navigation: NavigationPreferences;
  theme: { surfaceGradients?: SurfaceGradients };
};
export function surfaceGradientValue(
  state: GradientState,
  target: GradientTarget,
): SurfaceGradient {
  const saved = state.theme.surfaceGradients?.[target];
  if (saved) return saved;
  return {
    enabled:
      state.navigation.gradientEnabled &&
      (target === 'sidebar'
        ? state.navigation.gradientSidebarEnabled !== false
        : target === 'header'
          ? state.navigation.gradientHeaderEnabled !== false
          : target === 'crudHeader'
            ? state.navigation.gradientCrudHeaderEnabled !== false
            : Object.hasOwn(layoutGradientFields, target) &&
              state.navigation[
                layoutGradientFields[
                  target as keyof typeof layoutGradientFields
                ]
              ] === true),
    palette: Object.hasOwn(layoutGradientFields, target)
      ? 'navigation'
      : 'custom',
    start: '#ffffff',
    end: '#fff4f5',
    angle: 165,
    transparency: 0,
  };
}
export function activeSurfaceGradients(state: GradientState) {
  const values = { ...state.theme.surfaceGradients };
  for (const target of Object.keys(layoutGradientFields) as Array<
    keyof typeof layoutGradientFields
  >) {
    values[target] = surfaceGradientValue(state, target);
  }
  return values;
}
// 旧布尔开关仅迁移一次，区域显式配置（包括关闭）优先。
export function migrateSurfaceGradients(state: GradientState) {
  const values = { ...state.theme.surfaceGradients };
  const enabled = state.navigation.gradientEnabled;
  const standalone = Object.values(values).some((v) => v?.enabled);
  for (const [target, field] of Object.entries(layoutGradientFields).filter(
    ([target]) => ['sidebar', 'header', 'tabbarBackground'].includes(target),
  ) as Array<
    [keyof typeof layoutGradientFields, keyof typeof state.navigation]
  >) {
    if (values[target]) continue;
    const legacy =
      field === 'gradientTabbarEnabled'
        ? !!state.navigation[field]
        : state.navigation[field] !== false;
    if (enabled || standalone || legacy !== (target !== 'tabbarBackground')) {
      values[target] = {
        ...surfaceGradientValue(state, target),
        enabled: standalone && !enabled ? false : legacy,
      };
    }
  }
  if (standalone && !enabled) {
    for (const field of [
      'gradientCrudHeaderEnabled',
      'gradientCrudToolbarEnabled',
      'gradientCrudTableEnabled',
      'gradientCrudRowsEnabled',
      'gradientCrudQueryEnabled',
      'gradientCrudCreateFormEnabled',
      'gradientCrudEditFormEnabled',
      'gradientCrudDetailFormEnabled',
    ] as const) {
      state.navigation[field] = false;
    }
    state.navigation.gradientEnabled = true;
  }
  state.theme.surfaceGradients = values;
}
export function synchronizeSurfaceGradients(
  state: Preferences,
  updates: DeepPartial<Preferences>,
) {
  const values = { ...state.theme.surfaceGradients };
  const nav = updates.navigation;
  for (const [target, field] of Object.entries(layoutGradientFields) as Array<
    [keyof typeof layoutGradientFields, keyof NavigationPreferences]
  >) {
    if (nav && Object.hasOwn(nav, field)) {
      values[target] = {
        ...surfaceGradientValue(state, target),
        enabled: nav[field] === true,
      };
    }
  }
  if (
    nav &&
    [
      'gradientStartColor',
      'gradientStartColorEnabled',
      'gradientTransitionColor',
      'gradientTransitionColorEnabled',
      'gradientEndColor',
    ].some((k) => Object.hasOwn(nav, k))
  ) {
    for (const target of Object.keys(layoutGradientFields) as Array<
      keyof typeof layoutGradientFields
    >) {
      const value = values[target] ?? surfaceGradientValue(state, target);
      if (value.enabled) values[target] = { ...value, palette: 'navigation' };
    }
  }
  state.theme.surfaceGradients = values;
}

// 单色与渐变共用区域绘制变量，关闭渐变后不会残留旧图像。
export function surfaceBackgroundImage(
  value?: Partial<SurfaceGradient>,
  target?: GradientTarget,
): string {
  if (value?.enabled) return gradientImage(value, target);
  if (value?.solidEnabled && /^#[\da-f]{6}$/i.test(value.solidColor ?? '')) {
    const color = new TinyColor(value.solidColor!)
      .setAlpha(
        1 - Math.min(100, Math.max(0, value.solidTransparency ?? 0)) / 100,
      )
      .toRgbString();
    return `linear-gradient(${color}, ${color})`;
  }
  return '';
}
