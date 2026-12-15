import { useViewportLimit } from './support/viewport-limit';
import type { Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { expect, test } from '@playwright/test';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

const scales = [1, 1.25, 1.5, 1.8, 2, 4];
const fonts = [16, 18, 22];
const reference = process.env.ZOOM_REFERENCE;
const target = process.env.ZOOM_OUTPUT;
async function resize(page: Page, scale: number) {
  await page.setViewportSize({
    width: Math.round(1920 * scale),
    height: Math.round(1080 * scale),
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        Number(
          document.documentElement.style.getPropertyValue(
            '--admin-interface-scale',
          ),
        ),
      ),
    )
    .toBe(scale);
  await page.waitForTimeout(650);
}
async function record(page: Page, kind: string, font: number, scale: number) {
  const item = await page.evaluate(() => {
    const root = document.documentElement;
    const find = (s: string) =>
      [...document.querySelectorAll<HTMLElement>(s)].find(
        (el) => el.offsetWidth && el.offsetHeight,
      );
    const body = find('.ant-table-body'),
      pager = find('.ant-pagination'),
      table = find('.vben-crud-table');
    const modal = find('.ant-modal-content'),
      footer = find('.ant-modal-footer'),
      content = find('.ant-modal-body');
    const box = pager?.getBoundingClientRect(),
      m = modal?.getBoundingClientRect();
    let bottom = innerHeight,
      right = innerWidth;
    for (let p = pager?.parentElement; p; p = p.parentElement) {
      const rect = p.getBoundingClientRect();
      if (getComputedStyle(p).overflowY !== 'visible')
        bottom = Math.min(bottom, rect.bottom);
      if (getComputedStyle(p).overflowX !== 'visible')
        right = Math.min(right, rect.right);
    }
    const zoom = Number(getComputedStyle(root).zoom) || 1;
    return {
      zoom,
      root: parseFloat(getComputedStyle(root).fontSize),
      sidebar: find('aside.layout-sidebar')?.getBoundingClientRect().width,
      pagerFont: pager
        ? parseFloat(getComputedStyle(pager).fontSize) * zoom
        : null,
      pagerBottom: box?.bottom,
      overflow: box
        ? Math.max(
            0,
            box.bottom - bottom,
            box.right - right,
            -box.top,
            -box.left,
          )
        : null,
      outer: Math.max(
        document.documentElement.scrollHeight - innerHeight,
        window.scrollY,
        table?.scrollTop || 0,
        find('#__vben_main_content')?.scrollTop || 0,
      ),
      body: body?.getBoundingClientRect().height,
      rows: document.querySelectorAll('tr.ant-table-row').length,
      modalWidth: m?.width,
      modalOverflow: m
        ? Math.max(
            0,
            m.bottom - innerHeight,
            m.right - innerWidth,
            -m.left,
            -m.top,
          )
        : undefined,
      footerOverflow: footer
        ? Math.max(0, footer.getBoundingClientRect().bottom - innerHeight)
        : undefined,
      innerOverflow: content
        ? Math.max(0, content.scrollWidth - content.clientWidth)
        : undefined,
      headerOverflow: find('header.bg-header')
        ? find('header.bg-header')!.scrollWidth -
          find('header.bg-header')!.clientWidth
        : undefined,
    };
  });
  const data = { kind, font, scale, ...item };
  console.log('MEASURE', JSON.stringify(data));
  if (target) {
    await mkdir(target, { recursive: true });
    const path = resolve(target, kind + '-' + font + '-' + scale);
    await writeFile(path + '.json', JSON.stringify(data));
    if ([1, 1.8, 2].includes(scale))
      await page.screenshot({
        path: path + '.png',
        animations: 'disabled',
        mask: [
          page.locator(
            '.ant-table-tbody, input,.ant-modal-body,.ant-avatar,.header-user-dropdown',
          ),
        ],
      });
  }
  if (!reference) {
    expect.soft(item.zoom).toBeCloseTo(scale, 2);
    expect.soft(item.root).toBeCloseTo(font, 2);
    if (kind.startsWith('dialog')) {
      expect.soft(item.modalOverflow).toBeLessThanOrEqual(1);
      expect.soft(item.footerOverflow).toBeLessThanOrEqual(1);
      expect.soft(item.innerOverflow).toBeLessThanOrEqual(1);
    } else {
      expect.soft(item.overflow).not.toBeNull();
      expect.soft(item.overflow).toBeLessThanOrEqual(1);
      expect.soft(item.outer).toBeLessThanOrEqual(1);
    }
  }
}

test('同一账号的用户列表、展开查询、分配角色和数据权限', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.name));
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const row = page.getByRole('row').filter({ hasText: '测试员工2' }).first();
  await expect(row).toBeVisible({ timeout: 50000 });
  const toggle = page
    .locator('.vben-crud-search-actions')
    .getByText('展开', { exact: true });
  for (const font of fonts) {
    await resize(page, 1);
    const pref = page
      .locator(
        'button[aria-label="偏好设置"],.header-quick-actions button[class*="shrink_0.3s"]',
      )
      .first();
    await pref.click({ timeout: 8000 });
    const field = page
      .getByRole('heading', { name: '基础字号', exact: true })
      .locator('..')
      .locator('input')
      .first();
    await field.fill(String(font / 16), { timeout: 7000 });
    await field.press('Tab');
    await expect(field).toHaveValue(String(font / 16));
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    for (const scale of scales) {
      await resize(page, scale);
      await record(page, 'list', font, scale);
      await expect(toggle).toBeVisible();
      await toggle.click();
      await page.waitForTimeout(450);
      await record(page, 'expanded', font, scale);
      await page
        .locator('.vben-crud-search-actions')
        .getByText('收起', { exact: true })
        .click();
    }
    for (const [kind, action] of [
      ['dialogRole', '分配角色'],
      ['dialogScope', '数据权限分配'],
    ] as const) {
      await resize(page, 1.8);
      await row
        .getByText(action, { exact: true })
        .first()
        .click({ timeout: 8000 });
      const dialog = page.locator('.ant-modal:visible').last();
      await expect(dialog).toBeVisible();
      for (const scale of [1.8, 2, 1, 1.25, 1.5, 4]) {
        await resize(page, scale);
        await record(page, kind, font, scale);
      }
      await dialog.locator('.ant-modal-close').click();
      await expect(dialog).toBeHidden();
    }
  }
  expect(errors).toEqual([]);
});

