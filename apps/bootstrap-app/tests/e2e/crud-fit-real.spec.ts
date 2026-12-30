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
    await page.waitForTimeout(700);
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
  await page.waitForTimeout(400);
  await expect(
    page.locator('.vben-menu__popup-container[data-state="open"]'),
  ).toHaveCount(2);
  await role.hover();
  await page.waitForTimeout(700);
  await expect(role).toBeVisible();
  await first.getByText('应用&接入', { exact: true }).hover();
  const apps = page
    .locator('.vben-menu__popup-container[data-state="open"]')
    .getByText('客户端应用', { exact: true });
  await expect(apps).toBeVisible({ timeout: 3000 });
  await page.waitForTimeout(700);
  await expect(apps).toBeVisible();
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
test('列设置整行跟随指针，松开后自动保存', async ({ page, baseURL }) => {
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
  await panel.getByRole('button', { name: '恢复默认' }).click();
  await expect.poll(key).toBe(initial);
  await drag();
  await open.click();
  await expect(panel).toBeHidden();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await open.click();
  await expect.poll(key).toBe(second);
});

test('布尔筛选不加全部，标签栏开关刷新后保留选中样式', async ({
  page,
  baseURL,
}) => {
  test.skip(
    !baseURL?.startsWith('http://127.0.0.1:') ||
      !process.env.INTERFACE_SCALE_ORIGIN,
    '本地验收库',
  );
  await loginViaCurrentPasswordChallenge(page, { timeout: 60000 });
  await page.goto('/clob/V1/OrgSimple', { waitUntil: 'domcontentloaded' });
  const toggle = page.getByRole('button', { name: '标签栏', exact: true });
  const read = () =>
    toggle.evaluate((el) => {
      const css = getComputedStyle(el);
      return [
        css.backgroundColor,
        css.color,
        css.boxShadow,
        getComputedStyle(el.querySelector('svg')!).color,
      ];
    });
  for (const enabled of [true, false]) {
    await expect(toggle).toBeVisible();
    if ((await toggle.getAttribute('aria-pressed')) !== String(enabled))
      await toggle.click();
    await page.mouse.move(400, 300);
    await toggle.hover();
    await expect(page.getByText('标签栏', { exact: true }).first()).toBeVisible(
      { timeout: 5000 },
    );
    await page.mouse.move(400, 300);
    await expect(toggle).toHaveAttribute('aria-pressed', String(enabled));
    await expect
      .poll(async () => (await read())[2].includes('inset'))
      .toBe(enabled);
    await toggle.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
    });
    const style = await read();
    expect(style[0] === 'rgba(0, 0, 0, 0)').toBe(!enabled);
    expect(style[3]).toBe(style[1]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(toggle).toHaveAttribute('aria-pressed', String(enabled));
    await expect.poll(read).toEqual(style);
  }
  const expand = page.getByRole('button', { name: '展开', exact: true });
  if (await expand.isVisible()) await expand.click();
  const main = page.locator('main .vben-crud-search-section');
  await expect(main.getByText('全部租户', { exact: true })).toBeVisible();
  const field = main.locator('.ant-select[aria-label="是否可编辑"]');
  await expect(field).toHaveText('是否可编辑');
  const frame = page.locator('main .crud-list-frame').filter({
    has: page.getByRole('columnheader', { name: /组织名称/ }),
  });
  const rows = frame.locator('.ant-table-row');
  await expect(frame).toHaveAttribute('aria-busy', 'false');
  const initial = await rows.count();
  for (const label of ['是', '否', '是否可编辑']) {
    const items = page.locator(
      '.ant-select-dropdown:visible .ant-select-item-option-content',
    );

    const request = page.waitForResponse(
      (r) => new URL(r.url()).pathname.endsWith('/Org/list') && r.ok(),
      { timeout: 8000 },
    );
    if (label === '是否可编辑') {
      await field.hover();
      await field.locator('.ant-select-clear').click();
    } else {
      await field.click();
      await expect(items).toHaveText(['是', '否']);
      await items.filter({ hasText: new RegExp('^' + label + '$') }).click();
    }
    await request;
    await expect(field.locator('.ant-select-selector')).toHaveText(label);
    await expect(frame).toHaveAttribute('aria-busy', 'false');
    console.log(label, await rows.count());
  }
  await expect(rows).toHaveCount(initial);
});

