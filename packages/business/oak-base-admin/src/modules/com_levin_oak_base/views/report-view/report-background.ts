import type { ReportGradient } from '../../api/report-definition-management-service';

import { currentSystemColor } from './visuals/theme';
import { colorGradientImage } from '@vben/common-ui/color-picker';

/** 仅把受限位图数据转换为 CSS；任何 URL、SVG 或非 Base64 文本均不进入样式。 */
export function backgroundImage(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length > 350_000 ||
    !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    return undefined;
  return `url("${value}")`;
}

/** 校验颜色和渐变；客户端数据也不能直接拼接为任意样式。 */
export function isReportColor(value: unknown): value is string {
  return typeof value === 'string' && (value === 'SYSTEM' || /^SYSTEM:(?:[0-9]|[1-9][0-9]|100)$/.test(value) || /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value));
}

// 偏好设置的色带使用独立透明度，旧版起止颜色仍允许带 Alpha 通道。
function inRange(value: unknown, max: number) {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= max
  );
}

function isGradientStop(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const stop = value as Record<string, unknown>;
  return (
    Object.keys(stop).every((key) =>
      ['color', 'weight', 'transparency'].includes(key),
    ) &&
    typeof stop.color === 'string' &&
    (stop.color === 'SYSTEM' || /^#[\da-f]{6}$/i.test(stop.color)) &&
    inRange(stop.weight, 1000) &&
    stop.weight !== 0 &&
    (stop.transparency === undefined || inRange(stop.transparency, 100))
  );
}

// 旧设计只含端点与方向，新设计成组保存取色器的三个属性。
type CheckedGradient = ReportGradient & (
  | { colors?: undefined; angle?: undefined; transparency?: undefined }
  | Required<Pick<ReportGradient, 'colors' | 'angle' | 'transparency'>>
);

export function isReportGradient(value: unknown): value is CheckedGradient {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return (
    Object.keys(item).every((key) =>
      ['from', 'to', 'direction', 'colors', 'angle', 'transparency'].includes(
        key,
      ),
    ) &&
    isReportColor(item.from) &&
    isReportColor(item.to) &&
    typeof item.direction === 'string' &&
    ['HORIZONTAL', 'VERTICAL', 'DIAGONAL'].includes(item.direction) &&
    (item.colors === undefined
      ? item.angle === undefined && item.transparency === undefined
      : Array.isArray(item.colors) &&
        item.colors.length >= 2 &&
        item.colors.length <= 32 &&
        Array.from(item.colors).every(isGradientStop) &&
        inRange(item.angle, 360) &&
        inRange(item.transparency, 100))
  );
}

// 直接使用公共取色器的加权算法，避免报表与偏好预览的色带位置或透明度不一致。
function resolveColor(value: string) {
  if (!value.startsWith('SYSTEM')) return value;
  if (value === 'SYSTEM') return currentSystemColor();
  const opacity = 1 - Number(value.split(':')[1]) / 100;
  return currentSystemColor() + Math.round(255 * opacity).toString(16).padStart(2, '0');
}
function gradientImage(gradient: CheckedGradient) {
  if (gradient.colors) return colorGradientImage({
    ...gradient, colors: gradient.colors.map(stop => stop.color === 'SYSTEM' ? { ...stop, color: currentSystemColor() } : stop),
  });

  // 旧版双色渐变在两端精确落色，不能按权重向中间移动。
  const angle = { HORIZONTAL: 90, VERTICAL: 180, DIAGONAL: 135 }[gradient.direction];
  return `linear-gradient(${angle}deg, ${resolveColor(gradient.from)}, ${resolveColor(gradient.to)})`;
}

// 兼容旧图片与渐变叠放。显式选用纯色（含全透明）时可覆盖预设背景。
export function reportBackground(value: unknown, overridePreset = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const input = value as { color?: unknown; image?: unknown; gradient?: unknown; imageFit?: unknown; mode?: unknown };
  const color = isReportColor(input.color) ? resolveColor(input.color) : undefined;
  const image = input.mode === 'GRADIENT' ? undefined : backgroundImage(input.image);
  const gradient = input.mode === 'IMAGE' ? undefined : isReportGradient(input.gradient) ? input.gradient : undefined;
  const linear = gradient ? gradientImage(gradient) : undefined;
  const layers = [image, linear].filter(Boolean).join(', ');
  const result: { backgroundColor?: string; backgroundImage?: string; backgroundSize?: string; backgroundRepeat?: string; backgroundPosition?: string } =
    { backgroundColor: color, backgroundImage: layers || (overridePreset && color ? 'none' : undefined) };
  if (image) {
    const fit = ['COVER', 'CONTAIN', 'STRETCH', 'TILE'].includes(String(input.imageFit)) ? input.imageFit : 'COVER';
    const size = fit === 'CONTAIN' ? 'contain' : fit === 'STRETCH' ? '100% 100%' : fit === 'TILE' ? 'auto' : 'cover';
    result.backgroundSize = linear ? `${size}, cover` : size;
    result.backgroundRepeat = linear ? `${fit === 'TILE' ? 'repeat' : 'no-repeat'}, no-repeat` : fit === 'TILE' ? 'repeat' : 'no-repeat';
    result.backgroundPosition = linear ? 'center, center' : 'center';
  }
  return result;
}
