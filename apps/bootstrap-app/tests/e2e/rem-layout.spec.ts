import process from 'node:process';

import { expect, test } from '@playwright/test';

const origin = process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669';

test('不同视口下图表、卡片留白和打印弹窗只缩放一次', async ({ page }) => {
  const url = `${origin}/tests/e2e/fixtures/rem-layout.html`;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./rem-layout.ts"></script>',
    }),
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#fixed canvas').first()).toBeVisible({
    timeout: 45_000,
  });
  async function sample(width: number, height: number, root: number, zoom = 1) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('html')).toHaveCSS('font-size', `${root}px`);
    await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
    const unit = root * zoom;
    for (const [id, rem] of Object.entries({
      automatic: 16.25,
      standalone: 16.25,
      preview: 11.25,
      minimum: 7.5,
      fixed: 19,
      maximum: 22.5,
    })) {
      const plot = page.locator(`#${id} canvas`).first();
      await expect
        .poll(
          async () => {
            const box = await plot.boundingBox();
            return Math.abs((box?.height ?? 0) - unit * rem);
          },
          { message: `${id} @ ${width}` },
        )
        .toBeLessThanOrEqual(zoom + 0.1);
    }
    for (const id of ['fixed', 'maximum', 'minimum', 'automatic']) {
      const card = page.locator(`#${id} .report-card`);
      await expect
        .poll(() =>
          card.evaluate((e) =>
            Math.max(
              e.scrollWidth - e.clientWidth,
              e.scrollHeight - e.clientHeight,
            ),
          ),
        )
        .toBeLessThanOrEqual(1);
    }
    const reserve = await page.locator('#fixed').evaluate((el) => {
      const card = el.querySelector('.report-card');
      const canvas = el.querySelector('canvas');
      if (!card || !canvas) throw new Error('未绘制折线图');
      return (
        card.getBoundingClientRect().height -
        canvas.getBoundingClientRect().height
      );
    });
    expect(Math.abs(reserve - 6.25 * unit)).toBeLessThanOrEqual(zoom + 0.1);
    await page.getByRole('button', { name: '打印模板' }).click();
    const dialog = page.locator('.ant-modal-content:visible').last();
    await expect(dialog).toBeVisible();
    await expect
      .poll(async () =>
        dialog.evaluate(
          (el, expected) => {
            const b = el.getBoundingClientRect();
            return Math.max(
              -b.left,
              -b.top,
              b.right - innerWidth,
              b.bottom - innerHeight,
              Math.abs(b.width - expected),
            );
          },
          Math.min(52.5 * unit, width - 2 * unit),
        ),
      )
      .toBeLessThanOrEqual(2);
    await dialog.locator('.ant-modal-close').click();
    await expect(dialog).toBeHidden();
  }
  for (const [w, h, root] of [
    [1366, 768, 16],
    [1920, 1080, 16],
    [2560, 1440, 20],
    [3440, 1440, 20],
    [3840, 2160, 28],
    [5120, 2880, 36],
    [7680, 4320, 52],
  ] as const)
    await sample(w, h, root);
  // 历史自由画布不改变原坐标。固定网格标题增高时，预留空间按实际标题高度增加。
  await expect(page.locator('#canvas .report-card')).toHaveCSS(
    'height',
    '320px',
  );
  const title = page.locator('#fixed .report-card-title');
  await title.evaluate((el) => {
    el.style.minHeight = '6rem';
  });
  await expect
    .poll(async () => {
      const box = await page.locator('#fixed canvas').first().boundingBox();
      return box?.height ?? 0;
    })
    .toBeLessThan(18 * 52);
  await expect
    .poll(() =>
      page
        .locator('#fixed .report-card')
        .evaluate((el) => el.scrollHeight - el.clientHeight),
    )
    .toBeLessThanOrEqual(1);
  await title.evaluate((el) => {
    el.style.removeProperty('min-height');
  });
  await page.getByText('调整比例', { exact: true }).click();
  await sample(3840, 2160, 27);
  await page.getByText('设置上限', { exact: true }).click();
  await sample(3840, 2160, 24);
  for (const label of ['自动', '自定义']) {
    await page.locator('.ant-select[aria-label="界面缩放模式"]').click();
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
      .filter({ hasText: `界面${label}` })
      .click();
    if (label === '自动') await sample(3840, 2160, 18, 1.3);
    else {
      const pct = page.getByLabel('自定义百分比');
      await pct.fill('150');
      await pct.press('Enter');
      await page.keyboard.press('Escape');
      await sample(3840, 2160, 18, 1.5);
    }
  }
});
