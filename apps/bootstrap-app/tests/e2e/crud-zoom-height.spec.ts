import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

test('公共 CRUD 缩放后限制可用高度，分页跟随表格且保留固定列', async ({
  page,
}) => {
  const file = fileURLToPath(
    new URL('fixtures/crud-zoom-height.html', import.meta.url),
  );
  const url = `http://127.0.0.1:15670/@fs${file}`;
  await page.route(url, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(file, 'utf8'),
    }),
  );
  await page.goto(url);
  const section = page.locator('.vben-crud-list-section');
  const pagination = section.locator('.ant-pagination');
  const body = section.locator('.ant-table-body');
  await expect(pagination).toBeVisible({ timeout: 30_000 });
  await expect(pagination).toContainText('1-10');
  const initial = await page.evaluate(() => {
    const paginationElement = document.querySelector('.ant-pagination');
    const sectionElement = document.querySelector('.vben-crud-list-section');
    if (!paginationElement || !sectionElement) throw new Error('列表未渲染');
    const p = paginationElement.getBoundingClientRect();
    const s = sectionElement.getBoundingClientRect();
    return {
      space: s.bottom - p.bottom,
      position: getComputedStyle(paginationElement).position,
    };
  });
  expect(initial.position).not.toBe('fixed');
  expect(initial.space).toBeGreaterThan(100);
  await pagination.locator('.ant-select').click();
  await page.getByText('20 / page', { exact: true }).last().click();
  await expect(pagination).toContainText('1-20');
  const maxHeights: number[] = [];
  for (const [width, height, zoom] of [
    [1920, 1080, '1'],
    [2400, 1350, '1.25'],
    [2880, 1620, '1.5'],
    [3840, 2160, '2'],
    [7680, 4320, '4'],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.zoom))
      .toBe(zoom);
    await expect
      .poll(async () => {
        const r = await section.boundingBox();
        return r ? Math.abs(r.y + r.height - height) : Infinity;
      })
      .toBeLessThanOrEqual(32 * Number(zoom));
    await expect
      .poll(async () => {
        const p = await pagination.boundingBox();
        return p ? Math.max(-p.y, p.y + p.height - height) : Infinity;
      })
      .toBeLessThanOrEqual(1);
    const info = await body.evaluate((e) => ({
      height: e.clientHeight,
      scroll: e.scrollHeight,
      max: Number.parseFloat(e.style.maxHeight),
    }));
    expect(info.scroll).toBeGreaterThan(info.height);
    maxHeights.push(info.max);
    const before = await pagination.boundingBox();
    await body.evaluate((e) => {
      e.scrollTop = e.scrollHeight;
    });
    await expect
      .poll(() => body.evaluate((e) => e.scrollTop))
      .toBeGreaterThan(0);
    const after = await pagination.boundingBox();
    if (!before || !after) throw new Error('分页不可见');
    expect(Math.abs(before.y - after.y)).toBeLessThanOrEqual(1);
    const left = section
      .locator('.ant-table-header .ant-table-cell-fix-left')
      .first();
    const right = section
      .locator('.ant-table-header .ant-table-cell-fix-right')
      .first();
    await expect(left).toBeVisible();
    await expect(right).toBeVisible();
    expect(await left.evaluate((e) => getComputedStyle(e).position)).toBe(
      'sticky',
    );
    expect(await right.evaluate((e) => getComputedStyle(e).position)).toBe(
      'sticky',
    );
  }
  expect(Math.max(...maxHeights) - Math.min(...maxHeights)).toBeLessThanOrEqual(
    3,
  );
  await pagination.locator('.ant-pagination-item[title="2"]').click();
  await expect(pagination).toContainText('21-25');
  const lastSection = await section.boundingBox();
  const lastPagination = await pagination.boundingBox();
  if (!lastSection || !lastPagination) throw new Error('末页分页不可见');
  expect(
    lastSection.y +
      lastSection.height -
      (lastPagination.y + lastPagination.height),
  ).toBeGreaterThan(400);
  await page.evaluate(() => {
    let component = (document.querySelector('.vben-crud-page') as any)
      ?.__vueParentComponent;
    while (component && component.type.__name !== 'dynamic-crud-page')
      component = component.parent;
    if (!component) throw new Error('CRUD 未挂载');
    component.setupState.pageDisplayConfig.list.showAllPageRows = true;
  });
  await expect(page.locator('.vben-crud-page')).toHaveClass(
    /vben-crud-page--all-page-rows/,
  );
  const innerScroll = await section
    .locator('.ant-table-body')
    .evaluateAll((elements) =>
      elements.map((e) => ({ scroll: e.scrollHeight, client: e.clientHeight })),
    );
  for (const item of innerScroll)
    expect(item.scroll - item.client).toBeLessThanOrEqual(1);
});
