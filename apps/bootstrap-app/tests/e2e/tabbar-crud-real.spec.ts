import { expect, test } from '@playwright/test';
import { useViewportLimit } from './support/viewport-limit';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

test('真实登录后切换单页布局，检查表格和详情抽屉', async ({
  page,
  baseURL,
}) => {
  test.skip(
    !baseURL?.startsWith('http://127.0.0.1:') ||
      !process.env.INTERFACE_SCALE_ORIGIN,
    '使用已初始化菜单的本地验收库',
  );
  test.setTimeout(240000);
  await loginViaCurrentPasswordChallenge(page, { timeout: 60000 });
  await page
    .getByRole('button', { name: '稍后处理' })
    .click({ timeout: 2300 })
    .catch(() => {});
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  const toggle = button('标签栏');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-pressed')) === 'true')
    await toggle.click();
  const main = page.locator('main');
  await expect(main.locator('h1')).toBeVisible();
  await expect(main.getByText('全部租户', { exact: true })).toBeVisible();
  if (!(await button('详情').first().isVisible())) {
    const query = button('查 询');
    await (await query.isVisible() ? query : button('刷新')).click();
  }
  await expect(button('详情').first()).toBeVisible();
  for (const scale of [1, 1.25, 1.5, 2, 3.5, 4]) {
    await page.setViewportSize({ width: 1920 * scale, height: 1080 * scale });
    await expect(page.locator('html')).toHaveCSS('zoom', String(scale));
    await expect
      .poll(() =>
        main.evaluate((e) => {
          const style = getComputedStyle(e);
          const rem = parseFloat(
            getComputedStyle(document.documentElement).fontSize,
          );
          return [style.marginLeft, style.marginBottom, style.marginRight].map(
            (v) => parseFloat(v) / rem,
          );
        }),
      )
      .toEqual([1.5, 1.5, 1.5]);
    await expect(
      main.locator('.vben-crud-list-toolbar .vben-crud-search-section'),
    ).toBeVisible();
    await expect(button('页面展示设置')).toBeInViewport({ ratio: 1 });
    await expect(main.getByText('全部租户', { exact: true })).toBeInViewport({
      ratio: 1,
    });
    await button('更多操作').first().hover();
    await expect(page.locator('.crud-more-popover:visible')).toBeVisible();
    await toggle.hover();
    await expect(page.locator('.crud-more-popover:visible')).toHaveCount(0);
    await button('详情').first().click();
    const drawer = page.locator('.ant-drawer-content:visible').last();
    await expect(drawer.locator('.ant-drawer-footer')).toContainText('编辑');
    await expect(drawer.locator('.ant-drawer-close')).toHaveCount(0);
    await page.mouse.click(25, 250);
    await expect(drawer).toBeHidden();
    console.log('已验证', scale);
  }
  await toggle.click();
  await expect(page.locator('.layout-tabbar')).toBeVisible();
  await expect(main.locator('h1')).toBeHidden();
  await expect(
    main.locator('.vben-crud-search-section.vben-crud-section'),
  ).toBeVisible();
});
