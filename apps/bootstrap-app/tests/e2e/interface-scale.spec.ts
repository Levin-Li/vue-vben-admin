import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const fixture = fileURLToPath(
  new URL('fixtures/interface-scale.html', import.meta.url),
);
const fixtureUrl = `${process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669'}/@fs${fixture}`;

test('窄视口 150% 日期范围面板可滚动操作', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await page.locator('.ant-select').first().click();
  await page.getByText('150%', { exact: true }).last().click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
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

test('默认自动，不自动缩放按用户记忆并兼容旧 100% 值', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  const select = page.locator('.ant-select').first();
  await expect(select).toContainText('自动 100%');
  await select.click();
  await page.getByText('不自动缩放（100%）', { exact: true }).last().click();
  await page.setViewportSize({ width: 3840, height: 2160 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1');
  await page.reload();
  await expect(select).toContainText('不自动缩放（100%）');
  expect(
    await select
      .locator('.ant-select-selection-item')
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1');
  await page.getByRole('button', { name: '切换用户' }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await page.getByRole('button', { name: '切换用户' }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1');
  await page.evaluate(() =>
    localStorage.setItem('admin-interface-scale:scale-user-a', '1'),
  );
  await page.reload();
  await expect(select).toContainText('不自动缩放（100%）');
});

test('真实菜单组件在 150% 缩放后高亮跟随选中项', async ({ page }) => {
  const menuFixture = fileURLToPath(
    new URL('fixtures/zoom-menu.html', import.meta.url),
  );
  const url = `${process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669'}/@fs${menuFixture}`;
  await page.route(url, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(menuFixture, 'utf8'),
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
  await expect
    .poll(async () => {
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
    })
    .toBeLessThan(2);
  await page.evaluate(() => {
    document.documentElement.style.zoom = '1.25';
    window.dispatchEvent(new Event('admin-interface-scale-change'));
  });
  await expect
    .poll(async () => {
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
    })
    .toBeLessThan(2);
});

for (const [label, value] of [
  ['不自动缩放（100%）', '1'],
  ['125%', '1.25'],
  ['150%', '1.5'],
]) {
  test(`${label} 下菜单高亮与下拉选项可操作`, async ({ page }) => {
    await page.route(fixtureUrl, async (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: await readFile(fixture, 'utf8'),
      }),
    );
    await page.goto(fixtureUrl);
    await page.locator('.ant-select').first().click();
    await page.getByText(label, { exact: true }).last().click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.zoom))
      .toBe(value);
    await page.getByRole('button', { name: '菜单二' }).click();
    const target = await page
      .getByRole('button', { name: '菜单二' })
      .boundingBox();
    const mark = await page.getByTestId('indicator').boundingBox();
    if (!target || !mark) throw new Error('菜单不可见');
    expect(Math.abs(target.y - mark.y)).toBeLessThan(2);
    expect(Math.abs(target.width - mark.width)).toBeLessThan(2);
    const edge = page.getByLabel('边缘选择');
    await edge.click();
    await page.getByText('边缘选项', { exact: true }).last().click();
    await expect(edge).toContainText('边缘选项');
  });
}

test('150% 后下拉选项与输入框对齐并可用鼠标选择', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  const select = page.locator('.ant-select').first();
  await select.click();
  await page.getByText('150%', { exact: true }).last().click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await page.getByRole('button', { name: '菜单二' }).click();
  const selectedMenu = await page
    .getByRole('button', { name: '菜单二' })
    .boundingBox();
  const indicator = await page.getByTestId('indicator').boundingBox();
  if (!indicator || !selectedMenu) throw new Error('菜单不可见');
  expect(Math.abs(indicator.x - selectedMenu.x)).toBeLessThan(2);
  expect(Math.abs(indicator.y - selectedMenu.y)).toBeLessThan(2);
  expect(Math.abs(indicator.width - selectedMenu.width)).toBeLessThan(2);
  expect(Math.abs(indicator.height - selectedMenu.height)).toBeLessThan(2);
  await select.click();
  const option = page
    .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
    .getByText('110%', { exact: true });
  await expect(option).toBeVisible();
  await page.waitForTimeout(600);
  const triggerBox = await select.boundingBox();
  const popupBox = await page
    .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
    .boundingBox();
  if (!popupBox || !triggerBox) throw new Error('下拉框不可见');
  expect(Math.abs(popupBox.x - triggerBox.x)).toBeLessThanOrEqual(3);
  expect(Math.abs(popupBox.width - triggerBox.width)).toBeLessThanOrEqual(3);
  expect(
    Math.abs(popupBox.y - (triggerBox.y + triggerBox.height)),
  ).toBeLessThanOrEqual(8);
  await option.click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.1');
  await select.click();
  await page.getByText('150%', { exact: true }).last().click();
  const edge = page.getByLabel('边缘选择');
  await edge.click();
  const edgeOption = page.getByText('边缘选项', { exact: true }).last();
  await expect(edgeOption).toBeVisible();
  await edgeOption.click();
  await expect(edge).toContainText('边缘选项');
  const org = page
    .getByText('请选择用户或组织', { exact: true })
    .locator('..')
    .locator('input');
  await org.click();
  const orgPopup = page.locator(
    '.user-org-selector__dropdown:not(.ant-select-dropdown-hidden)',
  );
  await expect(orgPopup).toBeVisible();
  const orgTarget = page.getByText('示例组织', { exact: true }).last();
  await expect(orgTarget).toBeVisible();
  await orgTarget.click();
  await expect(orgPopup).toBeHidden();
  await page.getByText('测试管理员', { exact: true }).click();
  await page.getByText('个人中心测试', { exact: true }).click();
  await expect(page.getByTestId('profile-click-result')).toHaveText('已选择');
  const date = page.getByPlaceholder('选择日期');
  await date.click();
  const calendar = page.locator(
    '.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)',
  );
  await expect(calendar).toBeVisible();
  const dateBox = await page.locator('.ant-picker').first().boundingBox();
  if (!dateBox) throw new Error('日期控件不可见');
  await expect
    .poll(async () => {
      const calendarBox = await calendar.boundingBox();
      return calendarBox ? Math.abs(calendarBox.x - dateBox.x) : Infinity;
    })
    .toBeLessThanOrEqual(4);
  await page
    .locator('.ant-picker-cell-in-view .ant-picker-cell-inner')
    .first()
    .click();
  await expect(date).not.toHaveValue('');
  const action = page.getByRole('button', { name: '操作菜单' });
  await action.click();
  const menu = page.locator('.ant-dropdown:not(.ant-dropdown-hidden)');
  await expect(menu).toBeVisible();
  const actionBox = await action.boundingBox();
  if (!actionBox) throw new Error('操作按钮不可见');
  await expect
    .poll(async () => {
      const menuBox = await menu.boundingBox();
      return menuBox ? Math.abs(menuBox.x - actionBox.x) : Infinity;
    })
    .toBeLessThanOrEqual(4);
  await page.getByText('菜单操作').last().click();
  const popoverTrigger = page.getByRole('button', { name: '浮层操作' });
  await popoverTrigger.click();
  const popover = page.locator('.ant-popover:not(.ant-popover-hidden)');
  await expect(popover).toBeVisible();
  const popoverTriggerBox = await popoverTrigger.boundingBox();
  if (!popoverTriggerBox) throw new Error('浮层按钮不可见');
  await expect
    .poll(async () => {
      const box = await popover.boundingBox();
      return box ? Math.abs(box.x - popoverTriggerBox.x) : Infinity;
    })
    .toBeLessThanOrEqual(6);
  await page.getByRole('button', { name: '浮层按钮' }).click();
  await page.getByRole('button', { name: '提示按钮' }).hover();
  const tooltip = page.locator('.ant-tooltip:not(.ant-tooltip-hidden)');
  await expect(tooltip).toBeVisible();
  const tipTrigger = await page
    .getByRole('button', { name: '提示按钮' })
    .boundingBox();
  if (!tipTrigger) throw new Error('提示按钮不可见');
  await expect
    .poll(async () => {
      const box = await tooltip.boundingBox();
      return box ? Math.abs(box.x - tipTrigger.x) : Infinity;
    })
    .toBeLessThanOrEqual(10);
});

test('手机和电脑均可调整不同用户的界面大小', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(fixtureUrl);
    for (let i = 0; i < 2; i++) {
      const select = page
        .locator('[aria-label="界面大小"] .ant-select')
        .first();
      await expect(select).toBeVisible();
      await select.click();
      await page.getByText('110%', { exact: true }).last().click();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.style.zoom))
        .toBe('1.1');
      await page.getByRole('button', { name: '切换用户' }).click();
    }
  }
});

