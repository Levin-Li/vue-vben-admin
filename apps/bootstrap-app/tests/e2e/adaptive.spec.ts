import { expect, test, type Locator } from '@playwright/test';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';
import { setBaseFont } from './support/base-font';
import process from 'node:process';
async function hit(el: Locator) {
  await expect(el).toBeVisible({ timeout: 8000 });
  return el.evaluate((e) => {
    const b = e.getBoundingClientRect(),
      x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    return (
      e.contains(document.elementFromPoint(x, y)) &&
      b.left >= -1 &&
      b.top >= -1 &&
      b.right <= innerWidth + 1 &&
      b.bottom <= innerHeight + 1
    );
  });
}
test('登录后切换三种倍率，分页和弹窗不漂移', async ({ page }) => {
  const before = !!process.env.SCALE_BASELINE;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.name));
  page.on('response', (r) => {
    if (r.url().includes('/V1/api/') && r.status() >= 400)
      errors.push('API ' + r.status());
  });
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const main = page.locator('#__vben_main_content');
  const pager = main.locator('.ant-pagination').first();
  const row = main.getByRole('row').filter({ hasText: '测试员工2' }).first();
  const action = row.getByText('数据权限分配', { exact: true });
  await expect(action).toBeVisible();
  const mode = page.locator('.ant-select[aria-label="界面缩放模式"]');
  const html = page.locator('html');
  async function select(name: string) {
    await mode.click();
    const option = page
      .locator('.ant-select-dropdown:visible')
      .last()
      .locator('.ant-select-item-option-content')
      .filter({ hasText: new RegExp('^界面' + name) });
    await page.waitForTimeout(300);
    expect.soft(await hit(option), name).toBe(true);
    await option.click({ timeout: 6000 });
    await page.waitForTimeout(650);
  }
  async function sample(
    label: string,
    width: number,
    height: number,
    zoom: number,
    root: number,
  ) {
    await page.setViewportSize({ width, height });
    await expect(html).toHaveCSS('zoom', String(zoom), { timeout: 6000 });
    await page.waitForTimeout(900);
    const m = await pager.evaluate((el) => {
      const css = getComputedStyle(document.documentElement),
        b = el.getBoundingClientRect();
      let bottom = innerHeight,
        right = innerWidth;
      for (let p = el.parentElement; p; p = p.parentElement) {
        const r = p.getBoundingClientRect(),
          s = getComputedStyle(p);
        if (s.overflowY !== 'visible') bottom = Math.min(bottom, r.bottom);
        if (s.overflowX !== 'visible') right = Math.min(right, r.right);
      }
      const main = document.querySelector('#__vben_main_content')!;
      return {
        root: parseFloat(css.fontSize),
        zoom: Number(css.zoom),
        text: parseFloat(getComputedStyle(el).fontSize),
        overflow: Math.max(
          0,
          b.bottom - bottom,
          b.right - right,
          main.scrollHeight - main.clientHeight,
          window.scrollY,
        ),
        body: document.querySelector('.ant-table-body')?.clientHeight,
      };
    });
    // 窄窗口下目标行可能在表格滚动区下方，先滚到该行再验证点击命中。
    await action.scrollIntoViewIfNeeded();
    const hits = await Promise.all(
      [
        mode,
        pager.locator('.ant-pagination-item-active'),
        action,
        main.getByRole('button', { name: '全屏', exact: true }),
      ].map(hit),
    );
    console.log('LIST', JSON.stringify({ label, width, height, ...m, hits }));
    expect.soft(m.root, label).toBeCloseTo(root, 1);
    expect.soft(m.text, label).toBeCloseTo(Math.max(14, root * 0.875), 1);
    expect.soft(m.overflow, label).toBeLessThanOrEqual(1);
    expect.soft(hits.every(Boolean), label).toBe(true);
    await action.click({ timeout: 8000 });
    const dialog = page.locator('.ant-modal:visible').last();
    await expect(dialog).toBeVisible({ timeout: 9000 });
    await page.waitForTimeout(500);
    const close = dialog.locator('.ant-modal-close');
    // Ant 外壳底部包含透明 padding，实际边界取内容面板。
    const b = (await dialog.locator('.ant-modal-content').boundingBox())!;
    const footer = dialog.locator('.ant-modal-footer button:visible').last();
    if (await footer.count())
      expect.soft(await hit(footer), label + ' footer').toBe(true);
    const outside = Math.max(
      0,
      -b.x,
      -b.y,
      b.x + b.width - width,
      b.y + b.height - height,
    );
    const ok = await hit(close);
    console.log(
      'MODAL',
      JSON.stringify({ label, width, outside, ok, dialog: b.width }),
    );
    expect.soft(outside, label).toBeLessThanOrEqual(1);
    expect.soft(ok, label).toBe(true);
    if (process.env.FONT_OUT && width === 3840)
      await page.screenshot({
        path: process.env.FONT_OUT + '/' + label + '.png',
        mask: [
          page.locator(
            'tbody,input,.ant-avatar,.header-user-dropdown,.ant-modal-body,.ant-tree',
          ),
        ],
      });
    await close.click({ timeout: 6000 });
    await expect(dialog).toBeHidden();
  }
  await expect(mode).toContainText(before ? '自动' : '不缩放', {
    timeout: 6000,
  });
  await sample('default', 3840, 2160, before ? 2 : 1, before ? 16 : 28);
  await select('不缩放');
  for (const [w, h, size] of [
    [1366, 768, 16],
    [1920, 1080, 16],
    [2560, 1440, 20],
    [3440, 1440, 20],
    [3840, 2160, 28],
    [5120, 2880, 36],
    [7680, 4320, 52],
  ] as const)
    await sample('off', w, h, 1, before ? 16 : size);
  await select('自动');
  for (const [w, h, z, old] of [
    [1920, 1080, 1, 1],
    [2560, 1440, 1.1, 1.33],
    [3840, 2160, 1.3, 2],
    [7680, 4320, 1.9, 4],
  ] as const)
    await sample('auto', w, h, before ? old : z, 16);
  await select('自定义');
  const slider = page.getByRole('slider', { name: '自定义比例' });
  await slider.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('Escape');
  for (const [w, h, z] of [
    [7680, 4320, 4],
    [6720, 3780, 3.5],
    [3456, 1944, 1.8],
    [1920, 1080, 1],
    [3840, 2160, 2],
  ] as const)
    await sample('custom', w, h, z, 16);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(mode).toContainText('自定义');
  await setBaseFont(page, 18);
  await sample('manual18', 3840, 2160, 2, 18);
  await select('不缩放');
  await sample('off18', 3840, 2160, 1, before ? 18 : 31.5);
  expect(errors).toEqual([]);
});

