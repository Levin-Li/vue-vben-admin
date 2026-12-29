// 用管理端自己的开发配置加载真实面板和 SDK。对外网络一律禁用。
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const root = resolve(import.meta.dirname, '../apps/bootstrap-app');
const entry = resolve(import.meta.dirname, 'agent-replay/entry.mjs');
process.chdir(root);
process.env.LEVIN_DEV_BACKEND_TARGET = 'http://127.0.0.1:1';
const server = await createServer({
  root,
  mode: 'development',
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 18668, hmr: false, open: false },
  plugins: [
    {
      name: 'offline-host-test',
      enforce: 'pre',
      transform(_, id) {
        if (id.endsWith('/api/ai-model-configuration-service.ts'))
          return "export async function providerDirectory(){return [{vendor:'deepseek',providerCode:'offline',providerName:'offline',baseUrl:'https://model.invalid/v1',apiKey:'local-test-only',defaultModelAlias:'test',modelAliases:[{alias:'test',providerModelId:'offline'}],timeoutSeconds:10}]};export async function syncHistory(){}";
      },
    },
  ],
});
let browser;
try {
  await server.listen();
  const base = new URL('/', server.resolvedUrls.local[0]).href;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({
    viewport: { width: 1600, height: 960 },
  });
  page.on('pageerror', (e) => console.error(e.message.slice(0, 180)));
  page.on('response', (r) => {
    if (r.status() >= 400)
      console.error(r.status(), new URL(r.url()).pathname.slice(-105));
  });
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url());
    if (
      url.origin !== new URL(base).origin ||
      (url.pathname.includes('/api/') &&
        !url.pathname.endsWith('.ts') &&
        !url.pathname.includes('/@fs/'))
    )
      return r.abort();
    if (r.request().isNavigationRequest())
      return r.fulfill({
        contentType: 'text/html',
        body:
          '<html><body><main id="__vben_main_content"></main><div id="app"></div><script type="module" src="/@fs/' +
          entry.replaceAll('\\', '/').replace(/^\//, '') +
          '"></script></body></html>',
      });
    return r.continue();
  });
  await page.goto(base + 'probe.html?mode=gate-host', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.getByLabel('输入任务').fill('核查当前现场', { timeout: 90000 });
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await page
    .getByText('等待你的决定，模型已暂停', { exact: true })
    .waitFor({ timeout: 45000 });
  const log = await page.evaluate(() => window.record);
  assert.equal(log.calls, 3);
  assert.equal(log.executions, 0);
  assert(log.events.some((e) => e.kind === 'independent'));
  await page.getByRole('button', { name: '停止当前任务' }).click();
  console.log('管理端开发模式', JSON.stringify(log));
} finally {
  await browser?.close();
  await server.close();
}
