import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:5678/common-search';
const pages = [
  'Area',
  'ArticleChannel',
  'BackendFixedJob',
  'DataMaskingSetting',
  'Dict',
  'Domain',
  'DomainSslCert',
  'FundExchangeRule',
  'JobPost',
  'MemberUser',
  'Notice',
  'Org',
  'PlatformDomain',
  'Role',
  'ServicePlugin',
  'Setting',
  'SimpleApi',
  'SimpleForm',
  'SimplePage',
  'Tenant',
  'TenantCustomMenu',
  'TrafficControlRule',
  'UiSetting',
  'UrlExAcl',
  'User',
];

test('既有 CRUD 页面按相同条件查询和导出，重置后移除旧条件', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', (response) => {
    if (!response.ok() && response.status() >= 400) errors.push(response.url());
  });
  const terms = ['001', '区域', '90071992547409931234'];
  const waitList = (
    resource: string,
    mode: 'initial' | 'query' | 'export' | 'reset',
  ) =>
    page.waitForResponse(
      (response) => {
        if (!response.url().endsWith('/__fixture__/search') || !response.ok())
          return false;
        const { path, params, headers } = response.request().postDataJSON();
        if (
          !path.endsWith('/' + resource + '/list') ||
          !params?.requireResultList
        )
          return false;
        if (mode === 'export') return Boolean(headers?.['X-Oak-Export-Page']);
        return mode === 'query'
          ? Boolean(params.containsNameOrIdList)
          : !params.containsNameOrIdList;
      },
      { timeout: mode === 'initial' ? 90000 : 10000 },
    );

  for (const resource of pages) {
    await test.step(resource, async () => {
      const initial = waitList(resource, 'initial');
      const name = resource
        .replaceAll(/[A-Z]/g, (ch) => '-' + ch.toLowerCase())
        .slice(1);
      if (resource === 'Area') await page.goto(origin);
      else await page.evaluate((name) => (window as any).openPage(name), name);
      await initial;
      const input = page
        .getByRole('textbox', { name: '名称或 ID', exact: true })
        .first();
      await expect(input).toBeVisible();
      await input.fill('001，区域 001 90071992547409931234');
      await input.press('Enter');
      const queried = waitList(resource, 'query');
      await page
        .getByRole('button', { name: /^查\s*询$/ })
        .first()
        .click();
      expect(
        (await queried).request().postDataJSON().params.containsNameOrIdList,
      ).toEqual(terms);
      const exp = page
        .getByRole('button', { name: '导出', exact: true })
        .first();
      await expect(exp).toBeVisible();
      const exporting = waitList(resource, 'export');
      await exp.click();
      expect(
        (await exporting).request().postDataJSON().params.containsNameOrIdList,
      ).toEqual(terms);
      const dialog = page.getByRole('dialog').last();
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole('checkbox', { name: '名称或 ID' }),
      ).toHaveCount(0);
      const download = page.waitForEvent('download', { timeout: 10000 });
      const data = waitList(resource, 'export');
      await dialog
        .getByRole('button', { name: /OK|确\s*定/ })
        .last()
        .click();
      expect(
        (await data).request().postDataJSON().params.containsNameOrIdList,
      ).toEqual(terms);
      expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
      await expect(dialog).not.toBeVisible();
      const reset = waitList(resource, 'reset');
      await page
        .getByRole('button', { name: /^重\s*置$/ })
        .first()
        .click();
      await reset;
      await expect(
        page.getByRole('button', { name: '清空名称或 ID' }),
      ).toHaveCount(0);
    });
  }
  expect(errors).toEqual([]);
});

test('菜单只从授权树按名称、拼音或 ID 多值筛选，保留祖先', async ({ page }) => {
  await page.goto(origin + '?page=menu');
  const input = page.getByRole('textbox', { name: '菜单名称或 ID' });
  await expect(input).toBeVisible({ timeout: 60000 });
  await input.fill('00123，yhgl');
  await expect(
    page.getByRole('cell', { name: '区域管理', exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole('cell', { name: '用户管理', exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: /系统/ }).first()).toBeVisible();
  await expect(page.getByText('菜单管理', { exact: true })).toHaveCount(0);
  await input.fill('菜单管理');
  await expect(
    page.getByRole('cell', { name: '菜单管理', exact: true }).first(),
  ).toBeVisible();
  await input.clear();
  await expect(input).toHaveValue('');
});

test('没有列表权限的普通账号不能查询或导出', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/__fixture__/search'))
      calls.push(request.url());
  });
  await page.goto(origin + '?actor=reader');
  await expect(page.getByRole('button', { name: '刷新' })).toBeVisible({
    timeout: 60000,
  });
  await expect(page.getByRole('textbox', { name: '名称或 ID' })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: '导出', exact: true }),
  ).toHaveCount(0);
  expect(calls).toEqual([]);
});
