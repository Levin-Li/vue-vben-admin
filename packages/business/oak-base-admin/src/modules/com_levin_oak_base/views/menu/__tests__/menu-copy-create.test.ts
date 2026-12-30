import { flushPromises, shallowMount } from '@vue/test-utils';

import { expect, it, vi } from 'vitest';

import MenuFormDrawer from '../menu-form-drawer.vue';
import { copyMenuFormRecord } from '../menu-tree-utils';

const create = vi.hoisted(() => vi.fn());
vi.mock('../../../api/menu-service', () => ({
  menuService: { create, clearCache: vi.fn() },
}));
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({ userInfo: {} }),
}));
vi.mock('@levin/admin-framework/framework-commons/app/options', () => ({
  getEnabledFrontendModules: () => [],
}));
vi.mock(
  '@levin/admin-framework/framework-commons/shared/user-identity',
  () => ({
    isSuperAdminUser: () => true,
  }),
);
vi.mock('../fixed-query-editor.vue', () => ({ default: {} }));
vi.mock('../menu-icon-picker.vue', () => ({ default: {} }));

it('复制保留菜单标签并修改路径与内部标识，确认后携带权限、按钮及展示设置创建新菜单', async () => {
  const config = {
    label: '成员管理',
    parentId: 'group',
    moduleId: 'base',
    viewPath: 'users/index',
    pageType: 'LocalPage',
    pageTitle: '成员',
    pageDescription: '成员列表',
    enable: false,
    editable: false,
    publicAccess: false,
    orderCode: 0,
    requireAuthorizations: ['users:view'],
    opButtonList: [
      { opName: 'edit', disabled: true, requireAuthorizations: ['users:edit'] },
    ],
    displaySettings: { query: { autoSearch: false } },
    params: { enabled: false },
    paramsEditor: '{}',
  };
  const source = {
    ...config,
    id: 'old',
    optimisticLock: 2,
    path: '/users',
    name: 'users',
  };
  const record = copyMenuFormRecord(source);
  const wrapper = shallowMount(MenuFormDrawer, {
    props: {
      record,
      open: false,
      menuTree: [],
      pageTypeOptions: [],
      actionTypeOptions: [],
    },
    global: {
      stubs: {
        AButton: { template: '<button><slot /></button>' },
        ADrawer: { template: '<div><slot name="footer" /></div>' },
      },
    },
  });
  try {
    await wrapper.setProps({ open: true });
    expect(create).not.toHaveBeenCalled();
    await wrapper.get('button[type=primary]').trigger('click');
    await flushPromises();
    expect(create).toHaveBeenCalledOnce();
    const payload = create.mock.calls[0]![0];
    expect(payload).toMatchObject({
      ...config,
      path: record.path,
      name: record.name,
    });
    expect(payload).not.toHaveProperty('id');
    expect(payload).not.toHaveProperty('optimisticLock');
    payload.opButtonList[0].requireAuthorizations.push('extra');
    payload.displaySettings.query.autoSearch = true;
    expect(source.opButtonList[0]!.requireAuthorizations).toEqual([
      'users:edit',
    ]);
    expect(source.displaySettings.query.autoSearch).toBe(false);
  } finally {
    wrapper.unmount();
  }
});
