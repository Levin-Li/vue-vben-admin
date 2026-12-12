import { expect, test } from '@playwright/test';

import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

test('实际管理页提供界面大小入口并在刷新后恢复', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 60_000 });
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const selector = page
    .locator('[aria-label="界面大小"]')
    .locator('.ant-select')
    .first();
  await expect(selector).toBeVisible({ timeout: 30_000 });
  const row = page.getByRole('row').filter({ hasText: '测试员工2' }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await selector.click();
  await page.getByText('125%', { exact: true }).last().click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.25');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(selector).toBeInViewport();
  await row.getByText('数据权限分配').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const modal = page.locator('.ant-modal');
  await expect
    .poll(async () => {
      const box = await modal.boundingBox();
      return box
        ? Math.max(
            0,
            -box.x,
            box.x + box.width - 1280,
            -box.y,
            box.y + box.height - 720,
          )
        : Infinity;
    })
    .toBeLessThanOrEqual(1);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await selector.click();
  await page.getByText('150%', { exact: true }).last().click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await row.getByText('数据权限分配').click();
  await expect(dialog).toBeVisible();
  await expect
    .poll(async () => {
      const box = await modal.boundingBox();
      return box
        ? Math.max(
            0,
            -box.x,
            box.x + box.width - 1280,
            -box.y,
            box.y + box.height - 720,
          )
        : Infinity;
    })
    .toBeLessThanOrEqual(1);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.reload();
  await expect(selector).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await selector.click();
  await page
    .getByText(/自动 \d+%/)
    .last()
    .click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1');
  await page.setViewportSize({ width: 2304, height: 1296 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.2');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1');
});

test('非管理员也能调整并恢复个人倍率', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, {
    account: 'test2',
    timeout: 60_000,
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const app = (document.querySelector('#app') as any)?.__vue_app__;
        const user =
          app?.config.globalProperties.$pinia?._s.get('core-user')?.userInfo;
        return user
          ? { tenantAdmin: user.tenantAdmin, platformUser: user.platformUser }
          : null;
      }),
    )
    .toEqual({ tenantAdmin: false, platformUser: false });
  const selector = page
    .locator('[aria-label="界面大小"]')
    .locator('.ant-select')
    .first();
  await expect(selector).toBeVisible({ timeout: 30_000 });
  await selector.click();
  await page.getByText('110%', { exact: true }).last().click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.1');
  await page.reload();
  await expect(selector).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.1');
});
