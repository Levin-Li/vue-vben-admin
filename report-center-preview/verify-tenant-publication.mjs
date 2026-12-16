import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { downloadRows, visibleRows } from './report-browser-table.mjs';

export const publicationEntry = `
import { ref } from 'vue';
import { RouterLink } from 'vue-router';
import { buildMenuRoutes } from '/packages/business/admin-framework/src/framework-commons/app/api/core/menu-route';
import { reportMenuRoute } from '/packages/business/oak-base-admin/src/modules/com_levin_oak_base/report-menu-route';
import ReportView from '/packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/index.vue';

await initPreferences({namespace: 'report-publication-fixture'});
registerDataAttrStaticContract(contract);
initializeDataAttrFieldGrants({version: 1, allowed: []});
const request = async (url, options = {}) => {
  if (!url.includes('/ReportDefinition/use/')) throw new Error('非报表请求');
  const reply = await window.reportRequest(url.split('/').pop(), options.data);
  if (reply.denied) throw new Error('当前账号无权访问');
  return reply.data;
};
setAdminFrameworkRuntime({requestClient: {request, post: (url, data) => request(url, {data})}});
const pinia = createPinia();
const router = createRouter({history: createMemoryHistory(), routes: [{path:'/', component: {render:()=>null}}]});
const link = ref();
const app = createApp({render: () => h(ConfigProvider, null, () => [
  link.value && h(RouterLink, {to:link.value.to}, () => link.value.label), h(RouterView),
])}).use(pinia).use(router);
useUserStore(pinia).setUserInfo({id:'fixture',userId:'fixture',username:'fixture',
  realName:'验收用户',tenantId:window.fixtureTenant,isSuperAdmin:false});
await router.isReady();
app.mount('#app');
window.registerMenu = menu => {
  const route = buildMenuRoutes([menu], [{...reportMenuRoute, resource:'ReportView', title:'报表',
    description:'租户报表', icon:'lucide:chart-no-axes-combined'}]).find(item=>item.path.startsWith('/menu/report/'));
  if (!route || route.meta?.fixedQueryError) throw new Error('菜单无效');
  router.addRoute({path:route.path, component:ReportView, meta:route.meta});
  link.value = {label:menu.label, to:{path:route.path, query:{reportId:'other-report'}}};
};
`;

export async function verifyPublication(page, origin, read, step) {
  let queue = Promise.resolve();
  await page.exposeFunction('reportRequest', (op, data) => {
    queue = queue.then(() => {
      console.log('REQUEST ' + JSON.stringify({op, data}));
      return read();
    });
    return queue;
  });
  step('mount');
  await page.goto(origin + '/selected.html', {timeout:150000, waitUntil:'commit'});
  await page.waitForFunction(() => !!window.registerMenu, undefined, {timeout:150000});
  console.log('READY');
  const {menu, orgName} = await read();
  step('menu');
  await page.evaluate(value => window.registerMenu(value), menu);
  await page.getByRole('link', {name:menu.label}).click();
  step('tables');
  const cards = page.locator('.report-card');
  await expect(cards).toHaveCount(3);
  for (const title of ['组织', '共享组织', '独立组织']) {
    step(title);
    const card = cards.filter({has:page.getByText(title, {exact:true})});
    await expect.poll(() => visibleRows(card)).toEqual([[orgName]]);
    const column = title === '独立组织' ? '独立副本名称' : '组织名称';
    step(title + '-xlsx');
    assert.deepEqual(await downloadRows(card, [column]), [[column], [orgName]]);
  }
  step('revoke');
  await page.getByText(/重新打开报表/).click();
  await expect(page.getByText('报表不可用或当前账号无权访问')).toBeVisible();
  await expect(cards).toHaveCount(0);
}
