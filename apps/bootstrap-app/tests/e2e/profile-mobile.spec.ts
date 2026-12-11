import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const fixture = fileURLToPath(
  new URL('fixtures/profile-mobile.html', import.meta.url),
);
const fixtureUrl = `${process.env.PROFILE_TEST_ORIGIN || 'http://127.0.0.1:15669'}/@fs${fixture}`;

test('手机布局可切换个人设置且桌面仍为左右布局', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.route('**/rbac/userInfo**', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          id: 'profile-test',
          loginName: 'long-profile-account-for-mobile-test',
          name: '移动端测试用户',
          telephone: '13800000000',
          email: 'long-profile-account-for-mobile-test@example.test',
          roleList: [],
        },
      },
    }),
  );
  await page.route('**/oauth/**', (route) =>
    route.fulfill({ json: { code: 0, data: [] } }),
  );
  await page.goto(fixtureUrl);
  const modal = page.locator('.ant-modal');
  await expect(modal).toBeVisible();
  const nav = page.getByTestId('profile-navigation');
  const content = page.getByTestId('profile-content');
  await expect(nav).toBeVisible();
  await expect(content).toBeVisible();
  await expect(nav.getByRole('tablist')).toHaveAttribute(
    'aria-orientation',
    'horizontal',
  );
  for (const width of [320, 375, 414]) {
    await page.setViewportSize({ width, height: 812 });
    const dims = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(dims.scroll).toBeLessThanOrEqual(dims.width + 1);
    const n = await nav.boundingBox();
    const c = await content.boundingBox();
    if (!n || !c) throw new Error('个人中心布局不可见');
    expect(c.y).toBeGreaterThan(n.y);
    expect(c.x + c.width).toBeLessThanOrEqual(width + 1);
  }
  await page.setViewportSize({ width: 320, height: 812 });
  await page.getByRole('tab', { name: '安全设置' }).click();
  await expect(
    page.getByText('绑定手机号', { exact: false }).first(),
  ).toBeVisible();
  const codeInput = page.getByPlaceholder('请输入当前手机号验证码');
  const sendCode = page.getByRole('button', { name: '发送验证码' }).first();
  await expect(codeInput).toBeVisible();
  const inputBox = await codeInput.boundingBox();
  const buttonBox = await sendCode.boundingBox();
  if (!inputBox || !buttonBox) throw new Error('验证码控件不可见');
  expect(buttonBox.y).toBeGreaterThanOrEqual(inputBox.y + inputBox.height - 1);
  for (const label of ['第三方账号绑定', '新消息提醒']) {
    await page.getByRole('tab', { name: label }).click();
    const width = await content.evaluate((element) => ({
      client: element.clientWidth,
      scroll: element.scrollWidth,
    }));
    expect(width.scroll).toBeLessThanOrEqual(width.client + 1);
  }
  await page.getByRole('tab', { name: '修改密码' }).click();
  await expect(
    page.getByText('修改密码', { exact: true }).last(),
  ).toBeVisible();
  await page.getByRole('tab', { name: '基本设置' }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(nav.getByRole('tablist')).toHaveAttribute(
    'aria-orientation',
    'vertical',
  );
  const n = await nav.boundingBox();
  const c = await content.boundingBox();
  if (!n || !c) throw new Error('桌面个人中心布局不可见');
  expect(c.x).toBeGreaterThan(n.x + n.width - 1);
});
