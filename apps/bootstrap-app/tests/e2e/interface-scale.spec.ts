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
  return page.locator('.ant-select[aria-label="界面缩放模式"]');
}
function openedOptions(page: Page) {
  return page.locator('.ant-select-dropdown:visible').last();
}
async function chooseMode(page: Page, label: '不缩放' | '自动' | '自定义') {
  await modeSelect(page).click();
  await openedOptions(page)
    .locator('.ant-select-item-option-content')
    .filter({ hasText: new RegExp(`^界面${label}`) })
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
  await expect(slider).toBeHidden();
}
async function expectZoom(page: Page, value: string) {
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

test('自动比例按视口实际计算且上限随空间变化', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openFixture(page);
  await expectZoom(page, '1');
  await expect(
    modeSelect(page).locator('.ant-select-selection-item'),
  ).toHaveText('界面不缩放');
  await chooseMode(page, '自动');
  for (const [width, height, zoom] of [
    [2304, 1296, '1.06'],
    [2560, 1440, '1.1'],
    [3440, 1440, '1.1'],
    [3840, 2160, '1.3'],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expectZoom(page, zoom);
    await expect(modeSelect(page)).toContainText(
      `界面自动缩放（${Math.round(Number(zoom) * 100)}%）`,
    );
  }
});

test('模式菜单同时显示自动计算值与自定义比例', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await openFixture(page);
  await modeSelect(page).click();
  await expect(
    openedOptions(page).locator('.ant-select-item-option-content'),
  ).toHaveText([
    '界面不缩放',
    '界面自动缩放（110%）',
    '界面自定义缩放（100%）',
  ]);
  await expect(openedOptions(page)).toContainText('界面自定义缩放（100%）');
  await page.keyboard.press('Escape');
  await chooseCustom(page, '120%');
  await modeSelect(page).click();
  await expect(openedOptions(page)).toContainText('界面自动缩放（110%）');
  await expect(openedOptions(page)).toContainText('界面自定义缩放（120%）');
  await expect(
    page.locator('.ant-select[aria-label="自定义比例"]'),
  ).toHaveCount(0);
});

