import process from 'node:process';
import { expect, test, type Page } from '@playwright/test';
import { checkScreens } from './support/responsive-matrix';

const origin = process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15691';
async function setup(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const url = origin + '/tests/e2e/fixtures/adaptive-controls.html';
  await page.route('**/V1/api/**', (r) =>
    r.fulfill({ json: { code: 0, success: true, successful: true, data: [] } }),
  );
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./adaptive-controls.ts"></script>',
    }),
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('nav')).toBeVisible({ timeout: 80000 });
  return errors;
}

test('独立页面：同步表格、两处 DNS 和菜单操作随根字号重排', async ({
  page,
}) => {
  test.setTimeout(240000);
  const errors = await setup(page);
  for (const name of ['routes', 'labels', 'domain', 'site', 'buttons']) {
    await page.locator('nav').getByText(name, { exact: true }).click();
    const vxe = name === 'routes' || name === 'labels';
    const element = page.locator(vxe ? '.vxe-grid' : '.ant-table').first();
    await expect(element).toBeVisible();
    await checkScreens(page, async (root, width) => {
      const px = (n: number) => Math.round((root * n) / 16);
      if (vxe) {
        await expect
          .poll(() => element.evaluate((el) => el.offsetHeight))
          .toBe(px(520));
        await expect
          .poll(() =>
            element
              .locator('.vxe-header--column')
              .first()
              .evaluate((el) => el.offsetWidth),
          )
          .toBe(px(86));
        if (width < 800)
          await expect(
            element.locator('.vxe-table--fixed-left-wrapper:visible'),
          ).toHaveCount(0);
      } else {
        const expected =
          name === 'buttons'
            ? [180, 180, 360, 220, 90]
            : [110, 150, 110, 120, name === 'domain' ? 260 : 210];
        await expect
          .poll(() =>
            element
              .locator('col')
              .evaluateAll((es) =>
                es.map((e) => parseFloat(e.style.width)).filter((x) => x > 65),
              ),
          )
          .toEqual(expected.map(px));
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    });
    console.log(name, '40 combinations');
  }
  expect(errors).toEqual([]);
});

test('选择器：可见区域、向上翻转、缩放和手机软键盘', async ({ page }) => {
  test.setTimeout(160000);
  const errors = await setup(page);
  await page.locator('nav').getByText('org', { exact: true }).click();
  const trigger = page.locator('#org .ant-select-selector');
  await trigger.click();
  const popup = page.locator('.user-org-selector__dropdown:visible').first();
  await expect(popup).toBeVisible();
  await checkScreens(page, async (root, width, height) => {
    await expect
      .poll(async () => {
        const t = await trigger.boundingBox(),
          r = await popup.boundingBox();
        return (
          !!r &&
          !!t &&
          r.width > 0 &&
          r.height > 0 &&
          r.x >= -1 &&
          r.x + r.width <= width + 1 &&
          r.y + r.height <= height + 1 &&
          Math.abs(r.y - t.y - t.height - root / 4) < 1.5
        );
      })
      .toBe(true);
  });
  await page.locator('#org').evaluate((el) => (el.style.top = '80%'));
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect
    .poll(async () => {
      const r = await popup.boundingBox(),
        t = await trigger.boundingBox();
      return r && t && r.y + r.height <= t.y;
    })
    .toBe(true);
  await page.locator('#org input').fill('示例组织32');
  await expect(popup.getByText('示例组织32', { exact: true })).toBeVisible();
  await page.locator('nav').getByText('mobile', { exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('mobile-global-user-org-trigger').click();
  const drawer = page.locator('.ant-drawer-content-wrapper:visible');
  await expect(drawer).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport, 'height', {
      value: 410,
      configurable: true,
    });
    window.visualViewport!.dispatchEvent(new Event('resize'));
  });
  await expect
    .poll(async () => {
      const r = await drawer.boundingBox();
      return r && r.y >= 0 && r.y + r.height <= 411 && r.height > 350;
    })
    .toBe(true);
  expect(errors).toEqual([]);
});

test('选择器：无匹配搜索时弹层尺寸不反复抖动', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await setup(page);
  await page.locator('nav').getByText('org', { exact: true }).click();
  const trigger = page.locator('#org .ant-select-selector');
  await trigger.click();
  const popup = page.locator('.user-org-selector__dropdown:visible').first();
  await expect(popup).toBeVisible();
  await page.locator('#org input').fill('不存在的组织关键字');
  await expect(popup).toContainText(/No data|暂无数据/);
  const writes = await popup.evaluate(async (element) => {
    let count = 0;
    const observer = new MutationObserver((records) => {
      count += records.length;
    });
    observer.observe(element, { attributes: true, attributeFilter: ['style'] });
    await new Promise((resolve) => setTimeout(resolve, 600));
    observer.disconnect();
    return count;
  });
  expect(writes).toBeLessThan(20);
  const before = (await popup.boundingBox())!;
  await page.waitForTimeout(300);
  const after = (await popup.boundingBox())!;
  const triggerBox = (await trigger.boundingBox())!;
  expect(after.width).toBeGreaterThanOrEqual(triggerBox.width - 1);
  expect(Math.abs(after.width - before.width)).toBeLessThan(1);
  expect(Math.abs(after.height - before.height)).toBeLessThan(1);
  expect(errors).toEqual([]);
});

