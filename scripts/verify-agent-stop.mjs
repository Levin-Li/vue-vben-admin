import { businessActions } from '../packages/business/admin-framework/scripts/business-actions.mjs';
import assert from 'node:assert/strict';
import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 18667, hmr: false },
  plugins: [
    businessActions((id) => /\/scripts\/agent-replay\/(info|editor)\.vue$/.test(id)),
    {
      name: 'offline-provider',
      enforce: 'pre',
      transform(_, id) {
        if (id.endsWith('/api/ai-model-configuration-service.ts'))
          return "export async function providerDirectory(){return [{vendor:'deepseek',providerCode:'offline',providerName:'offline',baseUrl:'https://model.invalid/v1',apiKey:'local-test-only',defaultModelAlias:'test',modelAliases:[{alias:'test',providerModelId:'offline'}],timeoutSeconds:10}]};export async function syncHistory(){}";
      },
    },
    vue(),
    vueJsx(),
  ],
});
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  {
    const probe = await browser.newPage();
    await probe.route('**/*', (r) => {
      if (new URL(r.request().url()).origin !== new URL(base).origin)
        return r.abort();
      if (r.request().isNavigationRequest())
        return r.fulfill({ contentType: 'text/html', body: '<main></main>' });
      return r.continue();
    });
    await probe.goto(base);
    const info = await probe.evaluate(async () =>
      (await import('/scripts/agent-replay/info.mjs')).readInfo(),
    );
    assert.deepEqual(info, {
      clicks: 0,
      actions: ['按自然日查看'],
      effect: 'information',
      result: '按自然日查看',
      pending: false,
    });
    console.log('static-tooltip', JSON.stringify(info));
    const reopened = await probe.evaluate(async () =>
      (await import('/scripts/agent-replay/info.mjs')).readInfo(true),
    );
    assert.deepEqual(reopened, {clicks:3,dialog:true});
    console.log('local-editor', JSON.stringify(reopened));
    await probe.close();
  }
  for (const mode of [
    'continuity',
    'click',
    'body',
    'during',
    'loop',
    'gate-approve',
    'gate-reject',
    'gate-sensitive',
    'gate-stop',
  ]) {
    const page = await browser.newPage({
      viewport: { width: 1750, height: 1060 },
      locale: 'zh-CN',
    });
    await page.route('**/*', (r) =>
      new URL(r.request().url()).origin === new URL(base).origin
        ? r.continue()
        : r.abort(),
    );
    page.setDefaultTimeout(20000);
    await page.goto(base + 'scripts/agent-replay/index.html?mode=' + mode, {
      waitUntil: 'domcontentloaded',
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    await page
      .getByRole('switch', { name: '授权所有操作' })
      .setChecked(mode === 'gate-sensitive' || !mode.startsWith('gate-'));
    await page
      .locator('[aria-label="输入任务"]')
      .fill(
        mode === 'continuity'
          ? '请在实验台填写设置并核对，保存本次修改'
          : '请在实验台填写设置并核对',
      );
    await button('发送').click();
    if (mode === 'continuity') {
      await page
        .locator('.agent-stop')
        .waitFor({ state: 'hidden', timeout: 30000 });
      const result = await page.evaluate(() => window.record);
      console.log(mode, JSON.stringify(result));
      const text = await page.locator('.agent-panel').innerText();
      assert.equal(result.calls, 11, text.slice(-400));
      assert.equal(result.executions, 2);
      assert.deepEqual(result.readback, {
        version: 2,
        items: [{ group: '甲' }, { group: '乙' }, { group: '丙' }],
      });
      assert.equal(result.frames[3].ref, true);
      assert(result.frames[9].saved);
      assert(result.frames.every((x) => x.goal && !x.big && x.bytes <= 128000));
      assert.match(text, /第 3 个模型会话/);
      const diagnostic = await page
        .locator('.agent-panel details')
        .allTextContents();
      const sizes = [
        ...diagnostic.join(' ').matchAll(/请求超限 · (\d+) → (\d+) B/g),
      ].map((m) => Number(m[2]));
      console.log('两次本地请求保护', sizes);
      assert.equal(sizes.length, 2);
      assert(sizes.every((n) => n > 128000 && Math.abs(n - 130647) < 1600));
      assert.match(diagnostic.join(' '), /已计量 11\/11/);
      assert.equal(await page.locator('.from-user').count(), 1);
      await page.close();
      continue;
    }
    if (mode.startsWith('gate-')) {
      await page
        .getByText('等待你的决定，模型已暂停', { exact: true })
        .waitFor();
      if (mode === 'gate-sensitive') {
        assert.equal(await button('允许并授权本任务普通操作').count(), 0);
        assert.match(await page.locator('.decision-list').innerText(), /刷新/);
      }
      await button('允许本次').evaluate((el) => el.click());
      await button('稍后处理').click();
      await page.waitForTimeout(550);
      const pending = await page.evaluate(() => window.record);
      assert.equal(pending.calls, 3);
      assert.equal(pending.executions, 0);
      assert.deepEqual(
        pending.events.map((x) => x.kind),
        ['deferred', 'independent'],
      );
      if (mode === 'gate-stop') await button('停止当前任务').click();
      else await button(mode === 'gate-approve' ? '允许本次' : '拒绝').click();
      await page.locator('.agent-stop').waitFor({ state: 'hidden' });
      const done = await page.evaluate(() => window.record);
      assert.equal(done.calls, mode === 'gate-stop' ? 3 : 5);
      assert.equal(done.executions, mode === 'gate-approve' ? 1 : 0);
      if (mode === 'gate-approve')
        assert(done.events.some((e) => e.kind === 'approval'));
      console.log(mode, JSON.stringify(done));
      await page.close();
      continue;
    }
    if (mode !== 'loop') {
      await page.waitForFunction(() =>
        window.record?.events.some((x) =>
          ['in-flight', 'headers-only'].includes(x.kind),
        ),
      );
      await button('停止当前任务').click();
      await page.waitForFunction(() =>
        window.record?.events.some((x) => x.kind === 'turn-aborted'),
      );
      // 等待模拟供应商迟到响应的最后期限，确保没有新一轮请求。
      await page.waitForTimeout(1200);
    } else {
      await page
        .locator('.agent-panel')
        .getByText(/多轮未取得新的执行或核验依据/)
        .filter({ visible: true })
        .first()
        .waitFor();
    }
    const log = await page.evaluate(() => window.record);
    const events = log.events.map((e) => e.kind);
    assert.equal(log.executions, 0);
    if (mode === 'loop') {
      assert(log.calls < 21 && log.calls > 3);
    } else {
      const click = log.events.find((e) => e.kind === 'clicked');
      assert(click, '必须记录真实按钮点击');
      assert.equal(click.request, log.calls);
      assert(events.indexOf('clicked') < events.indexOf('turn-aborted'));
      assert(
        events.includes(
          mode === 'body' ? 'response-aborted' : 'transport-aborted',
        ),
      );
      assert.equal(log.calls, mode === 'during' ? 5 : 4);
      assert.match(await page.locator('.agent-panel').innerText(), /已停止/);
    }
    console.log(mode, JSON.stringify(log));
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
