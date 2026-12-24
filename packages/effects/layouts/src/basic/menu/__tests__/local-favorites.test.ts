import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LocalFavorites from '../local-favorites.vue';

const menus = [
  {
    name: '分组',
    path: '/group',
    children: [
      { name: '页面一', path: '/one' },
      { name: '页面二', path: '/two' },
    ],
  },
];

// 收藏必须遵循当前用户、租户及授权菜单边界。
describe('本地菜单收藏', () => {
  beforeEach(() => localStorage.clear());

  it.each(['vben-menu-item', 'vben-sub-menu-content'])('空提示跟随一级菜单 %s 实际高度变化', async (menuClass) => {
    let resizeCallback: (() => void) | undefined;
    const original = globalThis.ResizeObserver;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resizeCallback = callback;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    const sidebar = document.createElement('aside');
    const container = document.createElement('div');
    const menuItem = document.createElement('div');
    let height = 42;
    menuItem.className = menuClass;
    Object.defineProperty(menuItem, 'offsetHeight', { get: () => height });
    menuItem.getBoundingClientRect = () => ({ height: height * 4 }) as DOMRect;
    sidebar.append(container, menuItem);
    document.body.append(sidebar);
    const wrapper = mount(LocalFavorites, {
      attachTo: container,
      props: { activePath: '/one', menus, tenantId: 't1', userId: 'u1' },
    });
    await wrapper.vm.$nextTick();
    expect(wrapper.get('.local-favorites').attributes('style')).toContain(
      '--favorite-menu-height: 2.625rem',
    );
    height = 54;
    resizeCallback?.();
    await wrapper.vm.$nextTick();
    expect(wrapper.get('.local-favorites').attributes('style')).toContain(
      '--favorite-menu-height: 3.375rem',
    );
    wrapper.unmount();
    sidebar.remove();
    vi.stubGlobal('ResizeObserver', original);
  });

  it('保存、恢复及取消收藏，并隔离用户和租户', async () => {
    const props = { activePath: '/one', menus, tenantId: 't1', userId: 'u1' };
    const wrapper = mount(LocalFavorites, { props });
    await wrapper.get('[aria-label="收藏当前页"]').trigger('click');
    expect(
      wrapper.get('.local-favorites__item').attributes('draggable'),
    ).toBeUndefined();
    expect(wrapper.find('.local-favorites__grip').exists()).toBe(false);
    expect(wrapper.find('[aria-label="取消收藏页面一"]').exists()).toBe(true);
    expect(wrapper.get('.local-favorites__item').classes()).toContain(
      'is-active',
    );
    wrapper.unmount();
    const restored = mount(LocalFavorites, { props });
    expect(restored.find('[aria-label="取消收藏页面一"]').exists()).toBe(true);
    await restored.setProps({ userId: 'u2' });
    expect(restored.find('[aria-label="取消收藏页面一"]').exists()).toBe(false);
    await restored.setProps({ userId: 'u1', tenantId: 't2' });
    expect(restored.find('[aria-label="取消收藏页面一"]').exists()).toBe(false);
    await restored.setProps({ tenantId: 't1' });
    await restored.get('[aria-label="取消收藏页面一"]').trigger('click');
    expect(restored.find('[aria-label="取消收藏页面一"]').exists()).toBe(false);
    restored.unmount();
  });

  it('保留旧版收藏并在本地编辑名称，留空恢复原名称', async () => {
    const props = { activePath: '/one', menus, tenantId: 't1', userId: 'u1' };
    localStorage.setItem(
      'levin:menu-favorites:v1:t1:u1',
      JSON.stringify(['/one']),
    );
    const wrapper = mount(LocalFavorites, { props, attachTo: document.body });
    await wrapper.get('[aria-label="编辑页面一收藏名称"]').trigger('click');
    await wrapper.get('input').setValue('常用页面');
    await wrapper.get('[aria-label="保存收藏名称"]').trigger('click');
    expect(wrapper.get('.local-favorites__link').text()).toBe('常用页面');
    expect(
      JSON.parse(localStorage.getItem('levin:menu-favorites:v1:t1:u1')!),
    ).toEqual(['/one']);
    wrapper.unmount();
    const restored = mount(LocalFavorites, { props });
    expect(restored.get('.local-favorites__link').text()).toBe('常用页面');
    await restored.get('[aria-label="编辑常用页面收藏名称"]').trigger('click');
    await restored.get('input').setValue('');
    await restored.get('[aria-label="保存收藏名称"]').trigger('click');
    expect(restored.get('.local-favorites__link').text()).toBe('页面一');
    restored.unmount();
  });

  it('权限收回后隐藏收藏，并支持键盘可用的顺序调整', async () => {
    const wrapper = mount(LocalFavorites, {
      props: { activePath: '/one', menus, tenantId: 't1', userId: 'u1' },
    });
    await wrapper.get('[aria-label="收藏当前页"]').trigger('click');
    await wrapper.setProps({ activePath: '/two' });
    await wrapper.get('[aria-label="收藏当前页"]').trigger('click');
    await wrapper.get('[aria-label="上移页面二"]').trigger('click');
    expect(
      wrapper.findAll('.local-favorites__link').map((item) => item.text()),
    ).toEqual(['页面二', '页面一']);
    await wrapper.setProps({ menus: [{ name: '页面二', path: '/two' }] });
    expect(
      wrapper.findAll('.local-favorites__link').map((item) => item.text()),
    ).toEqual(['页面二']);
    wrapper.unmount();
  });
});
