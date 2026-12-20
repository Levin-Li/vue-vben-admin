// 仅供专用库测试。实际报表运行页、数据集和数据源管理页面通过进程管道调用测试服务。
import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';

import { publicationEntry, verifyPublication } from './verify-tenant-publication.mjs';

const publication = process.argv[2] === '--publication';
const sourceMode = process.argv[2] === '--source';
const resource = sourceMode ? 'ReportDataSource' : 'ReportDataset';
const view = sourceMode ? 'report-data-source' : 'report-shared-dataset';
const imports = `
import '/packages/business/oak-base-admin/node_modules/ant-design-vue/dist/reset.css';
import '/packages/runtime/src/vendor/styles/index.ts';
import '/packages/runtime/src/vendor/styles/antd/index.css';
import { createApp, h } from 'vue';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { initPreferences } from '/packages/@core/foundation/src/vendor/preferences/index.ts';
import { useUserStore } from '/packages/runtime/src/vendor/stores/modules/user';
import { useAccessStore } from '/packages/runtime/src/vendor/stores/modules/access';
import { setAdminFrameworkRuntime } from '/packages/business/admin-framework/src/framework-commons/runtime';
import { registerDataAttrStaticContract, initializeDataAttrFieldGrants } from '/packages/business/admin-framework/src/framework-commons/data-attr-policy';
import contract from '/packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/report-data-attr-contract.json';
import { ConfigProvider } from 'ant-design-vue';

`;
const entry = imports + (publication ? publicationEntry : `
import Management from '/packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/${view}/index.vue';
await initPreferences({ namespace: 'report-dataset-fixture' });
registerDataAttrStaticContract(contract);
initializeDataAttrFieldGrants({version: 1, allowed: []});
const request = async (url, options = {}) => {
  if (url.includes('/${resource}/')) {
    const reply = await window.datasetRequest(url.split('/').pop(), options.data || options.params || {});
    if (reply.conflict) throw { response: { status: 409, data: { msg: reply.conflict } } };
    return reply.data;
  }
  if (url.endsWith('/Tenant/list')) return { items: [{ id: window.fixtureTenant, name: '验收租户' }], totals: 1 };
  return [];
};
setAdminFrameworkRuntime({ requestClient: { request, get: request, post: (url, data) => request(url, {data}) } });
const pinia = createPinia();
const path = '/clob/V1/${resource}';
const router = createRouter({ history: createMemoryHistory(), routes: [{path: '/', redirect: path}, {path, component: Management}] });
const app = createApp({ render: () => h(ConfigProvider, null, () => h(RouterView)) }).use(pinia).use(router);
const sourceMode = ${sourceMode};
useUserStore(pinia).setUserInfo({id:'fixture',userId:'fixture',username:'fixture',realName:'验收用户',
  ...(sourceMode ? {tenantId: window.fixtureTenant} : {roleList:['R_PLATFORM_SA'],isSuperAdmin:true,isPlatformUser:true})});
useAccessStore(pinia).setAccessToken('fixture');
useAccessStore(pinia).setAccessCodes(sourceMode ? [
  'com.levin.oak.base:平台数据-报表数据源::查询列表', 'com.levin.oak.base:平台数据-报表数据源::删除',
] : []);
await router.push(path);
await router.isReady();
app.mount('#app');
`);
const input = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
async function read() {
  const line = await input.next();
  if (line.done) throw new Error('验收进程已关闭');
  return JSON.parse(line.value);
}
const { tenant } = await read();
assert.ok(tenant);
const server = await createServer({
  configFile: 'report-center-preview/vite.config.mts', logLevel: 'error',
  server: { host: '127.0.0.1', port: 5198, strictPort: true, open: false },
  plugins: [{
    name: 'report-selected-dataset',
    configureServer(vite) {
      vite.middlewares.use('/selected.html', (_req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end('<!doctype html><link rel="icon" href="data:,"><div id="app"></div><script type="module" src="/selected.js"></script>');
      });
    },
    resolveId(id) { if (id === '/selected.js') return id; },
    load(id) { if (id === '/selected.js') return entry; },
  }],
});
let browser;
const errors = [];
let step = 'startup';
try {
  await server.listen();
  const origin = 'http://127.0.0.1:5198';
  browser = await chromium.launch({
    executablePath: process.env.REPORT_CHROME_PATH, args: ['--disable-background-networking'],
  });
  const page = await browser.newPage({ viewport: {width: 1550, height: 1000} });
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => errors.push(e.name));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status()); });
  page.on('console', m => { if (m.type() === 'error') errors.push('console'); });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/UiSetting/use/resolve') return route.fulfill({json: {code: 0, data: []}});
    if (url.pathname === '/rbac/loadUserAndOrgById')
      return route.fulfill({json: {code: 0, data: {users: [], orgs: []}}});
    return route.continue();
  });
  await page.addInitScript(value => { window.fixtureTenant = value; }, tenant);
  if (publication) {
    await verifyPublication(page, origin, read, value => { step = value; });
  } else {
    await verifyManagement(page, origin);
  }
  assert.deepEqual(errors, []);
  console.log('PASS');
} catch (error) {
  console.log('FAIL ' + step + ' ' + error.name + ' ' + errors.slice(0, 4).join(','));
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
  await input.return();
}

