import { expect, test } from '@playwright/test';

import { setBaseFont } from './support/base-font';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

test('窄屏顶栏保留账号，更多菜单收纳扩展并在空间恢复后复位', async ({
  page,
}) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 75_000 });
  const header = page.locator('header.bg-header').first();
  const user = header.locator('.header-user-dropdown');
  const more = header.getByRole('button', { name: '更多顶栏操作' });
  const scale = header.locator('.ant-select[aria-label="界面缩放模式"]');
  await expect(user).toBeVisible();
  for (const width of [320, 390, 430, 540, 629, 640, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(user).toBeInViewport({ ratio: 0.99, timeout: 4000 });
    await user.click({ trial: true, timeout: 4000 });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(more).toBeVisible();
  await expect(scale).toBeHidden();
  await more.click();
  await expect(scale).toBeInViewport({ ratio: 0.99 });
  await expect(header.getByTestId('header-quick-actions')).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(scale).toBeHidden();
  await more.click();
  await page.mouse.click(10, 600);
  await expect(scale).toBeHidden();
  await more.click();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(scale).toBeInViewport({ ratio: 0.99 });
  await expect(more).toBeHidden();
  await setBaseFont(page, 22);
  await page.setViewportSize({ width: 320, height: 640 });
  await more.click();
  await expect(scale).toBeInViewport({ ratio: 0.99 });
  await scale.click();
  await page
    .locator('.ant-select-item-option:visible')
    .filter({ hasText: '界面自动缩放' })
    .click();
  await expect(scale).toContainText('界面自动缩放');
  await expect(user).toBeInViewport({ ratio: 0.99 });
  await user.click();
  await expect(
    page.getByRole('menu').filter({ hasText: '退出登录' }).last(),
  ).toBeVisible({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(user).toBeInViewport({ ratio: 0.99 });
});
