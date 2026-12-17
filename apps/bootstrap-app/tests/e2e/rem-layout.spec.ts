import process from 'node:process';

import { expect, test } from '@playwright/test';

const origin = process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669';

test('不同视口下图表、卡片留白和打印弹窗只缩放一次', async ({ page }) => {
  const url = `${origin}/tests/e2e/fixtures/rem-layout.html`;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./rem-layout.ts"></script>',
    }),
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#fixed canvas').first()).toBeVisible({
    timeout: 45_000,
  });
  async function sample(width: number, height: number, root: number, zoom = 1) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('html')).toHaveCSS('font-size', `${root}px`);
    await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
    const unit = root * zoom;
    for (const [id, rem] of Object.entries({
      automatic: 16.25,
      standalone: 16.25,
      preview: 11.25,
      minimum: 7.5,
      fallback: 16.25,
    })) {
      const plot = page.locator(`#${id} canvas`).first();
      await expect
        .poll(
          async () => {
            const box = await plot.boundingBox();
            return Math.abs((box?.height ?? 0) - unit * rem);
          },
          { message: `${id} @ ${width}` },
        )
        .toBeLessThanOrEqual(zoom + 0.1);
    }
    for (const id of ['fixed', 'maximum', 'automatic', 'fill', 'fallback']) {
      const card = page.locator(`#${id} .report-card`);
      await expect
        .poll(() =>
          card.evaluate((e) =>
            Math.max(
              e.scrollWidth - e.clientWidth,
              e.scrollHeight - e.clientHeight,
            ),
          ),
        )
        .toBeLessThanOrEqual(1);
    }
    for (const [id, units] of Object.entries({
      fixed: 24.5,
      maximum: 38,
      fill: 34,
      minimum: 10,
    })) {
      const card = page.locator(`#${id} .report-card`);
      await expect
        .poll(async () => {
          const rect = await card.boundingBox();
          return Math.abs((rect?.height ?? 0) - units * unit);
        })
        .toBeLessThanOrEqual(zoom + 0.1);
    }
    // 50rem 纵向布局扣除 16rem 固定兄弟和 1rem 间距后，内层横向容器剩余 33rem。
    await expect
      .poll(async () => {
        const rect = await page
          .locator('#mixed .report-card')
          .last()
          .boundingBox();
        return Math.abs((rect?.height ?? 0) - 33 * unit);
      })
      .toBeLessThanOrEqual(zoom + 0.1);
    const chart = async (id: string) => {
      const rect = await page.locator(`#${id} canvas`).first().boundingBox();
      return rect?.height ?? 0;
    };
    await expect.poll(() => chart('maximum')).toBeGreaterThan(22.5 * unit);
    await expect.poll(() => chart('fill')).toBeGreaterThan(22.5 * unit);
    await expect
      .poll(async () =>
        Math.abs((await chart('fullpreview')) - (await chart('fixed'))),
      )
      .toBeLessThanOrEqual(2 * zoom);
    await expect
      .poll(() =>
        page
          .locator('#minimum .report-card')
          .evaluate((el) => el.scrollHeight - el.clientHeight),
      )
      .toBeGreaterThan(0);
    const metrics = page.locator('#maximum .report-chart-metrics');
    await expect(metrics).toBeVisible();
    await metrics.getByRole('button').last().click();
    await expect(metrics.getByRole('button').last()).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await metrics.getByRole('button').first().click();
    await page.getByRole('button', { name: '打印模板' }).click();
    const dialog = page.locator('.ant-modal-content:visible').last();
    await expect(dialog).toBeVisible();
    await expect
      .poll(async () =>
        dialog.evaluate(
          (el, expected) => {
            const b = el.getBoundingClientRect();
            return Math.max(
              -b.left,
              -b.top,
              b.right - innerWidth,
              b.bottom - innerHeight,
              Math.abs(b.width - expected),
            );
          },
          Math.min(52.5 * unit, width - 2 * unit),
        ),
      )
      .toBeLessThanOrEqual(2);
    await dialog.locator('.ant-modal-close').click();
    await expect(dialog).toBeHidden();
  }
  for (const [w, h, root] of [
    [1366, 768, 16],
    [1920, 1080, 16],
    [2560, 1440, 20],
    [3440, 1440, 20],
    [3840, 2160, 28],
    [5120, 2880, 36],
    [7680, 4320, 52],
  ] as const)
    await sample(w, h, root);
  // 历史自由画布不改变原坐标。固定网格标题增高时，预留空间按实际标题高度增加。
  await expect(page.locator('#canvas .report-card')).toHaveCSS(
    'height',
    '320px',
  );
  const title = page.locator('#fixed .report-card-title');
  await title.evaluate((el) => {
    el.style.minHeight = '6rem';
  });
  await expect
    .poll(async () => {
      const box = await page.locator('#fixed canvas').first().boundingBox();
      return box?.height ?? 0;
    })
    .toBeLessThan(18 * 52);
  await expect
    .poll(() =>
      page
        .locator('#fixed .report-card')
        .evaluate((el) => el.scrollHeight - el.clientHeight),
    )
    .toBeLessThanOrEqual(1);
  await title.evaluate((el) => {
    el.style.removeProperty('min-height');
  });
  await page.getByText('调整比例', { exact: true }).click();
  await sample(3840, 2160, 27);
  await page.getByText('设置上限', { exact: true }).click();
  await sample(3840, 2160, 24);
  for (const label of ['自动', '自定义']) {
    await page.locator('.ant-select[aria-label="界面缩放模式"]').click();
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
      .filter({ hasText: `界面${label}` })
      .click();
    if (label === '自动') await sample(3840, 2160, 18, 1.3);
    else {
      const pct = page.getByLabel('自定义百分比');
      await pct.fill('150');
      await pct.press('Enter');
      await page.keyboard.press('Escape');
      await sample(3840, 2160, 18, 1.5);
    }
  }
});

