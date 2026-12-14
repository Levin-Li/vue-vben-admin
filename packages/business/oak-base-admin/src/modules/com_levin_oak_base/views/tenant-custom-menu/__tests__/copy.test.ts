import { flushPromises, mount } from '@vue/test-utils';

import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { createPinia } from 'pinia';
import { afterEach, expect, it, vi } from 'vitest';

import { tenantCustomMenuService as service } from '../../../api/tenant-custom-menu-service';
import MenuPage from '../index.vue';

const access = vi.hoisted(() => ({ create: true }));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({
  useRbacAccess: () => ({
    hasPermission: (codes: string[]) =>
      String(codes).includes('新增')
        ? access.create
        : !String(codes).includes('更新') || !access.create,
  }),
}));
vi.mock('@levin/admin-framework/framework-commons/app/api/request', () => ({
  requestClient: { get: vi.fn(async () => ({})) },
  baseRequestClient: { get: vi.fn(async () => ({})) },
}));
vi.mock('@levin/admin-framework/framework-commons/runtime', () => ({
  requestClient: { get: vi.fn(async () => []) },
}));
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => ({
    path: '/test',
    fullPath: '/test',
    matched: [],
    meta: {},
    query: {},
  }),
  useRouter: () => ({ push: vi.fn() }),
}));
const record = {
  tenantId: 't',
  id: 'old',
  name: '原菜单',
  editable: false,
  enable: false,
  orderCode: 0,
  optimisticLock: 9,
  creator: 'a',
  itemList: [{ label: '组', children: [{ label: '子菜单' }] }],
};
function render() {
  vi.spyOn(service, 'list').mockResolvedValue({ items: [record], total: 1 });
  return mount(MenuPage, {
    global: {
      plugins: [createPinia()],
      stubs: {
        Page: { template: '<div><slot /></div>' },
        WorkflowCrudEntry: {
          inheritAttrs: false,
          template: '<slot :supported="false" :canOpen="() => false" />',
        },
        ATable: {
          inheritAttrs: false,
          data: () => ({ record }),
          template:
            '<slot name="bodyCell" :column="{ key: \'__actions\' }" :record="record" />',
        },
      },
    },
  });
}
afterEach(() => {
  vi.restoreAllMocks();
});
it.each([true, false])('复制与新增共用权限 %s', async (allowed) => {
  access.create = allowed;
  const create = vi.spyOn(service, 'create').mockResolvedValue('new');
  const wrapper = render();
  try {
    await flushPromises();
    const button = (label: string) =>
      wrapper
        .findAll('button')
        .find((b) => b.text().replaceAll(' ', '') === label);
    expect(Boolean(button('新增'))).toBe(allowed);
    expect(Boolean(button('复制'))).toBe(allowed);
    if (!allowed) return;
    await button('复制')?.trigger('click');
    await flushPromises();
    const state = (wrapper.findComponent(DynamicCrudPage).vm as any).$
      .setupState;
    expect(state.modalOpen).toBe(true);
    expect(state.formState).toMatchObject({
      name: '原菜单',
      enable: false,
      editable: true,
      orderCode: 0,
    });
    expect(create).not.toHaveBeenCalled();
    state.formState.name = '副本';
    await state.handleSubmit();
    expect(create).toHaveBeenCalledTimes(1);
    const payload = create.mock.calls[0]?.[0];
    expect(payload).toMatchObject({ name: '副本', itemList: record.itemList });
    for (const key of ['id', 'optimisticLock', 'creator'])
      expect(payload).not.toHaveProperty(key);
    expect(payload.itemList[0].children).not.toBe(record.itemList[0]?.children);
    expect(record.name).toBe('原菜单');
    await button('复制')?.trigger('click');
    await flushPromises();
    state.requestFormClose();
    expect(state.modalOpen).toBe(false);
    await button('新增')?.trigger('click');
    await flushPromises();
    expect(state.formState.name).not.toBe('原菜单');
    state.formState.name = '普通新增';
    await state.handleSubmit();
    expect(create.mock.calls[1]?.[0]).toMatchObject({ itemList: [] });
  } finally {
    wrapper.unmount();
  }
});
