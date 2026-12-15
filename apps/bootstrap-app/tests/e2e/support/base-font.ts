import { expect, type Page } from '@playwright/test';
export async function setBaseFont(page: Page, font: number) {
  const html = page.locator('html');
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(html).toHaveCSS('zoom', '1');
  await page
    .locator(
      'button[aria-label="偏好设置"],.header-quick-actions button[class*="shrink_0.3s"]',
    )
    .first()
    .click({ timeout: 10000 });
  const field = page
    .getByRole('heading', { name: '基础字号', exact: true })
    .locator('..')
    .locator('input')
    .first();
  // 等待偏好抽屉进场完成，避免在其注册键盘处理之前就发出 Escape。
  await field.evaluate(async (el) => {
    const panel = el.closest('[role=dialog]');
    if (panel)
      await Promise.allSettled(panel.getAnimations().map((a) => a.finished));
  });
  await field.fill(String(font / 16));
  await field.press('Tab');
  await expect(html).toHaveCSS('font-size', font + 'px');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
