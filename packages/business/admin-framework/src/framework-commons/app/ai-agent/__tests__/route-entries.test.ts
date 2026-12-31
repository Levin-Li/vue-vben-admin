import { expect, it, vi } from 'vitest';
import {
  createRouter,
  createMemoryHistory,
  type RouteRecordRaw,
} from 'vue-router';
import { routeProvider, entrySession } from '../route-entries';
import { canOperateCurrent, type Navigation } from '../page';

async function fixture() {
  const page = { render: () => null };
  const route = (path: string, title: string, meta = {}) => ({
    name: path,
    path,
    component: page,
    meta: { title, ...meta },
  });
  const allowed: RouteRecordRaw[] = [
    route('/home', '起点'),
    route('/stock', '仓储', { query: { type: 'fixed' } }),
    route('/inner', '独立工具', { hideInMenu: true }),
    route('/item/:key', '明细', { hideInMenu: true }),
    route('/blocked', '拒绝', { menuVisibleWithForbidden: true }),
    route('/out', '外部', { link: 'https://example.invalid' }),
    route('/tenant', '禁区', { crudResource: 'Tenant' }),
  ];
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [...allowed, route('/extra', '未授权')],
  });
  await router.push('/home');
  const tabs = [{ fullPath: '/item/17?filter=private' }];
  const provider = routeProvider(
    router,
    () => allowed,
    () => tabs,
  );
  const nav: Navigation = {
    menus: [],
    open: vi.fn(),
    scope: () => 'isolated',
    captureSessionGuard: () => async () => {},
    ...provider,
    get path() {
      return router.currentRoute.value.path;
    },
    get viewKey() {
      return router.currentRoute.value.fullPath;
    },
  };
  const session = entrySession(() => nav);
  return { router, allowed, tabs, session, nav };
}
it('无侧栏可进入独立页面，保留声明的查询条件和真实守卫', async () => {
  const { session, nav, router } = await fixture();
  const list = session.list('', 0).entries;
  expect(JSON.stringify(list)).not.toMatch(
    /未授权|外部|拒绝|禁区|private|\/stock|\/item/,
  );
  await session.open(list.find((x) => x.title === '仓储')!.entry!);
  expect(router.currentRoute.value.fullPath).toBe('/stock?type=fixed');
  expect(canOperateCurrent(nav)).toBe(true);
  expect(nav.open).not.toHaveBeenCalled();
  router.beforeEach(() => false);
  await expect(
    session.open(session.list('独立工具', 0).entries[0]!.entry!),
  ).rejects.toThrow();
  expect(nav.path).toBe('/stock');
});
it('动态页面只能复用当前标签或可见站内链接携带的参数，拒绝任意地址和过期标签', async () => {
  const { session, tabs, nav } = await fixture();
  const items = session.list('明细', 0).entries;
  expect(items.find((x) => x.kind === 'route')).toMatchObject({
    parameters: ['key'],
    needsContext: true,
  });
  const ref = items.find((x) => x.kind === 'tab')!.entry!;
  await expect(session.open('/item/2')).rejects.toThrow();
  tabs.length = 0;
  await expect(session.open(ref)).rejects.toThrow();
  expect(nav.path).toBe('/home');
  tabs.push({ fullPath: '/item/23' });
  await session.open(
    session.list('明细', 0).entries.find((x) => x.kind === 'tab')!.entry!,
  );
  expect(nav.path).toBe('/item/23');
});
it('授权撤销后保留注册记录也不能进入', async () => {
  const { session, allowed } = await fixture();
  const ref = session.list('独立工具', 0).entries[0]!.entry!;
  allowed.splice(2, 1);
  await expect(session.open(ref)).rejects.toThrow();
});

it('父级首页重定向不屏蔽子页面，入口转发和无授权的同名记录不可访问', async () => {
  const page = { render: () => null };
  const child = {
    name: 'meters',
    path: 'meters',
    component: page,
    meta: { title: '仪器目录' },
  };
  const routes = [
    {
      name: 'root',
      path: '/',
      component: page,
      redirect: '/meters',
      children: [child],
    },
  ];
  const router = createRouter({ history: createMemoryHistory(), routes });
  const provider = routeProvider(
    router,
    () => routes,
    () => [],
  );
  expect(provider.entries().map((r) => r.title)).toEqual(['仪器目录']);
  router.removeRoute('meters');
  router.addRoute({
    path: '/meters',
    name: 'other',
    component: page,
    meta: { title: '仪器目录' },
  });
  expect(provider.entries()).toEqual([]);
});
it('守卫取消、主体变化和授权重验阻止旧入口继续', async () => {
  const { session, nav } = await fixture();
  const ref = session.list('仓储', 0).entries[0]!.entry!;
  const aborted = new AbortController();
  aborted.abort();
  await expect(session.open(ref, aborted.signal)).rejects.toThrow();
  await expect(
    session.open(ref, undefined, async () => {
      nav.scope = () => 'new';
    }),
  ).rejects.toThrow();
  expect(nav.path).toBe('/home');
});

it('授权路由按页续读，不向模型返回固定参数、地址和失效引用', async () => {
  const routes = Array.from({ length: 17 }, (_, n) => ({
    name: 'sample' + n,
    path: '/probe/' + n,
    component: { render: () => null },
    meta: { title: '观测' + n, query: { code: 'not-for-model' } },
  }));
  const router = createRouter({ history: createMemoryHistory(), routes });
  const nav = {
    path: '/',
    menus: [],
    open: vi.fn(),
    ...routeProvider(
      router,
      () => routes,
      () => [],
    ),
    captureSessionGuard: () => async () => {},
  };
  const session = entrySession(() => nav);
  const result = session.list('', 0);
  expect(result.entries).toHaveLength(12);
  expect(result.entryCount).toBe(17);
  expect(session.list('', 12).entries).toHaveLength(5);
  expect(JSON.stringify(result)).not.toMatch(/not-for-model|probe/);
  session.clear();
  await expect(session.open(result.entries[0]!.entry!)).rejects.toThrow();
});

it('没有侧栏也能通过真实 SDK 的授权入口引用进入页面，原始地址不进入请求',async()=>{
 const {nav,router}=await fixture();
 const {connection}=await import('./native-fixture');
 const {runAgentTurn}=await import('../chat');
 const requests=connection([['discover',{query:'仓储'}]],()=>{
   const results=JSON.parse(requests[1].messages.at(-1).content);
   return [['execute',{entry:results.entries[0].entry}]];
 },'已核对当前页面');
 await runAgentTurn([{role:'User',content:'打开仓储'}],nav.path,false,'test',vi.fn(),undefined,undefined,undefined,undefined,{navigation:()=>nav});
 expect(requests[0].tools.some((tool:any)=>tool.function.name==='execute')).toBe(true);
 expect(JSON.stringify(requests[0].messages)).toContain('entry-');
 expect(JSON.stringify(requests.map(v=>v.messages))).not.toMatch(/\/stock|type=fixed/);
 expect(router.currentRoute.value.fullPath).toBe('/stock?type=fixed');
});
