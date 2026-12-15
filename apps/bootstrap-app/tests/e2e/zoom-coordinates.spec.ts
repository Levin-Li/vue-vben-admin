import { useViewportLimit } from './support/viewport-limit';
import { test, expect, type Page } from '@playwright/test';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';
const scales = [1, 1.8, 3.5, 4];
async function resize(page: Page, z: number) {
  await page.setViewportSize({ width: 1920 * z, height: 1080 * z });
  await expect(page.locator('html')).toHaveCSS('zoom', String(z));
  await page.waitForTimeout(450);
}
test('工单粘贴提示', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/MyTickets', { waitUntil: 'domcontentloaded' });
  const create = page
    .getByRole('button', { name: '发起工单', exact: true })
    .first();
  await create.click({ timeout: 45000 });
  const add = page.getByRole('button', { name: '添加图片' }).last();
  for (const z of scales) {
    await resize(page, z);
    await add.scrollIntoViewIfNeeded();
    const box = (await add.boundingBox())!;
    const x = Math.floor(box.x + box.width / 2),
      y = Math.floor(box.y + box.height / 2);
    await page.mouse.move(3, 3);
    await page.mouse.move(x, y);
    const hint = page.locator('.ticket-image-picker__hint');
    await expect(hint).toBeVisible({ timeout: 5000 });
    const h = (await hint.boundingBox())!;
    console.log('TICKET', JSON.stringify({ z, dx: h.x - x, dy: h.y - y }));
    expect.soft(Math.abs(h.x - x - 12 * z)).toBeLessThan(2);
    expect.soft(Math.abs(h.y - y - 16 * z)).toBeLessThan(2);
  }
  await page.keyboard.press('Escape');
});
test('自动顶栏', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.ant-pagination').first()).toBeVisible();
  await resize(page, 1);
  await page.getByRole('button', { name: '偏好设置', exact: true }).click();
  const panel = page.getByRole('dialog').filter({ hasText: '偏好设置' });
  await panel.getByRole('tab', { name: '布局', exact: true }).click();
  await panel
    .getByRole('heading', { name: '顶栏', exact: true })
    .locator('..')
    .getByRole('combobox')
    .first()
    .click({ timeout: 6000 });
  await page
    .getByRole('option', { name: '自动隐藏和显示', exact: true })
    .click({ timeout: 5000 });
  await expect(
    panel.getByText('自动隐藏和显示', { exact: true }).first(),
  ).toBeVisible();
  await page.waitForTimeout(550);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  const head = page.locator('header.bg-header').first();
  for (const z of scales) {
    await resize(page, z);
    await page.mouse.move(600 * z, 220 * z);
    await page.mouse.move(700 * z, 400 * z, { steps: 8 });
    await page.waitForTimeout(450);
    const hidden = (await head.boundingBox())!.y;
    await page.mouse.move(600 * z, 1);
    await page.waitForTimeout(450);
    const shown = (await head.boundingBox())!;
    await page.mouse.move(600 * z, shown.y + shown.height * 0.85);
    await page.waitForTimeout(450);
    const inside = (await head.boundingBox())!.y;
    console.log('HEADER', JSON.stringify({ z, hidden, top: shown.y, inside }));
    expect.soft(hidden).toBeLessThan(0);
    expect.soft(shown.y).toBeGreaterThanOrEqual(0);
    expect.soft(inside).toBeCloseTo(shown.y, 0);
  }
});

test('组件局部坐标和表单折叠', async ({ page, baseURL }) => {
  page.on('pageerror', (e) => console.log('fixture error', e.message));
  for (const z of scales) {
    const url =
      baseURL + '/tests/e2e/fixtures/zoom-coordinates.html?scale=' + z;
    await page.route(url, (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><html><body><div id="app"></div><script type="module" src="./zoom-coordinates.ts"></script></body></html>',
      }),
    );
    await page.goto(url);
    await resize(page, z);
    const grid = page.locator('#rows');
    const index = Number(
      await grid.getAttribute('data-index', { timeout: 8000 }),
    );
    const stage = page.locator('[data-test="behavior-captcha-path-stage"]');
    const stageWidth = (await stage.boundingBox({ timeout: 5000 }))!.width / z;
    const inset = await stage.evaluate((e) => {
      const shell = e.parentElement!;
      const style = getComputedStyle(shell);
      return (
        shell.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight)
      );
    });
    expect.soft(stageWidth).toBeLessThanOrEqual(inset + 1);
    const img = (await page.locator('#point img').first().boundingBox())!;
    const x = Math.floor(img.x + 80 * z),
      y = Math.floor(img.y + 45 * z);
    await page.mouse.click(x, y);
    const marker = (await page
      .locator('#point [role=button]')
      .last()
      .boundingBox({ timeout: 4000 }))!;
    const pointDelta = Math.max(
      Math.abs(marker.x + marker.width / 2 - x),
      Math.abs(marker.y + marker.height / 2 - y),
    );
    const handle = page.locator('[name=captcha-action]');
    const start = (await handle.boundingBox())!;
    await page.mouse.move(
      start.x + start.width / 2,
      start.y + start.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      start.x + start.width / 2 + 40 * z,
      start.y + start.height / 2,
      { steps: 4 },
    );
    const travel = (await handle.boundingBox())!.x - start.x;
    await page.mouse.up();
    console.log(
      'LOCAL',
      JSON.stringify({ z, index, stageWidth, inset, pointDelta, travel }),
    );
    expect.soft(index).toBe(5);
    expect.soft(stageWidth).toBeLessThanOrEqual(240);
    expect.soft(pointDelta).toBeLessThanOrEqual(z);
    expect.soft(Math.abs(travel - 40 * z)).toBeLessThanOrEqual(1);
  }
});
