import { readFileSync } from 'node:fs';
import process from 'node:process';

import { expect, test } from '@playwright/test';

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
