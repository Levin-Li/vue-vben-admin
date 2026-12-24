import { mount } from '@vue/test-utils';

import { describe, expect, it } from 'vitest';

import { VbenTooltip } from '@vben-core/ui/shadcn';

import LayoutSidebar from '../components/layout-sidebar.vue';
import LayoutTabbar from '../components/layout-tabbar.vue';
import VbenLayout from '../vben-layout.vue';

describe('标签栏布局', () => {
  it('在结构定位偏移的基础上保留左右外边距', () => {
    const wrapper = mount(LayoutTabbar, {
      props: {
        height: 40,
        layoutMarginLeft: 200,
        layoutWidthOffset: 200,
        marginLeft: 27,
        marginRight: 12,
      },
    });

    const element = wrapper.element as HTMLElement;
    expect(element.style.marginLeft).toBe('14.1875rem');
    expect(element.style.marginRight).toBe('0.75rem');
    expect(element.style.width).toBe('calc(100% - 14.9375rem)');

    wrapper.unmount();
  });
});

it('侧边导航的标签栏与正文使用相同占位，独立保留标签栏边距', async () => {
  const wrapper = mount(VbenLayout, {
    global: { stubs: { LayoutHeader: true } },
    props: {
      layout: 'header-sidebar-nav', sidebarWidth: 260, sideCollapseWidth: 60,
      sidebarMarginLeft: 6, sidebarMarginRight: 8, sidebarExpandOnHover: true,
      tabbarMarginLeft: 2, tabbarMarginRight: 4,
    },
  });
  const bar = () => wrapper.getComponent(LayoutTabbar);
  function expectOffset(width: number) {
    expect(bar().props('layoutMarginLeft')).toBe(width);
    expect(bar().props('layoutWidthOffset')).toBe(width);
  }
  try {
    expectOffset(274);
    expect((bar().element as HTMLElement).style.marginLeft).toBe('17.25rem');
    expect((bar().element as HTMLElement).style.width).toBe('calc(100% - 17.5rem)');
    await wrapper.setProps({ sidebarCollapse: true });
    expectOffset(74);
    await wrapper.setProps({ sidebarMarginLeft: 10, sidebarMarginRight: 14 });
    expectOffset(84);
    await wrapper.setProps({ sidebarCollapse: false, sidebarExpandOnHover: false });
    const sidebar = wrapper.getComponent(LayoutSidebar);
    sidebar.vm.$emit('update:expandOnHovering', true);
    await wrapper.vm.$nextTick();
    expectOffset(84);
    sidebar.vm.$emit('update:expandOnHovering', false);
    await wrapper.setProps({ sidebarExpandOnHover: true });
    expectOffset(284);
    await wrapper.setProps({ sidebarHidden: true });
    expectOffset(0);
    await wrapper.setProps({ sidebarHidden: false, layout: 'sidebar-nav' });
    expectOffset(0);
    await wrapper.setProps({ layout: 'mixed-nav', sidebarCollapse: false });
    expectOffset(284);
    await wrapper.setProps({ layout: 'header-sidebar-nav', isMobile: true });
    expectOffset(0);
  } finally { wrapper.unmount(); }
});

it.each(['header-sidebar-nav', 'mixed-nav'] as const)('%s 仅在桌面通栏与可见菜单之间消除接缝', async (layout) => {
  const wrapper = mount(VbenLayout, {
    global: { stubs: { LayoutHeader: true } },
    props: {
      layout, sidebarMarginLeft: 9, sidebarMarginTop: 7, sidebarMarginRight: 11,
      headerMarginLeft: 1, headerMarginTop: 5, headerMarginBottom: 3, headerHeight: 50,
      sidebarRadiusTopLeft: 4, sidebarRadiusTopRight: 6, sidebarRadiusBottomLeft: 8,
      headerRadiusBottomLeft: 6, headerRadiusTopLeft: 8,
    },
  });
  const header = () => wrapper.getComponent({ name: 'LayoutHeader' }).props();
  const sidebar = () => wrapper.getComponent(LayoutSidebar).props();
  try {
    expect(header()).toMatchObject({ marginLeft: 9, radiusBottomLeft: 0, radiusTopLeft: 8 });
    expect(sidebar()).toMatchObject({ offsetTop: 55, marginTop: 0, radiusTopLeft: 0, radiusTopRight: 0, radiusBottomLeft: 8 });
    await wrapper.setProps({ sidebarHidden: true });
    expect(header()).toMatchObject({ marginLeft: 1, radiusBottomLeft: 6 });
    await wrapper.setProps({ sidebarHidden: false, layout: 'sidebar-nav' });
    expect(header()).toMatchObject({ marginLeft: 1, radiusBottomLeft: 6 });
    expect(sidebar()).toMatchObject({ marginTop: 7, radiusTopLeft: 4, radiusTopRight: 6 });
  } finally { wrapper.unmount(); }
});

