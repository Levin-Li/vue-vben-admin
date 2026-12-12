import type { Page } from '@playwright/test';

import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const fixture = fileURLToPath(
  new URL('fixtures/interface-scale.html', import.meta.url),
);
const origin = process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669';
const fixtureUrl = `${origin}/@fs${fixture}`;

async function openFixture(page: Page) {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
}
function modeSelect(page: Page) {
  return page.locator('.ant-select[aria-label="界面大小模式"]');
}
function openedOptions(page: Page) {
  return page.locator('.ant-select-dropdown:visible').last();
}
async function chooseMode(page: Page, label: '不缩放' | '自动' | '自定义') {
  await modeSelect(page).click();
  await openedOptions(page)
    .locator('.ant-select-item-option-content')
    .filter({ hasText: new RegExp(`^${label}`) })
    .click();
}
async function chooseCustom(page: Page, label: string) {
  await chooseMode(page, '自定义');
  const slider = page.getByRole('slider', { name: '自定义比例' });
  await expect(slider).toBeVisible();
  const max = Number(await slider.getAttribute('aria-valuemax'));
  const target = Number.parseInt(label, 10);
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('无法读取测试视口');
  const cap = Math.floor(
    Math.min(
      4,
      Math.max(1, viewport.width / 1920),
      Math.max(1, viewport.height / 1080),
    ) * 100,
  );
  let step = 15;
  if (cap <= 200) step = 5;
  else if (cap <= 300) step = 10;
  const index = Math.round((target - 100) / step);
  expect(index).toBeLessThanOrEqual(max);
  await slider.focus();
  if (index === max) {
    await page.keyboard.press('End');
  } else {
    await page.keyboard.press('Home');
    for (let i = 0; i < index; i++) await page.keyboard.press('ArrowRight');
  }
  await page.keyboard.press('Escape');
}
async function expectZoom(page: Page, value: string) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe(value);
}

test('自动比例按视口实际计算且上限随空间变化', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openFixture(page);
  await expectZoom(page, '1');
  await expect(modeSelect(page)).toContainText('自动（当前 100%）');
  for (const [width, height, zoom] of [
    [2304, 1296, '1.2'],
    [2560, 1440, '1.33'],
    [3440, 1440, '1.33'],
    [3840, 2160, '2'],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expectZoom(page, zoom);
    await expect(modeSelect(page)).toContainText(`当前 ${Number(zoom) * 100}%`);
  }
});

test('模式菜单同时显示自动计算值与自定义比例', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await openFixture(page);
  await modeSelect(page).click();
  await expect(openedOptions(page)).toContainText('自动（当前 133%）');
  await expect(openedOptions(page)).toContainText('自定义（100%）');
  await page.keyboard.press('Escape');
  await chooseCustom(page, '120%');
  await modeSelect(page).click();
  await expect(openedOptions(page)).toContainText('自动（133%）');
  await expect(openedOptions(page)).toContainText('自定义（当前 120%）');
  await expect(
    page.locator('.ant-select[aria-label="自定义比例"]'),
  ).toHaveCount(0);
});

test('三种模式、用户隔离、旧偏好迁移和窗口限幅恢复', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 });
  await openFixture(page);
  await expectZoom(page, '2');
  await chooseMode(page, '不缩放');
  await expectZoom(page, '1');
  await expect(modeSelect(page)).toContainText('不缩放（当前 100%）');
  await page.reload();
  await expect(modeSelect(page)).toContainText('不缩放（当前 100%）');
  await chooseCustom(page, '175%');
  await expectZoom(page, '1.75');
  await expect(modeSelect(page)).toContainText('自定义（当前 175%）');
  await page.setViewportSize({ width: 2304, height: 1296 });
  await expectZoom(page, '1.2');
  await expect(modeSelect(page)).toContainText('自定义（当前 120%）');
  await page.setViewportSize({ width: 3840, height: 2160 });
  await expectZoom(page, '1.75');
  await chooseMode(page, '自动');
  await expectZoom(page, '2');
  await chooseMode(page, '自定义');
  await expectZoom(page, '1.75');
  await page.reload();
  await expectZoom(page, '1.75');
  await page.getByRole('button', { name: '切换用户' }).click();
  await expectZoom(page, '2');
  await page.getByRole('button', { name: '切换用户' }).click();
  await expectZoom(page, '1.75');
  await page.evaluate(() =>
    localStorage.setItem('admin-interface-scale:scale-user-a', '1.25'),
  );
  await page.reload();
  await expectZoom(page, '1.25');
  await expect(modeSelect(page)).toContainText('自定义（当前 125%）');
  await page.evaluate(() =>
    localStorage.setItem('admin-interface-scale:scale-user-a', '1'),
  );
  await page.reload();
  await expectZoom(page, '1');
  await expect(modeSelect(page)).toContainText('不缩放（当前 100%）');
});

