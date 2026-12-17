import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { captureGeometry } from './support/rem-geometry';

test('动态设计尺寸跟随倍率，已测量的拖动位移不重复换算', async ({ page }) => {
  const file = fileURLToPath(
    new URL('fixtures/dynamic-lengths.html', import.meta.url),
  );
  const url =
    (process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669') +
    '/@fs' +
    file;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><body><div id="app"></div><script type="module" src="./dynamic-lengths.ts"></script></body></html>',
    }),
  );
  page.on('pageerror', (e) => console.log(e.message));
  await page.addInitScript(() =>
    localStorage.setItem('admin-interface-scale:geometry', '4'),
  );
  await page.goto(url);
  await expect(page.getByText('尺寸对照')).toBeVisible({ timeout: 30000 });
  await page.evaluate(() => {
    for (const [id, selector] of Object.entries({
      text: '.report-decoration span',
      decoration: '.report-decoration',
      avatar: '[data-measure=spacing] > div:nth-child(2)',
      group: '.vben-button-group',
      handle: '.vben-draggable-floating-panel-handle',
    })) {
      document.querySelector<HTMLElement>(selector)!.dataset.measure = id;
    }
  });
  for (const scale of [1, 1.25, 1.5, 1.8, 2, 4]) {
    await page.setViewportSize({ width: 1920 * scale, height: 1080 * scale });
    await expect(page.locator('html')).toHaveCSS('font-size', '16px');
    await expect(page.locator('html')).toHaveCSS('zoom', String(scale));
    await page.locator('.crud-cron-editor-field input').click();
    const modal = page.locator('.ant-modal:visible');
    await expect(modal).toBeVisible();
    await page.waitForTimeout(400);
    await captureGeometry(page, 'dynamic-' + scale);
    const sizes = await page.evaluate(() => {
      const zoom = Number(getComputedStyle(document.documentElement).zoom);
      const find = (id: string) =>
        document.querySelector<HTMLElement>('[data-measure="' + id + '"]')!;
      return {
        font: zoom * parseFloat(getComputedStyle(find('text')).fontSize),
        gap: zoom * parseFloat(getComputedStyle(find('group')).gap),
        decoration: zoom * parseFloat(getComputedStyle(find('decoration')).gap),
        padding:
          zoom * parseFloat(getComputedStyle(find('spacing')).paddingLeft),
        avatar: find('avatar').getBoundingClientRect().width,
        button: find('button').getBoundingClientRect().width,
        handle: find('handle').getBoundingClientRect().width,
        modal: document.querySelector('.ant-modal')!.getBoundingClientRect()
          .width,
      };
    });
    console.log(scale, sizes);
    for (const [key, design] of Object.entries({
      font: 20,
      gap: 10,
      decoration: 12,
      padding: 16,
      avatar: 40,
      button: 120,
      handle: 22,
      modal: 980,
    }))
      expect
        .soft(sizes[key as keyof typeof sizes], key)
        .toBeCloseTo(design * scale, 1);
    await modal.locator('.ant-modal-close').click();
    await expect(modal).toBeHidden();
    const handle = page.locator('[data-measure=handle]');
    const rect = (await handle.boundingBox())!;
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 32, y + 16, { steps: 6 });
    await page.mouse.up();
    const after = (await handle.boundingBox())!;
    expect(after.x - rect.x).toBeCloseTo(32, 0);
    expect(after.y - rect.y).toBeCloseTo(16, 0);
  }
});

test('公共尺寸矩阵：头像、按钮与根字号一致', async ({ page }) => {
  const { checkScreens } = await import('./support/responsive-matrix');
  const url =
    (process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669') +
    '/tests/e2e/fixtures/dynamic-lengths.html';
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./dynamic-lengths.ts"></script>',
    }),
  );
  await page.goto(url);
  await expect(page.getByText('尺寸对照')).toBeVisible();
  await checkScreens(page, async (root) => {
    await expect(page.locator('.report-decoration img')).toHaveCSS(
      'max-width',
      root * 6 + 'px',
    );
    await expect(page.locator('[data-measure=button]')).toHaveCSS(
      'width',
      root * 7.5 + 'px',
    );
    await expect(
      page.locator('[data-measure=spacing] > div:nth-child(2)'),
    ).toHaveCSS('width', root * 2.5 + 'px');
  });
});
