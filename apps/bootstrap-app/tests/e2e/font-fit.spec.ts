import { closeScaleMenu, openScaleMenu, useViewportLimit } from './support/viewport-limit';
import {setBaseFont} from './support/base-font';
import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import process from 'node:process';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';

test('字号协调：列表、表单、菜单与弹窗', async ({ page }) => {
  const out = process.env.FONT_OUT;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.name));
  page.on('console', (m) => {
    if (m.type() === 'error')
      errors.push(
        'console:' +
          m.text().slice(0, 80) +
          ' ' +
          m.location().url.split('?')[0].split('/').pop(),
      );
  });
  page.on('response', (r) => {
    if (r.url().includes('/V1/api/') && r.status() >= 400)
      errors.push('API ' + r.status());
  });
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  const main = page.locator('#__vben_main_content');
  const modal = page.locator('.ant-modal:visible').last();
  const html = page.locator('html');
  for (const route of ['User', 'Role', 'Menu']) {
    await page.goto('/clob/V1/' + route, { waitUntil: 'domcontentloaded' });
    await expect(
      main
        .locator(
          route === 'Menu'
            ? '.vxe-body--row:visible'
            : '.ant-pagination:visible',
        )
        .first(),
    ).toBeVisible({ timeout: 45000 });
    for (const font of [16, 18, 22]) {
      await setBaseFont(page, font);
      const measure = async (
        kind: string,
        width: number,
        height: number,
        zoom: number,
      ) => {
        await page.setViewportSize({ width, height });
        await expect(html).toHaveCSS('zoom', String(zoom));
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await page.waitForTimeout(650);
        const result = await page.evaluate((isModal) => {
          const root = document.documentElement;
          const area = document.querySelector(
            isModal ? '.ant-modal-content' : '#__vben_main_content',
          )!;
          const groups: Record<string, string> = {
            btn: 'button.ant-btn',
            input: 'input.ant-input',
            select: '.ant-select-selector',
            label: '.ant-form-item-label label',
            head: 'th.ant-table-cell,.vxe-header--column .vxe-cell',
            cell: 'tr.ant-table-row td.ant-table-cell,.vxe-body--column .vxe-cell',
            pager: '.ant-pagination-item',
            title: '.ant-modal-title',
          };
          const metrics: Record<string, number[]> = {};
          const flags: string[] = [];
          const candidates: {
            group: string;
            index: number;
            textWidth: number;
            width: number;
            font: number;
            excess: number;
            hidden: boolean;
            badge: boolean;
          }[] = [];
          const z = Number(getComputedStyle(root).zoom);
          if (!isModal) {
            groups.menu = 'aside [role=menuitem]';
            groups.header = 'header.bg-header .ant-select-selector';
          }
          for (const [name, selector] of Object.entries(groups)) {
            const host = ['menu', 'header'].includes(name) ? document : area;
            const nodes = [
              ...host.querySelectorAll<HTMLElement>(selector),
            ].filter(
              (e) =>
                e.offsetWidth &&
                e.offsetHeight &&
                getComputedStyle(e).visibility !== 'hidden',
            );
            nodes.forEach((e, i) => {
              const c = getComputedStyle(e),
                r = e.getBoundingClientRect();
              const size = parseFloat(c.fontSize);
              if (!i)
                metrics[name] = [
                  size,
                  +(r.height / z).toFixed(2),
                  +r.height.toFixed(2),
                  nodes.length,
                ];
              if (
                e.scrollHeight > e.clientHeight + 2 &&
                c.overflowY !== 'visible'
              )
                flags.push(name + i + '-vertical');
              if (e.scrollWidth > e.clientWidth + 2 && c.overflowX === 'hidden')
                flags.push(
                  name +
                    i +
                    (c.textOverflow === 'ellipsis'
                      ? '-ellipsis'
                      : '-horizontal'),
                );
              if (
                name === 'input' &&
                e.clientHeight -
                  parseFloat(c.paddingTop) -
                  parseFloat(c.paddingBottom) <
                  size - 1
              )
                flags.push(name + i + '-short');
              if (
                !['btn', 'label', 'title', 'pager'].includes(name) ||
                !e.textContent?.trim()
              )
                return;
              // 只量文字，避免把绝对定位的图标、提示层算作文字。
              const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
              for (
                let node = walker.nextNode();
                node;
                node = walker.nextNode()
              ) {
                if (!node.textContent?.trim()) continue;
                const range = document.createRange();
                range.selectNodeContents(node);
                const t = range.getBoundingClientRect();
                if (!t.height) continue;
                const excess =
                  Math.max(
                    t.bottom - r.bottom,
                    r.top - t.top,
                    t.right - r.right,
                    r.left - t.left,
                  ) / z;
                if (excess <= 1) continue;
                flags.push(name + i + '-text');
                const parent = node.parentElement!;
                candidates.push({
                  badge: Boolean(parent.closest('sup,.ant-badge')),
                  group: name,
                  index: i,
                  textWidth: t.width / z,
                  width: r.width / z,
                  font: parseFloat(getComputedStyle(parent).fontSize),
                  excess,
                  hidden: [e, parent].some(
                    (el) => getComputedStyle(el).overflowX === 'hidden',
                  ),
                });
              }
            });
          }
          const actionCell = area.querySelector(
            'tr.ant-table-row td:last-child',
          );
          const actions =
            actionCell && !isModal
              ? {
                  width: actionCell.getBoundingClientRect().width / z,
                  height: actionCell.getBoundingClientRect().height / z,
                  buttons: [...actionCell.querySelectorAll('button')].filter(
                    (b) => b.offsetWidth,
                  ).length,
                  lines: new Set(
                    [...actionCell.querySelectorAll('button')]
                      .filter((b) => b.offsetWidth)
                      .map((b) =>
                        Math.round(b.getBoundingClientRect().top / z),
                      ),
                  ).size,
                }
              : null;
          const box =
            area.querySelector('.ant-pagination')?.getBoundingClientRect() ??
            (isModal ? area.getBoundingClientRect() : null);
          let bottom = innerHeight;
          for (
            let parent = area.querySelector('.ant-pagination')?.parentElement;
            parent;
            parent = parent.parentElement
          )
            if (getComputedStyle(parent).overflowY !== 'visible')
              bottom = Math.min(bottom, parent.getBoundingClientRect().bottom);
          return {
            root: parseFloat(getComputedStyle(root).fontSize),
            z,
            metrics,
            actions,
            flags,
            candidates,
            overflow: box
              ? Math.max(
                  0,
                  box.bottom - bottom,
                  -box.top,
                  box.right - innerWidth,
                  -box.left,
                )
              : null,
          };
        }, kind === 'dialog');
        const id = [route, kind, font, width].join('-');
        console.log('FIT', id, JSON.stringify(result));
        if (out) {
          await writeFile(out + '/' + id + '.json', JSON.stringify(result));
          if (
            kind === 'list' &&
            route !== 'Menu' &&
            (width === 1920 || width === 3456)
          ) {
            const action = main
              .locator('tr.ant-table-row td')
              .filter({
                has: page.getByRole('button', {
                  name: route === 'User' ? '分配角色' : /资源权限分配/,
                }),
              })
              .first();
            if (await action.count())
              await action.screenshot({
                path: out + '/' + id + '-actions.png',
                timeout: 5000,
              });
          }
          if (route === 'Menu' && width === 1920) {
            const first = result.candidates.find((c) => c.group === 'btn');
            if (first)
              await main
                .locator('button.ant-btn:visible')
                .nth(first.index)
                .screenshot({
                  path: out + '/' + id + '-candidate.png',
                  timeout: 5000,
                });
          }
          if (width === 3456 || width === 1366)
            await page.screenshot({
              path: out + '/' + id + '.png',
              animations: 'disabled',
              mask: [
                page.locator(
                  'tbody,.ant-avatar,.header-user-dropdown,input:not([placeholder]),.ant-modal-body .ant-table',
                ),
              ],
            });
        }
        expect.soft(result.root).toBe(font);
        if (route !== 'Menu') {
          expect.soft(result.metrics.btn?.[0]).toBeCloseTo(font * 0.875, 1);
          if (kind !== 'dialog') {
            expect.soft(result.metrics.pager?.[0]).toBeCloseTo(font * 0.875, 1);
            expect.soft(result.actions?.height, id).toBeLessThanOrEqual(200);
          }
        }
        if (route !== 'Menu' || kind === 'dialog')
          expect.soft(result.overflow).toBeLessThanOrEqual(1);
        expect.soft(result.z).toBeCloseTo(zoom);
      };
      await measure('list', 1920, 1080, 1);
      await measure('list', 1366, 768, 1);
      await measure('list', 3456, 1944, 1.8);
      await measure('list', 3840, 2160, 2);
      await measure('list', 7680, 4320, 4);
      if (route === 'Menu') continue;
      const toggle = main
        .locator('.vben-crud-search-actions')
        .getByText('展开', { exact: true });
      await toggle.click({ timeout: 8000 });
      await measure('expanded', 3456, 1944, 1.8);
      await measure('expanded', 1366, 768, 1);
      await main
        .locator('.vben-crud-search-actions')
        .getByText('收起', { exact: true })
        .click({ timeout: 8000 });
      await page.setViewportSize({ width: 3456, height: 1944 });
      await expect(html).toHaveCSS('zoom', '1.8');
      await main
        .getByRole('button', { name: /^新\s*增$/ })
        .first()
        .click({ timeout: 15000 });
      await expect(modal).toBeVisible();
      await expect(modal.locator('.ant-spin-spinning:visible')).toHaveCount(0);
      await measure('dialog', 7680, 4320, 4);
      await measure('dialog', 3456, 1944, 1.8);
      await measure('dialog', 1920, 1080, 1);
      await measure('dialog', 1366, 768, 1);
      await modal.locator('.ant-modal-close').click();
      const discard = page.getByRole('button', { name: '放弃修改并关闭' });
      if (
        await discard.waitFor({ state: 'visible', timeout: 700 }).then(
          () => true,
          () => false,
        )
      )
        await discard.click();
      await expect(modal).toBeHidden();
    }
  }
  expect(errors).toEqual([]);
});

