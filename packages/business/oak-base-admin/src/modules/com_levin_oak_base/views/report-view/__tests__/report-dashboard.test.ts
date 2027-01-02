import { reactive } from 'vue';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dashboardError,
  displayDashboard,
  dashboardMenus,
  tabSurface,
} from '../report-dashboard';
import { createReportRuntime, type ReportRuntimePage } from '../report-runtime';
import DashboardEditor from '../../report-center/report-dashboard-editor.vue';
import { newReportDesign } from '../../report-center/report-design';
import Toolbar from '../report-dashboard-toolbar.vue';

vi.mock('vue-router', () => ({ useRouter: () => ({}) }));
vi.mock('@vben/runtime/stores', () => ({
  useAccessStore: () => ({ accessMenus: [] }),
}));
const board = {
  theme: 'NIGHT' as const,
  refreshSeconds: 30,
  rotateSeconds: 5,
  tabs: [
    { title: '销售', componentIds: ['a'] },
    { title: '经营', componentIds: ['b'] },
  ],
};
const page: ReportRuntimePage = {
  title: '分析',
  background: {},
  layout: 'GRID',
  parameters: [],
  dashboard: board,
  components: ['a', 'b', 'shared'].map((id) => ({
    id,
    title: id,
    type: 'TABLE',
    columns: ['数量'],
    position: { x: 0, y: 0, width: 4, height: 4 },
  })),
};
describe('大屏展示边界', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('轮播勾选展开，默认关闭，切换不清空名称和间隔', async () => {
    const design = reactive(newReportDesign('看板'));
    const wrapper = mount(DashboardEditor, { props: { design, disabled: false } });
    try {
      expect(wrapper.find('summary').exists()).toBe(false);
      expect(wrapper.text()).toBe('大屏幕轮播');
      expect(wrapper.get('strong').classes()).toContain('text-muted-foreground');
      const toggle = wrapper.get('input[type="checkbox"]');
      expect(design.dashboard).toBeUndefined();
      expect(wrapper.find('fieldset').exists()).toBe(false);
      expect(toggle.attributes('disabled')).toBeUndefined();
      await toggle.setValue(true);
      expect(wrapper.get('strong').classes()).not.toContain('text-muted-foreground');
      expect(wrapper.findAll('input[type="number"]').map(item => (item.element as HTMLInputElement).value)).toEqual(['30','10']);
      const add = () => wrapper.findAll('button').find(item => item.text() === '添加轮播页')!.trigger('click');
      await add();
      await add();
      await wrapper.get('[aria-label="轮播页名称 1"]').setValue('总览');
      await wrapper.findAll('input[type="number"]')[1]!.setValue('15');
      expect(design.dashboard?.tabsEnabled).toBe(true);
      await toggle.setValue(false);
      expect(design.dashboard?.tabs[0]?.title).toBe('总览');
      expect(wrapper.find('fieldset').exists()).toBe(false);
      await toggle.setValue(true);
      expect((wrapper.get('[aria-label="轮播页名称 1"]').element as HTMLInputElement).value).toBe('总览');
      expect(design.dashboard?.rotateSeconds).toBe(15);
      await toggle.setValue(false);
      expect(design.dashboard?.tabsEnabled).toBe(false);
    } finally { wrapper.unmount(); }
  });
  it('旧报表已有页签时自动展开，查看时不回写开关', () => {
    const design = newReportDesign('旧看板');
    design.dashboard = { ...board, links: [] };
    const wrapper = mount(DashboardEditor, { props: { design, disabled: true } });
    try {
      const toggle = wrapper.get('input[type="checkbox"]').element as HTMLInputElement;
      expect(toggle.checked).toBe(true);
      expect(toggle.disabled).toBe(true);
      expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined();
      expect(design.dashboard.tabsEnabled).toBeUndefined();
    } finally { wrapper.unmount(); }
  });
  it('明确开启后每个授权图表一屏，排除查询来源、装饰与两类无权组件', () => {
    const auto: ReportRuntimePage = {
      ...page, dashboard:{...board,tabsEnabled:true,tabs:[],rotateSeconds:10},
      components:[
        ...page.components,
        {...page.components[0]!,id:'input',queryOnly:true},
        {...page.components[0]!,id:'secret',outputRestricted:true},
        {...page.components[0]!,id:'header',type:'DECORATION'},
      ],
    };
    const visible = displayDashboard(auto,id => id==='shared');
    expect(visible?.tabs.map(tab => tab.componentIds)).toEqual([['a'],['b']]);
    expect(visible?.rotateSeconds).toBe(10);
    expect(tabSurface(auto,1,visible).components.map(c=>c.id)).toEqual(['b']);
    const last = displayDashboard(auto,id => id!=='a');
    expect(last?.rotateSeconds).toBe(0);
    expect(tabSurface(auto,1,last).components.map(c=>c.id)).toEqual(['a']);
    expect(tabSurface(auto,0,displayDashboard(auto,()=>true)).components).toEqual([]);
    expect(auto.dashboard?.tabs).toEqual([]);
    expect(auto.dashboard?.rotateSeconds).toBe(10);
  });

  it('旧版和关闭时不自动分屏，自定义单页不轮播，零间隔仍可手动切换', () => {
    const legacy = {...page,dashboard:{...board,tabs:[],rotateSeconds:0}};
    expect(displayDashboard(legacy)?.tabs).toEqual([]);
    expect(tabSurface(legacy,0)).toBe(legacy);
    const off = {...page,dashboard:{...board,tabsEnabled:false}};
    expect(displayDashboard(off)).toMatchObject({tabs:[],rotateSeconds:0,refreshSeconds:30});
    expect(tabSurface(off,0)).toBe(off);
    const single = {...page,dashboard:{...board,tabsEnabled:true,tabs:board.tabs.slice(0,1)}};
    expect(displayDashboard(single)?.rotateSeconds).toBe(0);
    expect(tabSurface(single,0).components.map(c=>c.id)).toEqual(['a','b','shared']);
    const manual = {...legacy,dashboard:{...legacy.dashboard,tabsEnabled:true}};
    expect(displayDashboard(manual)?.rotateSeconds).toBe(0);
    expect(tabSurface(manual,1).components.map(c=>c.id)).toEqual(['b']);
    for(const tabs of [[],board.tabs.slice(0,1)]) {
      expect(dashboardError({...board,tabs,rotateSeconds:10},new Set(['a']))).toBe('');
      expect(dashboardError({...board,tabs,rotateSeconds:4},new Set(['a']))).toBeTruthy();
    }
  });

  it('配置区只保留主题、间隔和页签，编辑时不清空原有链接', async () => {
    const design = newReportDesign('销售');
    design.dashboard = { ...board, tabsEnabled: true, tabs: [], links: ['/clob/V1/Customer'] };
    const wrapper = mount(DashboardEditor, { props: { design, disabled: false } });
    try {
      expect(wrapper.text()).not.toContain('关联报表和业务页面');
      expect(wrapper.find('select[multiple]').exists()).toBe(false);
      expect(wrapper.findAll('input[type="number"]')).toHaveLength(2);
      await wrapper.get('select').setValue('OCEAN');
      expect(design.dashboard.theme).toBe('OCEAN');
      expect(design.dashboard.links).toEqual(['/clob/V1/Customer']);
    } finally { wrapper.unmount(); }
  });

  it('只展示本页和共享组件，定时刷新也不请求不可见或无权组件', async () => {
    expect(tabSurface(page, 1).components.map((c) => c.id)).toEqual([
      'b',
      'shared',
    ]);
    const query = vi.fn(async () => ({ rows: [], hasMore: false }));
    const runtime = createReportRuntime(
      {
        ...page,
        components: page.components.map((c) => ({
          ...c,
          outputRestricted: c.id === 'shared',
        })),
      },
      query,
    );
    await runtime.refresh({});
    query.mockClear();
    await runtime.refreshVisible(new Set(['b', 'shared']));
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('b', {});
    runtime.dispose();
    await runtime.refreshVisible(new Set(['a']));
    expect(query).toHaveBeenCalledTimes(1);
  });
  it('外链、附加参数和未登记的业务路径均不可作为菜单跳转', () => {
    expect([
      ...dashboardMenus([
        { path: '/clob/V1/Customer' },
        { path: '/clob/V1/Customer?q=1' },
        { path: 'https://untrusted.invalid' },
        { path: '/clob/V1/../secret' },
      ]).keys(),
    ]).toEqual(['/clob/V1/Customer']);
  });
  it('检查间隔及页签引用', () => {
    expect(dashboardError(board, new Set(['a', 'b']))).toBe('');
    expect(dashboardError(board, new Set(['b']))).toBeTruthy();
    expect(
      dashboardError({ ...board, refreshSeconds: 2 }, new Set(['a', 'b'])),
    ).toBeTruthy();
  });
  it('轮播在进行查询、用户暂停和卸载后停止', async () => {
    vi.useFakeTimers();
    const wrapper = mount(Toolbar, {
      props: { board, index: 0, busy: true, allowLinks: false },
    });
    vi.advanceTimersByTime(5000);
    expect(wrapper.emitted('tab')).toBeUndefined();
    await wrapper.setProps({ busy: false });
    vi.advanceTimersByTime(30000);
    expect(wrapper.emitted('tab')?.[0]).toEqual([1]);
    expect(wrapper.emitted('refresh')).toHaveLength(1);
    await wrapper.findAll('button').at(-1)!.trigger('click');
    vi.advanceTimersByTime(30000);
    expect(wrapper.emitted('refresh')).toHaveLength(1);
    wrapper.unmount();
  });
});