async function verifyManagement(page, origin) {
  let deletes = 0;
  let name;
  let version;
  await page.exposeFunction('datasetRequest', async (op, data) => {
    if (op === 'siteTenantViewAvailable') return {data: false};
    if (!sourceMode && op === 'list' && !data.tenantId) return {data: {items: [], totals: 0, pageIndex: 1, pageSize: 20}};
    assert.ok(['list', 'draft', 'delete'].includes(op));
    if (!sourceMode || op !== 'list') assert.equal(data.tenantId, tenant);
    if (sourceMode && op === 'list' && !name) console.log('READY');
    if (op === 'delete') deletes++;
    console.log('REQUEST ' + JSON.stringify({op, data}));
    const reply = await read();
    if (op === 'list' && reply.data.items.length) {
      const item = reply.data.items[0];
      name = item.name;
      version = item.optimisticLock;
    }
    return reply;
  });
  step = 'mount';
  await page.goto(origin + '/selected.html', {timeout: 150000, waitUntil: 'domcontentloaded'});
  if (sourceMode) {
    step = 'source-list';
    const row = page.locator('tbody tr').filter({has: page.getByText('删除', {exact: true})}).first();
    await expect(row).toBeVisible({ timeout: 150000 });
    await expect(row).toContainText(name);
    const remove = row.getByText('删除', {exact: true});
    const dialog = page.locator('.ant-modal-confirm:visible');
    step = 'source-cancel';
    await remove.click();
    await expect(dialog).toContainText(name);
    await expect(dialog).toContainText(tenant);
    await expect(dialog).toContainText('版本：' + version);
    await dialog.getByRole('button', {name:/取\s*消/}).click();
    await expect(dialog).toHaveCount(0);
    assert.equal(deletes, 0);
    step = 'source-in-use';
    await remove.click();
    await dialog.getByRole('button', {name:/删\s*除/}).click();
    await expect(page.getByText('数据源已被数据集使用，不能删除', {exact:true})).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText(name);
    assert.equal(deletes, 1);
    step = 'source-delete';
    await remove.click();
    await dialog.getByRole('button', {name:/删\s*除/}).click();
    await expect(page.getByText('数据源已删除', {exact:true})).toBeVisible();
    await expect(page.locator('tbody').getByText(name, {exact:true})).toHaveCount(0);
  } else {
    const selector = page.locator('.ant-select').filter({hasText: '请选择所属租户'}).first();
    await selector.click();
    await page.locator('.ant-select-dropdown:visible').getByText('验收租户', {exact:true}).click();
    console.log('READY');
    step = 'list';
    await page.getByRole('button', {name: /^查\s*询$/}).first().click();
    const flow = page.getByText('流程操作', {exact:true}).first();
    const modal = page.locator('.ant-modal:visible').filter({hasText:'数据集流程'});
    const remove = modal.getByRole('button', {name:'删除数据集', exact:true});
    await flow.click();
    step = 'historical-scope';
    await expect(modal).toBeVisible();
    await expect(remove).toHaveCount(0);
    await modal.locator('.ant-modal-close').click();
    await expect(modal).toHaveCount(0);
    await flow.click();
    step = 'cancel';
    const confirmation = page.locator('.ant-modal-confirm:visible');
    await remove.click();
    await expect(confirmation).toContainText(name);
    await expect(confirmation).toContainText(tenant);
    await expect(confirmation).toContainText('定义版本：2');
    await confirmation.getByRole('button', {name:/取\s*消/}).click();
    await expect(confirmation).toHaveCount(0);
    assert.equal(deletes, 0);
    step = 'referenced';
    await remove.click();
    await confirmation.getByRole('button', {name:/删\s*除/}).click();
    await expect(page.getByText('数据集已被报表使用，不能删除',{exact:true})).toBeVisible();
    await expect(confirmation).toHaveCount(0);
    await expect(modal).toContainText(name);
    assert.equal(deletes, 1);
    step = 'unreferenced';
    await remove.click();
    await confirmation.getByRole('button', {name:/删\s*除/}).click();
    await expect(page.getByText('数据集已删除',{exact:true})).toBeVisible();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('tbody').getByText(name,{exact:true})).toHaveCount(0);
  }
  assert.equal(deletes, 2);
}