test('工作流表格与机构抽屉使用公共布局', async ({ page, baseURL }) => {
  test.skip(
    !baseURL?.startsWith('http://127.0.0.1:') ||
      !process.env.INTERFACE_SCALE_ORIGIN,
    '本地验收库',
  );
  await loginViaCurrentPasswordChallenge(page, { timeout: 60000 });
  await page.goto('/clob/V1/Org', { waitUntil: 'domcontentloaded' });
  const toggle = page.getByRole('button', { name: '标签栏', exact: true });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-pressed')) === 'true')
    await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  const card = page.locator('main .vben-crud-list-section:visible').first();
  await card.getByRole('button', { name: '详情', exact: true }).first().click();
  const actions = page.locator('.crud-detail-actions:visible');
  await expect(actions).toBeVisible();
  await expect
    .poll(() =>
      actions.evaluate((el) => {
        const buttons = Array.from(el.querySelectorAll('button'), (b) =>
          b.getBoundingClientRect(),
        );
        const gap =
          parseFloat(getComputedStyle(document.documentElement).fontSize) *
          0.75;
        return (
          buttons.length >= 3 &&
          buttons
            .slice(1)
            .every(
              (b, i) =>
                b.top !== buttons[i]!.top ||
                Math.abs(b.left - buttons[i]!.right - gap) < 1,
            )
        );
      }),
    )
    .toBe(true);
  await page.keyboard.press('Escape');
  for (const route of ['MyWorkflow', 'WorkflowInstance']) {
    const my = route === 'MyWorkflow';
    await page.goto('/clob/V1/' + route, { waitUntil: 'domcontentloaded' });
    const pager = card.locator('.crud-cursor-footer');
    await expect(pager).toBeVisible({ timeout: 15000 });
    const input = card.getByPlaceholder(
      my ? '搜索业务标题或发起人' : '流程或业务关键词',
    );
    await expect(input).toBeVisible();
    const frame = card.locator('.crud-list-frame');
    await expect(frame).toHaveAttribute('aria-busy', 'false');
    await expect(card.getByRole('button', { name: /^查\s*询$/ })).toHaveCount(
      0,
    );
    const response = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname.endsWith(
          my ? '/workflow-runtime/todo' : '/workflow-management/instances',
        ) && r.ok(),
      { timeout: 8000 },
    );
    await input.fill('列表筛选验收');
    await response;
    await expect(input).toHaveValue('列表筛选验收');
    await expect(frame).toHaveAttribute('aria-busy', 'false');
    await expect(frame.locator('.crud-list-loading')).toHaveCount(0);
    for (const size of [
      { width: 1440, height: 900 },
      { width: 1102, height: 640 },
    ]) {
      await page.setViewportSize(size);
      await expect(pager).toBeInViewport({ ratio: 1 });
      await expect
        .poll(() =>
          card.evaluate((el) => {
            const parent = el.closest('.vben-crud-page')!;
            const body = el.querySelector('.ant-table-body')!;
            return [
              parent.parentElement!.scrollTop,
              body.scrollHeight - body.clientHeight,
            ];
          }),
        )
        .toEqual([0, 0]);
      await expect
        .poll(() =>
          card.locator('.ant-table-body').evaluate((e) => e.clientHeight),
        )
        .toBeGreaterThan(70);
      await expect
        .poll(() =>
          card.evaluate(
            (el) =>
              el.closest('.vben-crud-page')!.getBoundingClientRect().bottom -
              el.getBoundingClientRect().bottom,
          ),
        )
        .toBeGreaterThan(5);
    }
    if (my) {
      await page.getByRole('tab', { name: '我已处理' }).click();
      await expect(input).toHaveValue('');
      await expect(card.getByText('近半年', { exact: true })).toBeVisible();
    } else {
      await page.getByRole('button', { name: '展开', exact: true }).click();
      await expect(
        page.locator('main .vben-crud-search-section.vben-crud-section'),
      ).toBeVisible();
      await expect(pager).toBeInViewport({ ratio: 1 });
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.locator('main .vben-crud-search-section.vben-crud-section:visible'),
    ).toBeVisible();
    await expect(pager).toBeInViewport({ ratio: 1 });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  }
});