test('基础字号下顶栏扩展与面包屑的文字交叠', async ({ page }) => {
  const out = process.env.FONT_OUT;
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.ant-pagination').first()).toBeVisible();
  const header = page.locator('header.bg-header').first();
  await expect(
    header.getByTestId('header-top-center-extensions'),
  ).toBeVisible();
  const results = [];
  for (const font of [16, 18, 22]) {
    await setBaseFont(page, font);
    for (const [width, height, zoom] of [
      [1366, 768, 1],
      [1440, 900, 1],
      [1536, 864, 1],
      [1600, 900, 1],
      [1920, 1080, 1],
      [3456, 1944, 1.8],
      [3840, 2160, 2],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
      await page.waitForTimeout(550);
      if (width === 3456) {
        const scale = await openScaleMenu(page);
        await scale.click();
        const option = page
          .locator(
            '.ant-select-dropdown:visible .ant-select-item-option-content',
          )
          .filter({ hasText: /^界面自动缩放/ })
          .last();
        await expect(option).toBeInViewport();
        await page.keyboard.press('Escape');
        await expect(scale).toContainText('180%');
        await closeScaleMenu(page);
      }
      const more = header.getByRole('button', { name: '更多顶栏操作' });
      const folded = await more.isVisible();
      const marker = header.locator('[aria-label^="顶部中间组件"]');
      if (width >= 1920) await expect(marker).toBeVisible();
      if (folded) {
        await expect(marker).toBeHidden({ timeout: 3500 });
        await more.click();
        await expect(marker).toBeInViewport();
        if (out && width === 1366)
          await page.screenshot({
            path: out + '/open-' + font + '.png',
            clip: { x: 275, y: 0, width: 650, height: 115 },
          });
        await marker.click({ trial: true, timeout: 3500 });
      }
      const current = header
        .getByTestId('header-breadcrumb')
        .getByText('用户管理', { exact: true })
        .last();
      await expect.soft(current).toBeInViewport({ ratio: 0.99, timeout: 1500 });
      const info = await header.evaluate((el) => {
        const center = el
          .querySelector(
            '[data-testid="header-top-center-extensions"] [aria-label^="顶部中间组件"]',
          )
          ?.getBoundingClientRect();
        const crumb = el.querySelector('.breadcrumb-font-scale');
        if (!center || !crumb) throw Error('无法定位顶栏');
        const walker = document.createTreeWalker(crumb, NodeFilter.SHOW_TEXT);
        let intersection = 0,
          texts = 0;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.trim()) continue;
          const r = document.createRange();
          r.selectNodeContents(node);
          const t = r.getBoundingClientRect();
          if (!t.height || t.width < 2) continue;
          texts++;
          if (t.bottom > center.top && t.top < center.bottom)
            intersection += Math.max(
              0,
              Math.min(t.right, center.right) - Math.max(t.left, center.left),
            );
        }
        return { texts, intersection };
      });
      expect(info.texts).toBeGreaterThan(0);
      if (folded) {
        await more.press('Escape');
        await expect(marker).toBeHidden({ timeout: 3500 });
        await more.click();
        await expect(marker).toBeVisible();
        await page.mouse.click(2, 2);

        await expect(marker).toBeHidden({ timeout: 3500 });
      }
      results.push({ font, width, zoom, folded, ...info });
      console.log('HEADER', JSON.stringify(results.at(-1)));
      if (out && width <= 1920)
        await header.screenshot({
          path: out + '/header-' + font + '-' + width + '.png',
          mask: [header.locator('.header-user-dropdown,.ant-avatar,input')],
        });
    }
  }
  if (out) await writeFile(out + '/header.json', JSON.stringify(results));
  for (const r of results)
    expect.soft(r.intersection, JSON.stringify(r)).toBeLessThanOrEqual(1);
});

