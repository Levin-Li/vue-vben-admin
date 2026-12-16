export function validFontScale(value: unknown): value is number {
  return typeof value === 'number' && value >= 0.5 && value <= 16;
}

export function reportFontSize(scale?: number, fallback = 1) {
  return `${validFontScale(scale) ? scale : fallback}rem`;
}