test('视口变化、手动选择、刷新、用户切换与弹窗', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await expect(page.getByText('自动 100%')).toBeVisible();
  await page.setViewportSize({ width: 2304, height: 1296 });
  await expect(page.getByText('自动 120%')).toBeVisible();
  expect(
    await page.evaluate(() => ({
      width: innerWidth,
      zoom: document.documentElement.style.zoom,
    })),
  ).toEqual({ width: 2304, zoom: '1.2' });
  await page.locator('.ant-select').first().click();
  await page.getByText('150%', { exact: true }).last().click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await page.getByRole('button', { name: '打开弹窗' }).click();
  const modal = page.locator('.ant-modal');
  await expect(modal).toBeVisible();
  const box = await modal.boundingBox();
  if (!box) throw new Error('弹窗不可见');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(2304);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: '切换用户' }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.2');
  await page.getByRole('button', { name: '切换用户' }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: '打开弹窗' }).click();
  await expect
    .poll(async () => {
      const box = await page.locator('.ant-modal').boundingBox();
      return box
        ? Math.max(
            0,
            -box.x,
            box.x + box.width - 1280,
            -box.y,
            box.y + box.height - 720,
          )
        : Infinity;
    })
    .toBeLessThanOrEqual(1);
  await page.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.setViewportSize({ width: 2304, height: 1296 });
  await page.locator('.ant-select').first().click();
  await page.getByText('自动 120%', { exact: true }).last().click();
  await page.setViewportSize({ width: 3840, height: 2160 });
  await expect(page.locator('.ant-select-selection-item').first()).toHaveText(
    '自动 150%',
  );
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator('.ant-select-selection-item').first()).toHaveText(
    '自动 100%',
  );
  await expect(page.getByText('测试数据')).toBeVisible();
});