test('自定义滑块按视口上限分段且不额外占用头部空间', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 });
  await openFixture(page);
  await chooseMode(page, '自定义');
  const slider = page.getByRole('slider', { name: '自定义比例' });
  await expect(slider).toBeVisible();
  await expect(slider).toHaveAttribute('aria-valuemax', '20');
  await expect(
    page.locator('.ant-select[aria-label="自定义比例"]'),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 2304, height: 1296 });
  await chooseMode(page, '自定义');
  await expect(slider).toHaveAttribute('aria-valuemax', '4');
});

test('拖动时只预览，松开后应用并记住比例，滑块支持键盘', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 });
  await openFixture(page);
  await chooseMode(page, '自定义');
  await expectZoom(page, '1');
  const slider = page.getByRole('slider', { name: '自定义比例' });
  await expect(slider).toBeVisible();
  await slider.hover();
  const rail = await page
    .locator('.interface-scale-slider .ant-slider-rail')
    .boundingBox();
  const handle = await slider.boundingBox();
  if (!rail || !handle) throw new Error('滑块不可见');
  await page.mouse.move(
    handle.x + handle.width / 2,
    handle.y + handle.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(rail.x + rail.width / 2, rail.y + rail.height / 2, {
    steps: 6,
  });
  await expect(
    page.locator('.interface-scale-slider-heading').first(),
  ).toContainText('150%');
  await expectZoom(page, '1');
  await page.mouse.up();
  await expectZoom(page, '1.5');
  await page.reload();
  await expectZoom(page, '1.5');
  await chooseMode(page, '自定义');
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expectZoom(page, '1.55');
});

test('150% 时滑块可准确拖动并保存', async ({ page }) => {
  await page.setViewportSize({ width: 2880, height: 1620 });
  await openFixture(page);
  await chooseCustom(page, '150%');
  await expectZoom(page, '1.5');
  await chooseMode(page, '自定义');
  const slider = page.getByRole('slider', { name: '自定义比例' });
  await expect(slider).toBeVisible();
  await slider.hover();
  const rail = await page
    .locator('.interface-scale-slider .ant-slider-rail')
    .boundingBox();
  const handle = await slider.boundingBox();
  if (!rail || !handle) throw new Error('滑块不可见');
  await page.mouse.move(
    handle.x + handle.width / 2,
    handle.y + handle.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(rail.x + rail.width / 2, rail.y + rail.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  await expectZoom(page, '1.25');
  await page.reload();
  await expectZoom(page, '1.25');
});

test('200% 下倍率选择、弹窗和缩窗后的偏好恢复', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 });
  await openFixture(page);
  await expectZoom(page, '2');
  await chooseCustom(page, '190%');
  await expectZoom(page, '1.9');
  await chooseCustom(page, '200%');
  await expectZoom(page, '2');
  await page.getByRole('button', { name: '打开弹窗' }).click();
  const modal = page.locator('.ant-modal');
  await expect(modal).toBeVisible();
  await expect
    .poll(async () => {
      const r = await modal.boundingBox();
      return r
        ? Math.max(-r.x, -r.y, r.x + r.width - 3840, r.y + r.height - 2160)
        : Infinity;
    })
    .toBeLessThanOrEqual(1);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expectZoom(page, '1');
  await expect(modeSelect(page)).toContainText('当前 100%');
  await page.reload();
  await expectZoom(page, '1');
  await page.setViewportSize({ width: 3840, height: 2160 });
  await expectZoom(page, '2');
});

test('平台超管顶部组件右侧菜单在 120%、125% 和 200% 可点击', async ({
  page,
}) => {
  const file = fileURLToPath(
    new URL('fixtures/zoom-user-header.html', import.meta.url),
  );
  const url = `${origin}/@fs${file}`;
  await page.route(url, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(file, 'utf8'),
    }),
  );
  await page.setViewportSize({ width: 3840, height: 2160 });
  await page.goto(url);
  await expectZoom(page, '2');
  for (const [label, value] of [
    ['120%', '1.2'],
    ['125%', '1.25'],
    ['200%', '2'],
  ] as const) {
    await chooseCustom(page, label);
    await expectZoom(page, value);
    await page.getByText('平台超管', { exact: true }).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect
      .poll(async () => {
        const r = await menu.boundingBox();
        return r
          ? Math.max(-r.x, -r.y, r.x + r.width - 3840, r.y + r.height - 2160)
          : Infinity;
      })
      .toBeLessThanOrEqual(1);
    const item = await page
      .getByText('个人中心测试', { exact: true })
      .boundingBox();
    if (!item) throw new Error('菜单项不可见');
    await page.mouse.click(item.x + item.width / 2, item.y + item.height / 2);
    await expect(page.getByTestId('header-selection')).toHaveText('已选择');
  }
});

