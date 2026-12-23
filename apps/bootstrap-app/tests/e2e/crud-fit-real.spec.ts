import { expect, test } from '@playwright/test';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';
test('角色管理默认自动查询，分页卡片按内容收缩并只滚动表体', async ({
  page,
  baseURL,
}) => {
  test.skip(
    !baseURL?.startsWith('http://127.0.0.1:') ||
      !process.env.INTERFACE_SCALE_ORIGIN,
    '使用初始化含 12 个角色、已同步菜单且无查询偏好的本地验收库',
  );
  await loginViaCurrentPasswordChallenge(page, { timeout: 60000 });
  await page
    .getByRole('button', { name: '稍后处理' })
    .click({ timeout: 3000 })
    .catch(() => {});
  await page.goto('/clob/V1/Role', { waitUntil: 'domcontentloaded' });
  await page.setViewportSize({ width: 1600, height: 920 });
  const toggle = page.getByRole('button', { name: '标签栏', exact: true });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-pressed')) === 'true')
    await toggle.click();
  await page.setViewportSize({ width: 1102, height: 869 });
  const card = page.locator('.vben-crud-list-section:visible');
  const rows = card.locator('.ant-table-row');
  const pager = card.locator('.ant-pagination');
  await expect(rows.first()).toBeVisible();
  const checkTop = async () => {
    await expect
      .poll(() =>
        card.evaluate((section) => {
          const host = section.closest('.vben-crud-page')!.parentElement!;
          const top = host.getBoundingClientRect().top;
          const rect = section.getBoundingClientRect();
          const toolbar = section.querySelector('.vben-crud-list-toolbar')!;
          return {
            offset: host.scrollTop,
            cardOffset: section.scrollTop,
            cardVisible: rect.top >= top - 1,
            toolsVisible:
              toolbar.getBoundingClientRect().top >= Math.max(top, rect.top),
          };
        }),
      )
      .toEqual({
        offset: 0,
        cardOffset: 0,
        cardVisible: true,
        toolsVisible: true,
      });
  };
  const dimensions = () =>
    card.evaluate((c) => {
      const box = (s: string) => c.querySelector(s)!.getBoundingClientRect();
      const b = c.querySelector('.ant-table-body')!;
      const zoom =
        parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
      const pad =
        parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.5;
      return {
        gap: Math.round(
          (c.getBoundingClientRect().bottom - box('.ant-pagination').bottom) /
            zoom -
            pad,
        ),
        overflow: b.scrollHeight - b.clientHeight,
        bottom: c.getBoundingClientRect().bottom,
        limit: c.closest('.vben-crud-page')!.getBoundingClientRect().bottom,
      };
    });
  await expect(pager).toBeVisible();
  await pager.locator('.ant-select-selector').click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: /^10\s*条/ })
    .first()
    .click();
  await expect(rows).toHaveCount(10);
  await expect(card.getByRole('button', { name: /^查\s*询$/ })).toHaveCount(0);
  const compact = async () =>
    expect
      .poll(async () => Math.abs((await dimensions()).gap))
      .toBeLessThanOrEqual(2);
  await compact();
  await checkTop();
  await pager.locator('.ant-pagination-item-2').click();
  await expect(rows).toHaveCount(2);
  await expect.poll(async () => (await dimensions()).overflow).toBe(0);
  await compact();
  await checkTop();
  // 模拟翻页或焦点定位尝试把内容层向上滚动 22px。
  await card.evaluate((section) => {
    section.closest('.vben-crud-page')!.parentElement!.scrollTop = 22;
  });
  await checkTop();
  expect((await dimensions()).bottom).toBeLessThan(
    (await dimensions()).limit - 100,
  );
  await pager.locator('.ant-pagination-item-1').click();
  await expect(rows).toHaveCount(10);
  await page.setViewportSize({ width: 1102, height: 650 });
  await expect
    .poll(async () => (await dimensions()).overflow)
    .toBeGreaterThan(50);
  await compact();
  await checkTop();
  const expand = page.getByRole('button', { name: '展开', exact: true });
  await expand.click();
  const collapse = page.getByRole('button', { name: '收起', exact: true });
  await expect(collapse).toBeVisible();
  await checkTop();
  await collapse.click();
  await expect(expand).toBeVisible();
  await checkTop();
  const body = card.locator('.ant-table-body');
  await expect(card.locator('.crud-list-frame')).toHaveAttribute(
    'aria-busy',
    'false',
  );
  const before = await pager.boundingBox();
  // 翻页归顶动画期间再次滚动，直至表体发生位移。
  await expect
    .poll(async () => {
      await body.hover();
      await page.mouse.wheel(0, 500);
      return body.evaluate((el) => el.scrollTop);
    })
    .toBeGreaterThan(0);
  expect((await pager.boundingBox())!.y).toBeCloseTo(before!.y, 0);
  await expect(pager).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1600, height: 1100 });
  await expect.poll(async () => (await dimensions()).overflow).toBe(0);
  await compact();
  await checkTop();
  const code = card.getByPlaceholder('请输入角色编码');
  await code.fill('R_CUSTOMER_STAFF');
  await expect(rows).toHaveCount(1);
  await compact();
  await checkTop();
  await code.fill('NO_SUCH_ROLE_000');
  await expect(rows).toHaveCount(0);
  await expect(card.locator('.ant-table-placeholder')).toBeVisible();
  await card.locator('.crud-query-reset').click();
  await expect(rows).toHaveCount(10);
  await pager.locator('.ant-pagination-item-2').click();
  await expect(rows).toHaveCount(2);
  await card.locator('.crud-query-dock').getByRole('combobox').first().click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '默认租户' })
    .first()
    .click();
  await expect(rows).toHaveCount(10);
  await compact();
  await checkTop();
  await card.locator('.crud-query-reset').click();
  await expect(rows).toHaveCount(10);
  await expect(card.locator('.crud-list-frame')).toHaveAttribute(
    'aria-busy',
    'false',
  );
  await card.getByRole('button', { name: '页面展示设置' }).click();
  await page.getByRole('tab', { name: '查询表单' }).click();
  await expect(
    page
      .locator('.ant-form-item')
      .filter({ hasText: '自动查询' })
      .getByRole('switch'),
  ).toHaveAttribute('aria-checked', 'true');
});

