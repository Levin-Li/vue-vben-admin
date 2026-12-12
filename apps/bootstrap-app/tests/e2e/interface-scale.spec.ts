import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const fixture = fileURLToPath(
  new URL('fixtures/interface-scale.html', import.meta.url),
);
const fixtureUrl = `${process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669'}/@fs${fixture}`;

test('手机和电脑均可调整不同用户的界面大小', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(fixtureUrl);
    for (let i = 0; i < 2; i++) {
      const select = page
        .locator('[aria-label="界面大小"] .ant-select')
        .first();
      await expect(select).toBeVisible();
      await select.click();
      await page.getByText('110%', { exact: true }).last().click();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.style.zoom))
        .toBe('1.1');
      await page.getByRole('button', { name: '切换用户' }).click();
    }
  }
});

test('视口变化、手动选择、刷新、用户切换与弹窗', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await expect(page.getByText('自动 100%')).toBeVisible();
  await page.setViewportSize({ width: 2304, height: 1296 });
  await expect(page.getByText('自动 120%')).toBeVisible();
  expect(
    await page.evaluate(() => ({
      width: innerWidth,
      zoom: document.documentElement.style.zoom,
    })),
  ).toEqual({ width: 2304, zoom: '1.2' });
  await page.locator('.ant-select').click();
  await page.getByText('150%', { exact: true }).last().click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await page.getByRole('button', { name: '打开弹窗' }).click();
  const modal = page.locator('.ant-modal');
  await expect(modal).toBeVisible();
  const box = await modal.boundingBox();
  if (!box) throw new Error('弹窗不可见');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(2304);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: '切换用户' }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.2');
  await page.getByRole('button', { name: '切换用户' }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: '打开弹窗' }).click();
  await expect
    .poll(async () => {
      const box = await page.locator('.ant-modal').boundingBox();
      return box
        ? Math.max(
            0,
            -box.x,
            box.x + box.width - 1280,
            -box.y,
            box.y + box.height - 720,
          )
        : Infinity;
    })
    .toBeLessThanOrEqual(1);
  await page.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.setViewportSize({ width: 2304, height: 1296 });
  await page.locator('.ant-select').click();
  await page.getByText('自动 120%', { exact: true }).last().click();
  await page.setViewportSize({ width: 3840, height: 2160 });
  await expect(page.locator('.ant-select-selection-item')).toHaveText(
    '自动 150%',
  );
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator('.ant-select-selection-item')).toHaveText(
    '自动 100%',
  );
  await expect(page.getByText('测试数据')).toBeVisible();
});

test.describe('高像素密度屏幕', () => {
  test.use({ deviceScaleFactor: 2 });
  test('相同 CSS 视口不会因物理像素密度重复放大', async ({ page }) => {
    await page.route(fixtureUrl, async (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: await readFile(fixture, 'utf8'),
      }),
    );
    await page.goto(fixtureUrl);
    await expect(page.locator('.ant-select-selection-item')).toHaveText(
      '自动 100%',
    );
    expect(
      await page.evaluate(() => ({
        dpr: devicePixelRatio,
        width: innerWidth,
        zoom: document.documentElement.style.zoom,
      })),
    ).toEqual({ dpr: 2, width: 1920, zoom: '1' });
  });
});

test('重复尺寸事件不会反复写入全局样式', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await expect(page.locator('.ant-select-selection-item')).toHaveText(
    '自动 100%',
  );
  const writes = await page.evaluate(async () => {
    let count = 0;
    const observer = new MutationObserver((changes) => {
      count += changes.length;
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-admin-interface-scale'],
    });
    for (let i = 0; i < 50; i++) window.dispatchEvent(new Event('resize'));
    await new Promise<void>((resolve) => setTimeout(resolve, 200));
    observer.disconnect();
    return count;
  });
  expect(writes).toBe(0);
});

test('放大状态重复尺寸事件仍不会重复写入', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await page.locator('.ant-select').click();
  await page.getByText('150%', { exact: true }).last().click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  const writes = await page.evaluate(async () => {
    let count = 0;
    const observer = new MutationObserver((changes) => {
      count += changes.length;
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-admin-interface-scale'],
    });
    for (let i = 0; i < 50; i++) window.dispatchEvent(new Event('resize'));
    await new Promise<void>((resolve) => setTimeout(resolve, 200));
    observer.disconnect();
    return count;
  });
  expect(writes).toBe(0);
});

test('偏好无法写入时提示用户且当前调整仍生效', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
  });
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await page.locator('.ant-select').click();
  await page.getByText('120%', { exact: true }).last().click();
  await expect(
    page.getByText('无法保存界面大小，刷新后可能恢复默认'),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.2');
});

test('视口变化事件突发时只合并应用最终倍率', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1');
  const result = await page.evaluate(async () => {
    let count = 0;
    const observer = new MutationObserver((changes) => {
      count += changes.length;
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-admin-interface-scale'],
    });
    for (let i = 1; i <= 50; i++) {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: 1920 + (384 * i) / 50,
      });
      Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        value: 1080 + (216 * i) / 50,
      });
      window.dispatchEvent(new Event('resize'));
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 250));
    observer.disconnect();
    return { count, zoom: document.documentElement.style.zoom };
  });
  expect(result.zoom).toBe('1.2');
  expect(result.count).toBeLessThanOrEqual(4);
});