test('用户详情在调整基础字号和界面倍率后保持可见且可以关闭', async ({
  page,
}) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const row = page.getByRole('row').filter({ hasText: '测试员工2' }).first();
  await expect(row).toBeVisible({ timeout: 45000 });
  for (const font of [16, 18, 22]) {
    await setBaseFont(page, font);
    await row
      .getByRole('button', { name: /^详\s*情$/ })
      .first()
      .click({ timeout: 12000 });
    const dialog = page.locator('.ant-modal:visible').last();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.ant-spin-spinning:visible')).toHaveCount(0);
    for (const zoom of [1, 1.8, 2, 4]) {
      await page.setViewportSize({ width: 1920 * zoom, height: 1080 * zoom });
      await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
      await page.waitForTimeout(550);
      const box = await dialog.locator('.ant-modal-content').evaluate((el) => {
        const r = el.getBoundingClientRect(),
          body = el.querySelector('.ant-modal-body')!;
        return {
          width: r.width,
          overflow: Math.max(
            0,
            -r.x,
            -r.y,
            r.right - innerWidth,
            r.bottom - innerHeight,
          ),
          horizontal: body.scrollWidth - body.clientWidth,
        };
      });
      console.log('DETAIL', JSON.stringify({ font, zoom, ...box }));
      expect.soft(box.overflow).toBeLessThanOrEqual(1);
      expect.soft(box.horizontal).toBeLessThanOrEqual(1);
    }
    await dialog.locator('.ant-modal-close').click();
    await expect(dialog).toBeHidden();
  }
});
