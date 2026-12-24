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
] as const;

export type GradientTarget = (typeof targets)[number];
export interface SurfaceGradient {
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
  if (value.palette === 'navigation') {
    const base =
      target === 'sidebar'
        ? 'hsl(var(--sidebar))'
        : target === 'header'
          ? 'hsl(var(--header))'
          : 'var(--navigation-gradient-tabbar-base, hsl(var(--background)))';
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
    const image = gradientImage(values?.[key], key);
    const property = `--surface-${key}`;
    if (image) {
      active.push(key);
      root.style.setProperty(property, image);
    } else {
      root.style.removeProperty(property);
    }
  }
  if (active.length) root.dataset.surfaceGradients = active.join(' ');
  else delete root.dataset.surfaceGradients;
}

export const layoutGradientFields = {
  sidebar: 'gradientSidebarEnabled',
  header: 'gradientHeaderEnabled',
  tabbarBackground: 'gradientTabbarEnabled',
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
    enabled: target === 'sidebar' || target === 'header',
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
  if (!state.navigation.gradientEnabled) return undefined;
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
  for (const [target, field] of Object.entries(layoutGradientFields) as Array<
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
  updates: {
    navigation?: Partial<NavigationPreferences>;
    theme?: {
      surfaceGradients?: Partial<
        Record<GradientTarget, Partial<SurfaceGradient>>
      >;
    };
  },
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
