import { closeScaleMenu, openScaleMenu, useViewportLimit } from './support/viewport-limit';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { loginViaCurrentPasswordChallenge } from './support/crud-acceptance';
import { setBaseFont } from './support/base-font';

const inventory = JSON.parse(
  readFileSync(
    new URL('../../../../scripts/admin-page-inventory.json', import.meta.url),
    'utf8',
  ),
);
const output = process.env.FONT_OUT;
const save = (name: string, data: unknown) => {
  console.log('CHECK', name, JSON.stringify(data));
  if (output)
    writeFileSync(output + '/' + name + '.json', JSON.stringify(data));
};
async function inspect(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('#__vben_main_content')!;
    const visible = (e: HTMLElement) =>
      e.offsetHeight &&
      e.offsetWidth &&
      getComputedStyle(e).visibility !== 'hidden';
    const get = (s: string) =>
      [...main.querySelectorAll<HTMLElement>(s)].filter(visible);
    const pager = get('.ant-pagination,[aria-label="游标分页"]')[0],
      body = get('.ant-table-body')[0],
      row = get('tr.ant-table-row')[0];
    let overflow = 0;
    if (pager) {
      const box = pager.getBoundingClientRect();
      let bottom = innerHeight,
        right = innerWidth;
      for (let el = pager.parentElement; el; el = el.parentElement) {
        const r = el.getBoundingClientRect(),
          c = getComputedStyle(el);
        if (c.overflowY !== 'visible') bottom = Math.min(bottom, r.bottom);
        if (c.overflowX !== 'visible') right = Math.min(right, r.right);
        // 固定定位全屏表格脱离原内容区，外部面板的边界不再裁剪分页。
        if (c.position === 'fixed' && el.matches('.vben-crud-section--fullscreen')) break;
      }
      overflow = Math.max(
        0,
        box.bottom - bottom,
        box.right - right,
        -box.left,
        -box.top,
      );
    }
    const buttons = get(
      'button.ant-btn,.ant-form-item-label label,.ant-select-selector',
    );
    const clips = buttons.filter(
      (e) =>
        e.scrollHeight > e.clientHeight + 2 &&
        getComputedStyle(e).overflowY === 'hidden',
    ).length;
    const ellipsis = buttons.filter(
      (e) =>
        e.scrollWidth > e.clientWidth + 2 &&
        getComputedStyle(e).overflowX === 'hidden',
    ).length;
    const actions = row?.lastElementChild;
    const overlap = actions
      ? [...actions.querySelectorAll('button')].filter((e, i, a) =>
          a.slice(0, i).some((b) => {
            const x = e.getBoundingClientRect(),
              y = b.getBoundingClientRect();
            return (
              Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 &&
              Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1
            );
          }),
        ).length
      : 0;
    const css = getComputedStyle(document.documentElement);
    return {
      root: parseFloat(css.fontSize),
      zoom: Number(css.zoom),
      table: get('table,[role=tree]').length,
      rows: get('tr.ant-table-row,.vxe-body--row').length,
      body: body?.clientHeight,
      rowHeight: row?.offsetHeight,
      pager: !!pager,
      overflow,
      scroll: Math.max(
        window.scrollY,
        document.documentElement.scrollHeight - innerHeight,
        main.scrollTop,
      ),
      controls: buttons.length,
      clips,
      ellipsis,
      overlap,
      extraHeight: main.scrollHeight - main.clientHeight,
      empty: !main.textContent?.trim(),
      error: /页面不存在|无权访问|页面加载失败|没有权限访问/.test(
        main.textContent || '',
      ),
      allRows: !!main.querySelector('.vben-crud-page--all-page-rows'),
    };
  });
}
async function ready(page: Page) {
  const main = page.locator('#__vben_main_content');
  await expect(main).toBeVisible({ timeout: 35000 });
  await expect(main).toContainText(/\S/, { timeout: 8000 });
  await expect(
    main.locator('.ant-spin-spinning:visible,.vxe-loading.is--visible:visible'),
  ).toHaveCount(0, { timeout: 35000 });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(500);
}
const focusScales = [1, 1.8, 3.5, 4];
const selected = process.env.PAGES?.split(',');
test('业务清单', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  await ready(page);
  await setBaseFont(page, 22);
  const matrix = process.env.ANT_SCALE === 'matrix';
  const initialScale = matrix ? 1 : Number(process.env.ANT_SCALE || 1.8);
  await page.setViewportSize({
    width: 1920 * initialScale,
    height: 1080 * initialScale,
  });
  await expect(page.locator('html')).toHaveCSS('zoom', String(initialScale));
  let errors: string[] = [],
    api = 0;
  page.on('pageerror', (e) => errors.push(e.name));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 35));
  });
  page.on('response', (r) => {
    if (r.url().includes('/V1/api/')) {
      api++;
      if (r.status() >= 400) errors.push('API ' + r.status());
    }
  });
  const routes = inventory.routes.map((r: any) => ({
    ...r,
    path:
      '/clob/V1/' +
      ((
        {
          AdministrativeAreaDemo: 'dev/TestDemo',
          RuntimeSchemaFormDemo: 'dev/RuntimeSchemaFormDemo',
        } as Record<string, string>
      )[r.resource] ?? r.resource),
  }));
  for (const path of [
    ...inventory.frameworkRoutes,
    ...inventory.frameworkAliases,
  ])
    if (!routes.some((r: any) => r.path === path) && !path.startsWith('/auth/'))
      routes.push({
        resource: path.slice(1).replace(/\W/g, '_'),
        path: path.includes(':path') ? '/regression-missing-page' : path,
        classification: 'framework',
      });
  for (const route of routes) {
    const { resource, path, classification } = route;
    if (
      [
        'ReportDefinition',
        'ReportDataSource',
        'ReportDataset',
        'AuditReport',
      ].includes(resource)
    )
      continue;
    if (process.env.BUSINESS_ONLY && classification === 'framework') continue;
    if (selected && !selected.includes(resource)) continue;
    errors = [];
    api = 0;
    try {
      if (process.env.NAVIGATE_IN_APP === '1') {
        await expect(
          page.getByText('加载菜单中...', { exact: true }),
        ).toHaveCount(0);
        await page.evaluate(async (target) => {
          const router = (document.querySelector('#app') as any).__vue_app__
            .config.globalProperties.$router;
          await router.push(target);
        }, path);
        await page.waitForTimeout(1100);
      } else
        await page.goto(path, {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        });
      await ready(page);
      await expect(
        page.getByText('加载菜单中...', { exact: true }),
      ).toHaveCount(0);
      if (classification === 'shared-crud')
        await page
          .locator('#__vben_main_content table:visible')
          .first()
          .waitFor({ timeout: 4500 })
          .catch(() => {});
      if (process.env.EXPECT_ROWS==='1'){
        await expect(page.locator('#__vben_main_content tr.ant-table-row:visible').first()).toBeVisible({timeout:20000});
      }
      if (process.env.SETTLED === '1') {
        await page
          .waitForLoadState('networkidle', { timeout: 6000 })
          .catch(() => {});
        await page.waitForTimeout(900);
        await expect(
          page.locator('#__vben_main_content .ant-spin-spinning:visible'),
        ).toHaveCount(0, { timeout: 12000 });
      }
      for (const scale of matrix ? focusScales : [initialScale]) {
        const key = matrix
          ? resource + '-' + Math.round(scale * 100)
          : resource;
        if (matrix) {
          await page.setViewportSize({
            width: 1920 * scale,
            height: 1080 * scale,
          });
          await expect(page.locator('html')).toHaveCSS('zoom', String(scale), {
            timeout: 6000,
          });
          await page.waitForTimeout(450);
          await page.evaluate(() => document.fonts.ready.then(() => true));
        }
        const actual = new URL(page.url()).pathname;
        const m = await inspect(page);
        const title = await page.title();
        const expectedTitle =
          (
            {
              WorkflowNotificationRoute: '工作流通知渠道',
              EmailRelayRoute: '邮件中转',
              SupportMailboxSetting: '客服邮箱设置',
            } as Record<string, string>
          )[resource] || route.title;
        const titleMatch = expectedTitle
          ? title.includes(expectedTitle) ||
            (await page
              .locator('header.bg-header')
              .first()
              .innerText()
              .then(
                (s) => s.includes(expectedTitle),
                () => false,
              ))
          : null;
        const abnormal =
          actual !== path ||
          m.empty ||
          m.error ||
          m.root !== 22 ||
          m.zoom !== scale ||
          m.overflow > 1 ||
          m.overlap ||
          m.clips ||
          m.scroll > 1 ||
          m.ellipsis ||
          errors.length ||
          (m.rows > 0 &&
            !m.pager &&
            classification === 'shared-crud' &&
            !m.allRows) ||
          titleMatch === false ||
          (!m.table && classification === 'shared-crud');
        if (
          output &&
          !process.env.NO_SHOTS &&
          (abnormal ||
            [
              'User',
              'Role',
              'Menu',
              'WorkflowDefinition',
              'ReportDefinition',
            ].includes(resource))
        )
          await page.screenshot({
            path: output + '/' + key + '.png',
            timeout: 7000,
            mask: [
              page.locator(
                'tbody,input,textarea,.ant-avatar,.header-user-dropdown,.ant-card-body,.ant-descriptions,.ant-list',
              ),
            ],
          });
        expect.soft(m.overflow, path).toBeLessThanOrEqual(1);
        expect.soft(m.overlap, path).toBe(0);
        save(key, {
          path,
          actual,
          classification,
          titleMatch,
          title: title.split(' - ')[0].slice(0, 36),
          api,
          errors,
          ...m,
          review: !!abnormal,
        });
      }
    } catch (e) {
      if (matrix) expect.soft(false, path + ' 加载或测量未完成').toBe(true);
      save(resource, {
        path,
        actual: new URL(page.url()).pathname,
        api,
        errors,
        blocked: (e as Error).message.split('\n')[0].slice(0, 130),
        review: true,
      });
    }
  }
});