test('三种模式、用户隔离、旧偏好迁移和窗口限幅恢复', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 });
  await openFixture(page);
  await expectZoom(page, '1');
  await chooseMode(page, '不缩放');
  await expectZoom(page, '1');
  await expect(
    modeSelect(page).locator('.ant-select-selection-item'),
  ).toHaveText('界面不缩放');
  await page.reload();
  await expect(
    modeSelect(page).locator('.ant-select-selection-item'),
  ).toHaveText('界面不缩放');
  await chooseCustom(page, '175%');
  await expectZoom(page, '1.75');
  await expect(modeSelect(page)).toContainText('界面自定义缩放（175%）');
  await page.setViewportSize({ width: 2304, height: 1296 });
  await expectZoom(page, '1.2');
  await expect(modeSelect(page)).toContainText('界面自定义缩放（120%）');
  await page.setViewportSize({ width: 3840, height: 2160 });
  await expectZoom(page, '1.75');
  await chooseMode(page, '自动');
  await expectZoom(page, '1.3');
  await chooseMode(page, '自定义');
  await expectZoom(page, '1.75');
  await page.reload();
  await expectZoom(page, '1.75');
  await page.getByRole('button', { name: '切换用户' }).click();
  await expectZoom(page, '1');
  await page.getByRole('button', { name: '切换用户' }).click();
  await expectZoom(page, '1.75');
  await page.evaluate(() =>
    localStorage.setItem('admin-interface-scale:scale-user-a', '1.25'),
  );
  await page.reload();
  await expectZoom(page, '1.25');
  await expect(modeSelect(page)).toContainText('界面自定义缩放（125%）');
  await page.evaluate(() =>
    localStorage.setItem('admin-interface-scale:scale-user-a', '1'),
  );
  await page.reload();
  await expectZoom(page, '1');
  await expect(
    modeSelect(page).locator('.ant-select-selection-item'),
  ).toHaveText('界面不缩放');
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
  await chooseCustom(page, '200%');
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
  await expect(modeSelect(page)).toContainText('界面自定义缩放（100%）');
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
  const trigger = page.getByText('平台超管', { exact: true }).first();
  await expect(modeSelect(page)).toHaveCount(0);
  await trigger.click();
  await chooseCustom(page, '200%');
  await expectZoom(page, '2');
  for (const [label, value] of [
    ['120%', '1.2'],
    ['125%', '1.25'],
    ['200%', '2'],
  ] as const) {
    if (!(await modeSelect(page).isVisible())) await trigger.click();
    await chooseCustom(page, label);
    await expectZoom(page, value);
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
    await expect(modeSelect(page)).toHaveCount(0);
    await expectZoom(page, value);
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
    await chooseCustom(page, label);
    await expectZoom(page, value);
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
  await chooseCustom(page, '200%');
  await expectZoom(page, '2');
  await page.evaluate(() => {
    const r = document.documentElement;
    r.style.setProperty('--admin-interface-scale', '4');
    const scale = Number(r.style.getPropertyValue('--admin-interface-scale'));
    r.style.zoom = String(scale);
    r.style.setProperty(
      '--admin-interface-viewport-width',
      window.innerWidth / scale + 'px',
    );
    r.style.setProperty(
      '--admin-interface-viewport-height',
      window.innerHeight / scale + 'px',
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
  // 等浮层完成位置调整，再由真实鼠标点击可见菜单项。
  await menu.getByText('个人中心测试', { exact: true }).click();
  await expect(page.getByTestId('profile-click-result')).toHaveText('已选择');
});

test('150% 下拉、组织选择、日期、弹窗与菜单均可操作', async ({ page }) => {
  await page.setViewportSize({ width: 2880, height: 1620 });
  await openFixture(page);
  await chooseCustom(page, '150%');
  await expectZoom(page, '1.5');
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
    r.style.setProperty('--admin-interface-scale', '1.5');
    const scale = Number(r.style.getPropertyValue('--admin-interface-scale'));
    r.style.zoom = String(scale);
    r.style.setProperty(
      '--admin-interface-viewport-width',
      window.innerWidth / scale + 'px',
    );
    r.style.setProperty(
      '--admin-interface-viewport-height',
      window.innerHeight / scale + 'px',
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
  await chooseMode(page, '自动');
  await expectZoom(page, '1.06');
  await chooseMode(page, '不缩放');
  await expectZoom(page, '1');
  await expect(
    page.getByText('无法保存界面缩放，刷新后可能恢复默认').last(),
  ).toBeVisible();
});

test('重复尺寸事件不重复写入，突发事件只应用最终倍率', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openFixture(page);
  await chooseMode(page, '自动');
  await page.waitForTimeout(400);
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
    const zoom = document.documentElement.style.getPropertyValue(
      '--admin-interface-scale',
    );
    obs.disconnect();
    return { repeated, changes: count - repeated, zoom };
  });
  expect(result.repeated).toBe(0);
  expect(result.changes).toBeLessThanOrEqual(5);
  expect(result.zoom).toBe('1.06');
});

test('报表和工作流画布随全局缩放调整，局部缩放只应用一次', async ({ page }) => {
  const url = fixtureUrl.replace('interface-scale.html', 'scale-graphics.html');
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!DOCTYPE html><html><body><div id="app"></div><script type="module" src="./scale-graphics.ts"></script></body></html>',
    }),
  );
  await page.addInitScript(() =>
    localStorage.setItem('admin-interface-scale:graphics', '4'),
  );
  await page.goto(url);
  const node = page.locator('.graph-node').first();
  const chart = page.locator('canvas').first();
  await expect(chart).toBeVisible({ timeout: 30000 });
  for (const scale of [1, 1.25, 1.5, 1.8, 3.5, 4, 2]) {
    await page.setViewportSize({ width: 1920 * scale, height: 1080 * scale });
    await expectZoom(page, String(scale));
    await expect
      .poll(async () => Math.round((await chart.boundingBox())?.height || 0))
      .toBe(Math.round(260 * scale));
    await expect
      .poll(async () => Math.round((await node.boundingBox())?.width || 0))
      .toBe(Math.round(180 * scale));
    const start = (await node.boundingBox())!;
    const x = start.x + start.width / 2,
      y = start.y + start.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 10 * scale, y, { steps: 4 });
    await page.mouse.up();
    await expect
      .poll(async () =>
        Math.abs((await node.boundingBox())!.x - start.x - 10 * scale),
      )
      .toBeLessThanOrEqual(1);
    // 水平 SVG 路径的包围盒高度为零。核对实际线长以及首尾端点和节点的距离。
    const alignment = await page
      .locator('.graph-lines .visible-edge')
      .first()
      .evaluate((element) => {
        const path = element as SVGPathElement;
        const length = path.getTotalLength();
        const matrix = path.getScreenCTM()!;
        const start = path.getPointAtLength(0).matrixTransform(matrix);
        const end = path.getPointAtLength(length).matrixTransform(matrix);
        const nodes = [...document.querySelectorAll('.graph-node')].map(
          (item) => item.getBoundingClientRect(),
        );
        return {
          length,
          gap: Math.max(
            Math.abs(nodes[0]!.right - start.x),
            Math.abs(nodes[1]!.left - end.x),
          ),
        };
      });
    console.log(
      'GRAPH',
      JSON.stringify({ scale, gap: alignment.gap, length: alignment.length }),
    );
    expect(alignment.length).toBeGreaterThan(0);
    expect(alignment.gap).toBeLessThanOrEqual(10 * scale);
  }
  await page.getByRole('button', { name: '放大流程图' }).click();
  await expect
    .poll(async () => Math.round((await node.boundingBox())?.width || 0))
    .toBe(396);
});

