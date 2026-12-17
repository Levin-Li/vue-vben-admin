import { readFile } from 'node:fs/promises';
import process from 'node:process';

import { expect, test } from '@playwright/test';

const origin = process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669';
const sizes = [
  [1366, 768, 16],
  [1920, 1080, 16],
  [2560, 1440, 20],
  [3440, 1440, 20],
  [3840, 2160, 28],
  [5120, 2880, 36],
  [7680, 4320, 52],
] as const;

test('独立表单和性能页按默认 REM 规则显示', async ({ page }) => {
  // 宿主 Vite 可能把 HTML 导航重写为管理首页，直接使用独立入口的原始 HTML。
  for (const [file, selector, ratio] of [
    ['public/complex-form-preview.html', '.input', 14 / 16],
    ['rbac-performance.html', 'body', 15 / 16],
  ] as const) {
    const url = `${origin}/${file.split('/').at(-1)}`;
    const body = await readFile(new URL(`../../${file}`, import.meta.url));
    await page.route(url, (route) =>
      route.fulfill({ contentType: 'text/html; charset=utf-8', body }),
    );
    await page.goto(url);
    for (const [width, height, root] of sizes) {
      await page.setViewportSize({ width, height });
      await expect(page.locator(selector).first()).toHaveCSS(
        'font-size',
        `${root * ratio}px`,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (file.startsWith('public/')) {
        await page.locator('.object-submit-toggle').first().click();
        const cancel = page.locator('#confirm-cancel');
        await expect(cancel).toHaveCSS('font-size', `${root * ratio}px`);
        await cancel.click();
        await expect(page.locator('#confirm-mask')).toBeHidden();
      } else {
        await expect(page.locator('#status')).toHaveText('就绪');
        await expect(page.locator('button').first()).toHaveCSS(
          'font-size',
          `${root * ratio}px`,
        );
      }
    }
  }
});

test('报表与提示默认字号及设计参数自适应', async ({ page }) => {
  const url = `${origin}/tests/e2e/fixtures/rem-fonts.html`;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./rem-fonts.ts"></script>',
    }),
  );
  await page.goto(url);
  const items = page.locator('.report-decoration > *');
  for (const [width, height, root] of sizes) {
    await page.setViewportSize({ width, height });
    await expect(items.nth(0)).toHaveCSS('font-size', `${root}px`);
    await expect(items.nth(1)).toHaveCSS('font-size', `${root * 1.125}px`);
    for (const selector of ['.report-card-title', '.design-preview-title']) {
      await expect(page.locator(selector)).toHaveCSS(
        'font-size',
        `${root * 1.25}px`,
      );
    }
    await expect(items.nth(2)).toHaveCSS('font-size', `${root * 1.5}px`);
    await expect(page.locator('.node-name')).toHaveCSS(
      'font-size',
      `${root * 0.875}px`,
    );
    await expect(page.locator('.graph-node strong')).toHaveCSS(
      'font-size',
      '14px',
    );
    for (const [id, text, size] of [
      ['tip', '默认提示', root * 0.875],
      ['fixed-tip', '固定提示', root * 17 / 16],
    ] as const) {
      const tip = page.locator('[data-side]').filter({ hasText: text });
      await page
        .locator(`#${id} [data-state]`)
        .hover({ position: { x: 8, y: 8 } });
      await expect(tip).toBeVisible();
      await expect(tip).toHaveCSS('font-size', `${size}px`);
      await page.mouse.move(0, 0);
      await expect(tip).toHaveCount(0);
    }
  }
  await page.getByRole('button', { name: '＋ 文字' }).click();
  await page.getByRole('button', { name: '＋ 图标' }).click();
  await expect(items.nth(3)).toHaveCSS('font-size', '52px');
  await expect(items.nth(4)).toHaveCSS('font-size', '78px');
  const size = page.getByLabel('文字字号倍率').last();
  await size.fill('1.375');
  await size.press('Tab');
  await expect(items.nth(3)).toHaveCSS('font-size', '71.5px');
  await size.clear();
  await size.press('Tab');
  await expect(items.nth(3)).toHaveCSS('font-size', '52px');

  const handle = page.locator('.resize-stick-br');
  await handle.scrollIntoViewIfNeeded();
  await expect(handle).toHaveCSS('width', '8px');
  const box = await handle.boundingBox();
  if (!box) throw new Error('无法测量右下角拖拽手柄');
  await page.mouse.move(box.x + 4, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + 34, box.y + 24, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('.resize')).toHaveCSS('width', '150px');
  await page.setViewportSize({ width: 3840, height: 2160 });
  for (const [label, root] of [
    ['调整基础字号与增长比例', 27],
    ['设置上限', 24],
  ] as const) {
    await page.getByRole('button', { name: label }).click();
    await expect(items.nth(1)).toHaveCSS('font-size', `${root * 1.125}px`);
    await expect(items.nth(2)).toHaveCSS('font-size', `${root * 1.5}px`);
    await expect(page.locator('.design-preview-title')).toHaveCSS(
      'font-size',
      `${root * 1.25}px`,
    );
    await expect(page.locator('.report-card-title')).toHaveCSS(
      'font-size',
      `${root * 1.25}px`,
    );
  }
});

test('应用启动时两个加载模板的标题均使用 REM', async ({ page }) => {
  for (const [file, scale] of [
    ['default-loading.html', 1.75],
    ['default-loading-antd.html', 1.875],
  ] as const) {
    const template = await readFile(
      new URL(
        `../../../../internal/vite-config/src/plugins/inject-app-loading/${
          file
        }`,
        import.meta.url,
      ),
      'utf8',
    );
    await page.setContent(
      `<!doctype html><body>${template.replace(
        '<%= VITE_APP_TITLE %>',
        '应用加载',
      )}</body>`,
    );
    for (const [width, height, root] of sizes) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('.title')).toHaveCSS(
        'font-size',
        `${root * scale}px`,
      );
    }
  }
});

test('图表坐标轴文字按实际 REM 绘制', async ({ page }) => {
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (
      text,
      x,
      y,
      maxWidth,
    ) {
      if (text === '甲') this.canvas.dataset.categoryFont = this.font;
      if (maxWidth === undefined) original.call(this, text, x, y);
      else original.call(this, text, x, y, maxWidth);
    };
  });
  const url = `${origin}/tests/e2e/fixtures/scale-graphics.html`;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./scale-graphics.ts"></script>',
    }),
  );
  await page.goto(url);
  for (const [width, height, root] of sizes) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () =>
        page
          .locator('canvas[data-category-font]')
          .first()
          .getAttribute('data-category-font', { timeout: 3000 }),
      )
      .toContain(`${String(root * 0.75)}px`);
  }
});
