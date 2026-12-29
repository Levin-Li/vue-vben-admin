import { readFileSync } from 'node:fs';
import { flushPromises, mount, shallowMount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CrudPage from '../dynamic-crud-page.vue';

const mocks = vi.hoisted(() => ({
  get: vi.fn(async () => ({ items: [], total: 0 })),
  post: vi.fn(async () => ({})),
  put: vi.fn(async () => ({})),
  delete: vi.fn(async () => ({})),
  request: vi.fn(async () => ({})),
  hasPermission: vi.fn(() => true),
  route: { path: '/test', fullPath: '/test', matched: [], meta: {}, query: {} },
}));
vi.mock('../../app/api/request', () => ({
  requestClient: {
    get: mocks.get,
    post: mocks.post,
    put: mocks.put,
    delete: mocks.delete,
    request: mocks.request,
  },
  baseRequestClient: { get: mocks.get },
}));
vi.mock('../../runtime', () => ({
  requestClient: {
    get: mocks.get,
    post: mocks.post,
    put: mocks.put,
    delete: mocks.delete,
    request: mocks.request,
  },
}));
vi.mock('../../rbac-access', async (original) => ({
  ...(await original<typeof import('../../rbac-access')>()),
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

afterEach(() => {
  vi.clearAllMocks();
});

describe('列表单元格说明与租户列', () => {
  it('列表标签化随字段传入已加载的选项，而不是只传字段上的静态 options', async () => {
    const options = [
      { label: '法人', value: 'Legal', enumDescription: '企业法人等组织' },
    ];
    const field = {
      key: 'subjectType',
      label: '主体类型',
      type: 'select',
      table: true,
      form: false,
      loadOptions: async () => options,
    };
    const wrapper = shallowMount(CrudPage, {
      global: { plugins: [createPinia()], config: { errorHandler: () => {} } },
      props: {
        config: {
          title: '测试',
          apiBase: '/Test',
          fields: [field],
          apiService: {
            list: vi.fn(async () => ({
              items: [{ id: '1', subjectType: 'Legal', tenantName: '微码分销' }],
              totals: 1,
            })),
          },
        } as any,
      },
    });
    await flushPromises();
    const vm = (wrapper.vm.$ as unknown as { setupState: Record<string, any> }).setupState;
    vm.tableDisplayOptionState.subjectType = options;
    const props = vm.getTableBeautifyProps('subjectType', { subjectType: 'Legal' });
    expect(props.options).toEqual(options);
    wrapper.unmount();
  });

  it('模板的空值占位使用租户安全判断，不直接拦截 __tenant', () => {
    const source = readFileSync(__dirname + '/../dynamic-crud-page.vue', 'utf8');
    expect(source).toContain(
      'isCrudEmptyTableCellPlaceholder(getTableField(column.key), getTableCellValue(record, column.key))',
    );
  });
});

describe('列表 DOM 回归', () => {
  it('租户列显示 tenantName，枚举标签带说明且 label 不含说明', async () => {
    const options = [
      { label: '法人', value: 'Legal', enumDescription: '企业法人等组织' },
    ];
    const loadOptions = vi.fn(async () => options) as any;
    loadOptions.optionSource = 'enum';
    const field = {
      key: 'subjectType', label: '主体类型', type: 'select', table: true, form: false,
      loadOptions,
    };
    const tenantField = { key: '__tenant', label: '归属租户', type: 'tenant', table: true, form: false };
    const wrapper = mount(CrudPage, {
      global: {
        plugins: [createPinia()],
        config: { errorHandler: () => {} },
        stubs: { Page: { template: '<div><slot /></div>' } },
      },
      props: {
        config: {
          title: '测试', apiBase: '/Test', fields: [tenantField, field],
          apiService: { list: vi.fn(async () => ({ items: [{ id: '1', subjectType: 'Legal', tenantName: '微码分销' }], totals: 1 })) },
        } as any,
      },
    });
    await flushPromises();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await flushPromises();
    expect(wrapper.text()).toContain('微码分销');
    expect(wrapper.text()).toContain('法人');
    const tag = wrapper.findAll('.list-beautify-tag').find((node) => node.text() === '法人');
    expect(tag).toBeTruthy();
    expect(tag!.attributes('data-enum-description')).toContain('企业法人等组织');
    wrapper.unmount();
  });
});

it('下游 CRUD 无加载器标记时从项目 API 结果识别枚举和字典，不标记远程关联', async () => {
  const { fetchDictOptions, fetchEnumOptions, fetchOptions } = await import('../../api');
  const get = vi.mocked(mocks.get) as ReturnType<typeof vi.fn>;
  get.mockImplementation(async (path: string) => {
    if (path.endsWith('/Dict/retrieveByCode'))
      return { status: 200, data: { itemList: [{ name: '投流', code: 'traffic' }] } };
    if (path.includes('/enums/'))
      return { options: [{ label: '正式员工（在职）', value: 'Staff', ordinal: 1 }] };
    if (path.endsWith('/Owner/list')) return [{ name: '关联人', id: 'u1' }];
    return { items: [], total: 0 };
  });
  const loaders = [
    vi.fn(() => fetchDictOptions('example.type', '/custom')),
    vi.fn(() => fetchEnumOptions('example.User$Category', '/custom')),
    vi.fn(() => fetchOptions('/Owner/list')),
  ];
  const wrapper = mount(CrudPage, {
    global: {
      plugins: [createPinia()],
      stubs: { Page: { template: '<div><slot /></div>' } },
    },
    props: {
      config: {
        title: '自定义页面',
        apiBase: '/Sample',
        fields: ['type', 'category', 'owner'].map((key, index) => ({
          key, label: ['业务分类', '身份类别', '关联对象'][index]!,
          type: 'select' as const, table: true, form: false,
          ...(key === 'category' ? { valueType: 'number' as const } : {}),
          loadOptions: loaders[index],
        })),
        apiService: { list: async () => ({
          items: [{ id: 'a', type: 'traffic', category: 1, owner: 'u1' }], totals: 1,
        }) },
      },
    },
  });
  try {
    await vi.waitFor(() => {
      const tags = wrapper.findAll('.list-beautify-tag').map((tag) => tag.text());
      expect(tags).toContain('投流');
      expect(tags).toContain('正式员工');
      expect(tags).not.toContain('关联人');
      expect(wrapper.text()).toContain('关联人');
    });
    for (const loader of loaders) expect(loader).not.toHaveProperty('optionSource');
  } finally {
    wrapper.unmount();
    get.mockReset();
  }
});
