import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const root = resolve(import.meta.dirname, '../apps/bootstrap-app');
const entry = resolve(import.meta.dirname, 'agent-replay/real-layout.mjs');
process.chdir(root);
process.env.LEVIN_DEV_BACKEND_TARGET = 'http://127.0.0.1:1';
const server = await createServer({
  root,
  mode: 'development',
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 18827, hmr: false, open: false },
  resolve: {
    alias: [
      {
        find: '@levin/oak-base-admin/ai-sdk-browser',
        replacement: resolve(
          root,
          '../../packages/business/oak-base-admin/src/ai-sdk-browser.ts',
        ),
      },
      {
        find: 'vue-router',
        replacement: resolve(root, 'node_modules/vue-router'),
      },
      { find: 'pinia', replacement: resolve(root, 'node_modules/pinia') },
      ...['bpm-runtime-ui', 'bpm-designer'].map((name) => ({
        find: '@levin/' + name,
        replacement: resolve(root, '../../packages/business/' + name + '/src'),
      })),
      {
        find: '@levin/admin-framework',
        replacement: resolve(
          root,
          '../../packages/business/admin-framework/src',
        ),
      },
    ],
  },
});
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({
    viewport: { width: 1600, height: 960 },
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 180)));
  page.on('response', (r) => {
    if (r.status() >= 400) console.log('http', r.status(), r.url().slice(-95));
  });
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url());
    if (url.origin !== new URL(base).origin) return r.abort();
    if (
      url.pathname.includes('/V1/api/') &&
      !url.pathname.endsWith('/UiSetting/use/resolve')
    )
      return r.fulfill({ json: { code: 0, success: true, data: [] } });
    if (url.pathname.endsWith('/UiSetting/use/resolve'))
      return r.fulfill({ json: { code: 0, success: true, data: null } });
    if (r.request().isNavigationRequest())
      return r.fulfill({
        contentType: 'text/html',
        body:
          '<div id="app"></div><script type="module" src="/@fs/' +
          entry.slice(1) +
          '"></script>',
      });
    return r.continue();
  });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.exercise, null, { timeout: 45000 });
  const layouts = [
    ['用户管理', 'sidebar-nav', true],
    ['角色管理', 'sidebar-nav', false],
    ['用户管理', 'mixed-nav', true],
    ['角色管理', 'header-nav', false],
    ['用户管理', 'side-mixed-nav', false],
    ['角色管理', 'header-mixed-nav', false],
  ];
  for (const scale of [1, 1.25, 1.5, 2, 3.5, 4]) {
    await page.setViewportSize({ width: 1440 * scale, height: 900 * scale });
    await page.evaluate(
      (scale) => (document.documentElement.style.zoom = String(scale)),
      scale,
    );
    const args = layouts.shift();
    const result = await page.evaluate(
      (args) => window.exercise(...args),
      args,
    );
    console.log('MENU', scale, args[1], args[2], result.path, result.error);

    assert.equal(result.events.at(-1), args[0]);
    assert.ok(!result.error);
    if (args[1] === 'sidebar-nav' && !args[2])
      assert.equal(result.clicked, result.path);
    await page
      .getByRole('button', { name: '新增', exact: true })
      .first()
      .waitFor({ timeout: 8000 });
    await page
      .getByRole('columnheader', {
        name: args[0] === '用户管理' ? '头像' : '角色类型',
      })
      .first()
      .waitFor({ timeout: 8000 });
  }
  await page.setViewportSize({ width: 1600, height: 960 });
  await page.evaluate(() => (document.documentElement.style.zoom = '1'));
  for (const cmd of [
    { menu: '用户管理' },
    { target: '新增' },
    { target: '名称', value: '离线核验' },
    { target: 'Cancel' },
    { menu: '数据集管理' },
    { target: '新增' },
    { target: '数据集名称', value: '验收草稿' },
    { target: '保 存' },
  ]) {
    const pending = page.evaluate(
      (cmd) =>
        Promise.race([
          window.invoke('execute', cmd),
          new Promise((res) =>
            setTimeout(
              () => res({ reason: document.body.innerText.slice(-145) }),
              17000,
            ),
          ),
        ]),
      cmd,
    );
    if ((cmd.value && cmd.target === '名称') || cmd.target === 'Cancel')
      await page
        .getByRole('button', { name: '确认执行' })
        .click({ timeout: 8000 });
    if (cmd.target === 'Cancel')
      await page
        .getByRole('button', { name: '放弃修改并关闭' })
        .click({ timeout: 8000 });
    const r = await pending;
    assert.ok(r.page?.title, JSON.stringify(r).slice(0, 260));
    if (cmd.menu) assert.equal(r.page.title, cmd.menu);
    if (cmd.target === '新增') assert.match(r.page.title, /新增/);
    if (cmd.value)
      assert.equal(
        await page.evaluate(
          (value) =>
            [...document.querySelectorAll('input')].some(
              (el) => el.value === value,
            ),
          cmd.value,
        ),
        true,
      );
    if (cmd.target === 'Cancel') assert.equal(r.page.title, '用户管理');
    if (cmd.target === '保 存') {
      assert.equal(r.effect, 'verified');
      assert.ok(r.receipt);
      await page
        .getByText('验收草稿', { exact: true })
        .first()
        .waitFor({ timeout: 5000 });
    }
    console.log('ACT', cmd.target ?? cmd.menu, r.page.title, r.effect ?? '');
  }
  const snapshot = await page.evaluate(() => window.invoke('observe', {}));
  const matches = snapshot.actions.filter(
    (a) => a.target?.includes('验收草稿') && a.label === '编辑',
  );
  assert.equal(matches.length, 1);
  const edited = await page.evaluate(
    (id) => window.invoke('execute', { target: id }),
    matches[0].id,
  );
  assert.match(
    edited.page?.title ?? '',
    /编辑|修改/,
    JSON.stringify(edited).slice(0, 270),
  );
  const field = edited.page.actions.find((a) => a.label === '数据集名称');
  assert.ok(field);
  const changed = await page.evaluate(
    (id) => window.invoke('execute', { target: id, value: '本地修改' }),
    field.id,
  );
  assert.equal(
    changed.execution?.executed,
    true,
    JSON.stringify(changed).slice(0, 270),
  );
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('input')].some(
        (input) => input.value === '本地修改',
      ),
    ),
  );
  const stale = await page.evaluate(
    (id) => window.invoke('execute', { target: id }),
    matches[0].id,
  );
  assert.ok(
    stale.error === 'stale_target' || String(stale).includes('stale_target'),
    JSON.stringify(stale).slice(0, 240),
  );
  console.log('EDIT 列表定位、编辑和旧引用拒绝通过');
  const record = await page.evaluate(() => window.record);
  assert.equal(record.created, 1);
  assert.equal(record.writes, 0);
  assert.equal(record.stop, undefined);
  assert.deepEqual(errors, []);
  console.log('PASS', record.events.length, '页面事件，隔离数据创建一次');
} finally {
  await browser?.close();
  await server.close();
}
process.exit(0);
