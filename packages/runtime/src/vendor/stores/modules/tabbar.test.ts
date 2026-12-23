import { createRouter, createWebHistory } from 'vue-router';

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useTabbarStore } from './tabbar';

describe('useAccessStore', () => {
  const router = createRouter({
    history: createWebHistory(),
    routes: [],
  });
  router.push = vi.fn();
  router.replace = vi.fn();
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it('adds a new tab', () => {
    const store = useTabbarStore();
    const tab: any = {
      fullPath: '/home',
      meta: {},
      key: '/home',
      name: 'Home',
      path: '/home',
    };
    const addNewTab = store.addTab(tab);
    expect(store.tabs.length).toBe(1);
    expect(store.tabs[0]).toEqual(addNewTab);
  });

  it('adds a new tab if it does not exist', () => {
    const store = useTabbarStore();
    const newTab: any = {
      fullPath: '/new',
      meta: {},
      name: 'New',
      path: '/new',
    };
    const addNewTab = store.addTab(newTab);
    expect(store.tabs).toContainEqual(addNewTab);
  });

  it('updates an existing tab instead of adding a new one', () => {
    const store = useTabbarStore();
    const initialTab: any = {
      fullPath: '/existing',
      meta: {
        fullPathKey: false,
      },
      name: 'Existing',
      path: '/existing',
      query: {},
    };
    store.addTab(initialTab);
    const updatedTab = { ...initialTab, query: { id: '1' } };
    store.addTab(updatedTab);
    expect(store.tabs.length).toBe(1);
    expect(store.tabs[0]?.query).toEqual({ id: '1' });
  });

  it('收拢当前会话中同一路径留下的旧查询页签', () => {
    const store = useTabbarStore();
    store.addTab({
      fullPath: '/help?doc=one',
      meta: {},
      name: 'Help',
      path: '/help',
    } as any);
    store.addTab({
      fullPath: '/help?doc=two',
      meta: {},
      name: 'Help',
      path: '/help',
    } as any);
    store.addTab({
      fullPath: '/other?doc=one',
      meta: {},
      name: 'Other',
      path: '/other',
    } as any);

    store.addTab({
      fullPath: '/help?doc=three',
      meta: { fullPathKey: false },
      name: 'Help',
      path: '/help',
    } as any);

    expect(store.tabs.map((tab) => tab.key)).toEqual([
      '/other?doc=one',
      '/help',
    ]);
    expect(store.tabs[1]?.fullPath).toBe('/help?doc=three');
  });

  it('uses a page setting to cache a tab and preserves it when the route is re-added', () => {
    const store = useTabbarStore();
    const tab: any = {
      fullPath: '/drama',
      matched: [
        { meta: {}, name: 'BasicLayout', path: '/' },
        { meta: {}, name: 'DramaGroup', path: '/group' },
        { meta: {}, name: 'Drama', path: '/drama' },
      ],
      meta: {},
      name: 'Drama',
      path: '/drama',
    };
    store.addTab(tab);

    store.setPageKeepAlive('/drama', true, false);
    expect(store.cachedTabs).toEqual(new Set(['Drama', 'DramaGroup']));

    store.addTab(tab);
    expect(store.tabs[0]?.meta.keepAlive).toBe(true);
    expect(store.cachedTabs).toEqual(new Set(['Drama', 'DramaGroup']));

    store.setPageKeepAlive('/drama', false, false);
    expect(store.cachedTabs.size).toBe(0);
  });

  it('can override a cached route and restore its route default', () => {
    const store = useTabbarStore();
    const tab: any = {
      fullPath: '/article',
      meta: { keepAlive: true },
      name: 'Article',
      path: '/article',
    };
    store.addTab(tab);

    store.setPageKeepAlive('/article', false, true);
    store.addTab(tab);
    expect(store.tabs[0]?.meta.keepAlive).toBe(false);
    expect(store.cachedTabs.size).toBe(0);

    store.setPageKeepAlive('/article', undefined, true);
    expect(store.tabs[0]?.meta.keepAlive).toBe(true);
    expect(store.cachedTabs).toEqual(new Set(['Article']));
  });

  it('closes all tabs', async () => {
    const store = useTabbarStore();
    store.addTab({
      fullPath: '/home',
      meta: {},
      name: 'Home',
      path: '/home',
    } as any);
    router.replace = vi.fn();

    await store.closeAllTabs(router);

    expect(store.tabs.length).toBe(1);
  });

  it('closes a non-affix tab', () => {
    const store = useTabbarStore();
    const tab: any = {
      fullPath: '/closable',
      meta: {},
      name: 'Closable',
      path: '/closable',
    };
    store.tabs.push(tab);
    store._close(tab);
    expect(store.tabs.length).toBe(0);
  });

  it('does not close an affix tab', () => {
    const store = useTabbarStore();
    const affixTab: any = {
      fullPath: '/affix',
      meta: { affixTab: true },
      name: 'Affix',
      path: '/affix',
    };
    store.tabs.push(affixTab);
    store._close(affixTab);
    expect(store.tabs.length).toBe(1); // Affix tab should not be closed
  });

  it('returns all cache tabs', () => {
    const store = useTabbarStore();
    store.cachedTabs.add('Home');
    store.cachedTabs.add('About');
    expect(store.getCachedTabs).toEqual(['Home', 'About']);
  });

  it('returns all tabs, including affix tabs', () => {
    const store = useTabbarStore();
    const normalTab: any = {
      fullPath: '/normal',
      meta: {},
      name: 'Normal',
      path: '/normal',
    };
    const affixTab: any = {
      fullPath: '/affix',
      meta: { affixTab: true },
      name: 'Affix',
      path: '/affix',
    };
    store.tabs.push(normalTab);
    store.affixTabs.push(affixTab);
    expect(store.getTabs).toContainEqual(normalTab);
    expect(store.affixTabs).toContainEqual(affixTab);
  });

  it('navigates to a specific tab', async () => {
    const store = useTabbarStore();
    const tab: any = { meta: {}, name: 'Dashboard', path: '/dashboard' };

    await store._goToTab(tab, router);

    expect(router.replace).toHaveBeenCalledWith({
      params: {},
      path: '/dashboard',
      query: {},
    });
  });

  it('closes multiple tabs by paths', async () => {
    const store = useTabbarStore();
    store.addTab({
      fullPath: '/home',
      meta: {},
      name: 'Home',
      path: '/home',
    } as any);
    store.addTab({
      fullPath: '/about',
      meta: {},
      name: 'About',
      path: '/about',
    } as any);
    store.addTab({
      fullPath: '/contact',
      meta: {},
      name: 'Contact',
      path: '/contact',
    } as any);

    await store._bulkCloseByKeys(['/home', '/contact']);

    expect(store.tabs).toHaveLength(1);
    expect(store.tabs[0]?.name).toBe('About');
  });

  it('closes all tabs to the left of the specified tab', async () => {
    const store = useTabbarStore();
    store.addTab({
      fullPath: '/home',
      meta: {},
      name: 'Home',
      path: '/home',
    } as any);
    store.addTab({
      fullPath: '/about',
      meta: {},
      name: 'About',
      path: '/about',
    } as any);
    const targetTab: any = {
      fullPath: '/contact',
      meta: {},
      name: 'Contact',
      path: '/contact',
    };
    const addTargetTab = store.addTab(targetTab);
    await store.closeLeftTabs(addTargetTab);

    expect(store.tabs).toHaveLength(1);
    expect(store.tabs[0]?.name).toBe('Contact');
  });

  it('closes all tabs except the specified tab', async () => {
    const store = useTabbarStore();
    store.addTab({
      fullPath: '/home',
      meta: {},
      name: 'Home',
      path: '/home',
    } as any);
    const targetTab: any = {
      fullPath: '/about',
      meta: {},
      name: 'About',
      path: '/about',
    };
    const addTargetTab = store.addTab(targetTab);
    store.addTab({
      fullPath: '/contact',
      meta: {},
      name: 'Contact',
      path: '/contact',
    } as any);

    await store.closeOtherTabs(addTargetTab);

    expect(store.tabs).toHaveLength(1);
    expect(store.tabs[0]?.name).toBe('About');
  });

  it('closes all tabs to the right of the specified tab', async () => {
    const store = useTabbarStore();
    const targetTab: any = {
      fullPath: '/home',
      meta: {},
      name: 'Home',
      path: '/home',
    };
    const addTargetTab = store.addTab(targetTab);
    store.addTab({
      fullPath: '/about',
      meta: {},
      name: 'About',
      path: '/about',
    } as any);
    store.addTab({
      fullPath: '/contact',
      meta: {},
      name: 'Contact',
      path: '/contact',
    } as any);

    await store.closeRightTabs(addTargetTab);

    expect(store.tabs).toHaveLength(1);
    expect(store.tabs[0]?.name).toBe('Home');
  });

  it('closes the tab with the specified key', async () => {
    const store = useTabbarStore();
    const keyToClose = '/about';
    store.addTab({
      fullPath: '/home',
      meta: {},
      name: 'Home',
      path: '/home',
    } as any);
    store.addTab({
      fullPath: keyToClose,
      meta: {},
      name: 'About',
      path: '/about',
    } as any);
    store.addTab({
      fullPath: '/contact',
      meta: {},
      name: 'Contact',
      path: '/contact',
    } as any);

    await store.closeTabByKey(keyToClose, router);

    expect(store.tabs).toHaveLength(2);
    expect(
      store.tabs.find((tab) => tab.fullPath === keyToClose),
    ).toBeUndefined();
  });

  it('refreshes the current tab', async () => {
    const store = useTabbarStore();
    const currentTab: any = {
      fullPath: '/dashboard',
      meta: { name: 'Dashboard' },
      name: 'Dashboard',
      path: '/dashboard',
    };
    router.currentRoute.value = currentTab;

    await store.refresh(router);

    expect(store.excludeCachedTabs.has('Dashboard')).toBe(false);
    expect(store.renderRouteView).toBe(true);
  });

  it('invalidates cached background pages while recreating the current page', async () => {
    const store = useTabbarStore();
    router.currentRoute.value = {
      fullPath: '/dashboard',
      meta: { name: 'Dashboard' },
      name: 'Dashboard',
      path: '/dashboard',
    } as any;
    store.cachedTabs.add('Dashboard');
    store.cachedTabs.add('OrderList');

    await store.invalidateCachedRouteViews(router);

    expect(store.excludeCachedTabs.size).toBe(0);
    expect(store.renderRouteView).toBe(true);
    expect(store.cachedTabs).toEqual(new Set(['Dashboard', 'OrderList']));
  });
});

describe('单页模式',()=>{
  it('移除固定首页和其他缓存，只保留当前的路径和查询参数',()=>{
    setActivePinia(createPinia());
    const store=useTabbarStore();
    const tab=(name:string,affixTab=false)=>({path:'/'+name,fullPath:'/'+name+'?page=3',query:{page:'3'},name,meta:{keepAlive:true,affixTab},matched:[]} as any);
    store.addTab(tab('Home',true));
    store.addTab(tab('Video'));
    store.addTab(tab('Team'));
    store.retainCurrentTab(tab('Team'));
    expect(store.getTabs.map(item=>item.name)).toEqual(['Team']);
    expect(store.getTabs[0]?.query).toEqual({page:'3'});
    expect([...store.cachedTabs]).toEqual(['Team']);
    store.retainCurrentTab(tab('Video'));
    expect(store.getTabs.map(item=>item.name)).toEqual(['Video']);
    expect([...store.cachedTabs]).toEqual(['Video']);
  });
});
