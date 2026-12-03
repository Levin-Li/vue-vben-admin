import { mount } from '@vue/test-utils';
import { h, nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VbenHoverCard } from '@vben-core/ui/shadcn';
import Menu from '../components/menu.vue';
import SubMenu from '../sub-menu.vue';

afterEach(() => vi.useRealTimers());

describe('折叠菜单浮出层', () => {
  it('悬停时打开、离开后关闭并使用 8px 偏移', async () => {
    vi.useFakeTimers();
    const wrapper = mount(Menu, {
      props: { mode: 'vertical', collapse: true },
      slots: {
        default: () =>
          h(SubMenu, {
            menu: {
              name: '分组',
              path: '/group',
              children: [{ name: '页面', path: '/page' }],
            },
          }),
      },
    });
    const popup = wrapper.getComponent(VbenHoverCard);
    expect(popup.props('open')).toBe(false);
    expect(popup.props('contentProps')).toMatchObject({
      side: 'right',
      sideOffset: 8,
    });
    await wrapper.get('li.vben-sub-menu').trigger('mouseenter');
    vi.advanceTimersByTime(300);
    await nextTick();
    expect(popup.props('open')).toBe(true);
    await wrapper.get('li.vben-sub-menu').trigger('mouseleave');
    vi.advanceTimersByTime(300);
    await nextTick();
    expect(popup.props('open')).toBe(false);
    wrapper.unmount();
  });

  it('水平导航保持原有 5px 偏移', () => {
    const wrapper = mount(Menu, {
      props: { mode: 'horizontal' },
      slots: {
        default: () =>
          h(SubMenu, {
            menu: {
              name: '分组',
              path: '/group',
              children: [{ name: '页面', path: '/page' }],
            },
          }),
      },
    });
    expect(
      wrapper.getComponent(VbenHoverCard).props('contentProps'),
    ).toMatchObject({
      side: 'bottom',
      sideOffset: 5,
    });
    wrapper.unmount();
  });
});
