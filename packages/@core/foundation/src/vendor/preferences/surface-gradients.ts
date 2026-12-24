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
  angle: number;
  enabled: boolean;
  end: string;
  start: string;
  transparency: number;
}
export type SurfaceGradients = Partial<Record<GradientTarget, SurfaceGradient>>;

export function gradientImage(value?: Partial<SurfaceGradient>) {
  if (value?.enabled !== true) return '';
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
  return `linear-gradient(${degrees}deg, ${stop(start)}, ${stop(end)})`;
}

export function applySurfaceGradients(
  root: HTMLElement,
  values?: SurfaceGradients,
) {
  const active = [];
  for (const key of targets) {
    const image = gradientImage(values?.[key]);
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
