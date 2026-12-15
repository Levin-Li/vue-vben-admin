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

  it('放大后按设计宽度限制拖动范围和键盘步长', async () => {
    const root = document.documentElement;
    const original = root.style.zoom;
    root.style.zoom = '2';
    const wrapper = mount(LayoutSidebar, {
      props: {
        extraWidth: 400,
        headerHeight: 100,
        resizable: true,
        theme: 'light',
        themeSub: 'light',
        width: 478,
      },
      global: { stubs: { VbenScrollbar: true } },
    });
    try {
      const handle = wrapper.get('[role="separator"]');
      expect(handle.attributes('aria-valuenow')).toBe('478');
      await handle.trigger('keydown', { key: 'ArrowRight' });
      await handle.trigger('keydown', { key: 'ArrowLeft' });
      await wrapper.setProps({ width: 161 });
      await handle.trigger('keydown', { key: 'ArrowLeft' });
      expect(wrapper.emitted('resize')).toEqual([[480], [468], [160]]);
    } finally {
      wrapper.unmount();
      root.style.zoom = original;
    }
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
      'left: 5.0625rem',
    );
    await wrapper.setProps({ extraGap: 0 });
    expect(wrapper.get('.layout-sidebar-extra').attributes('style')).toContain(
      'left: 5rem',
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
