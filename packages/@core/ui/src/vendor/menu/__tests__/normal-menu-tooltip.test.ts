import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { VbenTooltip } from '@vben-core/ui/shadcn';
import NormalMenu from '../components/normal-menu/normal-menu.vue';

describe('图标菜单名称提示', () => {
  const menus = [{ path: '/work', name: '工作区', icon: 'lucide:star' }];
  it('收起时显示图标并提供即时提示与无障碍名称', () => {
    const wrapper = mount(NormalMenu, {
      props: { collapse: true, menus, theme: 'dark' },
    });
    expect(wrapper.get('li').attributes('aria-label')).toBe('工作区');
    const tooltip = wrapper.getComponent(VbenTooltip);
    expect(tooltip.props('delayDuration')).toBe(0);
    expect(tooltip.props('side')).toBe('right');
    expect(wrapper.find('.vben-normal-menu__name').exists()).toBe(false);
    wrapper.unmount();
  });
  it('展开时直接显示名称且不增加提示', () => {
    const wrapper = mount(NormalMenu, {
      props: { collapse: false, menus, theme: 'dark' },
    });
    expect(wrapper.findComponent(VbenTooltip).exists()).toBe(false);
    expect(wrapper.get('.vben-normal-menu__name').text()).toBe('工作区');
    wrapper.unmount();
  });
});
