import { closeScaleMenu, openScaleMenu, useViewportLimit } from './support/viewport-limit';
import type { Page } from '@playwright/test';

import process from 'node:process';
import { expect, test } from '@playwright/test';

import { captureGeometry } from './support/rem-geometry';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

async function chooseMode(page: Page, label: '不缩放' | '自动' | '自定义') {
  await (await openScaleMenu(page)).click();
  await page
    .locator('.ant-select-dropdown:visible')
    .last()
    .locator('.ant-select-item-option-content')
    .filter({ hasText: new RegExp(`^界面${label}`) })
    .click();
}
async function chooseCustom(page: Page, value: string) {
  await chooseMode(page, '自定义');
  const slider = page.getByRole('slider', { name: '自定义比例' });
  await expect(slider).toBeVisible();
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('无法读取测试视口');
  const cap = Math.floor(
    Math.max(1, Math.min(4, viewport.width / 1920, viewport.height / 1080)) *
      100,
  );
  let step = 15;
  if (cap <= 200) step = 5;
  else if (cap <= 300) step = 10;
  const count = Math.round((Number.parseInt(value, 10) - 100) / step);
  await slider.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < count; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await closeScaleMenu(page);
}

async function zoom(page: Page, value: string) {
  await expect(page.locator('html')).toHaveCSS('zoom', value);
  await expect
    .poll(() =>
      page.evaluate(() =>
        document.documentElement.style.getPropertyValue(
          '--admin-interface-scale',
        ),
      ),
    )
    .toBe(value);
}

