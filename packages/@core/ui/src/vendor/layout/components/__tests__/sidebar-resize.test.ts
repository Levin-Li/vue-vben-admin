import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import LayoutSidebar from '../layout-sidebar.vue';

// 验证键盘调整与边界，确保无需鼠标也能操作侧栏宽度。
describe('侧栏宽度调整', () => {
  it('支持方向键调整并限制最大宽度', async () => {
    const wrapper = mount(LayoutSidebar, {
      props: {
        extraWidth: 200,
        headerHeight: 50,
        resizable: true,
        theme: 'light',
        themeSub: 'light',
        width: 478,
      },
      global: { stubs: { VbenScrollbar: true } },
    });
    const handle = wrapper.get('[role="separator"]');
    await handle.trigger('keydown', { key: 'ArrowRight' });
    expect(wrapper.emitted('resize')).toEqual([[480]]);
    await handle.trigger('keydown', { key: 'ArrowLeft' });
    expect(wrapper.emitted('resize')?.[1]).toEqual([468]);
    wrapper.unmount();
  });

  it('折叠时隐藏调整柄', () => {
    const wrapper = mount(LayoutSidebar, {
      props: {
        collapse: true,
        extraWidth: 200,
        headerHeight: 50,
        resizable: true,
        theme: 'light',
        themeSub: 'light',
        width: 60,
      },
      global: { stubs: { VbenScrollbar: true } },
    });
    expect(wrapper.find('[role="separator"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('双列菜单默认紧邻，也支持设置为零间距', async () => {
    const wrapper = mount(LayoutSidebar, {
      props: {
        extraVisible: true,
        extraWidth: 200,
        headerHeight: 50,
        isSidebarMixed: true,
        theme: 'dark',
        themeSub: 'dark',
        width: 80,
      },
      global: { stubs: { VbenScrollbar: true } },
    });
    expect(wrapper.get('aside').classes()).toContain('is-sidebar-mixed');
    expect(wrapper.get('.layout-sidebar-extra').attributes('style')).toContain(
      'left: 81px',
    );
    await wrapper.setProps({ extraGap: 0 });
    expect(wrapper.get('.layout-sidebar-extra').attributes('style')).toContain(
      'left: 80px',
    );
    wrapper.unmount();
  });

  it('浅色侧栏支持自定义菜单背景', () => {
    const wrapper = mount(LayoutSidebar, {
      props: {
        extraWidth: 200,
        headerHeight: 50,
        menuBackgroundColor: '216 58% 94%',
        theme: 'light',
        themeSub: 'light',
        width: 220,
      },
      global: { stubs: { VbenScrollbar: true } },
    });
    expect(wrapper.get('aside').attributes('style')).toContain(
      '--sidebar-menu-background-color: 216 58% 94%',
    );
    wrapper.unmount();
  });
});
