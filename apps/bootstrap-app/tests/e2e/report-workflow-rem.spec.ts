import type { Page } from '@playwright/test';

import process from 'node:process';

import { expect, test } from '@playwright/test';

const origin = process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669';
const fixtureUrl = `${origin}/tests/e2e/fixtures/interface-scale.html`;

async function openLengthFixture(page: Page, file: string) {
  page.setDefaultTimeout(15_000);
  const url = fixtureUrl.replace('interface-scale.html', `${file}.html`);
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><div id="app"></div><script type="module" src="./${file}.ts"></script>`,
    }),
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
}

const desktopSizes = [
  [1920, 16],
  [2560, 20],
  [3840, 28],
  [7680, 52],
] as const;
async function resizeDesign(page: Page, width: number, root: number) {
  await page.setViewportSize({ width, height: (width * 9) / 16 });
  await page.evaluate(
    (size) =>
      document.documentElement.style.setProperty(
        'font-size',
        `${size}px`,
        'important',
      ),
    root,
  );
  await expect(page.locator('html')).toHaveCSS('font-size', `${root}px`);
}

test('四档报表编辑保留旧设计单位并同步预览', async ({ page }) => {
  await openLengthFixture(page, 'report-sample');
  const input = page.getByLabel('页面内边距', { exact: true });
  const preview = page.locator('.design-canvas').first();
  await expect(input).toHaveValue('0.75', { timeout: 20_000 });
  for (const [width, root] of desktopSizes) {
    await resizeDesign(page, width, root);
    for (const rem of [1.125, 0, 0.75]) {
      await input.fill(String(rem));
      await input.press('Tab');
      await expect(preview).toHaveCSS('padding-left', `${rem * root}px`);
      await expect(
        page.locator('.design-properties .report-pixels').first(),
      ).toHaveText(`≈${rem * root}px`);
    }
    await page.getByLabel('图表默认内边距设置', { exact: true }).click();
    const radius = page.getByLabel('图表默认圆角', { exact: true });
    await radius.fill('0.875');
    await radius.press('Tab');
    await expect(
      page.locator('.design-canvas .design-preview-card').first(),
    ).toHaveCSS('border-top-left-radius', `${root * 0.875}px`);
    await page.getByText('页面样式', { exact: true }).first().click();
  }
});

test('四档流程树节点、缩放按钮及发起列表滚动宽度', async ({ page }) => {
  await openLengthFixture(page, 'workflow-lengths');
  const first = page.locator('.flow-node').first();
  await expect(first).toBeVisible({ timeout: 20_000 });
  await page.locator('.ant-select-selector').first().click();
  await page.getByText('申请审核 · 资料审核', { exact: true }).first().click();
  await expect(page.getByText('申请甲', { exact: true })).toBeVisible();
  for (const [width, root] of desktopSizes) {
    await resizeDesign(page, width, root);
    await expect(first).toHaveCSS('width', `${root * 13.25}px`);
    await expect(first.locator('.node-name')).toHaveCSS(
      'font-size',
      `${root * 0.875}px`,
    );
    const plus = page.getByLabel('放大流程图');
    await expect(plus).toHaveCSS('width', `${root * 1.75}px`);
    await expect(page.locator('.ant-table table').first()).toHaveCSS(
      'width',
      `${Math.round((root * 500) / 16)}px`,
    );
    await plus.click();
    await expect
      .poll(() => first.evaluate((el) => el.getBoundingClientRect().width))
      .toBeCloseTo(root * 13.25 * 1.1, 0);
    await page.getByLabel('缩小流程图').click();
    await expect
      .poll(() => first.evaluate((el) => el.getBoundingClientRect().width))
      .toBeCloseTo(root * 13.25, 0);
    await expect
      .poll(() =>
        page
          .locator('.flow-connector')
          .first()
          .evaluate((el) => getComputedStyle(el, '::before').width),
      )
      .toBe('1px');
  }
});