test('实际管理页倍率、弹窗和窗口限幅恢复', async ({ page }) => {
  await page.setViewportSize({ width: 2880, height: 1620 });
  await loginViaCurrentPasswordChallenge(page, { timeout: 60_000 });
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.header-user-dropdown')).toBeVisible({ timeout: 30_000 });
  const row = page.getByRole('row').filter({ hasText: '测试员工2' }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  for (const [label, value] of [
    ['125%', '1.25'],
    ['150%', '1.5'],
  ] as const) {
    await chooseCustom(page, label);
    await zoom(page, value);
    await row.getByText('数据权限分配').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect
      .poll(() =>
        page
          .locator('.ant-modal:visible')
          .evaluate((e) =>
            Math.abs(
              e.getBoundingClientRect().width -
                e.clientWidth *
                  Number(getComputedStyle(document.documentElement).zoom),
            ),
          ),
      )
      .toBeLessThan(1);
    await page.waitForTimeout(400);
    await expect
      .poll(
        async () =>
          (await page.locator('.ant-modal:visible').boundingBox())?.width,
      )
      .toBeCloseTo(1040 * Number(value), 0);
    await captureGeometry(page, `permissions-${value}`);
    await expect
      .poll(async () => {
        const r = await page.locator('.ant-modal').boundingBox();
        return r
          ? Math.max(-r.x, -r.y, r.x + r.width - 2880, r.y + r.height - 1620)
          : Infinity;
      })
      .toBeLessThanOrEqual(1);
    await dialog.getByRole('button', { name: 'Close' }).click();
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await zoom(page, '1');
  await expect(await openScaleMenu(page)).toContainText('界面自定义缩放（100%）');
  await closeScaleMenu(page);
  await page.setViewportSize({ width: 2880, height: 1620 });
  await zoom(page, '1.5');
  await page.reload();
  await expect(page.locator('.header-user-dropdown')).toBeVisible({ timeout: 30_000 });
  await zoom(page, '1.5');
  await chooseMode(page, '自动');
  await closeScaleMenu(page);
  await zoom(page, '1.15');
  await page.setViewportSize({ width: 2304, height: 1296 });
  await zoom(page, '1.06');
  await page.setViewportSize({ width: 1280, height: 720 });
  await zoom(page, '1');
});

test('非管理员也能调整并恢复个人倍率', async ({ page }) => {
  await page.setViewportSize({ width: 2304, height: 1296 });
  await loginViaCurrentPasswordChallenge(page, {
    account: 'test2',
    timeout: 60_000,
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const app = (document.querySelector('#app') as any)?.__vue_app__;
        const user =
          app?.config.globalProperties.$pinia?._s.get('core-user')?.userInfo;
        return user
          ? { tenantAdmin: user.tenantAdmin, platformUser: user.platformUser }
          : null;
      }),
    )
    .toEqual({ tenantAdmin: false, platformUser: false });
  await expect(page.locator('.header-user-dropdown')).toBeVisible({ timeout: 30_000 });
  await chooseCustom(page, '110%');
  await zoom(page, '1.1');
  await page.reload();
  await expect(page.locator('.header-user-dropdown')).toBeVisible({ timeout: 30_000 });
  await zoom(page, '1.1');
});

test('真实业务页在多种视口下显示列表并保持分页可见', async ({ page }) => {
  test.setTimeout(420_000);
  const failures: string[] = [];
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.name));
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (!path.includes('/V1/api/')) return;
    if (response.status() >= 400) errors.push(path + ' ' + response.status());
    if (response.ok()) requests.push(path);
  });
  await loginViaCurrentPasswordChallenge(page, { timeout: 90_000 });
  await useViewportLimit(page);
  const main = page.locator('#__vben_main_content');
  for (const [route, label] of [
    ['User', '登录名'],
    ['Role', '角色名称'],
    ['Dict', '字典名称'],
    ['Tenant', '租户名称'],
    ['TenantSite', '站点名称'],
    ['Org', '名称'],
    ['Menu', '新增菜单'],
    ['AccessLog', '访问者'],
    ['Setting', '值类型'],
    ['ServicePlugin', '插件类型名称'],
    ['WorkflowDefinition', '流程'],
  ] as const) {
    await test
      .step(route, async () => {
        const index = requests.length;
        await page.setViewportSize({ width: 3456, height: 1944 });
        await page.goto('/clob/V1/' + route, { waitUntil: 'domcontentloaded' });
        await expect(await openScaleMenu(page)).toContainText('180%', { timeout: 40_000 });
        await closeScaleMenu(page);
        await expect(main).toContainText(label, { timeout: 30_000 });
        await expect(
          main.locator('table:visible, [role=tree]:visible').first(),
        ).toBeVisible();
        await expect(main.locator('.ant-spin-spinning:visible')).toHaveCount(0);
        const check = async (name: string) => {
          const result = await main.evaluate((root) => {
            const table = root.querySelector('.vben-crud-table');
            const pager = root.querySelector('.ant-pagination');
            const body = root.querySelector('.ant-table-body');
            const bounds = pager?.getBoundingClientRect();
            let bottom = innerHeight;
            for (let p = pager?.parentElement; p; p = p.parentElement)
              if (getComputedStyle(p).overflowY !== 'visible')
                bottom = Math.min(bottom, p.getBoundingClientRect().bottom);
            return {
              rootSize: getComputedStyle(document.documentElement).fontSize,
              rows: root.querySelectorAll('tr.ant-table-row').length,
              pager: !!bounds,
              allRows: !!root.querySelector('.vben-crud-page--all-page-rows'),
              overflow: bounds
                ? Math.round(
                    Math.max(
                      bounds.bottom - bottom,
                      -bounds.top,
                      bounds.right - innerWidth,
                      -bounds.left,
                    ),
                  )
                : 0,
              scroll: table?.scrollTop || window.scrollY,
              bodyHeight: body?.clientHeight,
            };
          });
          await captureGeometry(
            page,
            `${route}-${name}`,
            name === '180%' || route === 'User',
          );
          console.log(route, name, JSON.stringify(result));
          if (!result.allRows && (result.overflow > 1 || result.scroll > 1))
            failures.push(route + ' ' + name);
          if (route === 'Menu') {
            const cell = main
              .locator('.vxe-body--column:visible .vxe-cell:visible')
              .first();
            await expect(cell).toBeVisible();
            const font = await cell.evaluate((e) =>
              parseFloat(getComputedStyle(e).fontSize),
            );
            if (font < parseFloat(result.rootSize) * 0.74)
              failures.push('Menu font ' + font + ' ' + name);
          }
          if (route !== 'Menu' && !result.pager)
            failures.push(route + ' missing pagination');
        };
        await expect
          .poll(() =>
            requests
              .slice(index)
              .some((path) =>
                route === 'Menu'
                  ? path.includes('authorizedMenuList')
                  : path.includes('/' + route + '/'),
              ),
          )
          .toBe(true);
        if (route !== 'Menu')
          await expect(main.locator('.ant-pagination').first()).toBeVisible();
        await check('180%');
        if (route === 'AccessLog') {
          await main.getByRole('button', { name: '详情' }).first().click();
          const dialog = page.getByRole('dialog').last();
          await expect(dialog).toBeVisible();
          await expect
            .poll(async () => {
              const box = await dialog.boundingBox();
              return (
                !!box &&
                box.y >= 0 &&
                box.x >= 0 &&
                box.y + box.height <= 1945 &&
                box.x + box.width <= 3457
              );
            })
            .toBe(true);
          await dialog.getByRole('button', { name: 'Close' }).click();
          await expect(dialog).toBeHidden();
        }
        const toggle = main
          .locator('.vben-crud-search-actions')
          .getByText('展开', { exact: true });
        if (await toggle.isVisible()) {
          await toggle.click();
          const collapse = main
            .locator('.vben-crud-search-actions')
            .getByText('收起', { exact: true });
          await expect(collapse).toBeVisible();
          await page.waitForTimeout(350);
          await check('expanded');
          await collapse.click();
        }
        for (const [width, height, percent] of [
          [3840, 2160, 200],
          [2560, 1440, 133],
          [3440, 1440, 133],
          [1366, 768, 100],
        ] as const) {
          await page.setViewportSize({ width, height });
          await expect(await openScaleMenu(page)).toContainText(percent + '%');
          await closeScaleMenu(page);
          await page.waitForTimeout(400);
          await check(String(width));
          if (route === 'User' && width === 3840) {
            await chooseCustom(page, '180%');
            await zoom(page, '1.8');
            await page.waitForTimeout(400);
            await check('4K custom 180%');
            await useViewportLimit(page);
            await zoom(page, '2');
          }
        }
      })
      .catch((error) => {
        failures.push(route + ' ' + error.message.split('\n')[0]);
      });
  }
  expect(requests.some((path) => path.endsWith('/tenantSiteInfo'))).toBe(true);
  expect({ failures, errors: [...new Set(errors)] }).toEqual({
    failures: [],
    errors: [],
  });
});