test('折叠侧栏跨越两级菜单间隙仍能进入角色管理', async ({ page, baseURL }) => {
  test.skip(
    !baseURL?.startsWith('http://127.0.0.1:') ||
      !process.env.INTERFACE_SCALE_ORIGIN,
    '本地验收库',
  );
  await loginViaCurrentPasswordChallenge(page, { timeout: 60000 });
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const sidebar = page.locator('aside.layout-sidebar:visible');
  await expect(sidebar).toBeVisible();
  const root = sidebar.locator('li.vben-sub-menu').first();
  await expect(root).toBeVisible();

  if ((await sidebar.boundingBox())!.width > 100)
    await sidebar.locator('.sidebar-bottom-control.left-3').click();
  await expect
    .poll(async () => (await sidebar.boundingBox())!.width)
    .toBeLessThan(100);
  await root.hover();
  const panes = page.locator('.vben-menu__popup-container:visible');
  await expect(panes.first()).toBeVisible({ timeout: 4000 });

  const first = panes.first();
  const cross = async (from: typeof root, to: typeof root, count: number) => {
    // 等浮层入场动画结束再取真实边界，在空隙停留超过关闭延时。
    await to.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
    });
    const a = (await from.boundingBox())!,
      b = (await to.boundingBox())!;
    const x = (a.x + a.width + b.x) / 2,
      y = a.y + a.height / 2;
    expect(b.x).toBeGreaterThan(a.x + a.width);
    await page.mouse.move(x, y, { steps: 12 });
    await page.waitForTimeout(500);
    await expect(panes).toHaveCount(count, { timeout: 1000 });
    await page.mouse.move(x + 1, y + 12, { steps: 6 });
    await page.waitForTimeout(450);
    await expect(panes).toHaveCount(count, { timeout: 1000 });
  };
  await cross(root, first, 1);
  const group = first
    .locator('li.vben-sub-menu')
    .filter({ hasText: '用户&权限' })
    .first();
  await group.hover();
  await expect(panes).toHaveCount(2, { timeout: 3500 });
  await cross(group, panes.last(), 2);
  const role = panes.last().getByText('角色管理', { exact: true });
  await role.hover();
  await cross(group, panes.last(), 2);
  await group.hover();
  await page.mouse.move(1050, 720);
  await expect(panes).toHaveCount(0, { timeout: 2000 });
  await root.hover();
  await group.hover();
  await role.click();
  await expect(page).toHaveURL(/clob\/V1\/Role/);
});