test('悬浮面板：偏好恢复、拖动、调整尺寸和边界', async ({ page }) => {
  const errors = await setup(page);
  const panel = page.locator('.vben-draggable-floating-panel');
  const handle = page.locator('.vben-draggable-floating-panel-handle');
  await checkScreens(page, async (root, width) => {
    await expect
      .poll(async () => {
        const r = await panel.boundingBox();
        return (
          r &&
          Math.abs(r.y - 2 * root) < 1 &&
          r.x >= 0 &&
          r.x + r.width <= width + 1
        );
      })
      .toBe(true);
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(350);
  const drag = async (selector: typeof handle, dx: number, dy: number) => {
    const r = (await selector.boundingBox())!;
    const x = r.x + r.width / 2,
      y = r.y + r.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.mouse.up();
  };
  const before = (await panel.boundingBox())!;
  await drag(handle, 100, 90);
  await expect
    .poll(async () => (await panel.boundingBox())!.x)
    .toBeCloseTo(before.x + 100, 0);
  await drag(page.locator('[data-edge="se"]'), 80, 60);
  const after = (await panel.boundingBox())!;
  expect(after.width).toBeGreaterThan(before.width + 60);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => {
      const r = await handle.boundingBox();
      return r && r.x > 0 && r.x + r.width < 390;
    })
    .toBe(true);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect
    .poll(async () => (await panel.boundingBox())!.x)
    .toBeCloseTo(after.x, 0);
  await page.locator('nav').getByText('org', { exact: true }).click();
  await page.locator('nav').getByText('panel', { exact: true }).click();
  await expect
    .poll(async () => (await panel.boundingBox())!.width)
    .toBeCloseTo(after.width, 0);
  await expect
    .poll(async () => (await panel.boundingBox())!.x)
    .toBeCloseTo(after.x, 0);
  expect(errors).toEqual([]);
});

test('长表单按逻辑视口限宽限高，只有正文滚动', async ({ page }) => {
  const url = origin + '/tests/e2e/fixtures/page-display-rem.html?long';
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const data = {
    version: 1,
    list: { headers: [] },
    create: { fields: [], modalMaxWidth: '35vw', modalMaxHeight: '55vh' },
    edit: { fields: [], modalMaxWidth: '40%', modalMaxHeight: '50%' },
    detail: { fields: [], modalMaxWidth: '45vmin', modalMaxHeight: '24rem' },
  };
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./page-display-rem.ts"></script>',
    }),
  );
  await page.route('**/V1/api/**', (r) =>
    r.fulfill({
      json: {
        data: {
          id: 'fixture',
          code: 'fixture',
          valueContent: { pageDisplay: data },
        },
        code: 0,
        success: true,
        successful: true,
      },
    }),
  );
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(url);
  await expect(page.getByText('记录 1', { exact: true })).toBeVisible();
  for (const [name, width, height] of [
    ['新增', 478, 422],
    ['编辑', 546, 384],
    ['详情', 346, 384],
  ] as const) {
    if (name === '新增') await page.getByText('新增', { exact: true }).click();
    else
      await page
        .locator('.vben-crud-configured-action')
        .filter({ hasText: name })
        .first()
        .click();
    const wrap = page.locator('.crud-content-shell:visible');
    const body = wrap.locator('.ant-modal-body');
    const content = wrap.locator('.ant-modal-content');
    await expect.poll(() => content.evaluate((e) => e.offsetWidth)).toBe(width);
    await expect
      .poll(() => content.evaluate((e) => e.offsetHeight))
      .toBe(height);
    await expect
      .poll(() => body.evaluate((e) => e.scrollHeight - e.clientHeight))
      .toBeGreaterThan(100);
    const header = wrap.locator('.ant-modal-header');
    const top = await header.evaluate((e) => e.offsetTop);
    await body.evaluate((e) => (e.scrollTop = e.scrollHeight));
    expect(await body.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
    expect(await header.evaluate((e) => e.offsetTop)).toBe(top);
    expect(
      await wrap.evaluate((e) => e.scrollHeight - e.clientHeight),
    ).toBeLessThanOrEqual(1);
    if (name !== '详情')
      await expect(wrap.locator('.ant-modal-footer')).toBeInViewport({
        ratio: 1,
      });
    await wrap.locator('.ant-modal-close').click();
    await expect(wrap).not.toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('整页缩放只换算一次，选择器和可拖动面板保持可达', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('admin-interface-scale:control-sizes', '1.5'),
  );
  await page.setViewportSize({ width: 2880, height: 1620 });
  const errors = await setup(page);
  await expect(page.locator('html')).toHaveCSS('zoom', '1.5');
  const panel = page.locator('.vben-draggable-floating-panel');
  const handle = page.locator('.vben-draggable-floating-panel-handle');
  const start = (await panel.boundingBox())!;
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 85, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => Math.abs((await panel.boundingBox())!.x - start.x - 150))
    .toBeLessThan(1.5);
  await page.locator('nav').getByText('org', { exact: true }).click();
  const trigger = page.locator('#org .ant-select-selector');
  await trigger.click();
  const popup = page.locator('.user-org-selector__dropdown:visible').first();
  await expect
    .poll(async () => {
      const t = await trigger.boundingBox(),
        r = await popup.boundingBox();
      return (
        r &&
        t &&
        Math.abs(r.y - t.y - t.height - 6) < 1.5 &&
        r.y + r.height <= 1621
      );
    })
    .toBe(true);
  expect(errors).toEqual([]);
});
