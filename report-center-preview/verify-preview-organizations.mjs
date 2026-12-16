// 真实组织控件与运行页，虚构组织目录和查询结果，浏览器仅访问回环地址。
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { downloadRows } from './report-browser-table.mjs';

const entry = `
import { createApp, h, ref } from 'vue';
import View from '/packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-runtime-view.vue';
import { rbacService } from '/packages/business/admin-framework/src/framework-commons/app/api/rbac-service.ts';
import '/packages/business/oak-base-admin/node_modules/ant-design-vue/dist/reset.css';
const tenant = ref('A');
const nodes = [{ id:'east', name:'东区', tenantId:'A' }, { id:'west', name:'西区', tenantId:'A' },
  { id:'other', name:'乙区', tenantId:'B' }, { id:'missing', name:'无归属' }];
rbacService.fetchAuthorizedOrgTreeByTenant = async () => nodes;
rbacService.fetchAuthorizedOrgTree = async () => [{ id:'own', name:'当前组织' }];
const org = { type:'ORGANIZATION', required:false, requiredForAll:false };
const definition = { title:'组织筛选', layout:'GRID', background:{},
  parameters:[{ ...org, key:'shared', title:'共同组织' }],
  components:['first','second'].map((id,i) => ({ id, title:id, type:'TABLE', columns:['组织条件'],
    parameterKeys:['shared'], position:{ x:i*6, y:0, width:6, height:5 },
    localParameters:i ? [] : [{ ...org, key:'local', title:'图表组织' }] })) };
const query = async (id,p) => ({ rows:[[(p.shared || '全部')+' / '+(p.local || '全部')]], hasMore:false });
const exportComponent = async (id,p) => ({ ...await query(id,p), title:'组织', columns:['组织条件'], formats:[{}] });
const withDefaults = { ...definition, parameters:[{ ...definition.parameters[0], defaultValue:'west' }],
  components:[{ ...definition.components[0], localParameters:[{ ...definition.components[0].localParameters[0], defaultValue:'east' }] }] };
createApp({render:()=>h(View,{page:tenant.value === 'defaults' ? withDefaults : definition,query,exportComponent,targetTenantId:tenant.value === 'defaults' ? 'A' : tenant.value,contextKey:'preview'})}).mount('#app');
window.switchTenant = value => { tenant.value = value; };
`;
const server = await createServer({
  configFile: 'report-center-preview/vite.config.mts', logLevel: 'error',
  server: { host: '127.0.0.1', port: 5198, strictPort: true, open: false },
  plugins: [{
    name: 'report-real-organization', enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/report-center-preview/selector.ts'))
        return code.slice(0, code.indexOf('export const UserOrgSelector =')) +
          "export { default as UserOrgSelector } from '../packages/business/admin-framework/src/framework-commons/shared/user-org-selector.vue';";
    },
    configureServer(vite) {
      vite.middlewares.use('/organizations.html', (_req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end('<div id="app"></div><script type="module" src="/organizations.js"></script>');
      });
    },
    resolveId(id) { if (id === '/organizations.js') return id; },
    load(id) { if (id === '/organizations.js') return entry; },
  }],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.REPORT_CHROME_PATH,
    args: ['--disable-background-networking', '--disable-component-update'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10000);
  const origin = 'http://127.0.0.1:5198';
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  page.on('pageerror', error => console.error(error.message));
  await page.goto(origin + '/organizations.html');
  const cards = page.locator('.report-card');
  const shared = page.locator('.report-parameters .ant-select');
  const local = cards.first().locator('.report-local-parameters .ant-select');
  async function select(control, name, options) {
    await control.locator('.ant-select-selector').click();
    const tree = page.locator('.user-org-selector__dropdown:visible');
    await expect(tree.locator('.ant-select-tree-title')).toHaveText(options);
    await tree.getByText(name, { exact: true }).click();
    await expect(tree).toHaveCount(0);
  }
  async function clear(control) {
    await control.hover();
    await control.locator('.ant-select-clear').click();
  }
  await select(shared, '东区', ['东区', '西区']);
  await expect(cards.last()).toContainText('east / 全部');
  await select(local, '西区', ['东区', '西区']);
  await expect(cards.first()).toContainText('east / west');
  await expect(cards.last()).toContainText('east / 全部');
  expect(await downloadRows(cards.first(), ['组织条件'])).toEqual([['组织条件'], ['east / west']]);
  await clear(shared);
  await expect(cards.first()).toContainText('全部 / west');
  await clear(local);
  await expect(cards.first()).toContainText('全部 / 全部');
  await page.evaluate(() => window.switchTenant('B'));
  await select(local, '乙区', ['乙区']);
  await expect(cards.first()).toContainText('全部 / other');
  await page.evaluate(() => window.switchTenant(undefined));
  await select(shared, '当前组织', ['当前组织']);
  await expect(cards.first()).toContainText('own / 全部');
  await page.evaluate(() => window.switchTenant('defaults'));
  await expect(shared.locator('.ant-select-selection-item')).toHaveText('西区');
  await expect(local.locator('.ant-select-selection-item')).toHaveText('东区');
  await expect(cards.first()).toContainText('west / east');
  console.log('真实组织控件、双组件、私有条件、工作簿、清空及租户切换通过');
} finally {
  await browser?.close();
  await server.close();
}
