import { useViewportLimit } from './support/viewport-limit';
import { setBaseFont } from './support/base-font';
import { writeFile } from 'node:fs/promises';
import process from 'node:process';
import type { Locator } from '@playwright/test';

import { expect, test } from '@playwright/test';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

async function enter(input: Locator, value: number) {
  await input.fill(String(value));
  await input.press('Tab');
  await expect.poll(async () => Number(await input.inputValue())).toBe(value);
}

test('偏好面板尺寸和分区字号在放大、恢复和刷新后保持设计数值', async ({
  page,
}) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(15000);
  await loginViaCurrentPasswordChallenge(page, { timeout: 75000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const pager = page.locator('#__vben_main_content .ant-pagination');
  await expect(pager).toBeVisible();
  const open = page.getByRole('button', { name: '偏好设置', exact: true });
  const initialRootSize = await page
    .locator('html')
    .evaluate((el) => getComputedStyle(el).fontSize);
  await open.click();
  const panel = page.getByRole('dialog').filter({ hasText: '偏好设置' });
  const block = (title: string) =>
    panel.getByRole('heading', { name: title, exact: true }).locator('..');
  const input = (title: string, index = 0) =>
    block(title).locator('input[data-slot=input]').nth(index);
  await enter(input('基础字号'), 18 / 16);
  for (const [index, value] of [1.2, 1, 0.95, 1.05, 0.9, 1.1].entries())
    await enter(input('字号倍率', index), value);
  await expect(block('字体').getByRole('heading')).toHaveCSS(
    'font-size',
    '21.6px',
  );
  await panel.getByRole('tab', { name: '布局', exact: true }).click();
  const footer = block('底栏');
  for (const name of ['显示底栏', '固定在底部']) {
    const toggle = footer
      .getByText(name, { exact: true })
      .locator('..')
      .getByRole('switch');
    if ((await toggle.getAttribute('aria-checked')) !== 'true')
      await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
  }
  const sidebarBase = 280;
  const headerBase = 60;
  for (const [title, value] of [
    ['顶栏', headerBase],
    ['标签栏', 48],
    ['侧边栏', sidebarBase],
    ['底栏', 40],
  ] as const)
    await enter(input(title), value / 16);
  await enter(input('侧边栏', 1), 10 / 16);
  for (const title of ['内容区域', '侧边栏', '顶栏', '标签栏', '底栏']) {
    for (const [name, index, value] of [
      ['外边距', 2, 8],
      ['圆角大小', 0, 10],
      ['边框线宽', 0, 2],
    ] as const) {
      await enter(
        block(title)
          .getByText(name, { exact: true })
          .locator('../..')
          .locator('input')
          .nth(index),
        name === '边框线宽' ? value : value / 16,
      );
    }
  }
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  if (process.env.PREF_SNAPSHOT) {
    const out = process.env.PREF_SNAPSHOT;
    const samples = [];
    for (const font of [16, 18, 20, 22]) {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await expect(page.locator('html')).toHaveCSS('zoom', '1');
      await open.click();
      await panel.getByRole('tab', { name: '外观', exact: true }).click();
      await enter(input('基础字号'), font / 16);
      await expect(page.locator('html')).toHaveCSS('font-size', font + 'px');
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      for (const zoom of [1, 1.8, 3.5, 4]) {
        await page.setViewportSize({ width: 1920 * zoom, height: 1080 * zoom });
        await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
        await expect(pager).toBeVisible();
        // 侧栏默认过渡 560ms。等待各区域的 CSS 过渡完成后读取像素对齐结果。
        await page.evaluate(async () => {
          await new Promise<void>((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          );
          const areas = document.querySelectorAll(
            'main,aside.layout-sidebar,header.bg-header,section.flex.transition-all,footer.bottom-0',
          );
          await Promise.allSettled(
            [...areas].flatMap((area) =>
              area
                .getAnimations()
                .filter((a) => a instanceof CSSTransition)
                .map((a) => a.finished),
            ),
          );
        });
        const item = await page.evaluate(() => {
          const el = (s: string) =>
            [...document.querySelectorAll<HTMLElement>(s)].find(
              (e) => e.offsetWidth && e.offsetHeight,
            )!;
          const nodes = [
            'main',
            'aside.layout-sidebar',
            'header.bg-header',
            'section.flex.transition-all',
            'footer.bottom-0',
          ].map(el);
          const box = el(
            '.vben-crud-table .ant-pagination',
          ).getBoundingClientRect();
          const menu = el('aside.layout-sidebar [role=menuitem]');
          return {
            font: parseFloat(
              getComputedStyle(document.documentElement).fontSize,
            ),
            zoom: Number(getComputedStyle(document.documentElement).zoom),
            borders: nodes.map((e) =>
              parseFloat(getComputedStyle(e).borderTopWidth),
            ),
            radii: nodes.map((e) =>
              parseFloat(getComputedStyle(e).borderTopLeftRadius),
            ),
            gap: parseFloat(getComputedStyle(menu).marginBottom),
            width: nodes[1]!.offsetWidth,
            heights: nodes
              .slice(2)
              .map((e) => parseFloat(getComputedStyle(e).height)),
            content: nodes[0]!.clientWidth,
            body: el('.ant-table-body').clientHeight,
            overflow: Math.max(
              0,
              box.bottom - nodes[4]!.getBoundingClientRect().top,
              box.bottom - innerHeight,
              box.right - innerWidth,
              window.scrollY,
              nodes[0]!.scrollHeight - nodes[0]!.clientHeight,
            ),
          };
        });
        console.log('PREF', JSON.stringify(item));
        samples.push(item);
        await writeFile(out + '/samples.json', JSON.stringify(samples));
        for (const width of item.borders)
          expect.soft(width * zoom).toBeCloseTo(Math.floor(2 * zoom), 2);
        for (const radius of item.radii)
          expect.soft(radius).toBeCloseTo((10 * font) / 16, 1);
        expect.soft(item.gap).toBeCloseTo((10 * font) / 16, 1);
        const factor = font / 16;
        expect.soft(item.width).toBe(Math.round(sidebarBase * factor));
        // offsetHeight 会把 67.5 等小数取整，用 CSS 布局高度核对实际比例。
        for (const [index, base] of [headerBase, 48, 40].entries())
          expect.soft(item.heights[index]).toBeCloseTo(base * factor, 1);
        expect.soft(item.font).toBe(font);
        expect.soft(item.overflow).toBeLessThanOrEqual(1);
      }
    }
    return;
  }
  const verify = async (scale: number) => {
    await expect
      .poll(() =>
        page.evaluate(() =>
          parseFloat(getComputedStyle(document.documentElement).fontSize),
        ),
      )
      .toBeCloseTo(18, 1);
    await expect(page.locator('html')).toHaveCSS('zoom', String(scale));
    await page.waitForTimeout(550);
    await expect(pager).toBeVisible();
    const readGeometry = () =>
      page.evaluate(() => {
        const selectors = [
          'main',
          'aside.layout-sidebar',
          'header.bg-header',
          'section.flex.transition-all',
          'footer.bottom-0',
          '.layout-header-font-scale',
          '.breadcrumb-font-scale',
          'footer.bottom-0',
          'span[style*="--font-size-tabbar"]',
          '.vben-crud-table .ant-pagination',
          'aside.layout-sidebar [role=menuitem]',
          '.breadcrumb-font-scale span',
        ];
        return selectors.map((s) => {
          const el = [...document.querySelectorAll<HTMLElement>(s)].find(
            (el) => el.offsetWidth > 0,
          );
          if (!el) return null;
          const c = getComputedStyle(el);
          return [
            c.width,
            c.height,
            c.marginBottom,
            c.borderTopLeftRadius,
            c.borderTopWidth,
            c.fontSize,
          ].map((x) => parseFloat(x));
        });
      });
    // 倍率变化时布局过渡可能晚于根样式，等边框完成像素对齐再读取整组尺寸。
    await expect
      .poll(
        async () =>
          (await readGeometry())
            .slice(0, 5)
            .map((row) => Math.round((row?.[4] ?? 0) * scale)),
        { timeout: 5000 },
      )
      .toEqual(Array(5).fill(Math.floor(2 * scale)));
    const data = await readGeometry();
    // 直接检查用户看到的字体，不只核对写入根节点的 CSS 变量。
    for (const [idx, ratio] of [
      [5, 0.95],
      [6, 0.9],
      [7, 1.1],
      [8, 1.05],
      [9, 0.875],
      [10, 1],
      [11, 0.9],
    ] as const) {
      expect(data[idx]?.[5], '区域 ' + idx + ' 倍率 ' + scale).toBeCloseTo(
        18 * ratio,
        1,
      );
    }
    const sidebar = page.locator('aside.layout-sidebar').first();
    expect((await sidebar.boundingBox())?.width).toBeCloseTo(
      280 * (18 / 16) * scale,
      1,
    );
    for (const row of data.slice(0, 5)) {
      expect(row).toBeTruthy();
      expect(row![2]).toBeCloseTo(9, 1);
      expect(row![3]).toBeCloseTo((10 * 18) / 16, 1);
      // 浏览器将缩放后的边框对齐到完整像素。
      expect(row![4]! * scale).toBeCloseTo(Math.floor(2 * scale), 2);
    }
    expect(data[10]![2]).toBeCloseTo((10 * 18) / 16, 1);
    expect(data[1]![0]).toBeCloseTo(315, 1);
    for (const [idx, h] of [60, 48, 40].entries())
      expect(data[idx + 2]![1]).toBeCloseTo(h * (18 / 16), 1);
    const bottom = (await page.locator('footer.bottom-0').boundingBox())!.y;
    const box = (await pager.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(bottom + 1);
  };
  await verify(1);
  for (const scale of [1.25, 1.5, 1.8, 2, 3.5, 4, 1]) {
    await page.setViewportSize({ width: 1920 * scale, height: 1080 * scale });
    await verify(scale);
    if (scale === 1.8) {
      const handle = page.getByRole('separator', { name: '调整侧栏宽度' });
      const sidebar = page.locator('aside.layout-sidebar').first();
      const start = await handle.boundingBox();
      if (!start) throw new Error('未显示调整柄');
      // 280 设计像素在该倍率下渲染为 567px，超过旧的固定 480px 上限。
      await page.mouse.move(
        start.x + start.width / 2,
        start.y + start.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(
        start.x + start.width / 2 + 20.25,
        start.y + start.height / 2,
        { steps: 4 },
      );
      await page.mouse.up();
      await expect(handle).toHaveAttribute('aria-valuenow', '290', {
        timeout: 3000,
      });
      await expect
        .poll(async () => (await sidebar.boundingBox())?.width)
        .toBeCloseTo(290 * (18 / 16) * 1.8, 1);
      await handle.press('ArrowLeft');
      await expect(handle).toHaveAttribute('aria-valuenow', '280');
      await verify(1.8);
      await open.click();
      await panel.getByRole('tab', { name: '外观' }).click();
      await expect(block('字体').getByRole('heading')).toHaveCSS(
        'font-size',
        '21.6px',
      );
      await enter(input('基础字号'), 22 / 16);
      await expect(page.locator('html')).toHaveCSS('font-size', '22px');
      await expect(block('字体').getByRole('heading')).toHaveCSS(
        'font-size',
        '26.4px',
      );
      await enter(input('基础字号'), 18 / 16);
      await panel.getByRole('tab', { name: '布局', exact: true }).click();
      await expect(input('侧边栏')).toHaveValue('17.5');
      await expect(input('底栏')).toHaveValue('2.5');
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
    }
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(pager).toBeVisible();
  await verify(1);
  await open.click();
  await panel.getByRole('button', { name: '恢复默认', exact: true }).click();
  await expect(page.locator('html')).toHaveCSS('font-size', initialRootSize);
});

test('收藏菜单只应用一次界面缩放', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 75000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const favorite = page.locator('aside .local-favorites').first();
  await expect(favorite).toBeVisible();
  for (const scale of [1, 1.8, 3.5, 4]) {
    await page.setViewportSize({ width: 1920 * scale, height: 1080 * scale });
    await expect(page.locator('html')).toHaveCSS('zoom', String(scale));
    await page.getByRole('button', { name: '偏好设置', exact: true }).click();
    const panel = page.getByRole('dialog').filter({ hasText: '偏好设置' });
    await panel.getByRole('tab', { name: '外观', exact: true }).click();
    await enter(
      panel
        .getByRole('heading', { name: '基础字号', exact: true })
        .locator('..')
        .locator('input')
        .first(),
      (scale === 1 || scale === 3.5 ? 18 : 22) / 16,
    );
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await page.waitForTimeout(500);
    const sample = await favorite.evaluate((el) => {
      const menu = [
        ...el
          .closest('aside')!
          .querySelectorAll<HTMLElement>('.vben-menu-item'),
      ].find((e) => e.offsetHeight && !e.closest('.local-favorites'))!;
      return {
        menu: menu.offsetHeight,
        visual: menu.getBoundingClientRect().height,
        stored: parseFloat(
          getComputedStyle(el).getPropertyValue('--favorite-menu-height'),
        ),
      };
    });
    console.log('FAVORITE', JSON.stringify({ scale, ...sample }));
    expect.soft(Math.abs(sample.stored - sample.menu)).toBeLessThanOrEqual(1);
  }
});

test('固定窗口的倍率限幅与用户列表分页', async ({ page }) => {
  test.setTimeout(220000);
  await loginViaCurrentPasswordChallenge(page, { timeout: 75000 });
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const pager = page.locator('#__vben_main_content .ant-pagination');
  await expect(pager).toBeVisible();
  await page.locator('[aria-label="界面缩放"] .ant-select').first().click();
  await page
    .locator('.ant-select-item-option:visible')
    .filter({ hasText: '不缩放' })
    .first()
    .click();
  for (const requested of [1, 1.8, 3.5, 4]) {
    await page.evaluate((requested) => {
      const key = Object.keys(localStorage).find((k) =>
        k.startsWith('admin-interface-scale:'),
      );
      if (!key) throw new Error('未找到当前用户倍率配置');
      localStorage.setItem(
        key,
        JSON.stringify({ mode: 'custom', custom: String(requested) }),
      );
    }, requested);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(pager).toBeVisible();
    for (const font of [15, 16, 22]) {
      await setBaseFont(page, font);
      for (const [width, height, max] of [
        [1920, 1080, 1],
        [2560, 1440, 1.33],
        [3840, 2160, 2],
        [7680, 4320, 4],
      ] as const) {
        await page.setViewportSize({ width, height });
        await expect(page.locator('html')).toHaveCSS(
          'zoom',
          String(Math.min(requested, max)),
        );
        await page.waitForTimeout(600);
        const m = await pager.evaluate((el) => {
          const box = el.getBoundingClientRect();
          let overflow = Math.max(
            0,
            box.bottom - innerHeight,
            box.right - innerWidth,
            -box.left,
            window.scrollY,
          );
          for (let p = el.parentElement; p; p = p.parentElement) {
            if (
              ['auto', 'scroll', 'hidden', 'clip'].includes(
                getComputedStyle(p).overflowY,
              )
            )
              overflow = Math.max(
                overflow,
                box.bottom - p.getBoundingClientRect().bottom,
              );
          }
          const rows = [
            ...document.querySelectorAll('#__vben_main_content .ant-table-row'),
          ];
          const actions = rows.flatMap((r) => [
            ...r.querySelectorAll<HTMLElement>('td:last-child button'),
          ]);
          return {
            zoom: Number(getComputedStyle(document.documentElement).zoom),
            overflow,
            rows: rows.length,
            text: parseFloat(getComputedStyle(el).fontSize),
            rowHeight: rows[0]?.getBoundingClientRect().height,
            actions: actions.length,
            clipped: actions.filter((b) => b.scrollHeight > b.clientHeight + 1)
              .length,
            sidebar: document
              .querySelector('aside.layout-sidebar')
              ?.getBoundingClientRect().width,
          };
        });
        console.log('FIXED', JSON.stringify({ requested, font, width, ...m }));
        expect.soft(m.overflow).toBeLessThanOrEqual(1);
        expect.soft(m.rows).toBeGreaterThan(0);
        expect.soft(m.actions).toBeGreaterThan(0);
        expect.soft(m.clipped).toBe(0);
        expect.soft(m.text).toBeCloseTo(Math.max(14, font * 0.875), 1);
      }
    }
  }
});

test('Ant 正文字号在当前页面实时调整并保留 14px 下限', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 75000 });
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const row = page
    .locator('#__vben_main_content .ant-table-row:visible')
    .first();
  await expect(row).toBeVisible();
  for (const [font, expected] of [
    [15, 14],
    [16, 14],
    [18, 15.75],
    [22, 19.25],
    [15, 14],
  ] as const) {
    await setBaseFont(page, font);
    await expect(row).toHaveCSS('font-size', expected + 'px', {
      timeout: 5000,
    });
    const cell = row.locator('td.ant-table-cell:visible').nth(2);
    await expect(cell).toHaveCSS('font-size', expected + 'px', {
      timeout: 5000,
    });
    console.log(
      'TEXT',
      JSON.stringify({
        font,
        actual: await cell.evaluate((el) => getComputedStyle(el).fontSize),
      }),
    );
  }
});

test('Ant 正文下限实时预览、四档倍率、刷新与恢复默认', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 75000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const row = page
    .locator('#__vben_main_content .ant-table-row:visible')
    .first();
  await expect(row).toBeVisible();
  await setBaseFont(page, 16);
  const button = page.getByRole('button', { name: '偏好设置', exact: true });
  const dialog = page.getByRole('dialog').filter({ hasText: '偏好设置' });
  const input = dialog
    .getByRole('heading', { name: 'AntD正文最小字号', exact: true })
    .locator('..')
    .locator('input');
  await button.click();
  await expect(input).toHaveValue('0.875', { timeout: 5000 });
  for (const value of [15, 16, 17, 18]) {
    await enter(input, value / 16);
    await expect(row).toHaveCSS('font-size', value + 'px');
  }
  await expect(page.locator('html')).toHaveCSS('font-size', '16px');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(row).toHaveCSS('font-size', '18px');
  for (const z of [1, 1.8, 3.5, 4]) {
    await page.setViewportSize({ width: 1920 * z, height: 1080 * z });
    await expect(page.locator('html')).toHaveCSS('zoom', String(z));
    await page.waitForTimeout(600);
    const pager = page.locator('#__vben_main_content .ant-pagination');
    const metrics = await pager.evaluate((el) => {
      const row = document.querySelector(
        '#__vben_main_content .ant-table-row',
      )!;
      const actions = [...row.querySelectorAll('td:last-child button')];
      return {
        overflow: Math.max(0, el.getBoundingClientRect().bottom - innerHeight),
        row:
          row.getBoundingClientRect().height /
          Number(getComputedStyle(document.documentElement).zoom),
        actions: actions.length,
        clips: actions.filter((x) => x.scrollHeight > x.clientHeight + 1)
          .length,
      };
    });
    console.log('MINFONT', JSON.stringify({ z, ...metrics }));
    expect(metrics.actions).toBeGreaterThan(0);
    expect(metrics.clips).toBe(0);
    expect(metrics.row).toBeLessThan(190);
    expect(metrics.overflow).toBeLessThanOrEqual(1);
  }
  await setBaseFont(page, 22);
  await expect(row).toHaveCSS('font-size', '19.25px');
  await setBaseFont(page, 16);
  await button.click();
  await expect(input).toHaveValue('1.125');
  await dialog.getByRole('button', { name: '恢复默认', exact: true }).click();
  await expect(row).toHaveCSS('font-size', '14px');
});

