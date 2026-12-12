import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1920, height: 1080 },
]) {
  test(`${viewport.width} 视口固定入口跟随当前身份变化`, async ({ page }) => {
    await page.setViewportSize(viewport);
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
        tenantAdmin: true,
        superAdmin: false,
        loginName: 'sa',
        roles: ['R_PLATFORM_SA'],
      };
    });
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
}