test.describe('高像素密度屏幕', () => {
  test.use({ deviceScaleFactor: 2 });
  test('相同 CSS 视口不会因物理像素密度重复放大', async ({ page }) => {
    await page.route(fixtureUrl, async (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: await readFile(fixture, 'utf8'),
      }),
    );
    await page.goto(fixtureUrl);
    await expect(page.locator('.ant-select-selection-item').first()).toHaveText(
      '自动 100%',
    );
    expect(
      await page.evaluate(() => ({
        dpr: devicePixelRatio,
        width: innerWidth,
        zoom: document.documentElement.style.zoom,
      })),
    ).toEqual({ dpr: 2, width: 1920, zoom: '1' });
  });
});

test('重复尺寸事件不会反复写入全局样式', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await expect(page.locator('.ant-select-selection-item').first()).toHaveText(
    '自动 100%',
  );
  const writes = await page.evaluate(async () => {
    let count = 0;
    const observer = new MutationObserver((changes) => {
      count += changes.length;
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-admin-interface-scale'],
    });
    for (let i = 0; i < 50; i++) window.dispatchEvent(new Event('resize'));
    await new Promise<void>((resolve) => setTimeout(resolve, 200));
    observer.disconnect();
    return count;
  });
  expect(writes).toBe(0);
});

test('放大状态重复尺寸事件仍不会重复写入', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await page.locator('.ant-select').first().click();
  await page.getByText('150%', { exact: true }).last().click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.5');
  const writes = await page.evaluate(async () => {
    let count = 0;
    const observer = new MutationObserver((changes) => {
      count += changes.length;
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-admin-interface-scale'],
    });
    for (let i = 0; i < 50; i++) window.dispatchEvent(new Event('resize'));
    await new Promise<void>((resolve) => setTimeout(resolve, 200));
    observer.disconnect();
    return count;
  });
  expect(writes).toBe(0);
});

test('偏好无法写入时提示用户且当前调整仍生效', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
  });
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await page.locator('.ant-select').first().click();
  await page.getByText('120%', { exact: true }).last().click();
  await expect(
    page.getByText('无法保存界面大小，刷新后可能恢复默认'),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1.2');
});

test('视口变化事件突发时只合并应用最终倍率', async ({ page }) => {
  await page.route(fixtureUrl, async (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: await readFile(fixture, 'utf8'),
    }),
  );
  await page.goto(fixtureUrl);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.zoom))
    .toBe('1');
  const result = await page.evaluate(async () => {
    let count = 0;
    const observer = new MutationObserver((changes) => {
      count += changes.length;
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-admin-interface-scale'],
    });
    for (let i = 1; i <= 50; i++) {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: 1920 + (384 * i) / 50,
      });
      Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        value: 1080 + (216 * i) / 50,
      });
      window.dispatchEvent(new Event('resize'));
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 250));
    observer.disconnect();
    return { count, zoom: document.documentElement.style.zoom };
  });
  expect(result.zoom).toBe('1.2');
  expect(result.count).toBeLessThanOrEqual(5);
});
