import { flushPromises, shallowMount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), update: vi.fn(), buildRequestPath: (path: string) => `/data/${path}` }));
vi.mock('../../../api/report-data-source-service', () => ({ reportDataSourceService: api }));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', async (importOriginal) => ({
  ...(await importOriginal<object>()), useRbacAccess: () => ({ hasPermission: () => true }),
}));
vi.mock('@vben/runtime/stores', () => ({
  getTabKey: (route: { path: string }) => route.path,
  useUserStore: () => ({ userInfo: { id: 'tester', platformUser: true } }),
  useAccessStore: () => ({ accessCodes: [] }),
  useTabbarStore: () => ({ setPageKeepAlive: vi.fn() }),
}));
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<object>()), useRoute: () => ({ path: '/report-source', matched: [], meta: {}, query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@levin/admin-framework/framework-commons/app/api/ui-setting-runtime', async (importOriginal) => ({
  ...(await importOriginal<object>()), resolveUiSettingRuntimeWithScope: async () => ({ setting: null }),
}));

import CrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { dataSourceCrudConfig } from '../crud-config';

describe('数据源快捷表单属性权限', () => {
  it('真实公共表单隐藏无权字段并且不向创建接口补回默认值', async () => {
    api.create.mockReset().mockResolvedValue('source-id');
    const config = dataSourceCrudConfig({ quick: true, allowedTypes: ['PostgreSQL'] });
    const fieldNames = config.fields.map((field) => field.key);
    const denied = ['maxPoolSize', 'enable', 'connectionProperties'];
    config.dataAttrPolicyProvider = async () => ({
      id: 'source-create', operation: 'source-create', methods: ['POST'], pathPatterns: ['/data/create'], restricted: true,
      groups: [{ id: 'restricted', name: '受限字段', allowed: false }],
      requestRoots: [{ location: 'body', nodeId: 'dto', parameterIndex: 0 }], responseRoot: null,
      viewRoots: { request: ['dto'], response: [] },
      nodes: { dto: { kind: 'object', fields: fieldNames.map((name) => ({ name, wireName: name, nodeId: 'value', groupIds: denied.includes(name) ? ['restricted'] : [] })) }, value: { kind: 'value' } },
    });
    const wrapper = shallowMount(CrudPage, { props: { config }, global: { plugins: [createPinia()], config: { errorHandler: () => {} } } });
    await flushPromises();
    const vm = (wrapper.vm.$ as unknown as { setupState: Record<string, any> }).setupState;
    await vm.handleCreate();
    await flushPromises();
    const visible = vm.visibleFormFields.map((field: { key: string }) => field.key);
    for (const field of denied) expect(visible).not.toContain(field);
    Object.assign(vm.formState, { name: '测试来源', databaseType: 'PostgreSQL', host: 'localhost', port: 5432, databaseName: 'sample' });
    await vm.handleSubmit();
    expect(api.create).toHaveBeenCalledOnce();
    for (const field of denied) expect(api.create.mock.calls[0]![0]).not.toHaveProperty(field);
    wrapper.unmount();
  });
});

it('新增后按保存租户回查首页，清空旧租户组织并保留名称筛选', async () => {
  const list = vi.fn().mockResolvedValue({ items: [], totals: 0 });
  const create = vi.fn().mockResolvedValue('new-id');
  const config = {
    title: '数据集管理', apiBase: '/ReportDataset', apiService: { list, create },
    followCreatedTenant: true, allowCreate: true,
    fields: [
      { key: 'tenantId', label: '所属租户', search: true },
      { key: 'orgIdList', label: '所属组织', type: 'org-tree-select' as const, search: true, form: false },
      { key: 'name', label: '数据集名称', search: true },
    ],
  };
  const wrapper = shallowMount(CrudPage, { props: { config }, global: { plugins: [createPinia()] } });
  try {
    await flushPromises();
    const vm = (wrapper.vm.$ as unknown as { setupState: Record<string, any> }).setupState;
    Object.assign(vm.searchState, { tenantId: 'old', orgIdList: ['old-org'], name: '样例' });
    vm.pagination.current = 3;
    await vm.handleCreate();
    Object.assign(vm.formState, { tenantId: 'new', name: '样例' });
    await vm.handleSubmit();
    expect(create).toHaveBeenCalledOnce();
    expect(vm.searchState.tenantId).toBe('new');
    expect(vm.searchState.orgIdList).toBeUndefined();
    expect(list.mock.lastCall?.[0]).toMatchObject({ tenantId: 'new', pageIndex: 1, name: '样例' });
  } finally { wrapper.unmount(); }
});