test('公共控件组合', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  await ready(page);
  const pager = page
    .locator('.vben-crud-table .ant-pagination:visible')
    .first();
  await expect(pager).toBeVisible();
  for (const font of [16, 18, 20, 22]) {
    await setBaseFont(page, font);
    for (const [width, height, zoom] of [
      [1366, 768, 1],
      [1920, 1080, 1],
      [2400, 1350, 1.25],
      [2560, 1440, 1.33],
      [2880, 1620, 1.5],
      [3456, 1944, 1.8],
      [3840, 2160, 2],
      [6720, 3780, 3.5],
      [7680, 4320, 4],
    ] as const) {
      if (
        process.env.ANT_SCALE === 'matrix' &&
        (!focusScales.includes(zoom) || width === 1366)
      )
        continue;
      await page.setViewportSize({ width, height });
      await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
      await ready(page);
      const m = await inspect(page);
      const size = await pager.evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      );
      const scale = await openScaleMenu(page);
      await scale.click({ timeout: 8000 });
      const option = page
        .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
        .filter({ hasText: /^界面自动缩放/ })
        .last();
      await expect(option).toBeInViewport();
      await page.keyboard.press('Escape');
      await closeScaleMenu(page);
      save('matrix-' + font + '-' + width, { ...m, size });
      expect.soft(m.root).toBe(font);
      expect.soft(size).toBeCloseTo(font * 0.875, 1);
      expect.soft(m.pager).toBe(true);
      expect.soft(m.overflow).toBeLessThanOrEqual(1);
      expect.soft(m.scroll).toBeLessThanOrEqual(1);
      expect.soft(m.overlap).toBe(0);
      expect.soft(m.rowHeight).toBeLessThanOrEqual(200);
    }
  }
  await page.setViewportSize({ width: 3456, height: 1944 });
  await page.locator('.header-user-dropdown').click();
  await page.getByRole('menuitem', { name: '个人中心', exact: true }).click();
  const profile = page.getByRole('dialog').last();
  await expect(profile).toContainText('基本设置');
  await page.waitForTimeout(600);
  const r = await profile.boundingBox();
  save('profile-modal', { r });
  expect(r!.y + r!.height).toBeLessThanOrEqual(1945);
});

