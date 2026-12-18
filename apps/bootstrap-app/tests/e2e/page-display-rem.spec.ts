import { readFileSync } from 'node:fs';
import process from 'node:process';

import { expect, test, type Page } from '@playwright/test';

test('页面展示设置按 REM 保存并在不同字号和分辨率下还原', async ({ page }) => {
  test.setTimeout(150_000);
  const url = `${
    process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669'
  }/tests/e2e/fixtures/page-display-rem.html`;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: readFileSync(
        new URL('fixtures/page-display-rem.html', import.meta.url),
        'utf8',
      ),
    }),
  );
  let data = {
    version: 1,
    list: {
      headers: [
        {
          key: 'name',
          width: 180 as number | string,
          maxWidth: 180 as number | string,
        },
        { key: 'detail', width: '144px' },
        { key: 'owner', width: 'auto' },
      ],
    },
    create: { fields: [], modalMaxWidth: '960px', modalMaxHeight: '70vh' },
  };
  let writes = 0;
  await page.route('**/V1/api/**', async (r) => {
    const req = r.request();
    const path = new URL(req.url()).pathname.split('/api/').at(-1);
    const setting = {
      id: 'fixture',
      code: 'fixture',
      valueContent: { pageDisplay: data },
      optimisticLock: 1,
    };
    if (path === 'UiSetting/update') {
      data = req.postDataJSON().valueContent.pageDisplay;
      writes++;
    }
    let result: unknown = [];
    if (path === 'UiSetting/findCandidates') result = { items: [setting] };
    if (path === 'UiSetting/retrieve' || path === 'UiSetting/use/resolve')
      result = setting;
    if (path === 'UiSetting/update') result = true;
    await r.fulfill({
      json: { code: 0, successful: true, success: true, data: result },
    });
  });
  const label = (name: string) =>
    page.getByLabel(name, { exact: true }).filter({ visible: true }).last();
  const tab = async (name: string) =>
    page.getByRole('tab', { name, exact: true }).click();
  const fill = async (name: string, value: string) => {
    await label(name).fill(value);
    await label(name).blur();
  };
  const close = async () => {
    await page.locator('.ant-drawer-close:visible').click();
    await expect(page.locator('.ant-drawer:visible')).toHaveCount(0);
  };
  const upload = async (n: number) => {
    await page.getByText('上传设置', { exact: true }).click();
    await expect.poll(() => writes).toBe(n);
    await expect(
      page.getByText('当前配置已上传', { exact: true }).last(),
    ).toBeVisible();
  };
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('记录 1', { exact: true })).toBeVisible({
    timeout: 65_000,
  });
  await label('页面展示设置').click();
  await tab('展示列表');
  await expect(label('列宽')).toHaveValue('11.25');
  await fill('最大列宽', '12.75');
  await fill('列宽', '12.75');
  await fill('最小列宽', '5.25');
  await page.locator('[data-action-key="builtin:detail"]').click();
  await fill('列宽', '5.5');
  await page.setViewportSize({ width: 2560, height: 1440 });
  await expect(page.locator('html')).toHaveCSS('font-size', '20px');
  expect(Number(await label('列宽').inputValue())).toBe(5.5);
  await tab('详情表单');
  await fill('弹窗最大高度', '25.25');
  await fill('弹窗最大宽度', '80vw');
  await tab('编辑表单');
  await fill('弹窗最大宽度', '32.25');
  await tab('新增表单');
  await expect(label('弹窗最大宽度')).toHaveValue('60rem');
  await fill('弹窗最大宽度', '960px');
  await page.getByText('上传设置', { exact: true }).click();
  await expect(
    page.getByText(/新增表单弹窗最大宽度格式无效/).last(),
  ).toBeVisible();
  expect(writes).toBe(0);
  await fill('弹窗最大宽度', '30.5');
  await upload(1);
  expect(data.list.headers[0]).toMatchObject({
    width: '12.75rem',
    maxWidth: '12.75rem',
    minWidth: '5.25rem',
  });
  expect(data.list.headers[1]?.width).toBe('9rem');
  expect(data.list.headers[2]?.width).toBe('auto');
  expect(data.list).toMatchObject({
    defaultMinColumnWidth: '3.75rem',
    defaultMaxColumnWidth: '22.5rem',
  });
  expect(data).toMatchObject({
    detail: { modalMaxHeight: '25.25rem', modalMaxWidth: '80vw' },
    edit: { modalMaxWidth: '32.25rem' },
    list: { actions: [{ key: 'builtin:detail', width: '5.5rem' }] },
  });
  expect(data.create).toMatchObject({
    modalMaxWidth: '30.5rem',
    modalMaxHeight: '70vh',
  });
  await close();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText('记录 1', { exact: true })).toBeVisible({
    timeout: 25_000,
  });
  for (const [base, width, height, root] of [
    [14, 1366, 768, 14],
    [16, 1920, 1080, 16],
    [18, 2560, 1440, 22.5],
    [20, 3840, 2160, 35],
    [16, 3840, 2160, 28],
    [20, 1920, 1080, 20],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.getByText(`基础字号${base}`, { exact: true }).click();
    await expect(page.locator('html')).toHaveCSS('font-size', `${root}px`);
    const col = page.locator('.ant-table-thead th').first();
    await expect
      .poll(async () =>
        Math.abs(
          (await col.evaluate((el) => el.getBoundingClientRect().width)) -
            root * 12.75,
        ),
      )
      .toBeLessThanOrEqual(1);
    const action = page.locator('.vben-crud-configured-action').first();
    await expect
      .poll(async () =>
        Math.abs(
          (await action.evaluate((el) => el.getBoundingClientRect().width)) -
            root * 5.5,
        ),
      )
      .toBeLessThanOrEqual(1);
    await page.getByText('新增', { exact: true }).click();
    const modal = page.locator('.ant-modal:visible').last();
    await expect
      .poll(async () =>
        Math.abs((await modal.evaluate((el) => el.offsetWidth)) - root * 30.5),
      )
      .toBeLessThanOrEqual(1);
    console.log(
      [
        base,
        width,
        root,
        await col.evaluate((el) => el.offsetWidth),
        await modal.evaluate((el) => el.offsetWidth),
      ].join('/'),
    );
    await modal.locator('.ant-modal-close').click();
    await expect(modal).not.toBeVisible();
  }
  await label('页面展示设置').click();
  await tab('展示列表');
  await expect(label('列宽')).toHaveValue('12.75');
  await tab('新增表单');
  await expect(label('弹窗最大宽度')).toHaveValue('30.5rem');
  await tab('展示列表');
  await fill('默认最大列宽', '');
  await upload(2);
  expect(data.list).toMatchObject({ defaultMaxColumnWidth: 0 });
  await close();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await label('页面展示设置').click();
  await tab('展示列表');
  await expect(label('默认最大列宽')).toHaveValue('');
  await expect(label('最大列宽')).toHaveValue('12.75');
  expect(data.list.headers[0]?.width).toBe('12.75rem');
  expect(errors).toEqual([]);
});