test('真实用户列表半屏、全屏与高密度视口连续切换', async ({ browser }) => {
  test.setTimeout(160_000);
  for (const dpr of [1.25, 1.5]) {
    const context = await browser.newContext({
      baseURL: process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669',
      deviceScaleFactor: dpr,
      viewport: { width: 1920, height: 1080 },
    });
    try {
      const page = await context.newPage();
      await loginViaCurrentPasswordChallenge(page, { timeout: 60000 });
      await useViewportLimit(page);
      await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
      const table = page.locator(
        '#__vben_main_content .vben-crud-list-section',
      );
      const pagination = table.locator('.ant-pagination');
      await expect(table).toContainText('登录名');
      await expect(pagination).toBeVisible();
      for (const [width, height, ratio] of [
        [960, 1080, '1'],
        [3456, 1944, '1.8'],
        [1920, 1080, '1'],
      ] as const) {
        await page.setViewportSize({ width, height });
        await zoom(page, ratio);
        for (const action of ['全屏', '退出全屏']) {
          await table
            .getByRole('button', { name: action, exact: true })
            .click();
          await expect(
            table.getByRole('button', {
              name: action === '全屏' ? '退出全屏' : '全屏',
              exact: true,
            }),
          ).toBeVisible();
          await expect
            .poll(() =>
              pagination.evaluate((element) => {
                const box = element.getBoundingClientRect();
                const table = element.closest('.vben-crud-table')!;
                return (
                  box.bottom <=
                    Math.min(
                      innerHeight,
                      table.getBoundingClientRect().bottom,
                    ) +
                      1 &&
                  box.top >= 0 &&
                  table.scrollTop === 0 &&
                  window.scrollY === 0
                );
              }),
            )
            .toBe(true);
        }
      }
    } finally {
      await context.close();
    }
  }
});

