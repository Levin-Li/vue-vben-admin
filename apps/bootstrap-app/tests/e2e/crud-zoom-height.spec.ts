import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

test('公共 CRUD 缩放后限制可用高度，分页跟随表格且保留固定列', async ({
  page,
}) => {
  const file = fileURLToPath(
    new URL('fixtures/crud-zoom-height.html', import.meta.url),
  );
  const url = `${process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15670'}/@fs${file}?longTable`;
  await page.route(url, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(file, 'utf8'),
    }),
  );
  await page.addInitScript(() =>
    localStorage.setItem('admin-interface-scale:crud-height', '4'),
  );
  let showAllPageRows = false;
  await page.route('**/UiSetting/use/resolve**', (route) =>
    route.fulfill({
      json: {
        code: 0,
        success: true,
        data: {
          id: 'fixture',
          code: 'fixture',
          valueContent: {
            pageDisplay: { version: 1, list: { showAllPageRows } },
          },
        },
      },
    }),
  );
  await page.goto(url);
  const section = page.locator('.vben-crud-list-section');
  const pagination = section.locator('.ant-pagination');
  const body = section.locator('.ant-table-body');
  await expect(pagination).toBeVisible({ timeout: 30_000 });
  // 首屏条数按实际可用高度计算，不把某一旧字号下的 20 条写死。
  await expect(pagination).toContainText(/第 1-\d+ 条 \/ 共 55 条/);
  const initialRows = await body.locator('.ant-table-row').count();
  expect(initialRows).toBeGreaterThanOrEqual(10);
  expect(initialRows).toBeLessThanOrEqual(50);
  // 首屏扩容之后手动切回短表，继续核对分页位置及下方留白。
  await pagination.locator('.ant-select').click();
  await page.getByText('10 / page', { exact: true }).last().click();
  await expect(pagination).toContainText('1-10');
  const initial = await page.evaluate(() => {
    const paginationElement = document.querySelector('.ant-pagination');
    const sectionElement = document.querySelector('.vben-crud-list-section');
    if (!paginationElement || !sectionElement) throw new Error('列表未渲染');
    const p = paginationElement.getBoundingClientRect();
    return {
      space: window.innerHeight - p.bottom,
      position: getComputedStyle(paginationElement).position,
    };
  });
  expect(initial.position).not.toBe('fixed');
  expect(initial.space).toBeGreaterThan(100);
  const expectShortTable = async () => {
    await expect
      .poll(() => body.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeLessThanOrEqual(1);
    await expect
      .poll(() =>
        pagination.evaluate((pager) => {
          const tableBody = pager
            .closest('.vben-crud-table')
            ?.querySelector('.ant-table-body');
          if (!tableBody) throw new Error('分页未关联表体');
          const bottom = tableBody.getBoundingClientRect().bottom;
          const zoom = Number(getComputedStyle(document.documentElement).zoom);
          const gap = (pager.getBoundingClientRect().top - bottom) / zoom;
          return Math.abs(
            gap - Number.parseFloat(getComputedStyle(pager).marginTop),
          );
        }),
      )
      .toBeLessThanOrEqual(1);
  };
  await expectShortTable();
  await pagination.locator('.ant-select').click();
  await page.getByText('50 / page', { exact: true }).last().click();
  await expect(pagination).toContainText('1-50');
  await expect(body.getByText('记录 50', { exact: true })).toBeAttached();
  // 切换每页条数后，Ant 会异步把表体滚回首行，先等待分页浮层收起。
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  const maxHeights: number[] = [];
  for (const [width, height, zoom] of [
    [1920, 1080, '1'],
    [2400, 1350, '1.25'],
    [2880, 1620, '1.5'],
    [3456, 1944, '1.8'],
    [3840, 2160, '2'],
    [6720, 3780, '3.5'],
    [7680, 4320, '4'],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.style.getPropertyValue(
            '--admin-interface-scale',
          ),
        ),
      )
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
    // scroll.y 按布局像素向下取整，剩余空隙应不足一个布局像素。
    // 越界仍按显示像素检查，不能按 zoom 放宽。
    const gap = () =>
      pagination.evaluate(
        (e) =>
          (e.closest('.vben-crud-table')?.getBoundingClientRect().bottom ??
            Infinity) - e.getBoundingClientRect().bottom,
      );
    await expect.poll(gap).toBeGreaterThanOrEqual(-1);
    await expect.poll(gap).toBeLessThan(Number(zoom));
    console.log('BOTTOM_GAP', zoom, await gap());
    await expect
      .poll(() =>
        page.evaluate(() =>
          Math.max(
            window.scrollY,
            document.documentElement.scrollHeight - window.innerHeight,
            document.querySelector('.vben-crud-table')?.scrollTop ?? 0,
          ),
        ),
      )
      .toBeLessThanOrEqual(1);
    // 视口、根字号、布局内容 CSS 变量分帧更新，先确认分页位置稳定再测滚动。
    await expect
      .poll(() =>
        pagination.evaluate(async (element) => {
          await document.fonts.ready;
          const positions = [];
          for (let i = 0; i < 6; i++) {
            await new Promise(requestAnimationFrame);
            positions.push(element.getBoundingClientRect().top);
          }
          return Math.max(...positions) - Math.min(...positions);
        }),
      )
      .toBeLessThan(0.1);
    const info = await body.evaluate((e) => ({
      height: e.clientHeight,
      scroll: e.scrollHeight,
      max: Number.parseFloat(e.style.maxHeight),
    }));
    expect(info.scroll).toBeGreaterThan(info.height);
    const scale = Number(zoom);
    const sizes = await pagination.evaluate((element) => ({
      root: Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      ),
      zoom: getComputedStyle(document.documentElement).zoom,
      font: Number.parseFloat(getComputedStyle(element).fontSize),
      margin: Number.parseFloat(getComputedStyle(element).marginTop),
    }));
    expect(Number(sizes.zoom)).toBe(scale);
    expect(sizes.root).toBeCloseTo(16, 1);
    expect(sizes.font).toBeCloseTo(14, 1);
    expect(sizes.margin).toBeCloseTo(8, 1);
    maxHeights.push(info.max);
    const before = await pagination.boundingBox();
    await expect
      .poll(() =>
        body.evaluate(async (element) => {
          element.scrollTop = element.scrollHeight;
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          return element.scrollTop;
        }),
      )
      .toBeGreaterThan(0);
    await expect(body.getByText('记录 50', { exact: true })).toBeInViewport();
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
    if ([1, 1.8, 3.5, 4].includes(scale)) {
      await pagination.locator('.ant-pagination-item[title="2"]').click();
      await expect(pagination).toContainText('51-55');
      await expect(body.getByText('记录 55', { exact: true })).toBeInViewport();
      await pagination.locator('.ant-pagination-item[title="1"]').click();
      await expect(pagination).toContainText('1-50');
      await expect(body.getByText('记录 1', { exact: true })).toBeInViewport();
      console.log('PAGER', scale, '1 → 2 → 1');
    }
  }
  expect(Math.max(...maxHeights) - Math.min(...maxHeights)).toBeLessThanOrEqual(
    3,
  );
  // 固定 4K 视口切换倍率，覆盖没有 window.resize 的重排。
  await page.setViewportSize({ width: 3840, height: 2160 });
  const mode = page.locator('.ant-select[aria-label="界面缩放模式"]');
  await expect(mode).toContainText('界面自定义缩放（200%）');
  await mode.click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
    .filter({ hasText: /^界面自定义缩放/ })
    .click();
  const slider = page.getByRole('slider', { name: '自定义比例' });
  await slider.focus();
  await page.keyboard.press('End');
  for (let step = 0; step < 4; step++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Escape');
  await expect(mode).toContainText('界面自定义缩放（180%）');
  await expect
    .poll(() =>
      pagination.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          zoom: getComputedStyle(document.documentElement).zoom,
          font: getComputedStyle(element).fontSize,
          visible: rect.top >= 0 && rect.bottom <= window.innerHeight,
          pageScroll: window.scrollY,
          tableScroll: element.closest('.vben-crud-table')?.scrollTop,
        };
      }),
    )
    .toEqual({
      zoom: '1.8',
      font: '14px',
      visible: true,
      pageScroll: 0,
      tableScroll: 0,
    });
  await pagination.locator('.ant-pagination-item[title="2"]').click();
  await expect(pagination).toContainText('51-55');
  await expectShortTable();
  const lastSection = await section.boundingBox();
  const lastPagination = await pagination.boundingBox();
  if (!lastSection || !lastPagination) throw new Error('末页分页不可见');
  expect(
    (await page.evaluate(() => window.innerHeight)) -
      (lastPagination.y + lastPagination.height),
  ).toBeGreaterThan(400);
  // 按真实加载路径读取展示设置，避免直接修改组件内部计算结果。
  showAllPageRows = true;
  await page.reload();
  await expect(page.locator('.vben-crud-page')).toHaveClass(
    /vben-crud-page--all-page-rows/,
  );
  await pagination.locator('.ant-select').click();
  await page.getByText('50 / page', { exact: true }).last().click();
  await expect(pagination).toContainText('1-50');
  await expect(section.getByText('记录 50', { exact: true })).toBeAttached();
  const innerScroll = await section
    .locator('.ant-table-body')
    .evaluateAll((elements) =>
      elements.map((e) => ({ scroll: e.scrollHeight, client: e.clientHeight })),
    );
  for (const item of innerScroll)
    expect(item.scroll - item.client).toBeLessThanOrEqual(1);
});