async function setupSettings(page: Page, scenario = 'tenantRoles') {
  let writes = 0;
  const origin = process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669';
  const url = origin + '/tests/e2e/fixtures/page-display-rem.html?' + scenario;
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: readFileSync(
        new URL('fixtures/page-display-rem.html', import.meta.url),
        'utf8',
      ),
    }),
  );
  let config: {
    version: number;
    [view: string]: unknown;
  } = { version: 1 };
  await page.route('**/V1/api/**', async (r) => {
    const api = new URL(r.request().url()).pathname.split('/api/').at(-1);
    const setting = {
      id: 'fixture',
      code: 'fixture',
      valueContent: { pageDisplay: config },
      optimisticLock: 1,
    };
    let data: unknown = [];
    if (api === 'UiSetting/findCandidates') data = { items: [setting] };
    if (api === 'UiSetting/retrieve' || api === 'UiSetting/use/resolve')
      data = setting;
    if (api === 'UiSetting/update') {
      writes++;
      config = r.request().postDataJSON().valueContent.pageDisplay;
      data = true;
    }
    await r.fulfill({
      json: { code: 0, success: true, successful: true, data },
    });
  });
  const open = async () => {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page
      .getByLabel('页面展示设置', { exact: true })
      .first()
      .click({ timeout: 60_000 });
  };
  return { open, getConfig: () => config, writes: () => writes };
}