test('自动与自定义独立限幅，手动百分比不叠加 REM', async ({ page }) => {
  await page.setViewportSize({ width: 3840, height: 2160 });
  await openFixture(page);
  const root = page.locator('html');
  await expect(root).toHaveCSS('font-size', '28px');
  await chooseMode(page, '自定义');
  await expectZoom(page, '1');
  await expect(root).toHaveCSS('font-size', '16px');
  const percent = page.getByLabel('自定义百分比');
  await expect(percent).toHaveAttribute('max', '200');
  await percent.fill('173');
  await percent.press('Enter');
  await expectZoom(page, '1.73');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 2560, height: 1440 });
  await expectZoom(page, '1.33');
  await page.setViewportSize({ width: 3840, height: 2160 });
  await expectZoom(page, '1.73');
  await chooseMode(page, '自动');
  await expectZoom(page, '1.3');
  await page.setViewportSize({ width: 9600, height: 5400 });
  await expectZoom(page, '2');
  await chooseMode(page, '自定义');
  await expect(percent).toHaveAttribute('max', '500');
  await percent.fill('450');
  await percent.press('Enter');
  await expectZoom(page, '4.5');
  await page.reload();
  await expectZoom(page, '4.5');
  await chooseMode(page, '不缩放');
  await expectZoom(page, '1');
  await expect(root).toHaveCSS('font-size', '64px');
});

test('悬浮按钮和弹层随模式切换保持锚点与命中', async ({ page }) => {
  test.setTimeout(150000);
  await page.setViewportSize({ width: 3840, height: 2160 });
  await openFixture(page);
  const handle = page.locator('.vben-draggable-floating-panel-handle');
  for (const [mode, width, z] of [
    ['不缩放', 3840, 1],
    ['自动', 3840, 1.3],
    ['自定义', 3456, 1.8],
    ['自定义', 6720, 3.5],
    ['自定义', 7680, 4],
  ] as const) {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    await page.waitForTimeout(400);
    await chooseMode(page, mode);
    if (mode === '自定义') {
      const slider = page.getByRole('slider', { name: '自定义比例' });
      await slider.press('End');
      await slider.press('Escape');
    }
    await expectZoom(page, String(z));
    await page.waitForTimeout(500);
    const panel = page.locator('.vben-draggable-floating-panel');
    const outer = (await panel.boundingBox())!;
    expect.soft(outer.x + outer.width).toBeLessThanOrEqual(width - 12 * z + 2);
    // 贴边后向外拖动应停在边缘，向内应精确跟随。
    const b = (await handle.boundingBox())!;
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 36, y + 24, { steps: 5 });
    await page.mouse.up();
    const after = (await handle.boundingBox())!;
    const room = width - 12 * z - outer.x - outer.width;
    const expected = Math.max(0, Math.min(36, room));
    expect.soft(Math.abs(after.x - b.x - expected)).toBeLessThanOrEqual(2);
    expect
      .soft(Math.abs((await panel.boundingBox())!.width - outer.width))
      .toBeLessThanOrEqual(1);
    if (room < 36) {
      await page.mouse.move(
        after.x + after.width / 2,
        after.y + after.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(
        after.x + after.width / 2 - 36,
        after.y + after.height / 2,
        { steps: 4 },
      );
      await page.mouse.up();
      expect
        .soft(Math.abs((await handle.boundingBox())!.x - after.x + 36))
        .toBeLessThanOrEqual(1);
    }
    expect.soft(Math.abs(after.y - b.y - 24)).toBeLessThanOrEqual(1);
    for (const [name, trigger, popup, button] of [
      [
        '下拉框',
        page.getByLabel('边缘选择'),
        page.locator('.ant-select-dropdown:visible').last(),
        page.getByText('边缘选项', { exact: true }).last(),
      ],
      [
        '日期',
        page.getByPlaceholder('选择日期'),
        page.locator('.ant-picker-dropdown:visible').last(),
        page.locator('.ant-picker-cell-in-view .ant-picker-cell-inner').first(),
      ],
      [
        '菜单',
        page.getByRole('button', { name: '操作菜单' }),
        page.locator('.ant-dropdown:visible').last(),
        page.getByText('菜单操作').last(),
      ],
      [
        '气泡',
        page.getByRole('button', { name: '浮层操作' }),
        page.locator('.ant-popover:visible').last(),
        page.getByRole('button', { name: '浮层按钮' }),
      ],
    ] as const) {
      await trigger.click();
      await expect(popup).toBeVisible({ timeout: 4000 });
      await page.waitForTimeout(420);
      const a = (await trigger.boundingBox())!,
        r = (await popup.boundingBox())!;
      const outside = Math.max(
        0,
        -r.x,
        -r.y,
        r.x + r.width - width,
        r.y + r.height - (width * 9) / 16,
      );
      const gap = Math.max(0, a.y - r.y - r.height, r.y - a.y - a.height);
      const hit = await button.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return el.contains(
          document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
        );
      });
      console.log(
        'FLOAT',
        JSON.stringify({
          mode,
          z,
          name,
          outside,
          gap,
          hit,
          dx: after.x - b.x,
          dy: after.y - b.y,
        }),
      );
      expect.soft(outside, name).toBeLessThanOrEqual(1);
      expect.soft(gap, name).toBeLessThanOrEqual(22 * z);
      expect.soft(r.x).toBeLessThan(a.x + a.width);
      expect.soft(r.x + r.width).toBeGreaterThan(a.x);
      expect.soft(hit, name).toBe(true);
      await button.click({ timeout: 4000 });
      await page.mouse.click(20, 400);
      await page.waitForTimeout(250);
    }
  }
});

