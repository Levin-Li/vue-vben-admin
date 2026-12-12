import type { Page } from '@playwright/test';

import { expect, test } from '@playwright/test';

import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

async function chooseMode(page: Page, label: '不缩放' | '自动' | '自定义') {
  await page.locator('.ant-select[aria-label="界面大小模式"]').click();
  await page
    .locator('.ant-select-dropdown:visible')
    .last()
    .locator('.ant-select-item-option-content')
    .filter({ hasText: new RegExp(`^${label}`) })
    .click();
}
async function chooseCustom(page: Page, value: string) {
  await chooseMode(page, '自定义');
  const slider = page.getByRole('slider', { name: '自定义比例' });
  await expect(slider).toBeVisible();
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('无法读取测试视口');
  const cap = Math.floor(
    Math.max(1, Math.min(4, viewport.width / 1920, viewport.height / 1080)) *
      100,
  );
  let step = 15;
  if (cap <= 200) step = 5;
  else if (cap <= 300) step = 10;
  const count = Math.round((Number.parseInt(value, 10) - 100) / step);
  await slider.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < count; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
}

async function zoom(page: Page, value: string) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe(value);
}

test('实际管理页倍率、弹窗和窗口限幅恢复', async ({ page }) => {
  await page.setViewportSize({ width: 2880, height: 1620 });
  await loginViaCurrentPasswordChallenge(page, { timeout: 60_000 });
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const mode = page.locator('.ant-select[aria-label="界面大小模式"]');
  await expect(mode).toBeVisible({ timeout: 30_000 });
  const row = page.getByRole('row').filter({ hasText: '测试员工2' }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  for (const [label, value] of [
    ['125%', '1.25'],
    ['150%', '1.5'],
  ] as const) {
    await chooseCustom(page, label);
    await zoom(page, value);
    await row.getByText('数据权限分配').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect
      .poll(async () => {
        const r = await page.locator('.ant-modal').boundingBox();
        return r
          ? Math.max(-r.x, -r.y, r.x + r.width - 2880, r.y + r.height - 1620)
          : Infinity;
      })
      .toBeLessThanOrEqual(1);
    await dialog.getByRole('button', { name: 'Close' }).click();
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await zoom(page, '1');
  await expect(mode).toContainText('当前 100%');
  await page.setViewportSize({ width: 2880, height: 1620 });
  await zoom(page, '1.5');
  await page.reload();
  await expect(mode).toBeVisible({ timeout: 30_000 });
  await zoom(page, '1.5');
  await chooseMode(page, '自动');
  await zoom(page, '1.5');
  await page.setViewportSize({ width: 2304, height: 1296 });
  await zoom(page, '1.2');
  await page.setViewportSize({ width: 1280, height: 720 });
  await zoom(page, '1');
});

test('非管理员也能调整并恢复个人倍率', async ({ page }) => {
  await page.setViewportSize({ width: 2304, height: 1296 });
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
  const mode = page.locator('.ant-select[aria-label="界面大小模式"]');
  await expect(mode).toBeVisible({ timeout: 30_000 });
  await chooseCustom(page, '110%');
  await zoom(page, '1.1');
  await page.reload();
  await expect(mode).toBeVisible({ timeout: 30_000 });
  await zoom(page, '1.1');
});
