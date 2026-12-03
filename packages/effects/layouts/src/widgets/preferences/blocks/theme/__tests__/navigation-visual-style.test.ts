import { mount } from '@vue/test-utils';

import { describe, expect, it } from 'vitest';

import NavigationVisualStyle from '../navigation-visual-style.vue';

describe('独立渐变设置', () => {
  it('关闭时隐藏区域控件，开启时显示并保留原开关', async () => {
    const wrapper = mount(NavigationVisualStyle, {
      props: {
        navigationGradientEnabled: false,
        navigationGradientSidebarEnabled: true,
        navigationGradientEndColor: '#fff4f5',
      },
    });
    expect(wrapper.text()).toContain('开启渐变');
    expect(wrapper.find('[aria-label="侧边栏渐变"]').exists()).toBe(false);
    await wrapper.setProps({ navigationGradientEnabled: true });
    expect(wrapper.find('[aria-label="侧边栏渐变"]').exists()).toBe(true);
    await wrapper.setProps({ navigationGradientEnabled: false });
    expect(wrapper.find('[aria-label="侧边栏渐变"]').exists()).toBe(false);
    expect(wrapper.props('navigationGradientSidebarEnabled')).toBe(true);
  });

  it('开启后显示颜色与区域设置', async () => {
    const wrapper = mount(NavigationVisualStyle, {
      props: {
        navigationGradientEndColor: '#fff4f5',
        navigationGradientTransitionColor: '#f1efff',
        navigationGradientTransitionColorEnabled: false,
        navigationGradientEnabled: true,
      },
    });

    expect(wrapper.text()).toContain('起始色');
    expect(wrapper.text()).toContain('表格');
    expect(wrapper.text()).toContain('过渡色');
    expect(wrapper.find('[aria-label="过渡色"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="最终色"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="表头渐变"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="工具栏渐变"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="整个表格渐变"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="表行渐变"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="侧边栏渐变"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="顶栏渐变"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="标签栏渐变"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="查询面板渐变"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="新增表单渐变"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="编辑表单渐变"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="详情表单渐变"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('工具栏表头整表');
    expect(
      wrapper.find('[aria-label="过渡色"]').attributes('disabled'),
    ).toBeUndefined();
    await wrapper.find('[aria-label="过渡色"]').trigger('click');
    await wrapper.find('[aria-label="起始色"]').trigger('click');
    expect(
      wrapper.emitted('update:navigationGradientTransitionColorEnabled'),
    ).toEqual([[true]]);
    expect(
      wrapper.emitted('update:navigationGradientStartColorEnabled'),
    ).toEqual([[true]]);
    expect(wrapper.emitted('openColorSettings')).toEqual([
      ['gradientTransition'],
      ['gradientStart'],
    ]);
  });
});
