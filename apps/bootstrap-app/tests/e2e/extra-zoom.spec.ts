import { test, expect, type Page } from '@playwright/test';
const scales = [1, 1.8, 3.5, 4];
async function mount(
  page: Page,
  url: string,
  zoom: number,
  local = 1,
  mobile = false,
) {
  if (mobile)
    await page.route('**/global-org-selector-runtime.ts*', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: 'export const globalOrgSelectorRuntimeState={enabled:false};',
      }),
    );
  await page.setViewportSize(
    mobile
      ? { width: 390, height: 844 }
      : { width: 1920 * zoom, height: 1080 * zoom },
  );
  const target =
    url +
    '/tests/e2e/fixtures/extra-zoom.html?scale=' +
    zoom +
    '&local=' +
    local +
    (mobile ? '&mobile=1' : '');
  await page.route(target, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><body><div id="app"></div><script type="module" src="./extra-zoom.ts"></script></body></html>',
    }),
  );
  await page.goto(target);
  await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
}
test('拖拽和缩放', async ({ page, baseURL }) => {
  for (const zoom of scales)
    for (const local of [1, 1.5]) {
      await mount(page, baseURL!, zoom, local);
      const box = page.locator('.resize .content-container');
      await expect(box).toBeVisible({ timeout: 12000 });
      for (const action of ['move', 'size']) {
        const start = (await box.boundingBox())!,
          handle = action === 'move' ? box : page.locator('.resize-stick-br');
        const b = (await handle.boundingBox())!;
        const x = Math.floor(b.x + b.width / 2),
          y = Math.floor(b.y + b.height / 2);
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 36, y + 24, { steps: 4 });
        await page.mouse.up();
        const end = (await box.boundingBox())!;
        const dx =
            action === 'move' ? end.x - start.x : end.width - start.width,
          dy = action === 'move' ? end.y - start.y : end.height - start.height;
        console.log('RESIZE', JSON.stringify({ zoom, local, action, dx, dy }));
        expect.soft(Math.abs(dx - 36)).toBeLessThanOrEqual(1);
        expect.soft(Math.abs(dy - 24)).toBeLessThanOrEqual(1);
      }
    }
});
test('组织选择器的上下边缘', async ({ page, baseURL }) => {
  for (const zoom of scales)
    for (const side of ['top', 'bottom', 'middle']) {
      await mount(page, baseURL!, zoom);
      if (side === 'middle')
        await page.locator('#top').evaluate((el) => (el.style.top = '48%'));
      const trigger = page
        .locator('#' + (side === 'middle' ? 'top' : side) + ' .ant-select')
        .first();
      await trigger.locator('input').click({ timeout: 10000 });
      const popup = page.locator('.user-org-selector__dropdown:visible').last();
      await expect(popup).toBeVisible({ timeout: 5000 });
      await page.waitForTimeout(500);
      const b = (await popup.boundingBox())!,
        t = (await trigger.boundingBox())!,
        v = page.viewportSize()!;
      const outside = Math.max(
          0,
          -b.x,
          -b.y,
          b.x + b.width - v.width,
          b.y + b.height - v.height,
        ),
        gap = b.y >= t.y ? b.y - t.y - t.height : t.y - b.y - b.height;
      console.log(
        'ORG',
        JSON.stringify({
          zoom,
          side,
          outside,
          gap,
          width: b.width,
          height: b.height,
        }),
      );
      expect.soft(outside).toBeLessThanOrEqual(1);
      expect.soft(gap).toBeGreaterThanOrEqual(-1);
      expect.soft(gap).toBeLessThanOrEqual(12 * zoom);
      await popup
        .getByText('示例组织1', { exact: true })
        .first()
        .click({ timeout: 3000 });
      await expect(popup).toBeHidden({ timeout: 3000 });
    }
});
test('移动组织抽屉', async ({ page, baseURL }) => {
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  for (const zoom of scales) {
    await mount(page, baseURL!, zoom, 1, true);
    await page
      .getByTestId('mobile-global-user-org-trigger')
      .click({ timeout: 10000 });
    const drawer = page.locator('.ant-drawer-content-wrapper:visible').last();
    await expect(drawer).toBeVisible({ timeout: 5000 });
    for (const height of [844, 530]) {
      await page.setViewportSize({ width: 390, height });
      await page.waitForTimeout(550);
      const b = (await drawer.boundingBox())!;
      console.log(
        'MOBILE',
        JSON.stringify({ zoom, height, top: b.y, h: b.height }),
      );
      expect.soft(Math.abs(b.height - height * 0.75)).toBeLessThanOrEqual(zoom);
      expect.soft(b.y).toBeGreaterThanOrEqual(0);
    }
  }
});

test('七处运行时边框与编辑、拖动交互', async ({ page, baseURL }) => {
  const target = baseURL + '/tests/e2e/fixtures/runtime-borders.html';
  await page.route(target, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><body><div id="app"></div><script type="module" src="./runtime-borders.ts"></script></body></html>',
    }),
  );
  page.on('pageerror', (err) => console.log('ERROR', err.message));
  await page.addInitScript(() => localStorage.setItem('admin-interface-scale:border-test', '4'));
  await page.goto(target);
  const handle = page.locator('.vben-draggable-floating-panel-handle');
  await expect(handle).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.sample')).toHaveCount(3, { timeout: 3000 });
  for (const font of [16, 22]) {
    await page.evaluate(
      (font) =>
        document.documentElement.style.setProperty(
          'font-size',
          font + 'px',
          'important',
        ),
      font,
    );
    for (const zoom of scales) {
      await page.setViewportSize({ width: 1920 * zoom, height: 1080 * zoom });
      await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
      await expect(page.locator('html')).toHaveCSS('font-size', font + 'px');
      await page.waitForTimeout(300);
      const editor = page.locator('.cm-content');
      await editor.click();
      await page.keyboard.press('ControlOrMeta+a');
      const value = 'sample' + font + 'x' + zoom;
      await page.keyboard.insertText(value);
      await expect(page.locator('output')).toHaveText(value, { timeout: 3000 });
      const b = (await handle.boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2 + 24, {
        steps: 5,
      });
      await page.mouse.up();
      const end = (await handle.boundingBox())!;
      const widths = await page.evaluate(() =>
        [
          '.vben-draggable-floating-panel',
          '.vben-draggable-floating-panel-handle',
          '.cm-editor',
          '.cm-gutters',
          ...Array.from(document.querySelectorAll('.sample')),
        ].map((v) => {
          const node = typeof v === 'string' ? document.querySelector(v)! : v;
          const css = getComputedStyle(node);
          return (
            parseFloat(css.borderRightWidth) *
            Number(getComputedStyle(document.documentElement).zoom)
          );
        }),
      );
      const dx = end.x - b.x,
        dy = end.y - b.y;
      console.log('BORDERS', JSON.stringify({ font, zoom, widths, dx, dy }));
      expect.soft(Math.abs(dx - 40)).toBeLessThanOrEqual(1);
      expect.soft(Math.abs(dy - 24)).toBeLessThanOrEqual(1);
      expect(widths).toHaveLength(7);
      for (const width of widths)
        expect.soft(width).toBeCloseTo(Math.floor(zoom), 2);
      await handle.click();
      await expect(page.getByText('拖拽测试')).toBeHidden({ timeout: 2000 });
      await handle.click();
      await expect(page.getByText('拖拽测试')).toBeVisible({ timeout: 2000 });
    }
  }
});
