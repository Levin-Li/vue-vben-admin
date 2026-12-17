import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
export const screens = [
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
  [3840, 2160],
  [5120, 2880],
  [7680, 4320],
  [768, 1024],
  [390, 844],
  [844, 390],
] as const;
export async function checkScreens(
  page: Page,
  check: (root: number, width: number, height: number) => Promise<void>,
) {
  for (const [width, height] of screens) {
    await page.setViewportSize({ width, height });
    for (const base of [14, 16, 18, 20]) {
      await page.evaluate((value) => {
        const css = document.documentElement.style;
        css.setProperty('--font-size-base', value + 'px');
        css.setProperty('--rem-growth', String(value * 0.75));
      }, base);
      const root =
        base *
        (1 + Math.max(0, Math.min(width / 1920, height / 1080) - 1) * 0.75);
      await expect(page.locator('html')).toHaveCSS('font-size', root + 'px');
      await check(root, width, height);
    }
  }
}