test('匿名入口', async ({ page }) => {
  for (const path of inventory.frameworkRoutes.filter((p: string) =>
    p.startsWith('/auth/'),
  )) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#app')).toContainText(/\S/);
    await page.waitForTimeout(1000);
    const data = await page.evaluate(() => ({
      actual: location.pathname,
      inputs: document.querySelectorAll('input').length,
      buttons: document.querySelectorAll('button').length,
      overflow: document.documentElement.scrollWidth - innerWidth,
      hasText: !!document.body.innerText.trim(),
    }));
    save(path.split('/').pop(), { path, ...data });
    expect.soft(data.hasText).toBe(true);
    expect.soft(data.overflow).toBeLessThanOrEqual(1);
  }
});

test('我的消息分页边界', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/MyMessages', { waitUntil: 'domcontentloaded' });
  const pager = page.locator('.my-messages-page .ant-pagination').first();
  await expect(pager).toBeVisible({ timeout: 45000 });
  for (const font of [16, 18, 20, 22]) {
    await setBaseFont(page, font);
    for (const zoom of process.env.ANT_SCALE === 'matrix'
      ? focusScales
      : [1, 1.25, 1.5, 1.8, 2, 3.5, 4]) {
      await page.setViewportSize({ width: 1920 * zoom, height: 1080 * zoom });
      await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
      await ready(page);
      const m = await inspect(page);
      const details = await pager.evaluate((e) => {
        const list = [];
        for (let p: Element | null = e; p; p = p.parentElement) {
          const r = p.getBoundingClientRect(),
            c = getComputedStyle(p);
          list.push([
            p.tagName,
            p.id,
            Math.round(r.top),
            Math.round(r.bottom),
            p.scrollHeight - p.clientHeight,
            c.marginTop,
            c.overflowY,
          ]);
        }
        return list;
      });
      save('message-' + font + '-' + zoom, { ...m, details });
      expect.soft(m.overflow).toBeLessThanOrEqual(1);
      expect.soft(m.scroll).toBeLessThanOrEqual(1);
    }
  }
});