test('字号同行显示 rem，精确步进并兼容旧偏好', async ({ page }) => {
  test.setTimeout(150000);
  await loginViaCurrentPasswordChallenge(page, { timeout: 75000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const row = page
    .locator('#__vben_main_content .ant-table-row:visible')
    .first();
  await expect(row).toBeVisible();
  const open = page.getByRole('button', { name: '偏好设置', exact: true });
  const dialog = page.getByRole('dialog').filter({ hasText: '偏好设置' });
  const field = (name: string) =>
    dialog.getByRole('heading', { name, exact: true }).locator('..');
  const base = field('基础字号'),
    ant = field('AntD正文最小字号');
  const left = base.locator('input'),
    right = ant.locator('input');
  await open.click();
  await expect(left).toHaveValue('1', { timeout: 5000 });
  await expect(base.getByText('≈16px')).toBeVisible({ timeout: 3000 });
  await expect(ant.getByText('≈14px')).toBeVisible();
  await expect(field('字号倍率').locator('input').first()).toHaveValue('1.125');
  await expect(right).toHaveValue('0.875');
  await expect(ant.locator('[data-slot=decrement]')).toBeDisabled();
  await base.locator('[data-slot=increment]').click();
  await expect(left).toHaveValue('1.0625');
  await expect(page.locator('html')).toHaveCSS('font-size', '17px');
  await base.locator('[data-slot=decrement]').click();
  await expect(left).toHaveValue('1');
  await enter(left, 0.9375);
  await expect(base.locator('[data-slot=decrement]')).toBeDisabled();
  await enter(right, 1.125);
  await expect(ant.locator('[data-slot=increment]')).toBeDisabled();
  await expect(row).toHaveCSS('font-size', '18px');
  await enter(left, 1.375);
  await expect(base.locator('[data-slot=increment]')).toBeDisabled();
  await expect(row).toHaveCSS('font-size', '19.25px');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(row).toHaveCSS('font-size', '19.25px');
  await open.click();
  await expect(left).toHaveValue('1.375');
  await expect(right).toHaveValue('1.125');
  for (const [width, height, zoom] of [
    [1920, 1080, 1],
    [3456, 1944, 1.8],
    [6720, 3780, 3.5],
    [7680, 4320, 4],
    [390, 844, 1],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
    // 穿越移动布局断点时，顶栏会重新挂载偏好抽屉。
    if (width === 390) {
      await expect(dialog).toBeHidden({ timeout: 5000 });
      await open.click();
    }
    await expect(left).toHaveValue('1.375');
    await expect(right).toHaveValue('1.125');
    await expect(base.getByText('≈22px')).toBeVisible();
    await expect(ant.getByText('≈18px')).toBeVisible();
    await expect(base.getByRole('heading')).toHaveCSS('font-size', '22px');
    await left.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const a = (await left.boundingBox())!,
      b = (await right.boundingBox())!;
    console.log('REM', JSON.stringify({ width, zoom, a, b }));
    expect.soft(Math.abs(a.y - b.y)).toBeLessThan(1);
    expect.soft(Math.abs(a.width - b.width)).toBeLessThan(1);
    expect.soft(a.x + a.width).toBeLessThan(b.x);
    for (const group of [base, ant]) {
      await expect(group.getByText('rem', { exact: true })).toBeVisible();
      const box = (await group
        .getByText('rem', { exact: true })
        .boundingBox())!;
      expect.soft(box.x + box.width).toBeLessThanOrEqual(width + 1);
      expect
        .soft(await group.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(dialog).toBeHidden({ timeout: 5000 });
  await open.click();
  for (const [group, tip] of [
    [base, '基础字号会同时影响'],
    [ant, '表格、表单'],
  ] as const) {
    await group.getByRole('button').first().hover();
    await expect(
      page.locator('.side-content:visible').filter({ hasText: tip }),
    ).toBeVisible({ timeout: 4000 });
    await page.mouse.move(1, 1);
  }
  await dialog.getByRole('button', { name: '恢复默认', exact: true }).click();
  await expect(page.locator('html')).toHaveCSS('font-size', '16px');
});

test('默认模式字号提示随窗口实时换算，保留已有标题倍率', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.ant-pagination').first()).toBeVisible();
  const dialog = page.getByRole('dialog').filter({ hasText: '偏好设置' });
  const open = page.getByRole('button', { name: '偏好设置', exact: true });
  await open.click();
  const base = dialog.locator('.font-preference').first(),
    ant = dialog.locator('.font-preference').last();
  const ratio = dialog
    .getByRole('heading', { name: '字号倍率', exact: true })
    .locator('..')
    .locator('input')
    .first();
  await expect(ratio).toHaveValue('1.125');
  for (const [width, px] of [
    [1920, '16'],
    [2560, '20'],
    [3840, '28'],
  ] as const) {
    await page.setViewportSize({ width, height: (width * 9) / 16 });
    await expect(base.getByText('≈' + px + 'px', { exact: true })).toBeVisible({
      timeout: 6000,
    });
    await expect(ant.getByText('≈14px', { exact: true })).toBeVisible();
    await expect(base.locator('input')).toHaveValue('1');
    await base.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const pair = base.locator('..');
    if (process.env.FONT_OUT)
      await pair.screenshot({
        path: process.env.FONT_OUT + '/font-' + width + '.png',
      });
    expect
      .soft(
        Math.abs(
          (await base.locator('input').boundingBox())!.width -
            (await ant.locator('input').boundingBox())!.width,
        ),
      )
      .toBeLessThan(1);
  }
  await enter(ratio, 1.25);
  await page.waitForTimeout(600);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await open.click();
  await expect(ratio).toHaveValue('1.25');
  await dialog.getByRole('tab', { name: '布局', exact: true }).click();
  await expect(dialog.getByText('边框线宽', { exact: true })).toHaveCount(5);
});

test('REM 增长比例与可选上限实时生效，刷新、清空与重置', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await page.setViewportSize({ width: 3840, height: 2160 });
  const open = page.getByRole('button', { name: '偏好设置', exact: true });
  const root = page.locator('html');
  const slider = page.getByRole('slider', { name: 'REM 自适应增长比例' });
  const rate = page.getByRole('spinbutton', { name: 'REM 自适应增长比例' });
  const cap = page.getByRole('spinbutton', { name: 'REM 根字号上限' });
  const size = (px: number) => expect(root).toHaveCSS('font-size', px + 'px');
  await open.click();
  await expect(cap).toHaveValue('');
  await expect(rate).toHaveValue('75');
  await size(28);
  await slider.scrollIntoViewIfNeeded();
  await page.waitForTimeout(450);
  const track = (await slider.boundingBox())!;
  const y = track.y + track.height / 2;
  await page.mouse.move(track.x + track.width * 0.75, y);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width / 2, y, { steps: 10 });
  await expect(rate).toHaveValue('50');
  await size(24);
  await page.mouse.up();
  await slider.press('Home');
  await size(16);
  await slider.press('End');
  await size(32);
  await rate.fill('50');
  await expect(slider).toHaveValue('50');
  await size(24);
  await cap.fill('0.75');
  await size(16);
  await cap.fill('1.3125');
  await size(21);
  await page.waitForTimeout(1000);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await open.click();
  await expect(rate).toHaveValue('50');
  await expect(cap).toHaveValue('1.3125');
  await size(21);
  await cap.fill('');
  await size(24);
  await page.waitForTimeout(1000);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await open.click();
  await expect(cap).toHaveValue('');
  await size(24);
  await cap.fill('1.25');
  await page.getByRole('button', { name: '恢复默认', exact: true }).click();
  await expect(cap).toHaveValue('');
  await expect(rate).toHaveValue('75');
  await size(28);
});
