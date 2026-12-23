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

for (const mode of ['新增', '编辑']) {
  test(`用户${mode}可直接切换步骤并保留输入`, async ({ page, baseURL }) => {
    test.skip(
      !baseURL?.startsWith('http://127.0.0.1:') ||
        !process.env.INTERFACE_SCALE_ORIGIN,
      '本地验收库',
    );
    await loginViaCurrentPasswordChallenge(page, { timeout: 60000 });
    await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
    const btn = (name: string) =>
      page.getByRole('button', { name, exact: true }).first();
    await expect(btn('刷新')).toBeVisible();
    if (mode === '编辑' && !(await btn('编辑').isVisible()))
      await btn('刷新').click();
    await btn(mode === '编辑' ? '编辑' : '新增').click({ timeout: 12000 });
    const modal = page.locator('.ant-modal:visible').last();
    const nav = modal.getByRole('navigation', { name: '填写步骤' });
    if (!(await nav.isVisible()))
      await modal
        .getByText('分步填写', { exact: true })
        .click({ timeout: 7000 });
    const steps = nav.getByRole('button');
    await expect(steps.first()).toBeVisible({ timeout: 7000 });
    const name = modal.locator('[data-crud-form-field="name"] input').first();
    await name.fill('步骤回跳验收');
    await steps.last().click();
    await expect(steps.last()).toHaveAttribute('aria-current', 'step');
    await expect(nav.locator('.is-complete')).toHaveCount(0);
    await steps.first().press('Enter');
    await expect(name).toHaveValue('步骤回跳验收');
    if (mode === '新增') {
      await name.clear();
      await steps.last().click();
      await modal.getByRole('button', { name: /保\s*存/ }).click();
      await expect(steps.first()).toHaveAttribute('aria-current', 'step');
    }
  });
}
test('列设置整行跟随指针，支持取消及保存', async ({ page, baseURL }) => {
  test.skip(
    !baseURL?.startsWith('http://127.0.0.1:') ||
      !process.env.INTERFACE_SCALE_ORIGIN,
    '本地验收库',
  );
  await loginViaCurrentPasswordChallenge(page, { timeout: 60000 });
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  const open = page.getByRole('button', { name: '列设置', exact: true });
  const panel = page.locator('.vben-crud-column-popover:visible');
  const rows = panel.locator('[data-column-key]');
  const key = () => rows.first().getAttribute('data-column-key');
  await open.click();
  await expect(rows.first()).toBeVisible();
  const initial = await key();
  const second = await rows.nth(1).getAttribute('data-column-key');
  const drag = async () => {
    await rows.first().hover();
    const a = (await rows.first().boundingBox())!,
      b = (await rows.nth(3).boundingBox())!;
    const x = a.x + a.width * 0.6;
    await page.mouse.move(x, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, b.y + b.height / 2, { steps: 10 });
    const preview = panel.locator('.column-drag-preview');
    await expect(preview).toBeVisible({ timeout: 3500 });
    await expect
      .poll(async () => Math.abs((await preview.boundingBox())!.y - b.y), {
        timeout: 1800,
      })
      .toBeLessThan(3);
    await expect(rows.nth(3)).toHaveClass(/column-drop-target/);
    await page.mouse.up();
    await expect(preview).toHaveCount(0);
    await expect.poll(key).toBe(second);
  };
  await drag();
  const moved = rows.nth(3);
  const source = (await moved.boundingBox())!;
  const target = (await rows.first().boundingBox())!;
  const x = source.x + source.width / 2;
  await page.mouse.move(x, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, target.y + target.height / 2, { steps: 8 });
  await expect(rows.first()).toHaveClass(/column-drop-above/);
  await page.mouse.up();
  await expect.poll(key).toBe(initial);
  const list = rows.first().locator('..');
  const rect = (await list.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(x, rect.y + rect.height - 4, { steps: 12 });
  await expect
    .poll(() => list.evaluate((el) => el.scrollTop), { timeout: 2500 })
    .toBeGreaterThan(30);
  await page.mouse.up();
  await panel.getByRole('button', { name: /取\s*消/ }).click();
  await expect(panel).toBeHidden();
  await open.click();
  await expect.poll(key).toBe(initial);
  await drag();
  await panel.getByRole('button', { name: /保\s*存/ }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await open.click();
  await expect.poll(key).toBe(second);
});