test('组织精简表单与原组织管理分离', async ({ page, baseURL }) => {
  test.skip(
    !baseURL?.startsWith('http://127.0.0.1:') || !process.env.INTERFACE_SCALE_ORIGIN,
    '本地验收库，需要有组织维护权限的平台账号及组织数据',
  );
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await loginViaCurrentPasswordChallenge(page, { timeout: 60_000 });
  const dismissSync = () => page.getByRole('button', { name: '稍后处理' })
    .click({ timeout: 3000 }).catch(() => {});
  await dismissSync();
  let counts = 0;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/User/list') && url.searchParams.get('requireResultList') === 'false') counts++;
  });
  const main = page.locator('#__vben_main_content');
  const row = main.locator('tbody tr.ant-table-row').first();
  const create = main.getByRole('button', { name: /^新\s*增(组织机构|组织)?$/ }).first();
  const modal = page.locator('.ant-modal:visible').last();
  const labels = modal.locator('.ant-form-item-label label');
  const items = modal.locator('.ant-form-item');
  const close = async () => {
    await modal.getByRole('button', { name: /取\s*消/ }).click();
    await expect(modal).toBeHidden();
  };
  async function checkCompact() {
    await expect(labels).toHaveText([
      '归属租户', '组织名称', '上级组织', '组织类型', '组织类别', '负责人', '备注',
    ]);
    await expect(modal).not.toContainText('分步填写');
    const widths = await items.evaluateAll((nodes) => nodes.map((node) => node.clientWidth));
    expect(widths[1]).toBe(widths[0]);
    expect(widths[6]).toBeGreaterThan(widths[0]! * 1.9);
  }
  await page.goto('/clob/V1/OrgSimple', { waitUntil: 'domcontentloaded' });
  await expect(row).toBeVisible();
  await dismissSync();
  const headers = await main.locator('thead th').allTextContents();
  expect(headers).not.toContain('成员数');
  const start = headers.indexOf('组织名称');
  expect(headers.slice(start, start + 4)).toEqual(['组织名称', '组织类型', '组织类别', '上级组织']);
  const child = main.getByRole('button', { name: '新建下级' }).first();
  if (!(await child.isVisible())) await main.getByRole('button', { name: '更多操作' }).first().hover();
  await page.getByText('新建下级', { exact: true }).first().click();
  await checkCompact();
  await expect(items.nth(0).getByRole('combobox')).toBeDisabled();
  await expect(items.nth(2).locator('[inert]')).toHaveCount(1);
  await close();
  await create.click();
  await checkCompact();
  await expect(items.nth(0).getByRole('combobox')).toBeEnabled();
  await expect(items.nth(0)).toContainText('请选择归属租户');
  await expect(items.nth(2)).toContainText('请选择上级组织');
  await expect(items.nth(3)).toContainText('部门');
  await close();
  await row.getByRole('button', { name: '编辑' }).click();
  await checkCompact();
  await expect(items.nth(0).getByRole('combobox')).toBeDisabled();
  await close();
  expect(counts).toBe(0);

  await page.goto('/clob/V1/Org', { waitUntil: 'domcontentloaded' });
  await expect(row).toBeVisible();
  await dismissSync();
  for (const trigger of [create, row.getByRole('button', { name: '编辑' })]) {
    await trigger.click();
    await expect(modal).toContainText('组织级别');
    await expect(modal).toContainText('组织类别');
    await expect(modal).toContainText('编码');
    await close();
  }
  expect(errors).toHaveLength(0);
});

