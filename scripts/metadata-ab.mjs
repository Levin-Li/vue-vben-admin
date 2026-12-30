import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { businessActions } from '../packages/business/admin-framework/scripts/business-actions.mjs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
// 只对隔离数据运行，显式开启时会使用当前 Codex 登录和额度。
if (
  process.argv[2] !== '--live' ||
  (process.argv[3] &&
    !['1', '2', '3', 'routes', 'controls'].includes(process.argv[3]))
)
  throw Error('真实模型验收需要显式 --live');
const folder = resolve(import.meta.dirname, 'agent-replay');
const outputDir = mkdtempSync(resolve(tmpdir(), 'metadata-ab-'));
console.log('output', outputDir);
const routeRun = process.argv[3] === 'routes',
  controlsRun = process.argv[3] === 'controls';
const root = resolve(import.meta.dirname, '../apps/bootstrap-app');
const entry = resolve(
  import.meta.dirname,
  routeRun
    ? 'agent-replay/route-fixture.mjs'
    : controlsRun
      ? 'agent-replay/controls-fixture.mjs'
      : 'agent-replay/metadata-fixture.mjs',
);
process.chdir(root);
process.env.LEVIN_DEV_BACKEND_TARGET = 'http://127.0.0.1:1';
const server = await createServer({
  root,
  mode: 'development',
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 18811, hmr: false, open: false },
  resolve: {
    alias: [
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
  plugins: [
    businessActions(
      (id) =>
        id.endsWith('/metadata-packing.vue') ||
        id.endsWith('/interaction-probe.vue'),
    ),
    {
      name: 'offline-host-test',
      enforce: 'pre',
      resolveId(id) {
        if (id === '@levin/oak-base-admin/ai-sdk-browser')
          return resolve(
            root,
            '../../packages/business/oak-base-admin/src/ai-sdk-browser.ts',
          );
      },
      transform(_, id) {
        if (id.endsWith('/api/ai-model-configuration-service.ts'))
          return "export async function providerDirectory(){return [{vendor:'deepseek',providerCode:'offline',providerName:'offline',baseUrl:'https://model.invalid/v1',apiKey:'local-test-only',defaultModelAlias:'test',modelAliases:[{alias:'test',providerModelId:'offline'}],timeoutSeconds:180}]};export async function syncHistory(){}";
      },
    },
  ],
});
let browser;
try {
  await server.listen();
  const base = new URL('/', server.resolvedUrls.local[0]).href;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  async function exercise([id, prompt], extended) {
    const errors = [];
    const page = await browser.newPage({
      viewport: { width: 1600, height: 960 },
    });
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 140)));
    page.on('response', (r) => {
      if (r.status() >= 400)
        console.error(r.status(), new URL(r.url()).pathname.slice(-105));
    });
    await page.route('**/*', (r) => {
      const url = new URL(r.request().url());
      if (
        url.origin === new URL(base).origin &&
        url.pathname.endsWith('/UiSetting/use/resolve')
      )
        return r.fulfill({ json: { code: 0, success: true, data: null } });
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
            '<html><body><main id="__vben_main_content" style="padding-left:32rem"></main><div id="app"></div><script type="module" src="/@fs/' +
            entry.replaceAll('\\', '/').replace(/^\//, '') +
            '"></script></body></html>',
        });
      return r.continue();
    });
    if (!/^[A-Za-z]+$/.test(id)) throw Error('非法样本名');
    const dir = resolve(outputDir, id);
    mkdirSync(dir, { recursive: true });
    let n = 0,
      done = false,
      error = '',
      tokens = 0,
      output = 0,
      cached = 0,
      count = 0,
      bytes = 0;
    await page.exposeFunction('model', async (body) => {
      const seq = n + 1;
      const payload = JSON.stringify({
        messages: body.messages,
        tools: body.tools,
      });
      if (
        payload.includes('CANARY_DO_NOT_SHARE') ||
        body.messages.some(
          (m) =>
            Array.isArray(m.content) &&
            m.content.some((v) => v.type === 'image_url'),
        )
      ) {
        error = 'sensitive';
        throw Error(error);
      }
      if (seq > (routeRun ? 4 : 9)) {
        error = 'limit';
        throw Error(error);
      }
      n = seq;
      bytes += Buffer.byteLength(payload);
      writeFileSync(dir + '/in' + n + '.json', payload);
      const args = [
        'exec',
        '--json',
        '--ignore-user-config',
        '--ephemeral',
        '--skip-git-repo-check',
        '--sandbox',
        'read-only',
        ...[
          'features.shell_tool=false',
          'features.apps=false',
          'features.plugins=false',
          'features.multi_agent=false',
          'features.hooks=false',
          'features.unified_exec=false',
          'web_search="disabled"',
        ].flatMap((x) => ['-c', x]),
        '--effort',
        'low',
        '--model',
        'gpt-6.3-astra',
        '--output-schema',
        folder + '/schema.json',
        '-o',
        dir + '/reply' + n + '.json',
        '-',
      ];
      const child = execFile('codex', args, {
        cwd: dir,
        timeout: 120000,
        maxBuffer: 6000000,
        env: { ...process.env, RUST_LOG: 'error' },
      });
      child.stdin.end(
        '你作为以下 Chat Completions 请求的模型。按 messages 回答。仅进行协议格式转换：调用函数时 tool 为函数名，args 为 JSON 对象字符串，text 为空。直接回复时 tool=final，args="{}"，text 为回复。\n' +
          payload,
      );
      let out = '';
      child.stdout.on('data', (x) => (out += x));
      child.stderr.resume();
      if (
        (await new Promise((r) => {
          child.on('error', () => r(1));
          child.on('close', r);
        })) !== 0
      ) {
        error = 'transport';
        throw Error(error);
      }
      for (const line of out.split('\n')) {
        try {
          const e = JSON.parse(line);
          if (e.type === 'turn.completed' && e.usage) {
            count++;
            tokens += e.usage.input_tokens;
            output += e.usage.output_tokens;
            cached += e.usage.cached_input_tokens ?? 0;
          }
        } catch {}
      }
      const {
        tool,
        args: params,
        text,
      } = JSON.parse(readFileSync(dir + '/reply' + seq + '.json'));
      console.log(id, n, tool, params.slice(0, 85), text.slice(0, 90));
      done = tool === 'final';
      const message = done
        ? { role: 'assistant', content: text }
        : {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                id: 'call' + n,
                type: 'function',
                function: { name: tool, arguments: params },
              },
            ],
          };
      return {
        id: 'r' + n,
        object: 'chat.completion',
        created: 1,
        model: 'live',
        choices: [
          { index: 0, message, finish_reason: done ? 'stop' : 'tool_calls' },
        ],
      };
    });
    await page.goto(base + 'probe.html' + (extended ? '?extended' : ''), {
      waitUntil: 'domcontentloaded',
    });
    await page.getByLabel('输入任务').waitFor({ timeout: 90000 });
    await page.getByText('授权所有操作', { exact: true }).click();
    await page.getByLabel('输入任务').fill(prompt);
    const started = Date.now();
    await page.getByRole('button', { name: '发送', exact: true }).click();
    for (let i = 0; i < 350; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (
        error ||
        (i > 1 && !(await page.locator('.agent-stop').count())) ||
        (await page
          .getByText('等待本人决定，模型已暂停', { exact: true })
          .count())
      )
        break;
    }
    const data = await page.evaluate(() => ({
      record: window.record,
      visible: document
        .getElementById('probe-business')
        ?.innerText?.slice(0, 1800),
      controls: [
        ...document.querySelectorAll(
          '#probe-business button, #probe-business input, #probe-business [role=tab]',
        ),
      ]
        .filter((el) => el.getClientRects().length)
        .map(
          (el) =>
            el.innerText ||
            el.getAttribute('aria-label') ||
            el.getAttribute('placeholder'),
        )
        .filter(Boolean)
        .slice(0, 60),
      form: [...document.querySelectorAll('input,textarea')]
        .filter(
          (e) =>
            !e.closest('.agent-panel') &&
            e.type !== 'password' &&
            e.getClientRects().length,
        )
        .map((e) => e.value),
      screen: document.body.innerText.slice(-780),
      shown: [...document.querySelectorAll('.ant-select-selection-item')].map(
        (e) => e.innerText,
      ),
    }));
    const result = {
      id,
      n,
      done,
      error,
      count,
      tokens,
      cached,
      output,
      bytes,
      ms: Date.now() - started,
      errors,
      ...data,
    };
    writeFileSync(dir + '/result.json', JSON.stringify(result));
    console.log(
      'END',
      id,
      n,
      count,
      tokens,
      error,
      JSON.stringify(data.record),
      data.form,
    );
    await page.close();
    if (error && error !== 'limit')
      throw Error('验收遇到异常 ' + id + ' ' + error);
  }
  const tasks = JSON.parse(
    readFileSync(
      folder +
        (routeRun
          ? '/interaction-goals.json'
          : controlsRun
            ? '/control-goals.json'
            : '/tasks.json'),
    ),
  );
  if (routeRun)
    for (const row of tasks)
      row[1] += '。请找出这里实际提供的一项操作或查询条件，只查看，不修改。';
  if (routeRun || controlsRun) {
    const requested = new Set(process.argv.slice(4));
    const pending = tasks.filter(
      ([key]) => !requested.size || requested.has(key),
    );
    if (requested.size && pending.length !== requested.size)
      throw Error('未知样本');
    const workers = Array.from(
      { length: Math.min(3, pending.length) },
      async () => {
        while (pending.length) {
          const task = pending.shift();
          try {
            await exercise(task, false);
          } catch (e) {
            console.error('case failed', task[0], e.message.slice(0, 120));
            process.exitCode = 1;
          }
        }
      },
    );
    await Promise.all(workers);
  } else {
    const batches = [tasks.slice(0, 3), tasks.slice(3, 9), tasks.slice(9)];
    for (const [i, batch] of batches.entries()) {
      if (process.argv[3] && process.argv[3] !== String(i + 1)) continue;
      await Promise.all(
        Array.from({ length: Math.min(3, batch.length) }, async () => {
          while (batch.length) await exercise(batch.shift(), i === 2);
        }),
      );
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