test('本地示例报表设计器与独立预览窗口', async ({ page }) => {
  test.setTimeout(150_000);
  const url = fixtureUrl.replace('interface-scale.html', 'report-sample.html');
  await page.route(url, (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><body><div id="app"></div><script type="module" src="./report-sample.ts"></script></body></html>',
    }),
  );
  page.on('pageerror', (e) => console.log('ERROR', e.message.slice(0, 150)));
  await page.goto(url);
  for (const [mode, width, z] of [
    ['不缩放', 1920, 1],
    ['不缩放', 2560, 1],
    ['不缩放', 3840, 1],
    ['不缩放', 7680, 1],
    ['自动', 3840, 1.3],
    ['自定义', 1920, 1],
    ['自定义', 3456, 1.8],
    ['自定义', 6720, 3.5],
    ['自定义', 7680, 4],
  ] as const) {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    await page.waitForTimeout(400);
    await chooseMode(page, mode);
    if (mode === '自定义') {
      if (z > 1)
        await page.getByRole('slider', { name: '自定义比例' }).press('End');
      await page.getByLabel('自定义百分比').press('Escape');
      await expect(page.locator('.interface-scale-slider:visible')).toHaveCount(0);
    }
    await expectZoom(page, String(z));
    await expect(
      page.locator('.design-preview-table:visible').first(),
    ).toBeVisible({ timeout: 6000 });
    const pending = page.waitForEvent('popup', { timeout: 6000 });
    await page.getByText('示例预览', { exact: true }).click();
    const preview = await pending;
    const table = preview.locator('.design-preview-table').first();
    await expect(table).toBeVisible({ timeout: 6000 });
    await expect(table.locator('tbody tr')).toHaveCount(3);
    const out = await table.evaluate((el) =>
      Math.max(
        0,
        el.getBoundingClientRect().right - innerWidth,
        -el.getBoundingClientRect().left,
      ),
    );
    console.log('PREVIEW', JSON.stringify({ mode, width, z, out }));
    expect.soft(out).toBeLessThanOrEqual(1);
    await preview.setViewportSize({width,height:width*9/16});
    await expect(preview.locator('html')).toHaveCSS('zoom',String(z));
    await preview.close();
    await page.getByText('模拟预览',{exact:true}).click();
    const frame=page.frameLocator('iframe[title="报表模拟视口"]');
    await page.getByLabel('模拟分辨率').selectOption('follow');
    await expect(frame.locator('html')).toHaveCSS('zoom',String(z));
    await page.getByLabel('模拟分辨率').selectOption('1920x1080');
    await expect(frame.locator('html')).toHaveCSS('zoom','1');
    await page.getByText('原始比例').click();
    await expect.poll(async()=> (await page.locator('iframe[title="报表模拟视口"]').boundingBox())?.width).toBeCloseTo(1920,0);
    await page.getByText('关闭预览').click();
  }
});