test('成员简版兼容旧链接，新增与编辑使用相同登录标识规则', async ({ page, baseURL }) => {
  test.skip(
    !baseURL?.startsWith('http://127.0.0.1:') || !process.env.INTERFACE_SCALE_ORIGIN,
    '本地有组织成员且已授权的平台账号',
  );
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await loginViaCurrentPasswordChallenge(page, { timeout: 60_000 });
  const dismiss = () => page.getByRole('button', { name: '稍后处理' })
    .click({ timeout: 3000 }).catch(() => {});
  await dismiss();
  const main = page.locator('#__vben_main_content');
  const row = main.locator('tbody tr.ant-table-row').first();
  const modal = page.locator('.ant-modal:visible').last();
  const hint = '手机号、邮箱、登录名至少填写一项';
  const fields = ['归属租户', '所属组织', '姓名', '用户类型', '账号类别', '手机号', '邮箱', '登录名'];
  async function checkFields() {
    await expect(modal.locator('.ant-form-item-label label')).toHaveText(fields);
    await expect(modal).not.toContainText('分步填写');
    for (const field of ['telephone', 'email', 'loginName']) {
      const item = modal.locator('[data-crud-form-field="' + field + '"]');
      await expect(item.locator('input')).toHaveAttribute('title', hint);
      await item.locator('.ant-form-item-tooltip').hover();
      await expect(page.locator('.ant-tooltip:visible').last()).toContainText(hint);
    }
  }
  await page.goto('/clob/V1/MemberManagement', { waitUntil: 'domcontentloaded' });
  await expect(row).toBeVisible();
  await expect(page).toHaveURL(/\/UserSimple$/);
  await dismiss();
  await main.getByRole('button', { name: '新增成员' }).click();
  await checkFields();
  await modal.getByRole('button', { name: /取\s*消/ }).click();
  await expect(modal).toBeHidden();
  await row.getByRole('button', { name: '编辑' }).click();
  await checkFields();
  await modal.getByRole('button', { name: /取\s*消/ }).click();
  await expect(modal).toBeHidden();
  await row.getByRole('button', { name: '更多操作' }).hover();
  await expect(page.getByRole('button', { name: '角色分配' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /数据权限分配/ }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '重置密码' }).first()).toBeVisible();

  await page.goto('/clob/V1/OrgStructure', { waitUntil: 'domcontentloaded' });
  await expect(row).toBeVisible();
  await expect(page).toHaveURL(/\/OrgSimple$/);
  await dismiss();
  await row.getByRole('button', { name: '更多操作' }).hover();
  await page.getByRole('button', { name: '添加成员' }).first().click();
  await checkFields();
  await expect(modal.locator('[data-crud-form-field="tenantId"] input')).toBeDisabled();
  await expect(modal.locator('[data-crud-form-field="orgId"] input')).toBeDisabled();
  expect(errors).toHaveLength(0);
});

test('用户选项标签从原始配置自动识别', async ({ page, baseURL }) => {
  test.skip(!baseURL?.startsWith('http://127.0.0.1:') || !process.env.INTERFACE_SCALE_ORIGIN, '本地有用户数据的验收库');
  await loginViaCurrentPasswordChallenge(page, { timeout: 60_000 });
  await page.getByRole('button', { name: '稍后处理' }).click({ timeout: 3000 }).catch(() => {});
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const main = page.locator('#__vben_main_content');
  for (const path of ['User', 'OrgUser']) {
    await page.goto('/clob/V1/' + path, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '稍后处理' }).click({ timeout: 3000 }).catch(() => {});
    const rows = main.locator('tbody tr.ant-table-row');
    if (path === 'OrgUser') {
      const firstOrg = main.locator('.user-org-tree-node').filter({ has: page.locator('.user-org-tree-actions') }).first();
      await firstOrg.click();
    } else {
      await main.getByRole('button', {name:'刷新', exact:true}).first().click();
    }
    await expect(rows.first()).toBeVisible({timeout:12000});
    const headers = await main.locator('thead th').allTextContents();
    for (const name of ['用户类型', '帐号类别']) {
      const index = headers.findIndex((header) => header.trim() === name);
      expect(index).toBeGreaterThan(-1);
      const cells = rows.locator('td:nth-child(' + (index + 1) + ')');
      const choices = cells.filter({ hasText: /[^\s—-]/ });
      if (name === '帐号类别') await expect(choices.first()).toBeVisible();
      await expect.poll(async () => choices.evaluateAll((items) =>
        items.filter((item) => !item.querySelector('[data-beautify-mode="tag"]')).length,
      )).toBe(0);
    }
  }
  expect(errors).toHaveLength(0);
});