test('固定 25 条数据下的分页、滚动和翻页', async ({ page, baseURL }) => {
  const url = baseURL + '/tests/e2e/fixtures/crud-zoom-height.html';
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!DOCTYPE html><html><head><style>html,body,#app{height:100%;margin:0}.fixture{height:100%;display:flex;flex-direction:column}.fixture-main{display:flex;flex:1;min-height:0}</style></head><body><div id="app"></div><script type="module" src="./crud-zoom-height.ts"></script></body></html>',
    }),
  );
  await page.addInitScript(() => localStorage.setItem('admin-interface-scale:crud-height', '4'));
  await page.goto(url);
  const pager = page.locator('.ant-pagination'),
    body = page.locator('.ant-table-body');
  await expect(pager).toBeVisible({ timeout: 50000 });
  await pager.locator('.ant-select').click();
  await page.getByText('20 / page', { exact: true }).last().click();
  await expect(body.getByText('记录 20', { exact: true })).toBeAttached();
  for (const font of fonts) {
    await page.evaluate(
      (f) =>
        document.documentElement.style.setProperty(
          '--font-size-base',
          f + 'px',
        ),
      font,
    );
    for (const scale of scales) {
      await resize(page, scale);
      await body.evaluate((e) => (e.scrollTop = 0));
      await record(page, 'fixture', font, scale);
      const before = (await pager.boundingBox())!;
      await body.evaluate((e) => (e.scrollTop = e.scrollHeight));
      await page.waitForTimeout(100);
      const after = (await pager.boundingBox())!;
      expect.soft(Math.abs(before.y - after.y)).toBeLessThanOrEqual(1);
      expect
        .soft(
          await body.evaluate(
            (e) => e.scrollHeight - e.clientHeight - e.scrollTop,
          ),
        )
        .toBeLessThanOrEqual(1);
    }
    await pager.locator('[title="2"].ant-pagination-item').click();
    await expect(pager).toContainText('21-25');
    await pager.locator('[title="1"].ant-pagination-item').click();
    await expect(pager).toContainText('1-20');
  }
});