for (const [label, value, width, height] of [
  ['120%', '1.2', 2304, 1296],
  ['150%', '1.5', 2880, 1620],
  ['200%', '2', 3840, 2160],
  ['400%', '4', 7680, 4320],
] as const) {
  test(`右上角菜单 ${label} 打开、选择及关闭后可继续操作`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openFixture(page);
    await expectZoom(page, value);
    await chooseCustom(page, label);
    const trigger = page.getByTestId('edge-user-menu').getByText('测试管理员');
    const clickTrigger = async () => {
      const bounds = await trigger.boundingBox();
      if (!bounds) throw new Error('用户菜单入口不可见');
      await page.mouse.click(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2,
      );
    };
    await clickTrigger();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect
      .poll(async () => {
        const r = await menu.boundingBox();
        return r
          ? Math.max(-r.x, -r.y, r.x + r.width - width, r.y + r.height - height)
          : Infinity;
      })
      .toBeLessThanOrEqual(1);
    const item = await page
      .getByText('个人中心测试', { exact: true })
      .boundingBox();
    if (!item) throw new Error('菜单项不可见');
    await page.mouse.click(item.x + item.width / 2, item.y + item.height / 2);
    await expect(page.getByTestId('profile-click-result')).toHaveText('已选择');
    await expect(menu).toBeHidden();
    await clickTrigger();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await chooseMode(page, '不缩放');
    await expectZoom(page, '1');
  });
}

test('400% 压力场景下右侧用户菜单可点击', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 });
  await openFixture(page);
  await expectZoom(page, '2');
  await page.evaluate(() => {
    const r = document.documentElement;
    r.style.zoom = '4';
    r.style.setProperty('--admin-interface-scale', '4');
    r.style.setProperty(
      '--admin-interface-viewport-width',
      `${innerWidth / 4}px`,
    );
    r.style.setProperty(
      '--admin-interface-viewport-height',
      `${innerHeight / 4}px`,
    );
    r.dataset.adminInterfaceScale = '';
  });
  await page.getByTestId('edge-user-menu').getByText('测试管理员').click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await expect
    .poll(async () => {
      const r = await menu.boundingBox();
      return r
        ? Math.max(-r.x, -r.y, r.x + r.width - 3840, r.y + r.height - 2160)
        : Infinity;
    })
    .toBeLessThanOrEqual(1);
  const item = await page
    .getByText('个人中心测试', { exact: true })
    .boundingBox();
  if (!item) throw new Error('菜单项不可见');
  await page.mouse.click(item.x + item.width / 2, item.y + item.height / 2);
  await expect(page.getByTestId('profile-click-result')).toHaveText('已选择');
});

test('150% 下拉、组织选择、日期、弹窗与菜单均可操作', async ({ page }) => {
  await page.setViewportSize({ width: 2880, height: 1620 });
  await openFixture(page);
  await expectZoom(page, '1.5');
  await chooseCustom(page, '150%');
  await page.getByRole('button', { name: '菜单二' }).click();
  const target = await page
    .getByRole('button', { name: '菜单二' })
    .boundingBox();
  const mark = await page.getByTestId('indicator').boundingBox();
  if (!target || !mark) throw new Error('菜单不可见');
  expect(Math.abs(target.y - mark.y)).toBeLessThan(2);
  await chooseCustom(page, '110%');
  await expectZoom(page, '1.1');
  await chooseCustom(page, '150%');
  await expectZoom(page, '1.5');
  const edge = page.getByLabel('边缘选择');
  await edge.click();
  await page.getByText('边缘选项', { exact: true }).last().click();
  await expect(edge).toContainText('边缘选项');
  await page
    .getByText('请选择用户或组织', { exact: true })
    .locator('..')
    .locator('input')
    .click();
  const org = page.locator(
    '.user-org-selector__dropdown:not(.ant-select-dropdown-hidden)',
  );
  await expect(org).toBeVisible();
  await page.getByText('示例组织', { exact: true }).last().click();
  await expect(org).toBeHidden();
  const date = page.getByPlaceholder('选择日期');
  await date.click();
  const calendar = page.locator(
    '.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)',
  );
  await expect(calendar).toBeVisible();
  await page
    .locator('.ant-picker-cell-in-view .ant-picker-cell-inner')
    .first()
    .click();
  await expect(date).not.toHaveValue('');
  await page.getByRole('button', { name: '操作菜单' }).click();
  await page.getByText('菜单操作').last().click();
  await page.getByRole('button', { name: '浮层操作' }).click();
  await page.getByRole('button', { name: '浮层按钮' }).click();
  await page.getByRole('button', { name: '提示按钮' }).hover();
  await expect(
    page.locator('.ant-tooltip:not(.ant-tooltip-hidden)'),
  ).toBeVisible();
});

