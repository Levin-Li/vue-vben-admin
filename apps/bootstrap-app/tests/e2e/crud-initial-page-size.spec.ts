import type { Page } from '@playwright/test';

import { readFileSync } from 'node:fs';
import process from 'node:process';

import { expect, test } from '@playwright/test';

type Demo = {
  hide: (close: boolean) => void;
  open: () => void;
  refresh: () => Promise<void>;
  sizes: number[];
};
declare global {
  interface Window {
    paginationDemo: Demo;
    returnFirstPage: () => void;
  }
}
async function setup(page: Page, query = 'fit=500', expectedCalls = 1) {
  const url = `${
    process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669'
  }/tests/e2e/fixtures/page-display-rem.html?${query}`;
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: readFileSync(
        new URL('fixtures/page-display-rem.html', import.meta.url),
        'utf8',
      ),
    }),
  );
  await page.route('**/V1/api/**', (r) =>
    r.fulfill({ json: { code: 0, successful: true, success: true, data: [] } }),
  );
  page.on('pageerror', (error) => {
    throw error;
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect
    .poll(() => sizes(page), { timeout: 20_000 })
    .toHaveLength(expectedCalls);
  if (!query.includes('delay'))
    await expect(page.locator('.ant-spin-spinning')).toHaveCount(0);
}
const sizes = (page: Page) =>
  page.evaluate(() => window.paginationDemo?.sizes ?? []);
for (const width of [1920, 2560, 3840, 7680]) {
  test(`首次容量 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    await setup(page);
    const data = await page.evaluate(() => {
      const el = (s: string) => {
        const found = document.querySelector<HTMLElement>(s);
        if (!found) throw new Error(s);
        return found;
      };
      const body = el('.ant-table-body');
      const pager = el('.ant-pagination');
      const row = el('.ant-table-body tr.ant-table-row');
      return {
        root: Number.parseFloat(
          getComputedStyle(document.documentElement).fontSize,
        ),
        row: row.offsetHeight,
        capacity: Number.parseFloat(getComputedStyle(body).maxHeight),
        bar: body.offsetHeight - body.clientHeight,
        bottom: pager.getBoundingClientRect().bottom,
        rows: body.querySelectorAll('tr.ant-table-row').length,
        sizes: window.paginationDemo?.sizes ?? [],
      };
    });
    console.log('FIT', width, JSON.stringify(data));
    const target =
      [100, 50, 40, 30, 25, 20, 15].find(
        (n) => n * data.row <= data.capacity - data.bar - data.root,
      ) ?? 10;
    expect(data.sizes).toEqual([target]);
    expect(data.rows).toBe(target);
    expect(data.bottom).toBeLessThanOrEqual((width * 9) / 16 + 1);
    await page.setViewportSize({ width: 1400, height: 730 });
    await page.getByText('基础字号20', { exact: true }).click();
    await page.evaluate(() => window.paginationDemo.refresh());
    expect(await sizes(page)).toEqual([...data.sizes, target]);
  });
}
for (const total of [0, 5, 13, 18, 500]) {
  test(`记录 ${total} 条时，返回数据前已按相同空间确定档位`, async ({
    page,
  }) => {
    await setup(page, `fit=${total}&delay`);
    expect(await sizes(page)).toEqual([20]);
    await expect(page.locator('.ant-table-body tr.ant-table-row')).toHaveCount(
      0,
    );
    await page.evaluate(() => window.returnFirstPage());
    await expect(page.locator('.ant-spin-spinning')).toHaveCount(0);
    await expect(page.locator('.ant-table-body tr.ant-table-row')).toHaveCount(
      Math.min(20, total),
    );
    await page.setViewportSize({ width: 1600, height: 650 });
    await page.evaluate(() => window.paginationDemo.refresh());
    expect(await sizes(page)).toEqual([20, 20]);
  });
}
test('空间不足不升档，切走重挂不重算，关闭和刷新才重新评估', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 650 });
  await setup(page, 'fit=23');
  expect(await sizes(page)).toEqual([10]);
  await page.setViewportSize({ width: 1920, height: 1080 });
  const remount = async (close: boolean) => {
    await page.evaluate((close) => window.paginationDemo.hide(close), close);
    await expect(page.locator('.vben-crud-table')).toHaveCount(0);
    await page.evaluate(() => window.paginationDemo.open());
    await expect(
      page.locator('.ant-table-body tr.ant-table-row').first(),
    ).toBeVisible();
    await page.waitForTimeout(350);
  };
  await remount(false);
  expect(await sizes(page)).toEqual([10, 10]);
  await remount(true);
  expect(await sizes(page)).toEqual([10, 10, 20]);
  await page.reload();
  await expect.poll(() => sizes(page)).toEqual([20]);
});
test('手动页大小优先，翻页和重新挂载沿用选择', async ({ page }) => {
  await setup(page);
  const picker = page.locator(
    '.ant-pagination-options-size-changer .ant-select-selector',
  );
  await picker.click();
  const options = page.locator(
    '.ant-select-dropdown:visible .ant-select-item-option-content',
  );
  await expect(options).toHaveCount(8);
  const labels = await options.allTextContents();
  expect(labels.map((x) => Number.parseInt(x, 10))).toEqual([
    10, 15, 20, 25, 30, 40, 50, 100,
  ]);
  await options.nth(1).click();
  await expect(page.locator('.ant-table-body tr.ant-table-row')).toHaveCount(
    15,
  );
  await page.locator('.ant-pagination-item-2').first().click();
  await expect.poll(() => sizes(page)).toEqual([20, 15, 15]);
  await page.evaluate(() => window.paginationDemo.hide(false));
  await expect(page.locator('.vben-crud-table')).toHaveCount(0);
  await page.evaluate(() => window.paginationDemo.open());
  await expect(page.locator('.ant-table-body tr.ant-table-row')).toHaveCount(
    15,
  );
  expect(await sizes(page)).toEqual([20, 15, 15, 15]);
});

test('业务初始值不生成自定义档位', async ({ page }) => {
  await setup(page, 'fit=500&size=23');
  expect(await sizes(page)).toEqual([20]);
  await page
    .locator('.ant-pagination-options-size-changer .ant-select-selector')
    .click();
  await expect(
    page.locator(
      '.ant-select-dropdown:visible .ant-select-item-option-content',
    ),
  ).toHaveCount(8);
});

test('同一宽度下按高度选档，不使用业务传入的非标准条数', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 820 });
  await setup(page, 'fit=5&size=23');
  expect(await sizes(page)).toEqual([15]);
  await page.setViewportSize({ width: 1920, height: 1200 });
  await page.reload();
  await expect.poll(() => sizes(page)).toEqual([25]);
});

test('公共列表首屏骨架、刷新遮罩、失败保护和重试', async ({ page }) => {
  await setup(page, 'fit=500&delay&holdRefresh');
  const frame = page.locator('.crud-list-frame');
  const layer = page.locator('.crud-list-loading');
  const table = page.locator('.vben-crud-table');
  const rows = table.locator('tr.ant-table-row');
  await expect(layer.locator('.dot i')).toHaveCount(4);
  await expect(layer.locator('.crud-skeleton')).toBeVisible();
  await expect(table.locator('.ant-empty')).toHaveCount(0);
  await expect(layer).toHaveText('正在加载数据…');
  await expect(frame).toHaveAttribute('inert');
  await page.evaluate(() => window.returnFirstPage());
  await expect(layer).toHaveCount(0);
  await expect(rows.first()).toBeVisible();
  await page.getByRole('button', { name: '刷新', exact: true }).click();
  await expect(layer.locator('.dot')).toBeVisible();
  await expect(layer.locator('.crud-skeleton')).toHaveCount(0);
  await expect(rows.first()).toBeVisible();
  await expect(frame).toHaveAttribute('inert');
  await page.getByRole('button', { name: '全屏', exact: true }).click();
  await expect(page.locator('.vben-crud-section--fullscreen')).toBeVisible();
  for (const dark of [true, false]) {
    await page.evaluate((dark) => {
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.style.setProperty(
        '--primary',
        dark ? '120 100% 50%' : '240 100% 50%',
      );
    }, dark);
    const color = dark ? 'rgb(0, 255, 0)' : 'rgb(0, 0, 255)';
    await expect(layer.locator('.dot i').first()).toHaveCSS(
      'background-color',
      color,
    );
    await expect(layer.getByText('正在加载数据…')).toHaveCSS('color', color);
  }
  await page.getByRole('button', { name: '退出全屏' }).click();
  for (const zoom of [1, 1.25, 1.5, 2, 3.5, 4]) {
    await page.setViewportSize({ width: 1500 * zoom, height: 900 * zoom });
    await page.evaluate((value) => {
      document.documentElement.style.zoom = String(value);
    }, zoom);
    await expect
      .poll(async () =>
        layer.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const head = document
            .querySelector('.ant-table-header')!
            .getBoundingClientRect();
          const body = document
            .querySelector('.ant-table-body')!
            .getBoundingClientRect();
          const spin = el.querySelector('.dot')!.getBoundingClientRect();
          return (
            box.height > 400 &&
            Math.abs(box.top - head.bottom) < 5 &&
            box.bottom >= body.bottom - 5 &&
            Math.abs(spin.left + spin.width / 2 - box.left - box.width / 2) < 5
          );
        }),
      )
      .toBe(true);
  }
  await page.evaluate(() => window.returnFirstPage());
  await expect(layer).toHaveCount(0);
  await expect(rows.first()).toBeVisible();
  await expect(frame).toHaveAttribute('inert');
  await page.evaluate(() => window.paginationDemo.refresh());
  await expect(frame).not.toHaveAttribute('inert');
});

test('字段策略在布局期间变化时等待新策略再查询', async ({ page }) => {
  await page.addInitScript(() => {
    const read = CSSStyleDeclaration.prototype.getPropertyValue;
    CSSStyleDeclaration.prototype.getPropertyValue = function (key) {
      if (
        key === '--vben-content-height' &&
        document.querySelector('.vben-crud-table')
      ) {
        CSSStyleDeclaration.prototype.getPropertyValue = read;
        window.dispatchEvent(new Event('fixture-layout'));
        return '0';
      }
      return read.call(this, key);
    };
  });
  await setup(page, 'fit=500&layoutPolicy');
  await expect(page.getByText('记录 1', { exact: true }).first()).toBeVisible();
});

for (const changes of [1, 2]) {
  test(`字段策略在请求期间变化 ${changes} 次，丢弃旧响应且只重试一次`, async ({
    page,
  }) => {
    await setup(page, `fit=500&policyChanges=${changes}`, 2);
    await expect(page.getByText('过期响应')).toHaveCount(0);
    if (changes === 1) {
      await expect(
        page.getByText('记录 1', { exact: true }).first(),
      ).toBeVisible();
    } else {
      await expect(
        page.getByText(/^(暂无数据|No data)$/).first(),
      ).toBeVisible();
      expect(await sizes(page)).toHaveLength(2);
    }
  });
}

for (const count of [0, 1]) {
  test(`慢加载提示不受表头遮挡，返回 ${count} 条后恢复高度`, async ({
    page,
  }) => {
    await setup(page, `fit=${count}&delay&holdRefresh`);
    const layer = page.locator('.crud-list-loading');
    const check = async () => {
      await expect(layer.getByText('正在加载数据…')).toBeVisible();
      await expect
        .poll(
          () =>
            layer.evaluate((el) => {
              const frame = el.parentElement!;
              const top = frame
                .querySelector('.ant-table-header')!
                .getBoundingClientRect().bottom;
              const rect = frame.getBoundingClientRect();
              const bottom =
                frame.querySelector('.ant-pagination')?.getBoundingClientRect()
                  .top ?? rect.bottom;
              const spin = el.querySelector('.dot')!.getBoundingClientRect();
              const text = el
                .querySelector('.dot + div')!
                .getBoundingClientRect();
              return (
                spin.top >= top &&
                text.bottom <= bottom &&
                Math.abs(
                  (spin.left + spin.right - rect.left - rect.right) / 2,
                ) < 2 &&
                Math.abs((spin.top + text.bottom - top - bottom) / 2) < 6 &&
                getComputedStyle(frame.querySelector('.vben-crud-table')!)
                  .isolation === 'isolate'
              );
            }),
          { timeout: 3000 },
        )
        .toBe(true);
    };
    await check();
    await page.evaluate(() => window.returnFirstPage());
    await expect(layer).toHaveCount(0);
    const frame = page.locator('.crud-list-frame');
    const height = (await frame.boundingBox())!.height;
    await page.getByRole('button', { name: '刷新', exact: true }).click();
    await check();
    await page.evaluate(() => window.returnFirstPage());
    await expect(layer).toHaveCount(0);
    await expect
      .poll(async () => (await frame.boundingBox())!.height)
      .toBeCloseTo(height, 0);
  });
}

test('500 条数据只在表体滚动，滚到底仍显示分页和最后一行', async ({ page }) => {
  await setup(page, 'fit=500');
  await page.setViewportSize({ width: 1280, height: 640 });
  const body = page.locator('.ant-table-body');
  const pager = page.locator('.ant-pagination');
  const header = page.locator('.ant-table-header');
  await expect(body).toHaveCSS('overflow-y', 'auto');
  await expect
    .poll(() => body.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(0);
  await expect(pager).toBeInViewport({ ratio: 1 });
  const positions = async () =>
    Promise.all([header, pager].map(async (l) => (await l.boundingBox())!.y));
  const before = await positions();
  await body.hover();
  await page.mouse.wheel(0, 5000);
  await expect
    .poll(() =>
      body.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight),
    )
    .toBeLessThanOrEqual(1);
  await expect(body.locator('tr.ant-table-row').last()).toBeInViewport();
  expect(await positions()).toEqual(before);
  const metrics = await body.evaluate((el) => {
    const card = el.closest('.vben-crud-list-section')!;
    const host = card.closest('.vben-crud-page')!;
    return {
      space:
        host.getBoundingClientRect().bottom -
        card.getBoundingClientRect().bottom,
      offset: host.parentElement!.scrollTop,
      scroll: el.scrollTop,
      bar: el.offsetWidth - el.clientWidth,
      last:
        el.querySelector('tr.ant-table-row:last-child')!.getBoundingClientRect()
          .bottom - el.getBoundingClientRect().bottom,
    };
  });
  console.log('500 rows', metrics);
  expect(metrics.offset).toBe(0);
  expect(Math.abs(metrics.space)).toBeLessThan(3);
  expect(metrics.last).toBeLessThanOrEqual(1);
});

test('工作流游标分页在长短页间收缩并保持分页完整可见', async ({ page }) => {
  await page.setViewportSize({ width: 1102, height: 640 });
  await setup(page, 'fit=22&size=20&cursor&delay');
  const pager = page.locator('.crud-cursor-footer');
  const body = page.locator('.ant-table-body');
  const rows = body.locator('tr.ant-table-row');
  const layer = page.locator('.crud-list-loading');
  await expect(layer.locator('.dot')).toBeVisible();
  await expect(pager).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => window.returnFirstPage());
  await expect(rows).toHaveCount(20);
  await expect(layer).toHaveCount(0);
  await expect
    .poll(() => body.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(30);
  const y = (await pager.boundingBox())!.y;
  await body.hover();
  await page.mouse.wheel(0, 3000);
  await expect
    .poll(() =>
      body.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight),
    )
    .toBeLessThanOrEqual(1);
  await expect(rows.last()).toBeInViewport();
  expect((await pager.boundingBox())!.y).toBeCloseTo(y, 0);
  await pager.getByText('下一页').click();
  await expect(rows).toHaveCount(2);
  await expect
    .poll(async () => (await pager.boundingBox())!.y)
    .toBeLessThan(y - 100);
  await pager.getByText('上一页').click();
  await expect(rows).toHaveCount(20);
  await expect
    .poll(async () => (await pager.boundingBox())!.y)
    .toBeCloseTo(y, 0);
});
