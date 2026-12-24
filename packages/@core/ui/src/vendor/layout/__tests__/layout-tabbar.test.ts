import { mount } from '@vue/test-utils';

import { describe, expect, it } from 'vitest';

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
    expectOffset(260);
    await wrapper.setProps({ layout: 'header-sidebar-nav', isMobile: true });
    expectOffset(0);
  } finally { wrapper.unmount(); }
});