test('归属租户五视图默认只限平台身份，手选详情角色可上传并回显', async ({
  page,
}) => {
  const { open, getConfig, writes } = await setupSettings(page);
  const selectTenant = async (title: string) => {
    await page.getByRole('tab', { name: title, exact: true }).click();
    const key = title === '展示列表' ? '__tenant' : 'tenantId';
    await page
      .locator(
        `[data-test="page-display-v2-field-row"][data-field-key="${key}"]:visible`,
      )
      .first()
      .click();
  };
  await open();
  for (const title of [
    '查询表单',
    '新增表单',
    '编辑表单',
    '展示列表',
    '详情表单',
  ]) {
    await selectTenant(title);
    await expect(
      page.getByText('平台用户（默认）', { exact: true }).last(),
    ).toBeVisible();
    await expect(
      page.getByRole('switch', { name: '仅平台用户可见' }),
    ).toBeDisabled();
  }
  await page
    .getByText('平台用户（默认）', { exact: true })
    .last()
    .locator('..')
    .click();
  await page
    .locator('.ant-select-item-option:visible')
    .filter({ hasText: '平台超管' })
    .click({ timeout: 6000 });
  await page.getByText('显示脚本', { exact: true }).last().click();
  await page.getByText('上传设置', { exact: true }).click();
  const roles = (view: string) => {
    const holder = getConfig()[view] as {
      fields: Array<{ key: string; visibleRoleCodes?: string[] }>;
    };
    return holder.fields.find((field) => field.key === 'tenantId')
      ?.visibleRoleCodes;
  };
  await expect.poll(writes).toBe(1);
  expect(roles('detail')).toEqual(['R_PLATFORM_SA']);
  for (const view of ['query', 'create', 'edit'])
    expect(roles(view)).toBeUndefined();
  await open();
  await selectTenant('详情表单');
  await expect(
    page.locator('.ant-select-selection-item').filter({ hasText: '平台超管' }),
  ).toBeVisible();
});

test('去查看效果只在当前页面应用，草稿可继续编辑、放弃或刷新恢复', async ({
  page,
}) => {
  const { open, writes } = await setupSettings(page);
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  const close = () => page.locator('.ant-drawer-close:visible').click();
  const alias = page.getByLabel('name标题别名', { exact: true }).last();
  const preview = async () => {
    await close();
    await button('去查看效果').click({ timeout: 5000 });
    await expect(
      page.getByRole('columnheader').filter({ hasText: '临时名称' }).first(),
    ).toBeVisible();
    expect(writes()).toBe(0);
  };
  await open();
  await page.getByRole('tab', { name: '展示列表' }).click();
  await alias.fill('临时名称');
  await close();
  await button('继续编辑').click();
  await expect(alias).toHaveValue('临时名称');
  await preview();
  await button('页面展示设置').click();
  await expect(alias).toHaveValue('临时名称');
  await close();
  await button('放弃修改并关闭').click();
  await expect(page.getByText('临时名称', { exact: true })).toHaveCount(0);
  await button('页面展示设置').click();
  await page.getByRole('tab', { name: '展示列表' }).click();
  await alias.fill('临时名称');
  await preview();
  await page.reload();
  await expect(page.getByText('记录 1', { exact: true })).toBeVisible();
  await expect(page.getByText('临时名称', { exact: true })).toHaveCount(0);
  expect(writes()).toBe(0);
});

