import { convertToHslCssVar, TinyColor } from '@vben/runtime/utils';

// 依背景亮度调整方向，中间亮度直接混入 30% 的主题色。
export function automaticMenuHoverColor(
  background: string, primary: string, dark = false,
  foreground?: string, darkAmount = 12,
): string {
  const base = new TinyColor(background.replace(/deg\b/g, ''));
  // 深色模式直接提亮背景，避免与主题色混合形成不协调的暗色。
  if (dark) {
    return readableHover(base, new TinyColor(base.toRgb()).lighten(darkAmount), foreground);
  }
  const active = new TinyColor(primary);
  const bg = base.toRgb();
  const fg = active.toRgb();
  const mixed = new TinyColor({
    r: bg.r * 0.7 + fg.r * 0.3,
    g: bg.g * 0.7 + fg.g * 0.3,
    b: bg.b * 0.7 + fg.b * 0.3,
  }).toHsl();
  const baseLightness = base.toHsl().l;
  const brightness = base.getBrightness();
  if (brightness > 170) mixed.l = Math.min(mixed.l, baseLightness - 0.04);
  if (brightness < 85) mixed.l = Math.max(mixed.l, baseLightness + 0.04);
  mixed.l = Math.max(
    0,
    Math.min(
      1,
      Math.max(baseLightness - 0.12, Math.min(baseLightness + 0.12, mixed.l)),
    ),
  );
  return readableHover(base, new TinyColor(mixed), foreground);
}


// 优先保持文本对比度；必要时反向调整或逐步缩小变化。
function readableHover(base: TinyColor, preferred: TinyColor, foreground?: string): string {
  const text = new TinyColor((foreground || '').replace(/deg\b/g, ''));
  if (!text.isValid) return convertToHslCssVar(preferred.toHslString());
  const contrast = (color: TinyColor) => {
    const a = color.getLuminance();
    const b = text.getLuminance();
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const target = Math.min(4.5, contrast(base));
  const origin = base.toHsl();
  const wanted = preferred.toHsl();
  if (contrast(preferred) >= target) return convertToHslCssVar(preferred.toHslString());
  // 反转亮度方向，仍保留背景色相，避免突然改变主题风格。
  const reverse = new TinyColor({ ...origin, l: Math.max(0, Math.min(1, 2 * origin.l - wanted.l)) });
  if (contrast(reverse) >= target) return convertToHslCssVar(reverse.toHslString());
  const a = base.toRgb();
  const b = preferred.toRgb();
  for (let part = 0.9; part > 0; part -= 0.1) {
    const color = new TinyColor({ r: a.r + (b.r - a.r) * part, g: a.g + (b.g - a.g) * part, b: a.b + (b.b - a.b) * part });
    if (contrast(color) >= target) return convertToHslCssVar(color.toHslString());
  }
  return convertToHslCssVar(base.toHslString());
}