test('组织列表排序失败保留结果并允许立即重试', async ({ page, baseURL }) => {
  test.skip(!baseURL?.startsWith('http://127.0.0.1:') || !process.env.INTERFACE_SCALE_ORIGIN,
    '本地验收库需要两张组织页面的查询权限');
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await loginViaCurrentPasswordChallenge(page, { timeout: 60_000 });
  for (const path of ['OrgSimple', 'Org']) {
    await page.goto('/clob/V1/' + path, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '稍后处理' }).click({ timeout: 2500 }).catch(() => {});
    const frame = page.locator('main .crud-list-frame:visible').first();
    const label = frame.locator('th .vben-crud-table-header-title', { hasText: '组织类型' });
    await expect(label).toBeVisible();
    await expect(frame).toHaveAttribute('aria-busy', 'false');
    await label.hover();
    await expect(label).not.toHaveAttribute('title', '组织类型');
    await expect(page.getByRole('tooltip', { name: '组织类型' })).toHaveCount(0);
    const icon = label.locator('..').locator('.crud-sort-idle');
    await icon.hover();
    const tip = page.locator('.ant-tooltip:visible').filter({ hasText: '点击降序' });
    await expect(tip).toBeVisible();
    const center = (el: Element) => el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2;
    await expect.poll(async () => Math.abs(await tip.locator('.ant-tooltip-arrow').evaluate(center)
      - await icon.evaluate(center))).toBeLessThan(4);
    if (path === 'OrgSimple') {
      for (const text of ['是否可编辑', '是否启用']) {
        const title = frame.locator('th .vben-crud-table-header-title', { hasText: text });
        await expect(title).toBeVisible();
        expect(await title.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
    }
    const rows = frame.locator('tr.ant-table-row');
    await expect(rows.first()).toBeVisible();
    const sort = async (dir: string, fail = false) => {
      const response = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/Org/list')
        && new URL(r.url()).searchParams.has('orderBy'), { timeout: 12000 });
      await label.click();
      const result = await response;
      const params = new URL(result.url()).searchParams;
      expect(params.get('orderBy')).toBe('type');
      expect(params.get('orderDir')).toBe(dir);
      expect(result.status()).toBe(fail ? 500 : 200);
      if (!fail) expect((await result.json()).successful).not.toBe(false);
      await expect(frame).toHaveAttribute('aria-busy', 'false');
      await expect(frame).not.toHaveAttribute('inert');
    };
    await sort('Desc');
    const arrow = label.locator('..').locator('.crud-sort-arrow');
    await expect(arrow).toHaveText('↓');
    // 层级名称和字典可能异步回填，按行主键和顺序核对上一份结果。
    const order = () => rows.evaluateAll(items => items.map(row => row.getAttribute('data-row-key')));
    const before = await order();
    expect(before.every(Boolean)).toBe(true);
    await page.route(/\/Org\/list\?/, route => route.fulfill({ status: 500, json: { msg: '模拟排序失败' } }), { times: 1 });
    await sort('Asc', true);
    await expect(arrow).toHaveText('↓');
    expect(await order()).toEqual(before);
    await sort('Asc');
    await expect(arrow).toHaveText('↑');
    // 其余已授权字段也应使用查询模型接受的属性名。
    for (const heading of await frame.locator('th.ant-table-column-has-sorters').all()) {
      if ((await heading.innerText()).includes('组织类型')) continue;
      const done = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/Org/list')
        && new URL(r.url()).searchParams.has('orderBy'), { timeout: 12000 });
      await heading.click();
      const response = await done;
      expect(new URL(response.url()).searchParams.get('orderBy')).not.toContain('_org.');
      expect(response.ok()).toBe(true);
      expect((await response.json()).successful).not.toBe(false);
      await expect(heading).toHaveAttribute('aria-sort', 'descending');
    }
  }
  expect(errors).toEqual([]);
});

test('四类列表排序失败后保留原顺序并恢复操作', async ({ page }) => {
  const origin = process.env.SORT_FIXTURE_ORIGIN;
  test.skip(!origin?.startsWith('http://127.0.0.1:'), '需要本地 common-search 排序夹具');
  await page.goto(origin + '/common-search?fixture=list-sort');
  for (const name of ['普通列表', '自定义查询', '动态模型', '统计指标']) {
    await test.step(name, async () => {
      await page.getByRole('button', { name, exact: true }).click();
      const first = page.locator('tr.ant-table-row:visible').first();
      await expect(first).toContainText('样例1');
      const header = page.locator('th:visible').filter({ hasText: '金额' }).first();
      const sort = async (status: number) => {
        const done = page.waitForResponse(r => r.url().endsWith('/__fixture__/sorting'), { timeout: 10000 });
        await header.click();
        expect((await done).status()).toBe(status);
        await expect(page.locator('.crud-list-frame[inert]')).toHaveCount(0);
      };
      await sort(200);
      await expect(first).toContainText('样例2');
      await page.route('**/__fixture__/sorting', route => route.fulfill({ status: 500 }), { times: 1 });
      await sort(500);
      await expect(first).toContainText('样例2');
      await sort(200);
      await expect(first).toContainText('样例3');
    });
  }
});