test('文件资源预览切换与用户查询控件', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/FileRes', { waitUntil: 'domcontentloaded' });
  const main = page.locator('#__vben_main_content');
  await expect(main.getByText('资源预览', { exact: true })).toBeVisible({
    timeout: 45000,
  });
  await setBaseFont(page, 22);
  await page.setViewportSize({ width: 3456, height: 1944 });
  await expect(page.locator('html')).toHaveCSS('zoom', '1.8');
  await main.getByText('资源预览', { exact: true }).click();
  const preview = main.locator('.file-resource-preview');
  await expect(preview).toBeVisible();
  await ready(page);
  const m = await inspect(page);
  save('preview', m);
  expect.soft(m.overflow).toBeLessThanOrEqual(1);
  await main
    .locator('.file-resource-page__switch')
    .getByText('列表', { exact: true })
    .click();
  await expect(preview).toHaveCount(0);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  await expect(main.locator('.ant-pagination').first()).toBeVisible();
  await main
    .locator('.vben-crud-search-actions')
    .getByText('展开', { exact: true })
    .click();
  const picker = main.locator('.ant-picker:visible input').first();
  await picker.click({ timeout: 8000 });
  const calendar = page.locator('.ant-picker-dropdown:visible').first();
  await expect(calendar).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  const select = main
    .locator('.vben-crud-search-section .ant-select:visible')
    .first();
  await select.click({ timeout: 8000 });
  await expect(
    page.locator('.ant-select-dropdown:visible').first(),
  ).toBeInViewport();
  await page.keyboard.press('Escape');
});

