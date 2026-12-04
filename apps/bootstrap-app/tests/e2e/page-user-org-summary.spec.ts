import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

test('组织用户列表、详情、范围切换与导出共用摘要', async ({ page }) => {
  const fixture = fileURLToPath(
    new URL('fixtures/page-user-org-summary.html', import.meta.url),
  );
  const fixtureUrl = `http://127.0.0.1:15666/@fs${fixture}`;
  let calls = 0;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.route('**/UiSetting/use/resolve**', (route) =>
    route.fulfill({ json: { successful: true, code: 0, data: null } }),
  );
  await page.route('**/rbac/authorizedOrgList**', (route) => {
    errors.push('展示时请求了组织候选树');
    return route.fulfill({ json: { successful: true, code: 0, data: [] } });
  });
  await page.route('**/rbac/loadUserAndOrgById**', (route) => {
    calls++;
    if (route.request().method() !== 'POST') errors.push('摘要请求未使用 POST');
    return route.fulfill({
      json: {
        successful: true,
        code: 0,
        data: {
          organizations: [
            { id: 'org-a', label: '测试组织', enable: true, status: 'Normal' },
            {
              id: 'org-export',
              label: '导出组织',
              enable: true,
              status: 'Normal',
            },
          ],
          users: [
            {
              id: 'user-a',
              label: '测试用户',
              enable: false,
              status: 'Freeze',
            },
            {
              id: 'user-export',
              label: '导出用户',
              enable: true,
              status: 'Normal',
            },
          ],
        },
      },
    });
  });
  await page.goto(fixtureUrl);
  const first = page.getByRole('row').filter({ hasText: '已授权记录' });
  await expect(first.getByText('测试组织', { exact: true })).toBeVisible();
  await expect(first.getByText('测试组织', { exact: true })).not.toHaveClass(
    /line-through/,
  );
  await expect(first.getByText('org-a', { exact: true })).toBeVisible();
  await expect(first.getByText('测试用户', { exact: true })).toHaveClass(
    /line-through/,
  );
  await expect(first.getByText('测试用户', { exact: true })).toHaveCSS(
    'text-decoration-line',
    'line-through',
  );
  await expect(first).not.toContainText('禁用');
  await expect(first).not.toContainText('冻结');
  await expect(first.getByText('user-a', { exact: true })).toBeVisible();
  const missing = page.getByRole('row').filter({ hasText: '未返回摘要' });
  await expect(missing.getByText('org-missing', { exact: true })).toBeVisible();
  await expect(
    missing.getByText('user-missing', { exact: true }),
  ).toBeVisible();
  expect(calls).toBe(1);
  await page.screenshot({ path: '/tmp/page-user-org-browser/list.png' });
  await first.getByRole('button', { name: '详情', exact: true }).click();
  const detail = page.getByRole('dialog');
  await expect(detail.getByText('测试组织', { exact: true })).toBeVisible();
  await expect(detail.getByText('测试用户', { exact: true })).toHaveClass(
    /line-through/,
  );
  await expect(detail.getByText('测试用户', { exact: true })).toHaveCSS(
    'text-decoration-line',
    'line-through',
  );
  await expect(detail.getByText('org-a', { exact: true })).toHaveCount(0);
  await detail.getByText('测试组织', { exact: true }).hover();
  await expect(
    page.getByRole('tooltip').filter({ hasText: 'org-a' }),
  ).toBeVisible();
  expect(calls).toBe(1);
  await page.screenshot({ path: '/tmp/page-user-org-browser/detail.png' });
  await detail.getByRole('button', { name: 'Close' }).click();
  await page.getByTestId('change-scope').click();
  await expect.poll(() => calls).toBe(2);
  await page.getByRole('button', { name: '导出', exact: true }).click();
  const exportDialog = page.getByRole('dialog');
  await expect(exportDialog.getByText('导出 Excel')).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await exportDialog.getByRole('button', { name: 'OK', exact: true }).click();
  const download = await downloadPromise;
  const downloadPath = await download.path();
  if (!downloadPath) throw new Error('导出文件不可用');
  const bytes = await readFile(downloadPath);
  const workbook = bytes.toString('utf8');
  for (const expected of [
    '组织名称',
    '组织 ID',
    '用户名称',
    '用户 ID',
    '导出组织',
    'org-export',
    '导出用户',
    'user-export',
    'org-missing',
  ])
    expect(workbook).toContain(expected);
  expect(calls).toBeGreaterThan(2);
  expect(errors).toEqual([]);
});