it.each(['sidebar-mixed-nav', 'header-mixed-nav'] as const)(
  '%s 固定顶栏与标签栏跟随两列菜单真实占位',
  async (layout) => {
    const wrapper = mount(VbenLayout, {
      global: { stubs: { LayoutHeader: true } },
      props: {
        layout,
        sidebarExpandOnHover: true,
        sidebarMixedWidth: 80,
        sidebarWidth: 260,
        sidebarExtraVisible: true,
        sidebarExtraMenuVisible: true,
        sidebarExtraCollapsedWidth: 60,
        sidebarMarginLeft: 6,
        sidebarMarginRight: 8,
        sidebarMixedMenuGap: 1,
      },
    });
    function check(offset: number) {
      const header = wrapper.getComponent(LayoutTabbar).element.parentElement!;
      expect(header.style.left).toBe(`${offset / 16}rem`);
      expect(header.style.width).toBe(`calc(100% - ${offset / 16}rem)`);
      expect(wrapper.getComponent(LayoutTabbar).props('layoutMarginLeft')).toBe(0);
    }
    try {
      check(355);
      await wrapper.setProps({ sidebarExtraCollapse: true });
      check(155);
      await wrapper.setProps({ sidebarMixedMenuGap: 0, sidebarMarginLeft: 10, sidebarMarginRight: 14 });
      check(164);
      await wrapper.setProps({ sidebarExtraMenuVisible: false });
      check(104);
      await wrapper.setProps({ sidebarExtraVisible: false, sidebarExtraMenuVisible: true });
      check(104);
      await wrapper.setProps({ sidebarExtraVisible: true, sidebarMixedMenuGap: 7, sidebarExpandOnHover: false });
      wrapper.getComponent(LayoutSidebar).vm.$emit('update:expandOnHovering', true);
      await wrapper.vm.$nextTick();
      check(171);
      await wrapper.setProps({ sidebarHidden: true });
      expect(wrapper.getComponent(LayoutTabbar).element.parentElement!.style.width).toBe('100%');
    } finally { wrapper.unmount(); }
  },
);

it('侧栏布局默认透明，允许显式设置内容底色', async () => {
  const wrapper = mount(VbenLayout, {
    global: { stubs: { LayoutHeader: true } },
    slots: { content: '<article style="background-color: white">统计卡片</article>' },
  });
  try {
    for (const layout of ['header-sidebar-nav', 'mixed-nav', 'sidebar-mixed-nav', 'header-mixed-nav'] as const) {
      await wrapper.setProps({ layout });
      expect(wrapper.get('main').element.style.backgroundColor).toBe('transparent');
      await wrapper.setProps({ contentBackgroundColor: 'red' });
      expect(wrapper.get('main').element.style.backgroundColor).toBe('red');
      await wrapper.setProps({ contentBackgroundColor: 'transparent' });
      expect(wrapper.get('article').element.style.backgroundColor).toBe('white');
    }
  } finally { wrapper.unmount(); }
});

it('菜单开关跟随实际折叠状态，延迟提示下一步动作', async () => {
  const wrapper = mount(VbenLayout, {
    props: { layout: 'sidebar-nav', sidebarCollapse: true },
  });
  try {
    const toggle = () => wrapper.get('.sidebar-switch');
    expect(toggle().attributes('aria-expanded')).toBe('false');
    expect(wrapper.getComponent(VbenTooltip).props('delayDuration')).toBe(600);
    expect(toggle().attributes('aria-label')).toBe('展开菜单');
    await wrapper.setProps({ sidebarCollapse: false });
    expect(toggle().attributes('aria-expanded')).toBe('true');
    expect(toggle().attributes('aria-label')).toBe('折叠菜单');
  } finally { wrapper.unmount(); }
});
