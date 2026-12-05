import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

test('标准 CRUD 工具栏缩减留白且窄屏保持可访问', async ({ page }) => {
  const fixture = fileURLToPath(
    new URL('fixtures/page-user-org-summary.html', import.meta.url),
  );
  const fixtureUrl = `http://127.0.0.1:15667/@fs${fixture}`;
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.route('**/UiSetting/use/resolve**', (route) =>
    route.fulfill({ json: { data: null } }),
  );
  await page.goto(fixtureUrl);
  const section = page.locator('.vben-crud-list-section');
  const toolbar = section.locator('.vben-crud-list-toolbar');
  const table = section.locator('.vben-crud-table');
  await expect(table).toBeVisible();
  const metrics = await section.evaluate((element) => {
    const bar = element.querySelector('.vben-crud-list-toolbar') as HTMLElement;
    const tableElement = element.querySelector(
      '.vben-crud-table',
    ) as HTMLElement;
    const button = bar.querySelector('button') as HTMLElement;
    return {
      paddingTop: getComputedStyle(element).paddingTop,
      gap: getComputedStyle(bar).marginBottom,
      barHeight: bar.getBoundingClientRect().height,
      buttonHeight: button.getBoundingClientRect().height,
      tableGap:
        tableElement.getBoundingClientRect().top -
        bar.getBoundingClientRect().bottom,
    };
  });
  expect(metrics.paddingTop).toBe('12px');
  expect(metrics.gap).toBe('8px');
  expect(metrics.tableGap).toBe(8);
  expect(metrics.buttonHeight).toBe(32);
  expect(metrics.barHeight).toBe(32);
  await page.setViewportSize({ width: 380, height: 800 });
  await toolbar.evaluate((element) => {
    for (let i = 0; i < 4; i++) {
      const button = document.createElement('button');
      button.textContent = '附加操作';
      button.style.width = '140px';
      button.style.height = '32px';
      element.append(button);
    }
  });
  await expect(toolbar).toBeVisible();
  await expect(table).toBeVisible();
  const dimensions = await toolbar.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
    height: element.getBoundingClientRect().height,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(
    dimensions.clientWidth + 1,
  );
  expect(dimensions.height).toBeGreaterThan(32);
});
