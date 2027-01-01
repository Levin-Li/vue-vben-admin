import { reactive } from 'vue';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dashboardError,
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
  it('页签默认关闭，可先配置，切换不清空名称和间隔', async () => {
    const design = reactive(newReportDesign('看板'));
    const wrapper = mount(DashboardEditor, { props: { design, disabled: false } });
    try {
      const toggle = wrapper.get('input[type="checkbox"]');
      expect((toggle.element as HTMLInputElement).checked).toBe(false);
      expect(design.dashboard).toBeUndefined();
      const add = () => wrapper.findAll('button').find(item => item.text() === '添加页签')!.trigger('click');
      await add();
      await add();
      await wrapper.get('[aria-label="页签名称 1"]').setValue('总览');
      await wrapper.findAll('input[type="number"]')[1]!.setValue('10');
      expect(design.dashboard?.tabsEnabled).toBe(false);
      await toggle.setValue(true);
      expect(design.dashboard?.tabsEnabled).toBe(true);
      await toggle.setValue(false);
      expect(design.dashboard?.tabs[0]?.title).toBe('总览');
      expect(design.dashboard?.rotateSeconds).toBe(10);
      expect(design.dashboard?.tabsEnabled).toBe(false);
    } finally { wrapper.unmount(); }
  });
  it('配置区只保留主题、间隔和页签，编辑时不清空原有链接', async () => {
    const design = newReportDesign('销售');
    design.dashboard = { ...board, tabs: [], links: ['/clob/V1/Customer'] };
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
