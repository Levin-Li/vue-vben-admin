import { expect, type Page } from '@playwright/test';

// 旧压力用例需要随可用空间从 100% 一直切换至 400%，现在通过明确选择自定义模式实现。
export async function useViewportLimit(page: Page) {
  const initial = page.viewportSize()!;
  await page.setViewportSize({ width: 7680, height: 4320 });
  const mode = page.locator('.ant-select[aria-label="界面缩放模式"]');
  await expect(mode).toBeVisible({ timeout: 30000 });
  await mode.click();
  await page
    .locator('.ant-select-dropdown:visible')
    .last()
    .locator('.ant-select-item-option-content')
    .filter({ hasText: /^界面自定义缩放/ })
    .click();
  const slider = page.getByRole('slider', { name: '自定义比例' });
  await slider.focus();
  await slider.press('End');
  await slider.press('Escape');
  await expect(page.locator('html')).toHaveCSS('zoom', '4');
  await page.setViewportSize(initial);
}
