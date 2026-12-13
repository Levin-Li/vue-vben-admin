// 只从专用库报表测试的标准输入接收已断言的虚构展示结果。
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { downloadRows, visibleRows } from './report-browser-table.mjs';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const stages = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const files = process.argv[2] === '--files';
const marker = stages[0].orgName;
const daily = process.argv[2] === '--daily';
const fields = process.argv[2] === '--fields';
if (fields) {
  assert.deepEqual(stages.map((item) => item.scenario), ['full', 'limited', 'ordinary-all',
    'ordinary-rank', 'distinct-all', 'distinct-rank', 'granted', 'revoked']);
} else if (daily) {
  assert.deepEqual(stages.map((item) => item.scenario), ['today', 'missing']);
} else if (files) {
  assert.ok([2, 4].includes(stages.length));
  for (let i = 0; i < stages.length; i += 2) {
    assert.equal(stages[i].summary, false);
    assert.equal(stages[i + 1].summary, true);
    assert.equal(stages[i].scenario, stages[i + 1].scenario);
    assert.deepEqual(stages[i].expectedIds, stages[i + 1].expectedIds);
  }
} else {
  assert.deepEqual(stages.map((item) => item.stage), ['PREVIEW', 'REVIEW_PREVIEW', 'RUNTIME']);
  assert.match(marker, /^report-ext-[0-9a-f]{32}$/);
}
const base = '/packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view';
const entry = `
  import { createApp, h } from 'vue';
  import View from '${base}/report-runtime-view.vue';
  import { datasetPreviewPage } from '${base}/report-runtime.ts';
  let app;
  window.renderReport = (fixture, dataset) => {
    app?.unmount();
    window.calls = [];
    const saved = (fixture.saved ?? []).filter((item) => item.dataset === dataset);
    const page = dataset ? datasetPreviewPage(fixture.page, saved) : fixture.page;
    const query = async (id, parameters) => {
      window.calls.push({ id, parameters });
      return fixture[id];
    };
    const exportComponent = fixture.stage !== 'RUNTIME' ? undefined : async (id, parameters) => {
      window.calls.push({ id: id + 'Export', parameters });
      const component = page.components.find((item) => item.id === id);
      return { title: component.title, columns: component.columns, formats: component.formats, ...fixture[id + 'Export'] };
    };
    app = createApp({ render: () => h(View, { page, query, exportComponent, contextKey: fixture.stage }) });
    app.mount('#app');
  };
`;
const server = await createServer({
  configFile: 'report-center-preview/vite.config.mts',
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 5197, strictPort: true, open: false },
  plugins: [{
    name: 'report-mixed-browser',
    configureServer(vite) {
      vite.middlewares.use('/mixed.html', (_req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end('<div id="app"></div><script type="module" src="/mixed-check.js"></script>');
      });
    },
    resolveId(id) { if (id === '/mixed-check.js') return id; },
    load(id) { if (id === '/mixed-check.js') return entry; },
  }],
});

