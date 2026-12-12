import { flushPromises, mount } from '@vue/test-utils';

import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { crudHelpAction, registerCrudHelpAction } from '../crud-help-action';
import CrudPage from '../dynamic-crud-page.vue';

// 隔离页面请求与路由，保留帮助入口的真实异步交互。
const mocks = vi.hoisted(() => ({
  get: vi.fn(async () => ({ items: [], total: 0 })),
  hasPermission: vi.fn((_permissions?: string[]) => true),
  route: { path: '/test', fullPath: '/test', matched: [], meta: {}, query: {} },
}));
vi.mock('@levin/admin-framework/framework-commons/app/api/request', () => ({
  requestClient: { get: mocks.get },
  baseRequestClient: { get: mocks.get },
}));
vi.mock('@levin/admin-framework/framework-commons/runtime', () => ({
  requestClient: { get: mocks.get },
}));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({
  useRbacAccess: () => ({ hasPermission: mocks.hasPermission }),
}));
vi.mock('@vben/runtime/stores', () => ({
  getTabKey: (route: { path: string }) => route.path,
  useUserStore: () => ({ userInfo: { id: 'sa', roles: ['R_PLATFORM_SA'] } }),
  useAccessStore: () => ({ accessCodes: [] }),
  useTabbarStore: () => ({ setPageKeepAlive: vi.fn() }),
}));
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => mocks.route,
  useRouter: () => ({ push: vi.fn() }),
}));

let wrapper: ReturnType<typeof mount> | undefined;
afterEach(() => {
  wrapper?.unmount();
  crudHelpAction.value = undefined;
  vi.clearAllMocks();
  mocks.hasPermission.mockReturnValue(true);
});

// 使用真实 CRUD 组件验证加载期间防重及失败后恢复。
describe('标准 CRUD 帮助入口加载', () => {
  it('帮助入口在自定义新增操作之前，未登记时自定义操作仍可用', async () => {
    registerCrudHelpAction({ permissions: [], open: vi.fn() });
    wrapper = mount(CrudPage, {
      props: {
        config: { title: '测试页面', apiBase: '/Test', fields: [] } as any,
      },
      slots: {
        'toolbar-before-create':
          '<button data-test="custom-create">自定义新增</button>',
      },
      global: {
        plugins: [createPinia()],
        stubs: { Page: { template: '<div><slot /></div>' }, ATable: true },
      },
    });
    await flushPromises();
    const help = wrapper.get('button[aria-label="我要帮助"]').element;
    const custom = wrapper.get('[data-test="custom-create"]').element;
    expect(
      help.compareDocumentPosition(custom) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    crudHelpAction.value = undefined;
    await flushPromises();
    expect(wrapper.find('button[aria-label="我要帮助"]').exists()).toBe(false);
    expect(wrapper.get('[data-test="custom-create"]').text()).toBe(
      '自定义新增',
    );
  });

  it('没有帮助权限时仍显示自定义操作', async () => {
    mocks.hasPermission.mockImplementation(
      (permissions) => !permissions?.includes('help-only'),
    );
    registerCrudHelpAction({ permissions: ['help-only'], open: vi.fn() });
    wrapper = mount(CrudPage, {
      props: {
        config: { title: '测试页面', apiBase: '/Test', fields: [] } as any,
      },
      slots: {
        'toolbar-before-create':
          '<button data-test="custom-create">自定义新增</button>',
      },
      global: {
        plugins: [createPinia()],
        stubs: { Page: { template: '<div><slot /></div>' }, ATable: true },
      },
    });
    await flushPromises();
    expect(wrapper.find('button[aria-label="我要帮助"]').exists()).toBe(false);
    expect(wrapper.get('[data-test="custom-create"]').text()).toBe(
      '自定义新增',
    );
  });

  it('进行中展示加载条并拒绝重复调用，完成后恢复', async () => {
    let finish!: () => void;
    const open = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    registerCrudHelpAction({ permissions: [], open });
    wrapper = mount(CrudPage, {
      props: {
        config: { title: '测试页面', apiBase: '/Test', fields: [] } as any,
      },
      global: {
        plugins: [createPinia()],
        stubs: { Page: { template: '<div><slot /></div>' }, ATable: true },
      },
    });
    await flushPromises();
    const button = wrapper.get('button[aria-label="我要帮助"]');
    await button.trigger('click');
    expect(open).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith({ path: '/test', title: '测试页面' });
    expect(
      wrapper.get('button[aria-label="我要帮助"]').attributes('disabled'),
    ).toBeDefined();
    expect(
      wrapper
        .find('[role="progressbar"][aria-label="正在准备工单截图"]')
        .exists(),
    ).toBe(true);
    await (wrapper.vm as any).$.setupState.openCrudHelp();
    expect(open).toHaveBeenCalledOnce();
    finish();
    await flushPromises();
    expect(
      wrapper.get('button[aria-label="我要帮助"]').attributes('disabled'),
    ).toBeUndefined();
    expect(
      wrapper
        .find('[role="progressbar"][aria-label="正在准备工单截图"]')
        .exists(),
    ).toBe(false);
  });

  it('打开失败后释放加载状态并允许重试', async () => {
    const open = vi
      .fn()
      .mockRejectedValueOnce(new Error('失败'))
      .mockResolvedValueOnce(undefined);
    registerCrudHelpAction({ permissions: [], open });
    wrapper = mount(CrudPage, {
      props: {
        config: { title: '测试页面', apiBase: '/Test', fields: [] } as any,
      },
      global: {
        plugins: [createPinia()],
        stubs: { Page: { template: '<div><slot /></div>' }, ATable: true },
      },
    });
    await flushPromises();
    await expect(
      (wrapper.vm as any).$.setupState.openCrudHelp(),
    ).rejects.toThrow('失败');
    await flushPromises();
    expect(
      wrapper.get('button[aria-label="我要帮助"]').attributes('disabled'),
    ).toBeUndefined();
    await (wrapper.vm as any).$.setupState.openCrudHelp();
    expect(open).toHaveBeenCalledTimes(2);
  });
});
