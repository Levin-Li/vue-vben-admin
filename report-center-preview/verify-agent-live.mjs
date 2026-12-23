// 仅供本机隔离演示。标准输入读取一次密钥，浏览器和测试页面只收到假凭据。
// 唯一外发目的地为官方模型端点，不转发后台凭据、请求头、Cookie 或业务数据行。
import { chromium } from '@playwright/test';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const port = Number(process.argv[2]);
assert(Number.isInteger(port) && port > 1024 && port < 65536);
const origin = 'http://127.0.0.1:' + port;
const endpoint = 'https://api.deepseek.com/chat/completions';
const root =
  '/@fs' +
  resolve('packages/business/oak-base-admin/src/modules/com_levin_oak_base');
const framework =
  '/@fs' +
  resolve(
    'packages/business/admin-framework/src/framework-commons/app/ai-agent',
  );
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 960 } });
const input = createInterface({ input: process.stdin, terminal: false });
const lines = input[Symbol.asyncIterator]();
let key = '';
if (process.stdin.isTTY)
  throw Error('请通过受保护的标准输入传入测试凭据，禁止直接键入');
let apiCalls = 0;
let writes = 0;
let catalog = 0;
try {
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) {
      if (
        url.pathname.includes('/isolated-api/') &&
        req.method() !== 'GET' &&
        !(
          req.method() === 'POST' &&
          /\/ReportDefinition(?:Management)?\/list$/.test(url.pathname)
        )
      ) {
        console.log(
          '已阻止非查询操作',
          url.pathname.split('/').pop().slice(-32),
        );
        writes++;
        return route.abort();
      }
      if (url.pathname.endsWith('/ai-model-configuration-service.ts')) {
        return route.fulfill({
          contentType: 'text/javascript',
          body: `export async function providerDirectory(){return [{
          vendor:'deepseek',providerCode:'deepseek',providerName:'DeepSeek',timeoutSeconds:85,
          baseUrl:'https://api.deepseek.com',apiKey:'not-a-real-credential',defaultModelAlias:'default',
          modelAliases:[{alias:'default',providerModelId:'deepseek-v4-flash'}]}]}`,
        });
      }
      return route.continue();
    }
    if (req.url() !== endpoint || req.method() !== 'POST' || !key)
      return route.abort();
    apiCalls++;
    const body = req.postDataJSON();
    if (!body.tools?.some((tool) => tool.function?.name === 'report_catalog')) {
      console.log('缺少报表技能注册');
      return route.abort();
    }
    if (
      body.model !== 'deepseek-v4-flash' ||
      !body.stream ||
      JSON.stringify(body).includes(key)
    )
      return route.abort();
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(80000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + key,
        },
        body: JSON.stringify(body),
      });
      console.log('DeepSeek', response.status, body.tools ? 'native' : 'text');
      const data = await response.text();

      return await route.fulfill({
        status: response.status,
        headers: { 'Access-Control-Allow-Origin': origin },
        contentType: 'text/event-stream',
        body: data,
      });
    } catch (e) {
      console.log('模型传输异常', e.cause?.code || e.name);
      return route.abort();
    }
  });
  page.on('response', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.endsWith('/catalog') && r.ok()) catalog++;
    if (
      r.status() >= 400 ||
      path.endsWith('/catalog') ||
      path.endsWith('/capabilities')
    )
      console.log('HTTP', r.status(), path.split('/').pop().slice(-64));
  });
  await page.goto(origin + '/isolated-crud.html', { timeout: 90000 });
  await page.waitForFunction(
    () => document.body.innerText.includes('打开测试报表'),
    {},
    { timeout: 55000 },
  );
  const available = await page.evaluate(
    async ({ root, framework }) => {
      const { reportSkills } = await import(root + '/agent-report-skills.ts');
      const { registerAdminAgentSkills, listAdminAgentSkills } = await import(
        framework + '/skills.ts'
      );
      const skills = reportSkills(async () => {}).filter((s) =>
        ['catalog', 'create'].includes(s.id.split('.').pop()),
      );
      const diagnostics = [];
      const create = skills.find((s) => s.id.endsWith('.create'));
      const preview = create.preview;
      create.preview = async (args) => {
        try {
          return await preview(args);
        } catch (e) {
          diagnostics.push({ parameters: Object.keys(args), error: e.name });
          throw e;
        }
      };
      registerAdminAgentSkills('com.levin.oak.base.report', skills);
      const { runAgentTurn, registerAdminAgentModelTransport } = await import(
        framework + '/chat.ts'
      );
      const { oakBrowserAgentTransport } = await import(
        root + '/api/ai-browser-agent-service.ts'
      );
      registerAdminAgentModelTransport(oakBrowserAgentTransport);
      const { reportProposal } = await import(
        root + '/agent-report-preview.ts'
      );
      const cat = await skills
        .find((s) => s.id.endsWith('.catalog'))
        .execute({ section: 'statistics', keyword: '用户' });
      window.verifyTurn = async (text) => {
        const traces = [];
        const answer = await runAgentTurn(
          [{ role: 'User', content: text + '，只预览，不保存。' }],
          '/clob/V1/ReportDefinition',
          true,
          'deepseek',
          () => {},
          AbortSignal.timeout(150000),
          (t) => traces.push([t.skill.split('.').pop(), t.status]),
          undefined,
          undefined,
        );
        const plan = reportProposal.value;
        const info = {
          diagnostics,
          traces,
          types: plan?.design.components.map((c) => c.type),
          fields: plan?.design.datasets.map((ds) =>
            ds.fields.map((f) => [f.name, f.aggregation, f.grain]),
          ),
          filters: plan?.design.datasets.map((ds) =>
            ds.filters.map((f) => [f.name, f.days]),
          ),
          pending: !!answer.pendingWrite,
          preview: !!plan,
          components: plan?.design.components.map((c) => c.title),
          summary: answer.message.content.slice(0, 200),
        };
        if (plan && answer.pendingWrite)
          window.dismissPreview = () => answer.pendingWrite.dismiss?.();
        return info;
      };
      return {
        registered: listAdminAgentSkills(true).length,
        available: skills.map((s) => [s.id.split('.').pop(), s.available()]),
        matches: cat.data,
      };
    },
    { root, framework },
  );
  console.log('隔离目录', JSON.stringify(available).slice(0, 480));
  assert(available.registered >= 2);
  assert(available.available.every(([, ok]) => ok));
  console.log('等待凭据');
  key = (await lines.next()).value?.trim();
  assert(key?.startsWith('sk-'));
  for (const text of [
    '我要做一个用户统计的报表',
    '请帮我做一张用户统计报表，包括用户总数、最近30天每日新增趋势和用户状态分布',
  ]) {
    const before = catalog;
    const result = await page.evaluate((text) => window.verifyTurn(text), text);
    console.log('结果', JSON.stringify(result).replaceAll(key, '[已隐藏]'));
    assert(
      result.pending &&
        result.preview &&
        result.components.length &&
        catalog > before,
    );
    assert(await page.locator('[aria-label="AI 报表设计"]').isVisible());
    assert(result.types.includes('METRIC'));
    assert(
      result.fields.some((fields) =>
        fields.some(([name, op]) => name === 'id' && op === 'COUNT'),
      ),
    );
    if (text.includes('30天')) {
      assert(result.types.includes('LINE'));
      assert(result.types.includes('PIE'));
      assert(
        result.fields.some((fields) =>
          fields.some(([name, op]) => name === 'state' && op === 'NONE'),
        ),
      );
      assert(
        result.filters.some((filters) =>
          filters.some(([name, days]) => name === 'createTime' && days === 30),
        ),
      );
    }
    assert.equal(writes, 0);
    await page.evaluate(() => window.dismissPreview());
  }
  console.log('报告验收通过', apiCalls, catalog, writes);
} catch (e) {
  console.error(
    '验收未通过',
    String(e.message)
      .split('\n')
      .slice(0, 2)
      .join(' ')
      .slice(0, 190)
      .replaceAll(key || 'never-match', '[已隐藏]'),
  );
  process.exitCode = 1;
} finally {
  key = '';
  input.close();
  await browser.close();
}
