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

test('域名耗时操作按行禁用，取消、失败及成功后恢复', async ({ page }) => {
  const calls: string[] = [];
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/__fixture__/search', async (route) => {
    const { path } = route.request().postDataJSON();
    if (!path.endsWith('/Domain/list')) return route.continue();
    const items = ['one', 'two'].map((id) => ({
      id, name: id + '.example', enable: true, emailReceivingEnabled: id === 'two',
      domainExpiredTime: '2020-01-01',
    }));
    await route.fulfill({ json: { items, totals: 2 } });
  });
  await page.route('**/__fixture__/domain-action', async (route) => {
    const { id } = route.request().postDataJSON();
    calls.push(id);
    if (id === 'one') await waiting;
    await route.fulfill({ status: id === 'two' ? 500 : 200, json: { ready: true } });
  });
  await page.goto(origin + '?page=domain');
  const row = (id: string) => page.locator('tr[data-row-key="' + id + '"]').first();
  const button = (id: string, name: string) => row(id).getByRole('button', { name, exact: true });
  const check = button('one', '检查邮件接收');
  await expect(check).toBeVisible({ timeout: 60_000 });
  await check.evaluate((node: HTMLButtonElement) => { node.click(); node.click(); });
  await expect(check).toHaveAttribute('aria-busy', 'true');
  expect(await check.evaluate((node) => getComputedStyle(node, '::after').animationName)).toContain('crud-request');
  for (const name of ['检查邮件接收', '开启邮件接收', '同步状态', '续期域名'])
    await expect(button('one', name)).toBeDisabled();
  await expect(button('one', '域名解析')).toBeEnabled();
  await button('two', '检查邮件接收').click();
  await expect.poll(() => calls).toEqual(['one', 'two']);
  await expect(button('two', '同步修复邮件接收')).toBeEnabled();
  release();
  await expect(check).toBeEnabled();
  // 两次检查均弹出结果，依次关闭，避免遮住后续列表操作。
  const results = page.getByRole('dialog').filter({ hasText: '检查邮件接收' });
  await expect(results).toHaveCount(2);
  for (const remaining of [1, 0]) {
    await results.last().getByRole('button', { name: /确\s*认/ }).click();
    await expect(results).toHaveCount(remaining);
  }
  await button('one', '续期域名').click();
  await page.locator('.ant-modal-confirm').getByRole('button', { name: /取\s*消/ }).click();
  await expect(check).toBeEnabled();
  expect(calls).toEqual(['one', 'two']);
});

test('岗位管理先展示租户，编码按实体字段升降序查询', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (entry) => {
    if (entry.type() === 'error') errors.push(entry.text());
  });
  await page.goto(origin + '?page=job-post');
  const input = page
    .getByRole('textbox', { name: '名称或 ID', exact: true })
    .first();
  await expect(input).toBeVisible({ timeout: 90_000 });
  const tenant = page.locator('.vben-crud-search-form').getByText('全部归属租户', { exact: true });
  await expect(tenant).toBeVisible();
  expect((await tenant.boundingBox())!.x).toBeLessThan(
    (await input.boundingBox())!.x,
  );
  const column = page
    .locator('th.ant-table-column-has-sorters')
    .filter({ hasText: '编码' })
    .first();
  await expect(column).toBeVisible();
  for (const direction of ['Asc', 'Desc']) {
    const response = page.waitForResponse(
      (res) => {
        if (!res.url().endsWith('/__fixture__/search') || !res.ok())
          return false;
        const { path, params } = res.request().postDataJSON();
        return (
          path.endsWith('/JobPost/list') &&
          params.orderBy === 'code' &&
          params.orderDir === direction
        );
      },
      { timeout: 10_000 },
    );
    await column.click();
    await response;
  }
  expect(errors).toEqual([]);
});

test('开票申请隐藏查询标题，全部选项清除状态', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.url());
  });
  const panel = page.locator('.vben-crud-search-form');
  const status = panel.getByRole('group', { name: '开票状态', exact: true });
  const query = async () => {
    const pending = page.waitForRequest((req) =>
      req.url().endsWith('/__fixture__/search') &&
      Boolean(req.postDataJSON().params?.requireResultList),
    );
    await panel.getByRole('button', { name: /^查\s*询$/ }).click();
    return (await pending).postDataJSON().params;
  };
  await page.goto(origin + '?page=electronic-invoice');
  await expect(panel.getByText('全部归属租户')).toBeVisible({ timeout: 60000 });
  await expect(panel.getByPlaceholder('请输入申请号')).toBeVisible();
  await expect(panel.locator('.ant-form-item-label')).toHaveCount(0);
  const more = panel.getByRole('button', { name: /展\s*开/ });
  if (await more.isVisible()) await more.click();
  await expect(status.getByText('全部开票状态')).toBeVisible();
  await status.click({ timeout: 8000 });
  const options = page.locator('.ant-select-dropdown:visible .ant-select-item-option-content');
  await expect(options.first()).toHaveText('全部开票状态');
  await options.filter({ hasText: /^草稿$/ }).click({ timeout: 8000 });
  expect((await query()).status).toBe('Draft');
  await status.click({ timeout: 8000 });
  await options.first().click();
  expect(await query()).not.toHaveProperty('status');
  await expect(status.getByText('全部开票状态')).toBeVisible();
  await status.click({ timeout: 8000 });
  await options.filter({ hasText: /^草稿$/ }).click();
  await panel.getByRole('button', { name: /^重\s*置$/ }).click();
  await expect(status.getByText('全部开票状态')).toBeVisible();
  await page.setViewportSize({ width: 680, height: 900 });
  await expect.poll(() => panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});