test('流程申请按已授权业务组织查看列表', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/WorkflowRequest', {
    waitUntil: 'domcontentloaded',
  });
  const scope = page
    .getByText('请选择本次办理的授权组织', { exact: true })
    .first();
  await expect(scope).toBeVisible({ timeout: 45000 });
  await setBaseFont(page, 22);
  await page.setViewportSize({ width: 3456, height: 1944 });
  await expect(page.locator('html')).toHaveCSS('zoom', '1.8');
  await page.locator('#workflow-request-scope_orgId').click({ timeout: 10000 });
  const panel = page.locator('.user-org-selector__dropdown:visible').last();
  await expect(panel).toBeInViewport();
  const tenant = panel.getByText('默认租户', { exact: true }).first();
  await expect(tenant).toBeVisible();
  const parent = tenant.locator(
    'xpath=ancestor::div[contains(@class,"ant-select-tree-treenode")][1]',
  );
  const expand = parent.locator('.ant-select-tree-switcher_close');
  if (await expand.isVisible()) await expand.click();
  const option = panel
    .locator(
      '.ant-select-tree-treenode:has(.ant-select-tree-indent-unit):not(.ant-select-tree-treenode-disabled) .user-org-selector__node-title:visible',
    )
    .first();
  await option.click({ timeout: 10000 });
  await expect(
    page.locator('#__vben_main_content .vben-crud-table').first(),
  ).toBeVisible({ timeout: 10000 });
  for (const [width, height, zoom] of [
    [3456, 1944, 1.8],
    [6720, 3780, 3.5],
    [7680, 4320, 4],
    [1366, 768, 1],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
    await ready(page);
    const m = await inspect(page);
    save('scope-' + width, m);
    expect(m.table).toBeGreaterThan(0);
    expect.soft(m.extraHeight).toBeLessThanOrEqual(1);
    expect.soft(m.overflow).toBeLessThanOrEqual(1);
  }
});

test('组合列表应使用工具栏和标签下的剩余高度', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  for (const route of ['FileRes', 'MyWorkflow']) {
    await page.goto('/clob/V1/' + route, { waitUntil: 'domcontentloaded' });
    const main = page.locator('#__vben_main_content');
    await expect(main.locator('.vben-crud-table:visible').first()).toBeVisible({
      timeout: 45000,
    });
    await setBaseFont(page, 22);
    for (const [width, height, zoom] of [
      [6720, 3780, 3.5],
      [7680, 4320, 4],
      [3456, 1944, 1.8],
      [1920, 1080, 1],
      [1366, 768, 1],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
      await ready(page);
      const m = await inspect(page);
      const bounds = await main.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const table = [...el.querySelectorAll('.vben-crud-table')].find(
          (x) => x.clientHeight,
        )!;
        return {
          bottom: table.getBoundingClientRect().bottom - rect.bottom,
          height: table.clientHeight,
        };
      });
      save(route + '-' + width, { ...m, ...bounds });
      expect.soft(m.extraHeight).toBeLessThanOrEqual(1);
      expect.soft(bounds.bottom).toBeLessThanOrEqual(1);
      expect.soft(bounds.height).toBeGreaterThan(60);
      expect.soft(m.overflow).toBeLessThanOrEqual(1);
    }
    if (route === 'MyWorkflow') {
      const tabs = main.getByRole('tab');
      if ((await tabs.count()) > 1) {
        await tabs.nth(1).click();
        await ready(page);
        await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
      }
    } else {
      await main.getByText('资源预览', { exact: true }).click();
      await expect(main.locator('.file-resource-preview')).toBeVisible();
      await main
        .locator('.file-resource-page__switch')
        .getByText('列表', { exact: true })
        .click();
      await expect(main.locator('.vben-crud-table').first()).toBeVisible();
    }
  }
});