for (const variant of ['customer', 'supplier', 'channel', 'legal']) {
  test(`真实业务配置 ${variant} 的列表与详情`, async ({ page }) => {
    const fixture = fileURLToPath(
      new URL('fixtures/page-user-org-business.html', import.meta.url),
    );
    const fixtureUrl = `http://127.0.0.1:15666/@fs${fixture}?page=${variant}`;
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/page-user-org-business.html*', async (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: await readFile(fixture, 'utf8'),
      }),
    );
    await page.route('**/com.levin.oak.base/V1/api/**', (route) =>
      route.fulfill({ json: { successful: true, code: 0, data: [] } }),
    );
    await page.route('**/rbac/loadUserAndOrgById**', (route) =>
      route.fulfill({
        json: {
          successful: true,
          code: 0,
          data: {
            organizations: [
              {
                id: 'org-a',
                label: '测试组织',
                enable: true,
                status: 'Normal',
              },
            ],
            users: [
              {
                id: 'user-a',
                label: '测试用户',
                enable: true,
                status: 'Normal',
              },
            ],
          },
        },
      }),
    );
    await page.goto(fixtureUrl);
    const row = page.getByRole('row').filter({ hasText: '测试业务主体' });
    await expect(row.getByText('测试组织', { exact: true })).toBeVisible();
    await expect(row.getByText('org-a', { exact: true })).toBeVisible();
    await expect(row.getByText('测试用户', { exact: true })).toBeVisible();
    await row.getByRole('button', { name: '详情', exact: true }).click();
    const detail = page.getByRole('dialog');
    await expect(detail.getByText('测试组织', { exact: true })).toBeVisible();
    await expect(detail.getByText('测试用户', { exact: true })).toBeVisible();
    await detail.getByText('测试组织', { exact: true }).hover();
    await expect(
      page.getByRole('tooltip').filter({ hasText: 'org-a' }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });
}

for (const [description, label] of [
  ['短名称', '短名'],
  [
    '长名称',
    '这是一个用于验证超长组织名称不会超出详情栏位并保持提示位置靠近名称的测试组织名称',
  ],
] as const) {
  test(`详情提示锚定${description}并支持键盘聚焦`, async ({ page }) => {
    const fixture = fileURLToPath(
      new URL('fixtures/page-user-org-summary.html', import.meta.url),
    );
    const fixtureUrl = `http://127.0.0.1:15666/@fs${fixture}`;
    await page.route(fixtureUrl, async (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: await readFile(fixture, 'utf8'),
      }),
    );
    await page.route('**/UiSetting/use/resolve**', (route) =>
      route.fulfill({ json: { successful: true, code: 0, data: null } }),
    );
    await page.route('**/rbac/loadUserAndOrgById**', (route) =>
      route.fulfill({
        json: {
          successful: true,
          code: 0,
          data: {
            organizations: [
              { id: 'org-a', label, enable: true, status: 'Normal' },
            ],
            users: [
              {
                id: 'user-a',
                label: '测试用户',
                enable: false,
                status: 'Freeze',
              },
            ],
          },
        },
      }),
    );
    await page.goto(fixtureUrl);
    const row = page.getByRole('row').filter({ hasText: '已授权记录' });
    await expect(row.getByText(label, { exact: true })).toBeVisible();
    await row.getByRole('button', { name: '详情', exact: true }).click();
    const detail = page.getByRole('dialog');
    const anchor = detail.getByText(label, { exact: true }).locator('..');
    await anchor.hover();
    const tooltip = page.getByRole('tooltip').filter({ hasText: 'org-a' });
    await expect(tooltip).toBeVisible();
    const box = await anchor.boundingBox();
    const tip = await tooltip.boundingBox();
    const container = await anchor.locator('..').boundingBox();
    if (!box || !tip || !container) throw new Error('无法测量提示位置');
    expect(
      Math.abs(box.x + box.width / 2 - (tip.x + tip.width / 2)),
    ).toBeLessThan(12);
    expect(box.width).toBeLessThanOrEqual(container.width + 1);
    if (description === '短名称') expect(box.width).toBeLessThan(100);
    await page.mouse.move(0, 0);
    await anchor.focus();
    await expect(tooltip).toBeVisible();
    if (description === '短名称')
      await page.screenshot({
        path: '/tmp/page-user-org-browser/tooltip-near-name.png',
      });
  });
}
