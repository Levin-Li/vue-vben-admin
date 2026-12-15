import type { BrowserContext } from '@playwright/test';

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { chromium, expect, test } from '@playwright/test';

const binary = process.env.LEVIN_NATIVE_TEST_BINARY;
const fixture = fileURLToPath(
  new URL('fixtures/interface-scale.html', import.meta.url),
);
const extension = fileURLToPath(
  new URL('fixtures/native-zoom-test-extension/', import.meta.url),
);
const fixtureUrl = `${process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669'}/@fs${fixture}`;

test('浏览器自身缩放与应用倍率组合时不误判设备像素', async () => {
  test.skip(!binary, '需显式指定隔离测试浏览器的可执行文件');
  const profile = await mkdtemp(join(tmpdir(), 'levin-nativezoom-test-'));
  let context: BrowserContext | undefined;
  try {
    context = await chromium.launchPersistentContext(profile, {
      executablePath: binary,
      headless: true,
      viewport: { width: 1920, height: 1080 },
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
      ],
    });
    let worker = context.serviceWorkers()[0];
    if (!worker)
      worker = await context.waitForEvent('serviceworker', { timeout: 20_000 });
    const page = await context.newPage();
    await page.route(fixtureUrl, async (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: await readFile(fixture, 'utf8'),
      }),
    );
    await page.goto(fixtureUrl);
    await expect(page.locator('.ant-select-selection-item').first()).toHaveText(
      '界面不缩放',
    );
    await page.locator('.ant-select[aria-label="界面缩放模式"]').click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').filter({hasText:/^界面自动缩放/}).click();
    await page.bringToFront();
    const factor = await worker.evaluate(async () => {
      const api = (globalThis as any).chrome;
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      await api.tabs.setZoom(tab.id, 1.25);
      return api.tabs.getZoom(tab.id) as Promise<number>;
    });
    expect(factor).toBe(1.25);
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1536);
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.style.getPropertyValue(
            '--admin-interface-scale',
          ),
        ),
      )
      .toBe('1');
    await page.setViewportSize({ width: 3840, height: 2160 });
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(3072);
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.style.getPropertyValue(
            '--admin-interface-scale',
          ),
        ),
      )
      .toBe('1.18');
    await page.setViewportSize({ width: 2880, height: 1620 });
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.style.getPropertyValue(
            '--admin-interface-scale',
          ),
        ),
      )
      .toBe('1.06');
    await page.locator('.ant-select[aria-label="界面缩放模式"]').click();
    await page
      .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
      .last()
      .locator('.ant-select-item-option-content')
      .filter({ hasText: /^界面自定义缩放/ })
      .click();
    const slider = page.getByRole('slider', { name: '自定义比例' });
    await expect(slider).toBeVisible();
    await slider.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Escape');
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.style.getPropertyValue(
            '--admin-interface-scale',
          ),
        ),
      )
      .toBe('1.2');
    await page.getByRole('button', { name: '打开弹窗' }).click();
    const viewport = await page.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
    }));
    await expect
      .poll(async () => {
        const box = await page.locator('.ant-modal').boundingBox();
        return box
          ? Math.max(
              0,
              -box.x,
              box.x + box.width - viewport.width,
              -box.y,
              box.y + box.height - viewport.height,
            )
          : Infinity;
      })
      .toBeLessThanOrEqual(1);
  } finally {
    await context?.close();
    await rm(profile, { recursive: true, force: true });
  }
});