test('流程图矩阵：节点、路线和拖动共用画布比例',async({page})=>{
 const {checkScreens}=await import('./support/responsive-matrix');
 const url=fixtureUrl.replace('interface-scale.html','scale-graphics.html');
 await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><div id="app"></div><script type="module" src="./scale-graphics.ts"></script>'}));
 await page.goto(url);
 const node=page.locator('.graph-node').first();
 const edge=page.locator('.graph-lines .visible-edge').first();
 await expect(node).toBeVisible();
 async function aligned(){
   await expect.poll(()=>edge.evaluate(e=>{
      const path=e as SVGPathElement;
      const m=path.getScreenCTM()!;
      const a=path.getPointAtLength(0).matrixTransform(m),b=path.getPointAtLength(path.getTotalLength()).matrixTransform(m);
      const [source,target]=[...document.querySelectorAll('.graph-node')].map(n=>n.getBoundingClientRect());
      return Math.max(Math.abs(source!.right-a.x),Math.abs(target!.left-b.x),Math.abs(source!.top+source!.height/2-a.y),Math.abs(target!.top+target!.height/2-b.y));
   })).toBeLessThan(1);
 }
 await checkScreens(page,async(root,width)=>{
   await expect.poll(async()=>Math.abs((await node.boundingBox())!.width-180*root/16)).toBeLessThan(0.5);
   await aligned();
   await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
 });
 await page.setViewportSize({width:2560,height:1440});
 await page.getByLabel('放大流程图').click();
 await expect.poll(async()=>Math.round((await node.boundingBox())!.width)).toBe(309);
 const box=(await node.boundingBox())!;
 const x=box.x+box.width/2, y=box.y+box.height/2;
 await page.mouse.move(x,y);await page.mouse.down();
 await page.mouse.move(x+55,y,{steps:6});await page.mouse.up();
 await expect.poll(async()=>Math.abs((await node.boundingBox())!.x-box.x-55)).toBeLessThan(1);
 await aligned();
 await page.locator('.connect-port').first().dragTo(page.locator('.graph-node').nth(1));
 await expect(page.locator('body')).toHaveAttribute('data-connected','a-b');
 await page.getByLabel('适应画布').click();
 await aligned();
 await page.getByLabel('恢复100%比例').click();
 await aligned();
});

test('图表缩放区间与图例在重排后保留',async({page})=>{
 const url=fixtureUrl.replace('interface-scale.html','scale-graphics.html?dense');
 await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><div id="app"></div><script type="module" src="./scale-graphics.ts"></script>'}));
 await page.goto(url);
 await expect(page.locator('canvas').first()).toBeVisible();
 await page.getByText('选取区间').click();
 for(const [width,height] of [[1920,1080],[390,844],[3840,2160]] as const){
  await page.setViewportSize({width,height});
  await page.waitForTimeout(500);
  await page.getByText('读取区间').click();
  await expect(page.locator('body')).toHaveAttribute('data-range','[30,60,false]');
 }
});

for (const role of ['super', 'platform', 'tenant']) {
  test(`身份搜索和快捷键 ${role}`, async ({ page }) => {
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
    await page.goto(`${url}#${role}`);
    await expect(page.locator('.header-user-dropdown')).toBeVisible();
    const enabled = role !== 'tenant';
    await expect(page.locator('.header-global-search')).toHaveCount(
      enabled ? 1 : 0,
    );
    const intercepted = await page.evaluate(
      () =>
        !window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            metaKey: true,
            cancelable: true,
          }),
        ),
    );
    expect(intercepted).toBe(enabled);
    await page.locator('.header-user-dropdown').click();
    await chooseMode(page, '自动');
    await expect(modeSelect(page)).toContainText('界面自动缩放');
    await page.mouse.click(2, 2);
    await expect(modeSelect(page)).toHaveCount(0);
    await page.setViewportSize({ width: 3840, height: 2160 });
    await expectZoom(page, '1.3');
    await page.reload();
    await expectZoom(page, '1.3');
  });
}