test('独立预览跨窗口缩放时画布和卡片一起变化', async ({ page }) => {
  const url = `${origin}/tests/e2e/fixtures/report-sample.html?height=1`;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./report-sample.ts"></script>',
    }),
  );
  await page.goto(url);
  const pending = page.waitForEvent('popup');
  await page.getByText('示例预览', { exact: true }).click();
  const popup = await pending;
  try {
    const canvas = popup.locator('.design-preview-card canvas').first();
    await expect(canvas).toBeVisible();
    for (const [width, height, root] of [
      [1920, 1080, 16],
      [3840, 2160, 28],
      [1366, 768, 16],
    ] as const) {
      await popup.setViewportSize({ width, height });
      await expect(popup.locator('.design-preview-card')).toHaveCSS(
        'height',
        `${42.5 * root}px`,
      );
      await expect
        .poll(() =>
          canvas.evaluate((el) => {
            const container = el.closest('.report-plot');
            return container
              ? Math.abs(
                  el.getBoundingClientRect().height -
                    container.getBoundingClientRect().height,
                )
              : Infinity;
          }),
        )
        .toBeLessThanOrEqual(1);
      await expect
        .poll(() => canvas.evaluate((el) => el.getBoundingClientRect().height))
        .toBeGreaterThan(root * 32);
    }
  } finally {
    await popup.close();
  }
});