test('框架入口和兜底页面', async ({ page }) => {
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  await page.goto('/clob/V1/User', { waitUntil: 'domcontentloaded' });
  await ready(page);
  await setBaseFont(page, 22);
  await page.setViewportSize({ width: 3456, height: 1944 });
  for (const path of [
    '/index',
    '/demos/ant-design',
    '/system/com_levin_oak_base/data-permission-preview',
    '/regression-missing-page',
  ]) {
    await page.evaluate(async (target) => {
      await (
        document.querySelector('#app') as any
      ).__vue_app__.config.globalProperties.$router.push(target);
    }, path);
    await page.waitForTimeout(1800);
    const state = await page.evaluate(() => {
      const root =
        document.querySelector<HTMLElement>('#__vben_main_content') ||
        document.body;
      return {
        actual: location.pathname,
        main: root !== document.body,
        hasContent: root.textContent!.trim().length > 0,
        frames: root.querySelectorAll('iframe').length,
        title: document.title.split(' - ')[0],
        error:
          /无权访问|访问被拒绝|没有权限访问|页面不存在|未找到该页面|404/.test(
            root.innerText,
          ),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    const name = path.slice(1).replace(/\W/g, '_');
    save(name, { path, ...state });
    if (output)
      await page.screenshot({
        path: output + '/' + name + '.png',
        mask: [
          page.locator(
            'tbody,input,.header-user-dropdown,.ant-avatar,.ant-card-body,.ant-list,iframe',
          ),
        ],
      });
  }
});
test('综合回归固定栏、字体组合及多窗口分页', async ({ page }) => {
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  let api = 0;
  page.on('pageerror', (e) => errors.push(e.name));
  page.on('response', (r) => {
    if (r.url().includes('/V1/api/')) {
      api++;
      if (r.status() >= 400) errors.push('API ' + r.status());
    }
  });
  await loginViaCurrentPasswordChallenge(page, { timeout: 90000 });
  await useViewportLimit(page);
  const home = '/clob/V1/User';
  await page.goto(home, { waitUntil: 'domcontentloaded' });
  const main = page.locator('#__vben_main_content');
  await expect(main.locator('.ant-pagination')).toBeVisible();
  const panel = page.getByRole('dialog').filter({ hasText: '偏好设置' });
  const block = (title: string) =>
    panel.getByRole('heading', { name: title, exact: true }).locator('..');
  async function open(tab: string) {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect(page.locator('html')).toHaveCSS('zoom', '1');
    await page.getByRole('button', { name: '偏好设置', exact: true }).click();
    await panel.getByRole('tab', { name: tab, exact: true }).click();
  }
  async function close() {
    await page.waitForTimeout(550);
    await page.keyboard.press('Escape');
    await expect(page.locator('[role=dialog]:visible')).toHaveCount(0, { timeout: 5000 });
  }
  async function toggle(title: string, name: string, on: boolean) {
    const el = block(title)
      .getByText(name, { exact: true })
      .locator('..')
      .getByRole('switch');
    if ((await el.getAttribute('aria-checked')) !== String(on))
      await el.click();
    await expect(el).toHaveAttribute('aria-checked', String(on));
  }
  await open('布局');
  await toggle('底栏', '显示底栏', true);
  await toggle('底栏', '固定在底部', true);
  await toggle('侧边栏', '折叠菜单', false);
  await block('顶栏').getByRole('combobox').first().click();
  await page.getByRole('option', { name: '固定', exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await close();
  const windows = [
    [1366, 768, 1],
    [1920, 1080, 1],
    [3456, 1944, 1.8],
    [6720, 3780, 3.5],
    [7680, 4320, 4],
    [2560, 1440, 1.33],
    [3840, 2160, 2],
  ] as const;
  let font = 22,
    floor = 18;
  async function typography() {
    await open('外观');
    for (const [title, n] of [
      ['基础字号', font],
      ['AntD正文最小字号', floor],
    ] as const) {
      const field = block(title).locator('input').first();
      await field.fill(String(n / 16));
      await field.press('Tab');
      await expect(field).toHaveValue(String(n / 16));
    }
    await close();
  }
  async function measure(
    tag: string,
    [width, height, zoom]: (typeof windows)[number],
    full = false,
  ) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('html')).toHaveCSS('zoom', String(zoom));
    await ready(page);
    const m = await inspect(page);
    const extra = await main.evaluate((el) => {
      const footer = document.querySelector('footer.bottom-0');
      const sidebar = document.querySelector('aside.layout-sidebar');
      const header = document.querySelector('header.bg-header');
      const pagers = [
        ...el.querySelectorAll<HTMLElement>(
          '.ant-pagination,[aria-label="游标分页"]',
        ),
      ].filter((x) => x.offsetWidth);
      const z = Number(getComputedStyle(document.documentElement).zoom);
      const fixed = (node: Element | null) => {
        while (node) {
          if (getComputedStyle(node).position === 'fixed') return true;
          node = node.parentElement;
        }
        return false;
      };
      return {
        side: Math.round((sidebar?.getBoundingClientRect().width || 0) / z),
        header: fixed(header),
        footer: fixed(footer),
        pagerCount: pagers.length,
        under: Math.max(
          0,
          ...pagers.map(
            (x) =>
              x.getBoundingClientRect().bottom -
              (footer?.getBoundingClientRect().top ?? innerHeight),
          ),
        ),
        text: pagers.length
          ? parseFloat(getComputedStyle(pagers[0]!).fontSize)
          : null,
      };
    });
    const id = tag + '-' + font + '-' + floor + '-' + width;
    save(id, {
      ...m,
      ...extra,
      font,
      floor,
      width,
      height,
      target: zoom,
      api,
      errors: [...errors],
    });
    expect.soft(m.root, id).toBe(font);
    expect.soft(m.empty || m.error, id).toBe(false);
    expect
      .soft(Math.max(m.overflow, m.scroll, full ? 0 : extra.under), id)
      .toBeLessThanOrEqual(1);
    expect.soft(m.overlap + m.clips, id).toBe(0);
    if (!full) {
      expect.soft(extra.header && extra.footer, id).toBe(true);
      expect.soft(extra.side, id).toBeGreaterThan(0);
    }
    if (tag === 'MyTickets') {
      await expect(main.locator('.ticket-workbench')).toBeVisible();
      expect.soft(m.extraHeight, id).toBeLessThanOrEqual(1);
    }
    if (full) {
      const current = main.locator('.ant-pagination-item-active').first();
      // 检查点击命中，不能让 Playwright 自动滚动掩盖分页遮挡。
      expect.soft(await current.evaluate(el => {
        const b = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.bottom - 2));
      }), id).toBe(true);
      await current.click({timeout:5000});
    }
    if (tag.startsWith('User')) {
      expect.soft(m.pager, id).toBeTruthy();
      expect.soft(extra.text, id).toBeCloseTo(Math.max(floor, font * 0.875), 1);
      expect.soft(m.extraHeight, id).toBeLessThanOrEqual(1);
    }
  }
  await typography();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(main.locator('.ant-pagination')).toBeVisible();
  const routes = [
    'User',
    'Role',
    'Org',
    'Menu',
    'Dict',
    'MyTickets',
    'WorkflowDefinition',
  ];
  for (const route of routes) {
    if (route !== 'User') {
      await page.setViewportSize({ width: 1920, height: 1080 });
      api = 0;
      await page.goto('/clob/V1/' + route, { waitUntil: 'domcontentloaded' });
      await ready(page);
    }
    for (const size of windows) await measure(route, size);
    expect.soft(api, route).toBeGreaterThan(0);
    expect.soft(new URL(page.url()).pathname).toBe('/clob/V1/' + route);
  }
  await page.goto(home, { waitUntil: 'domcontentloaded' });
  await expect(main.locator('.ant-pagination')).toBeVisible();
  await open('布局');
  await toggle('侧边栏', '折叠菜单', true);
  await close();
  for (const size of windows.slice(0, 5)) {
    await measure('User-collapsed', size);
    const table = main.locator('.vben-crud-list-section');
    await table.getByRole('button', { name: '全屏', exact: true }).click();
    await measure('User-full', size, true);
    await table.getByRole('button', { name: '退出全屏', exact: true }).click();
    await measure('User-restored', size);
  }
  await open('布局');
  await toggle('侧边栏', '折叠菜单', false);
  await close();
  for (font of [15, 16, 18, 20, 22])
    for (floor of [14, 16, 18]) {
      await typography();
      for (const size of windows.slice(0, 5))
        await measure('User-matrix', size);
    }
  await open('外观');
  await panel.getByRole('button', { name: '恢复默认', exact: true }).click();
  await expect(page.locator('html')).toHaveCSS('font-size', '16px');
  expect(errors).toEqual([]);
});
