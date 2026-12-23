import { expect, test } from '@playwright/test';

import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

import { useViewportLimit } from './support/viewport-limit';

test('顶部菜单支持文字、全拼、简拼与历史操作', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page);
  await page.addLocatorHandler(
    page.locator('.ant-modal:visible').filter({ hasText: '上传页面路由' }),
    async (dialog) => {
      await dialog.locator('.ant-modal-close').click();
    },
  );
  const trigger = page.locator('.header-global-search');
  const input = page.getByPlaceholder('搜索导航菜单');
  const menu = page
    .locator('[data-search-item]')
    .filter({ has: page.getByText('菜单管理', { exact: true }) });
  await trigger.click();
  for (const key of [
    '菜单',
    '管理',
    '菜管',
    'caidan',
    'caidanguanli',
    'CD',
    'cdgl',
  ]) {
    // 先验证空结果，避免把节流前的旧结果当成本次命中。
    await input.fill('不存在的菜单项');
    await expect(menu).toHaveCount(0);
    await input.fill(key);
    await expect(menu).toBeVisible({ timeout: 5000 });
  }
  await input.press('ArrowDown');
  await input.press('ArrowUp');
  await expect(menu).toHaveClass(/active/);
  await input.press('Enter');
  await expect(page).toHaveURL(/\/Menu$/);
  await expect(input).toBeHidden();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(menu).toBeVisible();
  await input.fill('不存在的菜单项');
  await expect(menu).toHaveCount(0);
  await input.clear();
  await expect(menu).toBeVisible();
  await menu.locator(':scope > div').click();
  await expect(menu).toHaveCount(0);
  await input.press('Escape');
  await expect(input).toBeHidden();

  await useViewportLimit(page);
  for (const scale of [1, 1.25, 1.5, 2, 3.5, 4]) {
    await page.setViewportSize({ width: 1920 * scale, height: 1080 * scale });
    await expect(page.locator('html')).toHaveCSS('zoom', String(scale));
    await trigger.click();
    await input.fill('cdgl');
    await expect(menu).toBeVisible();
    const sizes = await menu.evaluate((row) => {
      const style = getComputedStyle(row);
      const rem = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      return [style.height, style.fontSize, style.marginBottom].map((value) =>
        Math.round((Number.parseFloat(value) * 16) / rem),
      );
    });
    expect(sizes).toEqual([40, 14, 6]);
    await menu.click();
    await expect(input).toBeHidden();
  }
});