test('固定底栏下实际点击角色分页并返回', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await page.goto('/clob/V1/Role', { waitUntil: 'domcontentloaded' });
  const main = page.locator('#__vben_main_content');
  const pager = main.locator('.ant-pagination').first();
  await expect(pager).toBeVisible();
  await page.getByRole('button', { name: '偏好设置', exact: true }).click();
  const panel = page.getByRole('dialog').filter({ hasText: '偏好设置' });
  await panel.getByRole('tab', { name: '布局', exact: true }).click();
  for (const name of ['显示底栏', '固定在底部']) {
    const el = panel
      .getByRole('heading', { name: '底栏', exact: true })
      .locator('..')
      .getByText(name, { exact: true })
      .locator('..')
      .getByRole('switch');
    if ((await el.getAttribute('aria-checked')) !== 'true') await el.click();
  }
  await page.waitForTimeout(550);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  const footer = page.locator('footer.bottom-0');
  await expect(footer).toHaveCSS('position', 'fixed');
  for (const [label, width, height, z] of [
    ['不缩放', 1366, 768, 1],
    ['不缩放', 3840, 2160, 1],
    ['自动', 3840, 2160, 1.3],
    ['自定义', 3456, 1944, 1.8],
    ['自定义', 6720, 3780, 3.5],
    ['自定义', 7680, 4320, 4],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(650);
    await page.locator('.ant-select[aria-label="界面缩放模式"]').click();
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
      .filter({ hasText: new RegExp('^界面' + label) })
      .last()
      .click();
    if (label === '自定义') {
      const slider = page.getByRole('slider', { name: '自定义比例' });
      await slider.press('End');
      await slider.press('Escape');
    }
    await expect(page.locator('html')).toHaveCSS('zoom', String(z));
    await page.waitForTimeout(750);
    for (const n of [2, 1]) {
      const item = pager.locator('.ant-pagination-item[title="' + n + '"]');
      expect(await hit(item)).toBe(true);
      const box = (await pager.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(
        (await footer.boundingBox())!.y + 1,
      );
      const first = main.locator('tr.ant-table-row').first();
      const old = await first.getAttribute('data-row-key');
      await item.click({ timeout: 5000 });
      await expect(item).toHaveClass(/ant-pagination-item-active/);
      await expect
        .poll(async () => {
          const next = await first.getAttribute('data-row-key');
          return !!next && next !== old;
        })
        .toBe(true);
      await expect(main.locator('.ant-spin-spinning:visible')).toHaveCount(0);
      console.log('FLIP', JSON.stringify({ label, width, z, n }));
    }
  }
});

test('界面缩放标题、选项顺序、紧凑宽度与刷新恢复', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  await expect(
    page.locator('#__vben_main_content .ant-pagination'),
  ).toBeVisible();
  const group = page.locator('span[aria-label="界面缩放"]');
  const mode = group.locator('.ant-select[aria-label="界面缩放模式"]');
  const label = mode.locator('.ant-select-selection-item');
  const menu = page.locator('.ant-select-dropdown:visible').last();
  const options = menu.locator('.ant-select-item-option-content');
  await expect(group.locator('.interface-scale-label')).toHaveCount(0);
  await expect(label).toHaveText('界面不缩放');
  await expect(mode).toHaveCSS('width', '170px');
  await mode.click();
  await expect(options).toHaveText([
    '界面不缩放',
    '界面自动缩放（100%）',
    '界面自定义缩放（100%）',
  ]);
  await page.waitForTimeout(350);
  if (process.env.FONT_OUT) {
    const a = (await group.boundingBox())!,
      b = (await menu.boundingBox())!;
    await page.screenshot({
      path: process.env.FONT_OUT + '/selector.png',
      clip: {
        x: a.x - 6,
        y: a.y - 4,
        width: a.width + 12,
        height: b.y + b.height - a.y + 10,
      },
    });
  }
  await options.nth(1).click();
  await page.setViewportSize({ width: 3840, height: 2160 });
  await expect(label).toHaveText('界面自动缩放（130%）');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(label).toHaveText('界面自动缩放（130%）');
  await setBaseFont(page, 22);
  await page.setViewportSize({ width: 7680, height: 4320 });
  await expect(label).toHaveText('界面自动缩放（190%）');
  await mode.click();
  await expect(options).toHaveText([
    '界面不缩放',
    '界面自动缩放（190%）',
    '界面自定义缩放（100%）',
  ]);
  await options.nth(2).click();
  const slider = page.getByRole('slider', { name: '自定义比例' });
  await slider.press('End');
  await slider.press('Escape');
  for (const [width, z] of [
    [7680, 4],
    [6720, 3.5],
    [3456, 1.8],
    [1920, 1],
  ] as const) {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    await expect(label).toHaveText('界面自定义缩放（' + Math.round(100 * z) + '%）');
    await page.waitForTimeout(550);
    const measurements = await mode.evaluate((el) => {
      const text = el.querySelector('.ant-select-selection-item')!;
      return {
        width: el.getBoundingClientRect().width,
        overflow: text.scrollWidth - text.clientWidth,
      };
    });
    console.log('SELECT', JSON.stringify({ z, ...measurements }));
    expect.soft(measurements.overflow).toBeLessThanOrEqual(1);
    expect
      .soft(Math.abs(measurements.width / z - 10.625 * 22))
      .toBeLessThan(0.1);
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(label).toHaveText('界面自定义缩放（100%）');
  await mode.click();
  await options.first().click();
  await expect(label).toHaveText('界面不缩放');
});

test('4K 与 8K 表头、表体和操作列按根字号预留空间', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90_000 });
  for (const route of ['Domain', 'Role', 'Menu', 'User', 'ReportDataSource']) {
    await page.goto(`/clob/V1/${route}`, { waitUntil: 'domcontentloaded' });
    for (const width of [1920, 2560, 3840, 7680]) {
      await page.setViewportSize({ width, height: (width * 9) / 16 });
      const root = 16 + 12 * (width / 1920 - 1);
      await expect(page.locator('html')).toHaveCSS('font-size', `${root}px`);
      const block = page.locator('#__vben_main_content');
      if (route === 'Menu') {
        const actions = block
          .locator('.vxe-table--fixed-right-wrapper tbody tr')
          .first()
          .locator('td')
          .last();
        await expect(
          actions.getByText('新增下级', { exact: true }),
        ).toBeVisible();
        await expect
          .poll(() =>
            actions.evaluate((cell) => {
              const bounds = cell.getBoundingClientRect();
              return [...cell.querySelectorAll('button')].every((btn) => {
                const rect = btn.getBoundingClientRect();
                return (
                  rect.left >= bounds.left &&
                  rect.right <= bounds.right &&
                  rect.width > 0
                );
              });
            }),
          )
          .toBe(true);
        continue;
      }
      const table = block.locator('.vben-crud-table').first();
      const row = table.locator('tr.ant-table-row').first();
      await expect(row).toBeVisible();
      for (const cell of [
        table.locator('thead th').first(),
        row.locator('td').first(),
      ]) {
        await expect
          .poll(() =>
            cell.evaluate((el) =>
              Number.parseFloat(getComputedStyle(el).paddingBlockStart),
            ),
          )
          .toBeGreaterThanOrEqual(root * (width > 1920 ? 0.75 : 0.5));
      }
      const buttons = row
        .locator('td.ant-table-cell-fix-right')
        .last()
        .locator('button');
      await expect(buttons.first()).toBeVisible();
      await expect
        .poll(() =>
          buttons.first().evaluate((btn) => {
            const cell = btn.closest('td');
            if (!cell) throw new Error('操作按钮缺少单元格');
            const rect = cell.getBoundingClientRect();
            return btn.getBoundingClientRect().top - rect.top;
          }),
        )
        .toBeGreaterThanOrEqual(root * (width > 1920 ? 0.75 : 0.5) - 1);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      await expect
        .poll(() =>
          buttons.last().evaluate((btn) => {
            const cell = btn.closest('td');
            if (!cell) throw new Error('操作按钮缺少单元格');
            return (
              cell.getBoundingClientRect().bottom -
              btn.getBoundingClientRect().bottom
            );
          }),
        )
        .toBeGreaterThanOrEqual(root * (width > 1920 ? 0.75 : 0.5) - 1);
      await expect(table.locator('.ant-pagination')).toBeInViewport();
    }
  }
});

