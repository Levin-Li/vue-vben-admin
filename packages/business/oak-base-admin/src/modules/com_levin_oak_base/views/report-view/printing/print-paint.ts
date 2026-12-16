import type { Draw, PrintTemplate } from './print-types';
export function tint(hex: string, gray: boolean) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return '#202733';
  if (!gray) return hex;
  const [r, g, b] = [1, 3, 5].map((i) =>
    Number.parseInt(hex.slice(i, i + 2), 16),
  );
  const c = Math.round(0.299 * r! + 0.587 * g! + 0.114 * b!)
    .toString(16)
    .padStart(2, '0');
  return '#' + c.repeat(3);
}
export function linePositions(d: Draw, t: PrintTemplate) {
  const size = d.size ?? 10,
    step = (size * t.line) / 100;
  const first =
    d.y + (d.h - step * ((d.lines?.length ?? 1) - 1)) / 2 + size * 0.34;
  return (d.lines ?? []).map((text, i) => ({
    text,
    x:
      d.x +
      (d.align === 'right' ? d.w - 4 : d.align === 'center' ? d.w / 2 : 4),
    y: first + i * step,
  }));
}
