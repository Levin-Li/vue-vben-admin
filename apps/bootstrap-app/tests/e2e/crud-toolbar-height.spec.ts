import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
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
  await page.route('**/rbac/loadUserAndOrgById**', (route) =>
    route.fulfill({
      json: {
        successful: true,
        code: 0,
        data: { organizations: [], users: [] },
      },
    }),
  );
  await page.goto(fixtureUrl);
});

test('标准 CRUD 工具栏缩减留白且窄屏保持可访问', async ({ page }) => {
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

test('列设置自动保存，刷新保留，恢复默认清除偏好', async ({ page }) => {
  const open = page.getByRole('button', { name: '列设置', exact: true });
  const panel = page.locator('.vben-crud-column-popover:visible');
  const rows = panel.locator('[data-column-key]');
  const reset = panel.getByRole('button', { name: '恢复默认' });
  const headers = page
    .locator('.vben-crud-table thead th:visible')
    .filter({ hasText: /名称|组织|用户/ });
  const preference = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) =>
        k.startsWith('vben:crud-table-columns:'),
      );
      return key ? JSON.parse(localStorage.getItem(key)!) : null;
    });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open.click();
  await expect(
    panel.getByText('调整后自动保存，仅在当前浏览器生效。'),
  ).toBeVisible();
  await expect(rows).toHaveCount(3);
  await panel.getByRole('button', { name: '下移名称' }).click();
  await expect(headers).toHaveText([/组织/, /名称/, /用户/]);
  expect((await preference()).orderedKeys).toEqual([
    'businessOrgId',
    'name',
    'businessUserId',
  ]);
  await expect(
    panel.getByRole('button', { name: /取\s*消|保\s*存/ }),
  ).toHaveCount(0);
  await panel.getByRole('button', { name: '上移名称' }).click();
  await expect(headers).toHaveText([/名称/, /组织/, /用户/]);
  await rows.first().dragTo(rows.last());
  await expect(headers).toHaveText([/组织/, /用户/, /名称/]);
  expect((await preference()).orderedKeys).toEqual([
    'businessOrgId',
    'businessUserId',
    'name',
  ]);
  await rows.first().getByRole('checkbox').click();
  await expect(headers).toHaveText([/用户/, /名称/]);
  await open.click();
  await expect(panel).toBeHidden();
  await expect(headers).toHaveText([/用户/, /名称/]);
  await page.reload();
  await expect(headers).toHaveText([/用户/, /名称/]);
  await open.click();
  await panel.getByText('全部显示').click();
  await expect(headers).toHaveText([/组织/, /用户/, /名称/]);
  expect((await preference()).hiddenKeys).toEqual([]);
  await reset.click();
  await expect(reset).toBeDisabled();
  expect(await preference()).toBeNull();
  await page.reload();
  await expect(headers).toHaveText([/名称/, /组织/, /用户/]);
  expect(errors).toEqual([]);
});