test('查看效果后重新编辑并上传，刷新后使用上传的配置', async ({ page }) => {
  const { open, writes } = await setupSettings(page);
  await open();
  await page.getByRole('tab', { name: '展示列表' }).click();
  const alias = page.getByLabel('name标题别名', { exact: true }).last();
  await alias.fill('临时名称');
  await page.locator('.ant-drawer-close:visible').click();
  await page.getByRole('button', { name: '去查看效果' }).click();
  await expect(
    page.getByRole('columnheader').filter({ hasText: '临时名称' }).first(),
  ).toBeVisible();
  expect(writes()).toBe(0);
  await page.getByRole('button', { name: '页面展示设置' }).click();
  await alias.fill('上传名称');
  await page.getByText('上传设置', { exact: true }).click();
  await expect(
    page.getByText('当前配置已上传', { exact: true }).last(),
  ).toBeVisible();
  await expect(
    page.getByRole('columnheader').filter({ hasText: '上传名称' }).first(),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('columnheader').filter({ hasText: '上传名称' }).first(),
  ).toBeVisible();
  expect(writes()).toBe(1);
});

test('区域编码按实际列宽截断，换行可限制在一至四行并随预览、保存生效', async ({
  page,
}) => {
  const { open, writes, getConfig } = await setupSettings(page, 'wrapLines');
  const choose = async (label: string, option: string) => {
    await page
      .locator('.ant-form-item:visible')
      .filter({ has: page.getByText(label, { exact: true }) })
      .getByText(option, { exact: true })
      .click({ timeout: 5000 });
  };
  const input = (label: string) =>
    page.getByLabel(label, { exact: true }).last();
  const edit = () => page.getByRole('button', { name: '页面展示设置' }).click();
  const preview = async () => {
    await page.locator('.ant-drawer-close:visible').click();
    await page.getByRole('button', { name: '去查看效果' }).click();
    await expect(page.locator('.ant-drawer-content:visible')).toHaveCount(0);
    expect(writes()).toBe(0);
  };
  const lines = async (part: string, n: number) => {
    const el = page
      .locator('td .vben-crud-cell-text')
      .filter({ hasText: part })
      .first();
    await expect(el).toBeVisible();
    await expect
      .poll(() =>
        el.evaluate((node) =>
          Math.round(
            node.getBoundingClientRect().height /
              parseFloat(getComputedStyle(node).lineHeight),
          ),
        ),
      )
      .toBe(n);
  };
  await open();
  await page.getByRole('tab', { name: '展示列表' }).click();
  await expect(input('默认最大行数')).toHaveCount(0);
  await lines('盐池县', 1);
  await choose('默认超宽展示', '换行');
  const globalLines = input('默认最大行数');
  await expect(globalLines).toHaveValue('2');
  await globalLines.fill('4');
  await globalLines.blur();
  await page.locator('[data-field-key="districtCode"]:visible').first().click();
  await choose('超宽展示样式', '换行');
  const columnLines = input('最大行数');
  await expect(columnLines).toHaveValue('2');
  await preview();
  await lines('盐池县', 2);
  await lines('这是一段', 4);
  await edit();
  await globalLines.fill('3');
  await globalLines.blur();
  await columnLines.fill('1');
  await columnLines.blur();
  await preview();
  await lines('盐池县', 1);
  await lines('这是一段', 3);
  await edit();
  await columnLines.fill('8');
  await columnLines.blur();
  await expect(columnLines).toHaveValue('4');
  await columnLines.clear();
  await columnLines.blur();
  await expect(columnLines).toHaveValue('2');
  await choose('超宽展示样式', '默认');
  await expect(columnLines).toHaveCount(0);
  await page.getByText('上传设置', { exact: true }).click();
  await expect.poll(writes).toBe(1);
  expect(getConfig().list).toMatchObject({
    defaultWrapLines: 3,
    defaultOverflowStrategy: 'wrap',
  });
  await page.reload();
  await lines('盐池县', 3);
  await lines('这是一段', 3);
});
