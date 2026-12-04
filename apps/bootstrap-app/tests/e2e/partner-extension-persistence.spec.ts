import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const port = process.env.PARTNER_EXTENSION_FIXTURE_PORT || '';
test('真实浏览器编辑后重新读取，JSON 编辑器定义仍在', async ({
  page,
  request,
}) => {
  test.skip(!/^\d{2,5}$/.test(port), '须指定回环隔离数据库夹具端口');
  const fixture = fileURLToPath(
    new URL('fixtures/partner-extension-persistence.html', import.meta.url),
  );
  const url = `http://127.0.0.1:15666/@fs${fixture}?port=${port}`;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/partner-extension-persistence.html*', async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.route('**/UiSetting/use/resolve**', (route) =>
    route.fulfill({ json: { successful: true, code: 0, data: null } }),
  );
  await page.route('**/fixture/partner/**', async (route) => {
    const incoming = route.request();
    const response = await request.fetch(
      `http://127.0.0.1:${port}${new URL(incoming.url()).pathname}`,
      {
        method: incoming.method(),
        ...(incoming.postData()
          ? {
              data: incoming.postData(),
              headers: { 'Content-Type': 'application/json' },
            }
          : {}),
      },
    );
    await route.fulfill({ response });
  });
  await page.goto(url);
  const row = page.getByRole('row').filter({ hasText: '虚构合作伙伴' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: '编辑扩展信息', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('伙伴编码', { exact: true })).toBeVisible();
  await expect(dialog.getByText('填写内部编码')).toBeVisible();
  await dialog.locator('input').fill('AFTER');
  await dialog.getByRole('button', { name: /保\s*存|确\s*定|OK/ }).click();
  await expect(dialog).toBeHidden();
  const savedResponse = await request.get(
    `http://127.0.0.1:${port}/fixture/partner/detail`,
  );
  const saved = await savedResponse.json();
  expect(saved.extensionInfo.partnerCode).toBe('AFTER');
  expect(saved.extensionInfo['@JsonSchema']).toMatchObject({
    type: 'object',
    required: ['partnerCode'],
    properties: {
      partnerCode: { title: '伙伴编码', description: '填写内部编码' },
    },
  });
  await page.reload();
  await page
    .getByRole('row')
    .filter({ hasText: '虚构合作伙伴' })
    .getByRole('button', { name: '编辑扩展信息', exact: true })
    .click();
  await expect(
    page.getByRole('dialog').getByText('伙伴编码', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('dialog').locator('input')).toHaveValue('AFTER');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page
    .getByRole('row')
    .filter({ hasText: '虚构合作伙伴' })
    .getByRole('button', { name: '编辑', exact: true })
    .click();
  const editDialog = page.getByRole('dialog').last();
  await editDialog.getByRole('button', { name: /编\s*辑/ }).click();
  const schemaDialog = page.getByRole('dialog').last();
  await expect(
    schemaDialog.getByText('伙伴编码', { exact: true }),
  ).toBeVisible();
  await schemaDialog.locator('input').fill('AFTER-POPUP');
  await schemaDialog
    .getByRole('button', { name: /保\s*存|确\s*定|OK/ })
    .click();
  await editDialog
    .getByRole('button', { name: /保\s*存|确\s*定|OK/ })
    .last()
    .click();
  await expect(editDialog).toBeHidden();
  const savedAgainResponse = await request.get(
    `http://127.0.0.1:${port}/fixture/partner/detail`,
  );
  const savedAgain = await savedAgainResponse.json();
  expect(savedAgain.extensionInfo.partnerCode).toBe('AFTER-POPUP');
  expect(savedAgain.extensionInfo['@JsonSchema']).toEqual(
    saved.extensionInfo['@JsonSchema'],
  );
  await page.reload();
  await page
    .getByRole('row')
    .filter({ hasText: '虚构合作伙伴' })
    .getByRole('button', { name: '编辑扩展信息', exact: true })
    .click();
  await expect(page.getByRole('dialog').locator('input')).toHaveValue(
    'AFTER-POPUP',
  );
  expect(errors).toEqual([]);
  await page.screenshot({ path: '/tmp/codex-partner-editor-reopen.png' });
});