test('示例管理新增和编辑、流程设计及报表新增四档桌面视口', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  for (const [route, action, selector] of [
    ['Demo', /^新\s*增$/, '.ant-modal'],
    ['Demo', /^编\s*辑$/, '.ant-modal'],
    ['WorkflowDefinition', /打开设计/, '.quick-approval'],
    ['ReportDefinition', /^新\s*增$/, '.ant-modal'],
  ] as const) {
    await page.goto('/clob/V1/' + route, { waitUntil: 'domcontentloaded' });
    await page
      .locator('#__vben_main_content')
      .getByRole('button', { name: action })
      .first()
      .click({ timeout: 30000 });
    const surface = page.locator(selector + ':visible').last();
    await expect(surface).toBeVisible({ timeout: 15000 });
    for (const width of [1920, 2560, 3840, 7680]) {
      await page.setViewportSize({ width, height: (width * 9) / 16 });
      const root = 16 + 12 * (width / 1920 - 1);
      await expect(page.locator('html')).toHaveCSS('font-size', root + 'px');
      await expect
        .poll(() =>
          surface.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            return Math.max(
              -rect.left,
              rect.right - innerWidth,
              document.documentElement.scrollWidth - innerWidth,
              el.scrollWidth - el.clientWidth,
            );
          }),
        )
        .toBeLessThanOrEqual(1);
      if (route === 'Demo') {
        await expect(surface.locator('.ant-picker').first()).toBeVisible();
        await expect(
          surface.locator('.ant-modal-footer button').last(),
        ).toBeInViewport();
        await expect
          .poll(() =>
            surface
              .locator('input.ant-input:visible')
              .first()
              .evaluate((el) => el.getBoundingClientRect().height),
          )
          .toBeCloseTo(root * 2, 0);
      }
    }
  }
});