test('模拟视口与相同分辨率的独立预览一致，外层缩放不改变布局', async ({
  page,
}) => {
  test.setTimeout(160000);
  const url = `${origin}/tests/e2e/fixtures/report-sample.html?responsive=1`;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./report-sample.ts"></script>',
    }),
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const pending = page.waitForEvent('popup');
  await page.getByText('示例预览', { exact: true }).click({ timeout: 60000 });
  const popup = await pending;
  const sizes = [
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
    [3440, 1440],
    [3840, 2160],
    [5120, 2880],
    [7680, 4320],
    [768, 1024],
    [390, 844],
    [844, 390],
  ] as const;
  const measure = () => {
    const cards = Array.from(document.querySelectorAll('.design-preview-card'));
    const charts = Array.from(document.querySelectorAll('canvas'));
    return [
      innerWidth,
      innerHeight,
      document.documentElement.scrollWidth,
      getComputedStyle(document.documentElement).fontSize,
      new Set(cards.map((c) => c.getBoundingClientRect().left)).size,
      charts.length,
      charts[0]?.clientWidth,
      charts[0]?.clientHeight,
    ];
  };
  const expected: (number | string | undefined)[][] = [];
  for (const [width, height] of sizes) {
    await popup.setViewportSize({ width, height });
    await expect(popup.locator('canvas').first()).toBeVisible();
    await popup.waitForTimeout(500);
    const data = await popup.evaluate(measure);
    console.log('popup', data.join('/'));
    expect(data[2]).toBe(width);
    expect(data[5]).toBe(4);
    expected.push(data);
  }
  await popup.close();
  await page.getByText('模拟预览', { exact: true }).click();
  const frame = page.frameLocator('iframe[title="报表模拟视口"]');
  const read = () => frame.locator('html').evaluate(measure);
  for (const [i, [width, height]] of sizes.entries()) {
    if (width === 844) await page.getByText('切换横竖屏').click();
    else await page.getByLabel('模拟分辨率').selectOption(`${width}x${height}`);
    await expect.poll(read, { timeout: 6000 }).toEqual(expected[i]);
  }
  await page.getByText('原始比例').click();
  await expect.poll(read).toEqual(expected.at(-1));
  await page.getByLabel('模拟分辨率').selectOption('custom');
  await page.getByLabel('模拟宽度').fill('1600');
  await page.getByLabel('模拟高度').fill('900');
  await page.getByLabel('手动预览比例').fill('60');
  await page.getByLabel('手动预览比例').blur();
  await expect
    .poll(async () => (await read()).slice(0, 2))
    .toEqual([1600, 900]);
  await page.getByText('全屏', { exact: true }).click();
  await page.getByRole('button', { name: /退出(页内)?全屏/ }).click();
  await page.getByText('关闭预览').click();
  await page.getByText('模拟预览', { exact: true }).click();
  await expect
    .poll(async () => (await read()).slice(0, 2))
    .toEqual([1600, 900]);
});

test('整页预览按所属视口拖动自由画布和网格', async ({ page }) => {
  for (const query of ['canvas', 'height']) {
    const url = `${origin}/tests/e2e/fixtures/report-sample.html?${query}=1`;
    await page.route(url, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><div id="app"></div><script type="module" src="./report-sample.ts"></script>',
      }),
    );
    await page.goto(url);
    const pending = page.waitForEvent('popup');
    await page.getByText('示例预览', { exact: true }).click();
    const popup = await pending;
    await popup.setViewportSize({ width: 1920, height: 1080 });
    const cell = popup.locator('.report-preview-cell').first();
    await expect(cell).toBeVisible();
    const bounds = await cell.boundingBox();
    if (!bounds) throw new Error('未找到预览卡片');
    const x = bounds.x + 20,
      y = bounds.y + 20;
    await popup.mouse.move(x, y);
    await popup.mouse.down();
    await popup.mouse.move(x + 10, y + 4, { steps: 3 });
    await popup.mouse.move(
      x + (query === 'canvas' ? 360 : 950),
      y + (query === 'canvas' ? 44 : 0),
      { steps: 12 },
    );
    await popup.mouse.up();
    if (query === 'canvas') {
      await expect(cell).toHaveCSS('left', '360px');
      await expect(cell).toHaveCSS('top', '44px');
    } else await expect(cell).toHaveCSS('grid-column-start', '7');
    await popup.close();
  }
});

test('定宽嵌套容器按比例和余高分配，窄屏填满项另起一行', async ({ page }) => {
  const url = `${origin}/tests/e2e/fixtures/report-sample.html?mixed=1`;
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./report-sample.ts"></script>',
    }),
  );
  await page.goto(url);
  await page.getByText('模拟预览', { exact: true }).click();
  const cards = page
    .frameLocator('iframe[title="报表模拟视口"]')
    .locator('.design-preview-card');
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toHaveCSS('height', '320px');
  await expect(cards.nth(1)).toHaveCSS('height', '468px');
  await expect(cards.last()).toHaveCSS('width', '1404px');
  await page.getByLabel('模拟分辨率').selectOption('390x844');
  await expect(cards.last()).toHaveCSS('width', '366px');
  await expect
    .poll(() => cards.last().evaluate((e) => e.getBoundingClientRect().top))
    .toBeGreaterThan(800);
});