test('动态宽高对照：展示设置与附加业务列表', async ({ page }) => {
  test.setTimeout(240000);
  await loginViaCurrentPasswordChallenge(page, { timeout: 70000 });
  await useViewportLimit(page);
  const main = page.locator('#__vben_main_content');
  for (const [route, label] of [
    ['User', '登录名'],
    ['ScheduledTask', '任务'],
    ['FileRes', '文件'],
    ['Inbox', '收件'],
    ['Ticket', '工单'],
    ['TenantCustomMenu', '归属租户'],
  ] as const) {
    await page.setViewportSize({ width: 3456, height: 1944 });
    await page.goto('/clob/V1/' + route, { waitUntil: 'domcontentloaded' });
    await zoom(page, '1.8');
    await expect(main).toContainText(label, { timeout: 12000 });
    await expect(main.locator('table:visible').first()).toBeVisible({
      timeout: 12000,
    });
    await expect(main.locator('.ant-spin-spinning:visible')).toHaveCount(0);
    await page.waitForTimeout(400);
    await captureGeometry(page, route + '-extra');
    if (route !== 'User') continue;
    for (const name of ['页面展示设置', '展示设置2']) {
      const entry = main.getByRole('button', { name, exact: true });
      await entry.click({ timeout: 9000 });
      const drawer = page.locator('.ant-drawer-content:visible').last();
      await expect(drawer).toBeVisible();
      await page.waitForTimeout(600);
      await captureGeometry(page, 'drawer-' + name);
      const bounds = (await drawer.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(-1);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(3457);
      expect(bounds.width).toBeCloseTo(3456 * 0.9, 0);
      await drawer
        .locator('.ant-drawer-close')
        .first()
        .click({ timeout: 4000 });
      await expect(drawer).toBeHidden({ timeout: 4000 });
    }
  }
});

test('空表、长列表和菜单在加载完成后重复测量', async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 3456, height: 1944 });
  await loginViaCurrentPasswordChallenge(page, { timeout: 75000 });
  await useViewportLimit(page);
  const main = page.locator('#__vben_main_content');
  for (const route of ['FileRes', 'TenantCustomMenu', 'Inbox', 'Menu']) {
    const listResponse = page.waitForResponse((r) => {
      const path = new URL(r.url()).pathname;
      return (
        path.includes('/V1/api/') &&
        (route === 'Menu'
          ? path.endsWith('/authorizedMenuList')
          : path.includes('/' + route + '/list'))
      );
    });
    await page.goto('/clob/V1/' + route, { waitUntil: 'domcontentloaded' });
    expect((await listResponse).ok()).toBe(true);
    await zoom(page, '1.8');
    await expect(
      main
        .locator(
          route === 'Menu'
            ? '.vxe-body--row:visible'
            : '.ant-table-body:visible',
        )
        .first(),
    ).toBeVisible();
    await expect(
      main.locator(
        '.ant-spin-spinning:visible,.vxe-loading.is--visible:visible',
      ),
    ).toHaveCount(0);
    const heights: number[] = [];
    for (const round of [1, 2, 3]) {
      await page.waitForTimeout(750);
      const result = await main.evaluate((el) =>
        [
          ...el.querySelectorAll<HTMLElement>(
            '.vben-crud-list-section,.vben-crud-table,.ant-table-body,.ant-pagination,.vxe-grid',
          ),
        ].map((e) => [
          e.classList[0],
          Math.round(e.getBoundingClientRect().y),
          e.clientHeight,
          e.scrollHeight,
          e.style.maxHeight,
        ]),
      );
      console.log(route, round, JSON.stringify(result));
      const visible = main
        .locator(
          route === 'Menu' ? '.vxe-grid:visible' : '.ant-table-body:visible',
        )
        .first();
      heights.push(await visible.evaluate((el) => el.clientHeight));
      await captureGeometry(page, route + '-settled-' + round, round === 3);
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
  }
});
