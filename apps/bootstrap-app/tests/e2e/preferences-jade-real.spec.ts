import { expect, test } from '@playwright/test';

import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

test('墨韵青侧栏和真实客户端应用切换、折叠与刷新', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1586, height: 992 });
  await loginViaCurrentPasswordChallenge(page, { timeout: 75_000 });
  await page.goto('/clob/V1/ClientApp', { waitUntil: 'domcontentloaded' });
  const root = page.locator('html');
  const sidebar = page.locator('aside.layout-sidebar').first();
  const menu = sidebar.locator('.vben-menu.is-vertical').first();
  const active = sidebar.locator('.vben-menu-item.is-active').first();
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  async function select(name: string) {
    await expect(page.locator('main .vben-crud-list-section')).toBeVisible();
    if (await button('稍后处理').isVisible()) await button('稍后处理').click();
    if (!(await button('偏好设置').isVisible()))
      await button('更多顶栏操作').click();
    await button('偏好设置').click();
    await expect(button('清澈蓝')).toHaveCount(0);
    await expect(button('暖杏橙')).toBeVisible();
    await button(name).click();
    await page.keyboard.press('Escape');
    await expect(button(name)).toBeHidden();
  }
  await select('墨韵青');
  await expect(root).toHaveAttribute('data-jade', '');
  await expect(page.locator('.jade-page-title')).toHaveText('客户端应用');
  await expect(sidebar.locator('.layout-sidebar-scrollbar')).toHaveCSS(
    'background-image',
    /jade-mountains|image\/svg/,
  );
  await expect(active).toHaveText('客户端应用');
  const indicator = sidebar.locator('.menu-sliding-indicator').first();
  await expect(indicator).toHaveCSS('background-image', /linear-gradient/);
  const inbox = sidebar
    .locator('.vben-menu-item')
    .filter({ hasText: '收件箱' })
    .first();
  await inbox.hover();
  await expect(inbox).toHaveCSS('background-color', /0\.2\)$/);
  await expect(active).toHaveText('客户端应用');
  const collapse = sidebar.locator('.sidebar-bottom-control.left-3');
  await collapse.click();
  await expect(menu).toHaveClass(/is-collapse/);
  await collapse.click();
  await expect(menu).not.toHaveClass(/is-collapse/);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(active).toHaveText('客户端应用');
  await expect(root).toHaveAttribute('data-jade', '');
  await button('新增').click();
  await expect(page.getByRole('dialog').last()).toBeVisible();
  await button('取 消').last().click();
  await inbox.click();
  await expect(active).toHaveText('收件箱');
  await select('默认');
  await expect(root).not.toHaveAttribute('data-jade');
  await expect(page.locator('.jade-page-title')).toHaveCount(0);
});
