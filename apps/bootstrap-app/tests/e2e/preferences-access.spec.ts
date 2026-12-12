import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

test('手机视口固定入口跟随当前身份变化', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = fileURLToPath(
    new URL('fixtures/preferences-access.html', import.meta.url),
  );
  const url = `http://127.0.0.1:15670/@fs${fixture}`;
  await page.route(url, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(url);
  const entry = page.getByRole('button', { name: '偏好设置' });
  await expect(entry).toHaveCount(0);
  await page.evaluate(() => {
    (window as any).preferenceAccessFixture.userStore.userInfo = {
      tenantAdmin: false,
      superAdmin: true,
    };
  });
  await expect(entry).toBeVisible();
  await page.evaluate(() => {
    (window as any).preferenceAccessFixture.userStore.userInfo = {
      tenantAdmin: false,
      superAdmin: false,
    };
  });
  await expect(entry).toHaveCount(0);
});