test('窄视口 150% 日期范围面板可滚动操作（定位压力测试）', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await openFixture(page);
  await expectZoom(page, '1');
  await page.evaluate(() => {
    const r = document.documentElement;
    r.style.zoom = '1.5';
    r.style.setProperty('--admin-interface-scale', '1.5');
    r.style.setProperty(
      '--admin-interface-viewport-width',
      `${innerWidth / 1.5}px`,
    );
    r.style.setProperty(
      '--admin-interface-viewport-height',
      `${innerHeight / 1.5}px`,
    );
    r.dataset.adminInterfaceScale = '';
  });
  await page.locator('.ant-picker-range input').first().click();
  const popup = page.locator(
    '.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)',
  );
  await expect(popup).toBeVisible();
  await expect
    .poll(async () => {
      const r = await popup.boundingBox();
      return r
        ? Math.max(-r.x, -r.y, r.x + r.width - 640, r.y + r.height - 480)
        : Infinity;
    })
    .toBeLessThanOrEqual(1);
  const panel = popup.locator('.ant-picker-panel-container');
  const sizes = await panel.evaluate((e) => ({
    width: e.clientWidth,
    scrollWidth: e.scrollWidth,
  }));
  if (sizes.scrollWidth > sizes.width) {
    await panel.evaluate((e) => {
      e.scrollLeft = e.scrollWidth;
    });
    expect(await panel.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
    await panel.evaluate((e) => {
      e.scrollLeft = 0;
    });
  }
  await popup
    .locator('.ant-picker-cell-in-view .ant-picker-cell-inner')
    .first()
    .click();
  await expect(page.locator('.ant-picker-range input').first()).not.toHaveValue(
    '',
  );
});

test('真实侧边菜单高亮随 150% 和倍率变化对齐', async ({ page }) => {
  const file = fileURLToPath(
    new URL('fixtures/zoom-menu.html', import.meta.url),
  );
  const url = `${origin}/@fs${file}`;
  await page.route(url, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(file, 'utf8'),
    }),
  );
  await page.goto(url);
  await page.evaluate(() => {
    document.documentElement.style.zoom = '1.5';
    window.dispatchEvent(new Event('admin-interface-scale-change'));
  });
  const target = page.getByRole('menuitem').filter({ hasText: '菜单二' });
  await target.click();
  const indicator = page.locator('.menu-sliding-indicator');
  const aligned = async () => {
    const a = await target.boundingBox();
    const b = await indicator.boundingBox();
    return a && b
      ? Math.max(
          Math.abs(a.x - b.x),
          Math.abs(a.y - b.y),
          Math.abs(a.width - b.width),
          Math.abs(a.height - b.height),
        )
      : Infinity;
  };
  await expect.poll(aligned).toBeLessThan(2);
  await page.evaluate(() => {
    document.documentElement.style.zoom = '1.25';
    window.dispatchEvent(new Event('admin-interface-scale-change'));
  });
  await expect.poll(aligned).toBeLessThan(2);
});

test('设备像素密度不改变相同 CSS 视口的自动比例', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await openFixture(page);
  await expectZoom(page, '1');
  expect(await page.evaluate(() => devicePixelRatio)).toBe(2);
  await context.close();
});

test('存储失败提示用户且当前选择仍生效', async ({ page }) => {
  await page.setViewportSize({ width: 2304, height: 1296 });
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
  });
  await openFixture(page);
  await expectZoom(page, '1.2');
  await chooseMode(page, '不缩放');
  await expectZoom(page, '1');
  await expect(
    page.getByText('无法保存界面大小，刷新后可能恢复默认'),
  ).toBeVisible();
});

test('重复尺寸事件不重复写入，突发事件只应用最终倍率', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openFixture(page);
  await expectZoom(page, '1');
  const result = await page.evaluate(async () => {
    let count = 0;
    const obs = new MutationObserver((m) => {
      count += m.length;
    });
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-admin-interface-scale'],
    });
    for (let i = 0; i < 50; i++) window.dispatchEvent(new Event('resize'));
    await new Promise((r) => setTimeout(r, 250));
    const repeated = count;
    let height = 1080;
    let width = 1920;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      get: () => width,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      get: () => height,
    });
    for (let i = 0; i < 50; i++) {
      width = 2000 + i * 6;
      height = 1125 + i * 3;
      window.dispatchEvent(new Event('resize'));
    }
    width = 2304;
    height = 1296;
    window.dispatchEvent(new Event('resize'));
    await new Promise((r) => setTimeout(r, 300));
    const zoom = document.documentElement.style.zoom;
    obs.disconnect();
    return { repeated, changes: count - repeated, zoom };
  });
  expect(result.repeated).toBe(0);
  expect(result.changes).toBeLessThanOrEqual(5);
  expect(result.zoom).toBe('1.2');
});