test('设计器响应式矩阵：断点按实际容器和根字号生效，比例受最小绘图区约束', async ({
  page,
}) => {
  const { checkScreens } = await import('./support/responsive-matrix');
  const url = `${origin}/tests/e2e/fixtures/report-sample.html?responsive=1&rules=1`;
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./report-sample.ts"></script>',
    }),
  );
  await page.goto(url);
  await page.getByText('模拟预览', { exact: true }).click();
  const frame = page.frameLocator('iframe[title="报表模拟视口"]');
  const group = frame.locator('.report-layout-group').first();
  await checkScreens(page, async (root, width) => {
    await expect(frame.locator('html')).toHaveCSS('font-size', root + 'px');
    await expect
      .poll(async () =>
        group.evaluate((e) => {
          const view = e.ownerDocument.defaultView!;
          const unit = parseFloat(
            view.getComputedStyle(e.ownerDocument.documentElement).fontSize,
          );
          const w = e.clientWidth / unit;
          const count = new Set(
            [...e.children]
              .filter((child) => child.classList.contains('report-layout-leaf'))
              .map((child) => child.getBoundingClientRect().left),
          ).size;
          return [view.innerWidth, count === (w <= 45 ? 1 : w <= 80 ? 2 : 3)];
        }),
      )
      .toEqual([width, true]);
    await expect
      .poll(() =>
        frame
          .locator('.report-plot')
          .first()
          .evaluate(
            (e, unit) =>
              Math.abs(
                e.clientHeight - Math.max(unit * 7.5, (e.clientWidth * 9) / 16),
              ),
            root,
          ),
      )
      .toBeLessThan(2);
  });
  await page.getByLabel('模拟分辨率').selectOption('1920x1080');
  await page.getByText('一屏展示', { exact: true }).click();
  await expect
    .poll(() => frame.locator('html').evaluate((el) => el.scrollHeight))
    .toBe(1080);
  await page.getByText('检查溢出').click();
  await expect(page.locator('.issues')).toBeVisible();
});

test('窄屏筛选可展开，表格优先列可更换，滚动表头固定', async ({ page }) => {
  const url = `${origin}/tests/e2e/fixtures/responsive-table.html`;
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="app"></div><script type="module" src="./responsive-table.ts"></script>',
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByText('展开筛选').click();
  await expect(page.locator('.report-parameters label:visible')).toHaveCount(
    10,
  );
  await page.getByText('收起筛选').click();
  const box = page.locator('.table-scroll');
  await expect(box.locator('th').first()).toBeVisible();
  await page.locator('.column-priority summary').click();
  await page.getByLabel('列10', { exact: true }).check();
  await expect(box.getByText('列10', { exact: true })).toBeVisible();
  await page.getByLabel('展开全部').check();
  await expect(box.locator('th')).toHaveCount(10);
  await page.locator('.column-priority summary').click();
  await expect
    .poll(() => box.evaluate((e) => e.scrollHeight - e.clientHeight))
    .toBeGreaterThan(50);
  const top = await box
    .locator('th')
    .first()
    .evaluate((el) => el.getBoundingClientRect().top);
  await box.evaluate((el) => (el.scrollTop = 150));
  expect(await box.evaluate((el) => el.scrollTop)).toBe(150);
  expect(
    await box
      .locator('th')
      .first()
      .evaluate((el) => el.getBoundingClientRect().top),
  ).toBeCloseTo(top, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByText('真实数据模拟').click();
  const frame = page.frameLocator('iframe[title="报表模拟视口"]');
  await frame.locator('.ant-picker:visible').first().click();
  await expect(
    frame.locator('.ant-picker-dropdown:visible').first(),
  ).toBeVisible();
  await page.getByText('关闭预览').click();
  await page.getByText('一屏展示', { exact: true }).click();
  await expect(page.getByText('退出一屏')).toBeVisible();
  await page.getByText('退出一屏').click();
  await expect(page.getByText('一屏展示', { exact: true })).toBeVisible();
});