let browser;
let step = '启动浏览器';
try {
  await server.listen();
  browser = await chromium.launch({
    ...(process.env.REPORT_CHROME_PATH ? { executablePath: process.env.REPORT_CHROME_PATH } : {}),
    args: ['--disable-background-networking', '--disable-component-update'],
  });
  const page = await browser.newPage({ viewport: { width: 1550, height: 1050 } });
  page.setDefaultTimeout(12_000);
  const origin = 'http://127.0.0.1:5197';
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.name));
  // 首次转换运行页依赖可能超过普通交互等待时间。仅启动阶段延长，后续仍按 12 秒执行。
  step = '加载运行页';
  await page.goto(origin + '/mixed.html', { waitUntil: 'commit' });
  await page.waitForFunction(() => typeof window.renderReport === 'function', undefined, { timeout: 150_000 });
  for (const fixture of stages) {
    if (fields) {
      step = fixture.scenario;
      const grouped = /^(ordinary|distinct)-/.test(step);
      const full = step === 'full' || step === 'granted';
      const original = stages[0].table.rows[0];
      assert.equal(original.length, 3);
      const columns = grouped ? ['组织类型', '组织简称（计数）']
        : ['组织标识', '组织名称', '负责人用户标识'].slice(0, full ? 3 : 2);
      const expected = grouped ? [['公司', '1'], ['公司', '0']] : [original.slice(0, columns.length)];
      assert.deepEqual(fixture.page.components[0].columns, columns);
      assert.deepEqual(fixture.tableExport.columns, columns);
      assert.deepEqual(fixture.table.rows, expected);
      assert.deepEqual(fixture.tableExport.rows, expected);
      if (!full) {
        assert.ok(!JSON.stringify(fixture).includes('负责人用户标识'));
        assert.ok(!JSON.stringify(fixture).includes(original[2]));
      }
      await page.evaluate((data) => window.renderReport(data, null), fixture);
      const card = page.locator('.report-card').first();
      await expect.poll(() => visibleRows(card)).toEqual(expected);
      if (grouped) {
        await expect(card.locator('canvas, [_echarts_instance_] svg').first()).toBeVisible();
        const restricted = page.locator('.report-card').nth(1);
        await expect(restricted.getByText('无权查看此图表所需的字段')).toBeVisible();
        await expect(restricted.locator('button[title="导出"]')).toHaveCount(0);
      }
      const sheet = await downloadRows(card, columns);
      assert.deepEqual(sheet, [columns, ...expected]);
      assert.deepEqual(await page.evaluate(() => window.calls.map((call) => call.id)), ['table', 'tableExport']);
      console.log('MIXED_BROWSER PASS', step, expected.length, columns.length);
      continue;
    }
    if (daily) {
      step = '每日访问/' + fixture.scenario;
      const expected = fixture.scenario === 'today'
        ? [['前台', '2', '2', '否'], ['后台', '1', '1', '否']]
        : [['前台', '0', '0', '是'], ['后台', '0', '0', '否']];
      const normalize = (rows) => fixture.scenario === 'today' ? rows : rows.sort();
      const columns = fixture.page.components[0].columns;
      assert.deepEqual(columns, ['访问端', '访问次数（求和）', '并发峰值（最大值）', '采集不完整']);
      await page.evaluate((data) => window.renderReport(data, null), fixture);
      const card = page.locator('.report-card');
      await expect.poll(async () => normalize(await visibleRows(card))).toEqual(expected);
      const [headers, ...rows] = await downloadRows(card, columns);
      assert.deepEqual(headers, columns);
      assert.deepEqual(normalize(rows), expected);
      console.log('MIXED_BROWSER PASS', step, rows.length);
      continue;
    }
    if (files) {
      assert.match(fixture.scenario, /^(role|public-self|public-all|shared-self|shared-all)$/);
      step = fixture.scenario + (fixture.summary ? '/汇总' : '/明细');
      const ids = [...fixture.expectedIds].sort();
      assert.equal(ids.length, new Set(ids).size);
      const columns = fixture.summary ? ['资源标识（计数）'] : ['资源标识', '创建时间'];
      assert.deepEqual(fixture.page.components[0].columns, columns);
      const expected = fixture.summary ? [[String(ids.length)]] : ids.map((id) => [id, fixture.created]);
      const normalize = (rows) => rows.map((row) => row.map((cell, i) => i === 1 ? cell.replace(' ', 'T').replace(/(T\d{2}:\d{2})$/, '$1:00') : cell));
      await page.evaluate((data) => window.renderReport(data, null), fixture);
      const card = page.locator('.report-card');
      await expect.poll(async () => normalize(await visibleRows(card))).toEqual(expected);
      const [headers, ...rows] = await downloadRows(card, columns);
      assert.deepEqual(headers, columns);
      assert.deepEqual(normalize(rows), expected);
      assert.deepEqual(await page.evaluate(() => window.calls), [
        { id: 'table', parameters: {} }, { id: 'tableExport', parameters: {} },
      ]);
      console.log('MIXED_BROWSER PASS', step, ids.length);
      continue;
    }
    assert.equal(fixture.orgName, marker);
    for (const dataset of fixture.stage === 'PREVIEW' ? ['localOrg', 'managed', null] : [null]) {
      step = fixture.stage + '/' + (dataset ?? '完整页面');
      await page.evaluate(([data, target]) => window.renderReport(data, target), [fixture, dataset]);
      const ids = dataset === 'managed' ? ['stats'] : dataset === 'localOrg' ? ['detail'] : ['detail', 'stats'];
      assert.equal(await page.locator('.report-card').count(), ids.length);
      assert.equal(await page.locator('.report-layout-group').count(), dataset === 'managed' ? 1 : 3);
      assert.equal(await page.locator('.report-local-parameters').count(), ids.includes('detail') ? 1 : 0);
      assert.equal(await page.locator('.report-parameters .ant-picker-range').count(), ids.includes('stats') ? 1 : 0);
      assert.deepEqual(await page.evaluate(() => window.calls), []);
      await page.getByLabel('组织名称', { exact: true }).fill(marker);
      for (const id of ids) {
        step = fixture.stage + '/' + (dataset ?? '完整页面') + '/' + id;
        const component = fixture.page.components.find((item) => item.id === id);
        const card = page.locator('.report-card').filter({ has: page.getByText(component.title, { exact: true }) });
        const expected = id === 'detail' ? [[marker]] : [['2.333333333333333333333333333333333', marker, '7']];
        await expect.poll(() => visibleRows(card)).toEqual(expected);
        if (fixture.stage === 'RUNTIME') {
          const sheet = await downloadRows(card, component.columns);
          assert.deepEqual(sheet, [component.columns, ...expected]);
        }
      }
      const calls = await page.evaluate(() => window.calls);
      const expectedCalls = fixture.stage === 'RUNTIME' ? [...ids, ...ids.map((id) => id + 'Export')] : ids;
      assert.deepEqual(calls.map(({ id }) => id).sort(), [...expectedCalls].sort());
      for (const call of calls) assert.deepEqual(call.parameters, { orgName: marker });
      console.log('MIXED_BROWSER PASS', fixture.stage, dataset ?? '完整页面');
    }
  }
  assert.deepEqual(errors, []);
} catch (error) {
  console.error('MIXED_BROWSER FAIL', step, error.name, error.stack?.split('\n').find((line) => line.includes('verify-mixed-previews.mjs:')));
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
