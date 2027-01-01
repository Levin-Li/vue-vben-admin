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

test('报表设计器在窄屏、常规和宽屏保持样式、数据集、画布上下展开', async ({ page }) => {
  // 在同一设计中往返切换宽度，不应需要手动展开或改成左右分栏。
  page.setDefaultNavigationTimeout(60_000);
  await openLengthFixture(page, 'report-sample');
  const editor = page.getByTestId('report-design-editor');
  await expect(editor).toBeVisible({ timeout: 30_000 });
  const style = editor.locator('.design-properties');
  const sources = editor.locator('.design-sources');
  const canvas = editor.locator('.design-canvas');

  for (const width of [720, 1200, 1920, 720]) {
    await resizeDesign(page, width, 16);
    await expect(editor.locator('.panel-switch')).toHaveCount(0);
    await expect(style.getByText('页面样式', { exact: true })).toBeVisible();
    await expect(style.getByRole('button', { name: '打印模板' })).toBeVisible();
    await expect(sources.getByText('报表数据集', { exact: true })).toBeVisible();
    await expect(canvas.getByText('报表内容', { exact: true })).toBeVisible();

    // 三块同时可见还不够，必须依次在上一块下方。
    const [top, middle, bottom] = await Promise.all([
      style.boundingBox(),
      sources.boundingBox(),
      canvas.boundingBox(),
    ]);
    expect(top!.y + top!.height).toBeLessThanOrEqual(middle!.y);
    expect(middle!.y + middle!.height).toBeLessThanOrEqual(bottom!.y);
  }
});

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
