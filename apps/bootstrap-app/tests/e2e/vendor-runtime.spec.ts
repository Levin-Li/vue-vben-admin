import { readFileSync } from 'node:fs';
import process from 'node:process';

import { expect, test } from '@playwright/test';

const screens = [
  [1920, 16],
  [2560, 20],
  [3840, 28],
  [7680, 52],
] as const;
test.beforeEach(async ({ page }, info) => {
  if (info.title.includes('表头拖动')) return;
  const url = `${
    process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669'
  }/tests/e2e/fixtures/vendor-runtime.html`;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!DOCTYPE html><div id="app"></div><script type="module" src="./vendor-runtime.ts"></script>',
    }),
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#top')).toBeVisible({ timeout: 20_000 });
  await page.addStyleTag({
    content: '*{transition:none!important;animation-duration:0s!important}',
  });
});
for (const [width, root] of screens) {
  test(`${width} Tippy 四向箭头、间距及显式覆盖`, async ({ page }) => {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    await page.evaluate(
      (n) =>
        document.documentElement.style.setProperty(
          'font-size',
          `${n}px`,
          'important',
        ),
      root,
    );
    for (const side of ['top', 'bottom', 'left', 'right', 'custom']) {
      const trigger = page.locator(`#${side}`);
      await trigger.hover();
      const box = page
        .locator('.tippy-box[data-state=visible]')
        .filter({ hasText: side });
      await expect(box).toBeVisible();
      const arrow = box.locator('.tippy-arrow');
      if (side === 'custom') {
        await expect(arrow).toHaveCount(0);
        await expect(box).toHaveCSS('max-width', '190px');
      } else {
        await expect(arrow).toHaveCSS('width', `${root}px`);
        await expect(box).toHaveCSS('max-width', `${(root * 350) / 16}px`);
        await expect
          .poll(() =>
            arrow.evaluate(
              (el, d) =>
                Number.parseFloat(
                  getComputedStyle(el, '::before').getPropertyValue(
                    `border-${d}-width`,
                  ),
                ),
              side,
            ),
          )
          .toBe(root / 2);
      }
      await expect
        .poll(async () => {
          const a = await trigger.boundingBox();
          const b = await box.boundingBox();
          if (!a || !b) return 1000;
          let gap = a.y - b.y - b.height;
          if (side === 'left') gap = a.x - b.x - b.width;
          if (side === 'right') gap = b.x - a.x - a.width;
          if (side === 'bottom') gap = b.y - a.y - a.height;
          return Math.abs(gap - (side === 'custom' ? 14 : (root * 10) / 16));
        })
        .toBeLessThan(1.1);
      await page.mouse.move(0, 0);
      await expect(box).toHaveCount(0);
    }
  });
  test(`${width} 虚拟列表末项、键盘、分页、弹窗和拖动热区`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    await page.evaluate(
      (n) =>
        document.documentElement.style.setProperty(
          'font-size',
          `${n}px`,
          'important',
        ),
      root,
    );
    await expect(page.locator('.ant-table-resize-handle')).toHaveCSS(
      'width',
      `${root}px`,
    );
    await expect(page.locator('.ant-table-resize-handle-line')).toHaveCSS(
      'width',
      '1px',
    );
    await expect(page.locator('.ant-qrcode')).toHaveCSS(
      'width',
      `${root * 10.5}px`,
    );
    await expect(page.locator('.ant-pagination-item').first()).toHaveCSS(
      'height',
      `${root * 2}px`,
    );
    await page.locator('.ant-pagination-item-2').click();
    await expect(page.locator('.ant-pagination-item-2')).toHaveClass(/active/);
    for (const id of ['long', 'auto', 'tree', 'fixed']) {
      const control = page.locator(`#${id}`);
      await control.click({ force: true });
      const holder = page
        .locator('.ant-select-dropdown:visible')
        .locator(
          id === 'tree'
            ? '.ant-select-tree-list-holder'
            : '.rc-virtual-list-holder',
        )
        .first();
      await expect(holder).toHaveCSS(
        'max-height',
        `${id === 'fixed' ? 144 : root * 16}px`,
      );
      if (id === 'long' || id === 'tree') {
        const item = page
          .getByText('item-119', { exact: true })
          .filter({ visible: true })
          .first();
        await holder.hover();
        for (let i = 0; i < 8 && !(await item.isVisible()); i++) {
          await page.mouse.wheel(0, root * 250);
          await page.waitForTimeout(90);
        }
        await expect(item).toBeInViewport();
        await item.click();
        await expect(
          control.locator(
            'xpath=ancestor::*[contains(@class,"ant-select-selector")][1]',
          ),
        ).toContainText('item-119');
        if (id === 'long') {
          await page.locator('.ant-select-allow-clear').hover();
          await page.locator('.ant-select-clear').first().click();
          await control.click({ force: true });
          await control.press('ArrowDown');
          await control.press('Enter');
          await expect(
            page.locator('.ant-select-selection-item').first(),
          ).toContainText('item-');
        }
      }
      await page.keyboard.press('Escape');
    }
    await page.locator('.ant-picker').click();
    await expect(
      page
        .locator('.ant-picker-dropdown:visible .ant-picker-next-icon')
        .first(),
    ).toHaveCSS('width', `${(root * 7) / 16}px`);
    await page.keyboard.press('Escape');
    await page
      .locator('.ant-pagination-options-size-changer .ant-select-selector')
      .click();
    await expect(
      page.locator('.ant-select-dropdown:visible .ant-select-item').first(),
    ).toBeInViewport();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /弹\s*窗/ }).click();
    await expect(page.locator('.ant-modal')).toHaveCSS(
      'width',
      `${root * 32.5}px`,
    );
    await page.keyboard.press('Escape');
  });
}

test('表头拖动在四档分辨率下按逻辑宽度更新', async ({ page }) => {
  const url = `${
    process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669'
  }/tests/e2e/fixtures/page-display-rem.html`;
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: readFileSync(
        new URL('fixtures/page-display-rem.html', import.meta.url),
        'utf8',
      ),
    }),
  );
  await page.route('**/V1/api/**', (r) =>
    r.fulfill({ json: { code: 0, success: true, successful: true, data: [] } }),
  );
  for (const [width, root] of screens) {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const handle = page
      .locator('.vben-crud-table th .ant-table-resize-handle')
      .first();
    await expect(handle).toBeVisible({ timeout: 10_000 });
    const zoom = width / 1920;
    await page.evaluate((z) => {
      document.documentElement.style.zoom = String(z);
      document.documentElement.style.setProperty(
        'font-size',
        '16px',
        'important',
      );
    }, zoom);
    await page.waitForTimeout(400);
    const header = handle.locator('xpath=ancestor::th[1]');
    const old = await header.evaluate((e) => e.getBoundingClientRect().width);
    const pos = await handle.boundingBox();
    if (!pos) throw new Error('拖动手柄不可见');
    const x = pos.x + pos.width / 2;
    const y = pos.y + pos.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 40 * zoom, y, { steps: 5 });
    await page.mouse.up();
    await expect
      .poll(
        async () =>
          Math.abs(
            (await header.evaluate((e) => e.getBoundingClientRect().width)) -
              old +
              40 * zoom,
          ),
        { message: `${width} ${root} ${old}` },
      )
      .toBeLessThan(3 * zoom);
  }
});
