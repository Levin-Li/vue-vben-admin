import type { DataAttrPolicy } from '../../data-attr-policy';
import type { CrudFieldConfig, CrudListViewState, CrudPageConfig } from '../types';

import {
  enableAutoUnmount,
  flushPromises,
  shallowMount,
} from '@vue/test-utils';
import { defineComponent, h } from 'vue';

import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResAuthorize } from '../../api-authorize';
import { showApiErrorMessage } from '../../app/api/api-error-message';
import {
  clearDataAttrPolicies,
  configureDataAttrPolicyLoader,
} from '../../data-attr-policy';
import CrudPage from '../dynamic-crud-page.vue';
import PageDisplaySettingsDrawer from '../page-display-settings-drawer-v2.vue';
import UserOrgSelector from '../user-org-selector.vue';

type PolicyQuery = Parameters<
  Parameters<typeof configureDataAttrPolicyLoader>[0]
>[0];

const mocks = vi.hoisted(() => ({
  saveSettings: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  request: vi.fn(),
  delete: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  download: vi.fn(),
  warning: vi.fn(),
  setPageKeepAlive: vi.fn(),
  permissionAllowed: true,
  permissionCodes: null as null | string[],
  route: {
    path: '/contracts',
    matched: [],
    meta: {} as Record<string, any>,
    query: {},
  },
  user: { userInfo: { id: 'tester' } },
  access: { accessCodes: [] as string[] },
}));
vi.mock('../../app/api/ui-setting-candidate-save', () => ({ saveUiSettingWithCandidates: mocks.saveSettings }));
vi.mock('../crud-file-export', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../crud-file-export')>()),
  downloadExcelXlsx: mocks.download,
}));
vi.mock('../../app/api/request', () => ({
  requestClient: {
    get: mocks.get,
    post: mocks.post,
    put: mocks.put,
    request: mocks.request,
    delete: mocks.delete,
  },
  baseRequestClient: { get: mocks.get },
}));
vi.mock('../../runtime', () => ({
  requestClient: {
    get: mocks.get,
    post: mocks.post,
    put: mocks.put,
    request: mocks.request,
    delete: mocks.delete,
  },
}));
vi.mock('../../rbac-access', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../rbac-access')>();
  return {
    ...actual,
    useRbacAccess: () => ({
      hasPermission: (permission?: string | string[]) => {
        if (!mocks.permissionAllowed) return false;
        if (mocks.permissionCodes === null) return true;
        if (!permission || permission.length === 0) return true;
        const requirements = Array.isArray(permission)
          ? permission
          : [permission];
        return (
          requirements.length === 0 ||
          requirements.some((required) =>
            actual.matchRbacPermissionList(
              required,
              mocks.permissionCodes || [],
            ),
          )
        );
      },
    }),
  };
});
vi.mock('@vben/runtime/stores', () => ({
  getTabKey: (route: { fullPath?: string; path: string }) =>
    route.fullPath || route.path,
  useUserStore: () => mocks.user,
  useAccessStore: () => mocks.access,
  useTabbarStore: () => ({ setPageKeepAlive: mocks.setPageKeepAlive }),
}));
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => mocks.route,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('ant-design-vue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('ant-design-vue')>()),
  message: {
    error: mocks.error,
    warning: mocks.warning,
    success: mocks.success,
    info: vi.fn(),
  },
}));

enableAutoUnmount(afterEach);
function policy(operation = 'contract:合同::操作'): DataAttrPolicy {
  return {
    id: operation,
    operation,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    pathPatterns: ['/any'],
    restricted: true,
    groups: [{ id: 'finance', name: '财务信息', allowed: false }],
    requestRoots: [{ location: 'body', nodeId: 'dto', parameterIndex: 0 }],
    responseRoot: 'dto',
    viewRoots: { request: ['dto'], response: ['dto'] },
    nodes: {
      dto: {
        kind: 'object',
        selectorNodeId: 'dto',
        fields: [
          {
            name: 'amount',
            wireName: 'amount',
            groupIds: ['finance'],
            nodeId: 'value',
          },
          { name: 'name', wireName: 'name', groupIds: [], nodeId: 'value' },
          {
            name: 'forceUpdateFields',
            wireName: 'forceUpdateFields',
            groupIds: [],
            nodeId: 'value',
          },
          {
            name: 'orderBy',
            wireName: 'orderBy',
            groupIds: [],
            nodeId: 'value',
          },
        ],
      },
      value: { kind: 'value' },
    },
  };
}
function config(overrides: Partial<CrudPageConfig> = {}): CrudPageConfig {
  return {
    apiBase: '/Contract',
    title: '合同',
    fields: [
      { key: 'name', label: '名称', form: true, table: true },
      {
        key: 'amount',
        label: '金额',
        required: true,
        form: true,
        table: true,
        search: true,
        export: true,
      },
    ],
    ...overrides,
  };
}
function setupState(wrapper: ReturnType<typeof shallowMount>) {
  return (wrapper.vm.$ as unknown as { setupState: Record<string, any> })
    .setupState;
}
describe('租户公共记录操作', () => {
  it('只允许显式声明的公共记录只读入口，其他行操作仍被拦截', async () => {
    const view = vi.fn().mockResolvedValue(undefined);
    const mutate = vi.fn();
    const record = { id: 'public', tenantId: null, name: '公共角色' };
    const readonlyAction = { label: '资源权限查看', allowTenantPublicReadonly: true, handler: view, reloadAfterAction: false, successMessage: false as const };
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ tenantObject: true, rowActions: [readonlyAction, { label: '修改', handler: mutate }], dataAttrPolicyProvider: () => ({ ...policy(), restricted: false, groups: [], nodes: {}, requestRoots: [], responseRoot: null, viewRoots: { request: [], response: [] } }) }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(vm.getRowActions(record).map((item: { label: string }) => item.label)).toEqual(['资源权限查看']);
    await vm.runRowAction(readonlyAction, record);
    await vm.runRowAction({ label: '修改', handler: mutate }, record);
    expect(view).toHaveBeenCalledOnce();
    expect(mutate).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('隐藏全部行操作并拦截陈旧事件', async () => {
    const action = vi.fn();
    const retrieve = vi.fn();
    const remove = vi.fn();
    const record = { id: 'public', tenantId: null, name: '公共角色' };
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({
        fields: [{ key: 'tenantId', label: '租户' }, { key: 'name', label: '名称' }],
        tenantObject: true,
        allowRetrieve: true,
        apiService: { list: vi.fn().mockResolvedValue({ items: [record], totals: 1 }), retrieve, delete: remove },
        rowActions: [{ label: '数据权限分配', handler: action }],
        dataAttrPolicyProvider: () => ({ ...policy(), restricted: false, groups: [], nodes: {}, requestRoots: [], responseRoot: null, viewRoots: { request: [], response: [] } }),
      }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(vm.getDisplayRowButtons(record)).toEqual([]);
    await vm.handleRetrieve(record);
    await vm.handleDelete(record);
    await vm.runRowAction({ label: '数据权限分配', handler: action }, record);
    expect(retrieve).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
  });
});
beforeEach(() => {
  vi.clearAllMocks();
  mocks.permissionAllowed = true;
  mocks.permissionCodes = null;
  mocks.user.userInfo = { id: 'tester' };
  mocks.route.meta = {};
  mocks.get.mockImplementation(async (path: string) =>
    path.includes('/list')
      ? { items: [{ id: '1', name: '合同甲', amount: 500 }], totals: 1 }
      : [],
  );
  mocks.post.mockResolvedValue({});
  mocks.put.mockResolvedValue({});
  configureDataAttrPolicyLoader(async (query) => ({
    version: 1,
    policies: [
      policy('operation' in query ? query.operation : 'contract:合同::操作'),
    ],
  }));
});

describe('crud 写操作零影响结果', () => {
  function unrestrictedPolicy() {
    return {
      ...policy(),
      restricted: false,
      groups: [],
      nodes: {},
      requestRoots: [],
      responseRoot: null,
      viewRoots: { request: [], response: [] },
    };
  }

  async function mountWithResult(result: unknown, deleteConfirmText?: string) {
    const record = { id: '1', name: '原名称', enabled: true, editable: true };
    const list = vi.fn().mockResolvedValue({ items: [record], totals: 1 });
    const update = vi.fn().mockResolvedValue(result);
    const remove = vi.fn().mockResolvedValue(result);
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          deleteConfirmText,
          fields: [
            { key: 'name', label: '名称', form: true },
            {
              key: 'enabled',
              label: '启用',
              type: 'switch',
              valueType: 'boolean',
            },
          ],
          apiService: { list, update, delete: remove },
          dataAttrPolicyProvider: unrestrictedPolicy,
        }),
      },
    });
    await flushPromises();
    return { record, list, update, remove, vm: setupState(wrapper) };
  }

  it('标准删除确认显示页面业务说明并保持默认标题', async () => {
    const { record, vm } = await mountWithResult(true, '删除前先核对申请结果');
    const action = vm
      .getDisplayRowButtons(record)
      .find((item: any) => item.label === '删除');
    expect(action?.confirm).toEqual({
      enabled: true,
      title: '确认删除当前记录吗？',
      text: '删除前先核对申请结果',
    });
  });

  it('未配置删除说明时保留原有确认提示', async () => {
    const { record, vm } = await mountWithResult(true);
    const action = vm
      .getDisplayRowButtons(record)
      .find((item: any) => item.label === '删除');
    expect(action?.confirm).toEqual({
      enabled: true,
      title: '确认删除当前记录吗？',
    });
  });

  it('更新零影响时保留编辑表单并提示未生效', async () => {
    const { record, list, update, vm } = await mountWithResult({ affected: 0 });
    await vm.handleEdit(record);
    vm.formState.name = '新名称';
    await vm.handleSubmit();
    expect(update).toHaveBeenCalledOnce();
    expect(vm.modalOpen).toBe(true);
    expect(mocks.error).toHaveBeenCalledWith(
      expect.stringContaining('更新未生效'),
    );
    expect(mocks.success).not.toHaveBeenCalled();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('删除零影响时提示未生效，不显示成功或刷新列表', async () => {
    const { record, list, remove, vm } = await mountWithResult({ affected: 0 });
    await vm.handleDelete(record);
    expect(remove).toHaveBeenCalledOnce();
    expect(mocks.error).toHaveBeenCalledWith(
      expect.stringContaining('删除未生效'),
    );
    expect(mocks.success).not.toHaveBeenCalled();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('行内更新零影响时恢复开关原值', async () => {
    const { record, list, update, vm } = await mountWithResult({ affected: 0 });
    await vm.updateBooleanEnableField(
      record,
      { key: 'enabled', label: '启用', type: 'switch' },
      false,
    );
    expect(update).toHaveBeenCalledOnce();
    expect(record.enabled).toBe(true);
    expect(mocks.error).toHaveBeenCalledWith(
      expect.stringContaining('更新未生效'),
    );
    expect(mocks.success).not.toHaveBeenCalled();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('更新一条记录仍显示成功并关闭表单', async () => {
    const { record, list, update, vm } = await mountWithResult({ affected: 1 });
    await vm.handleEdit(record);
    vm.formState.name = '新名称';
    await vm.handleSubmit();
    expect(update).toHaveBeenCalledOnce();
    expect(vm.modalOpen).toBe(false);
    expect(mocks.success).toHaveBeenCalledWith('更新成功');
    expect(list).toHaveBeenCalledTimes(2);
  });
});

describe('标准 CRUD 操作与接口路径的授权边界', () => {
  async function mountWithPermissions(permissions: string[]) {
    mocks.permissionCodes = permissions;
    const service = {
      create: vi.fn(),
      update: vi.fn(),
      retrieve: vi.fn(),
      delete: vi.fn(),
    };
    const actions = {
      create: '保存客户',
      update: '更新客户',
      retrieve: '查看详情',
      delete: '删除',
    };
    for (const method of ['create', 'update', 'retrieve', 'delete'] as const) {
      ResAuthorize({
        domain: 'com.levin.oak.base',
        type: '业务数据-客户',
        action: actions[method],
      })(service, method, { value: service[method] });
    }
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: service,
          createPath: '/Customer/saveCustomer',
          updatePath: '/Customer/updateCustomer',
          detailPath: '/Customer/retrieve',
          deletePath: '/Customer/delete',
        }),
      },
    });
    await flushPromises();
    return setupState(wrapper);
  }

  it('菜单展示的域通配符不能通过原始接口路径打开增改查删按钮', async () => {
    const vm = await mountWithPermissions(['*:系统数据-系统菜单:*:展示']);
    expect(vm.canCreate).toBe(false);
    expect(vm.canEdit).toBe(false);
    expect(vm.canRetrieve).toBe(false);
    expect(vm.canDelete).toBe(false);
  });

  it('合法的 API 方法操作授权仍能打开对应按钮且不扩大其它操作', async () => {
    const vm = await mountWithPermissions([
      '*:系统数据-系统菜单:*:展示',
      'com.levin.oak.base:业务数据-客户::保存客户',
    ]);
    expect(vm.canCreate).toBe(true);
    expect(vm.canEdit).toBe(false);
    expect(vm.canRetrieve).toBe(false);
    expect(vm.canDelete).toBe(false);
  });
});

describe('详情尊重字段的身份可见性', () => {
  it('标准详情不展示接口额外返回的英文键，开发诊断不包含字段值', async () => {
    configureDataAttrPolicyLoader(async () => ({
      version: 1,
      policies: [
        {
          ...policy(),
          restricted: false,
          groups: [],
          nodes: {},
          requestRoots: [],
          responseRoot: null,
          viewRoots: { request: [], response: [] },
        },
      ],
    }));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const wrapper = shallowMount(CrudPage, {
        global: { config: { errorHandler: () => {} } },
        props: {
          config: config({
            apiService: {
              retrieve: vi.fn(async () => ({
                creator: 'secret-sentinel',
                enable: true,
                name: '记录',
              })),
            },
            dataAttrTargets: {
              retrieve: { method: 'GET', path: '/Contract/retrieve' },
            },
            fields: [{ key: 'name', label: '名称' }],
            detailExtraFields: [{ key: 'creator', label: '创建者' }],
          }),
        },
      });
      await flushPromises();
      const vm = setupState(wrapper);
      await vm.handleRetrieve({ id: '1' });
      await flushPromises();
      const detailLabels = vm
        .getDetailDisplayFields()
        .map((field: { key: string; label: string }) => [
          field.key,
          field.label,
        ]);
      expect(detailLabels).toHaveLength(2);
      expect(detailLabels).toEqual(
        expect.arrayContaining([
          ['name', '名称'],
          ['creator', '创建者'],
        ]),
      );
      expect(warning.mock.calls.flat().join(' ')).not.toContain(
        'secret-sentinel',
      );
    } finally {
      warning.mockRestore();
    }
  });

  it.each([false, true])(
    '平台身份为 %s 时只按可见字段加载租户选项',
    async (platformUser) => {
      Object.assign(mocks.user.userInfo, { platformUser });
      const tenantOptions = vi.fn(async () => [
        { label: '测试租户', value: 'tenant-1' },
      ]);
      configureDataAttrPolicyLoader(async () => ({
        version: 1,
        policies: [
          {
            ...policy(),
            restricted: false,
            groups: [],
            nodes: {},
            requestRoots: [],
            responseRoot: null,
            viewRoots: { request: [], response: [] },
          },
        ],
      }));
      const wrapper = shallowMount(CrudPage, {
        global: { config: { errorHandler: () => {} } },
        props: {
          config: config({
            apiService: {
              retrieve: vi.fn(async () => ({
                id: '1',
                tenantId: 'tenant-1',
                name: '记录',
              })),
            },
            dataAttrTargets: {
              retrieve: { method: 'GET', path: '/Contract/retrieve' },
            },
            fields: [
              { key: 'name', label: '名称' },
              {
                key: 'tenantId',
                label: '归属租户',
                visibleForPlatformUser: true,
                loadOptions: tenantOptions,
                type: 'select',
              },
            ],
          }),
        },
      });
      await flushPromises();
      const vm = setupState(wrapper);
      await vm.handleRetrieve({ id: '1' });
      await flushPromises();
      expect(
        vm
          .getDetailDisplayFields()
          .some((field: { key: string }) => field.key === 'tenantId'),
      ).toBe(platformUser);
      expect(tenantOptions).toHaveBeenCalledTimes(platformUser ? 1 : 0);
    },
  );
});

describe('查询顺序与表单布局分离', () => {
  it('查询继续按 searchOrder 排列，不受基础信息 layoutOrder 影响', async () => {
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          fields: [
            {
              key: 'category',
              label: '类别',
              search: true,
              searchOrder: 20,
              layoutGroup: 'basic',
              layoutOrder: 10,
            },
            {
              key: 'name',
              label: '名称',
              search: true,
              searchOrder: 10,
              layoutGroup: 'basic',
              layoutOrder: 20,
            },
          ],
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(vm.searchFields.map((field: { key: string }) => field.key)).toEqual([
      'name',
      'category',
    ]);
  });
});

describe('平台租户与组织查询联动', () => {
  it('切换查询租户时清除旧组织并为组织候选传递当前租户', async () => {
    Object.assign(mocks.user.userInfo, { platformUser: true });
    const orgField = {
      key: 'orgIdList',
      label: '所属组织',
      multiple: true,
      search: true,
      type: 'org-tree-select' as const,
    };
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          fields: [
            {
              key: 'tenantId',
              label: '所属租户',
              search: true,
              type: 'select',
              visibleForPlatformUser: true,
            },
            orgField,
            { key: 'userId', label: '用户', type: 'user-tree-select', search: true },
          ],
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    vm.searchState.tenantId = 'tenant-a';
    vm.searchState.orgIdList = ['org-a'];
    vm.searchState.userId = 'user-a';
    expect(vm.queryTenantId({ type: 'user-tree-select' })).toBe('tenant-a');
    expect(vm.queryTenantId(orgField)).toBe('tenant-a');

    vm.updateSearchFieldInput({ key: 'tenantId' }, 'tenant-b');
    expect(vm.searchState.tenantId).toBe('tenant-b');
    expect(vm.searchState.orgIdList).toBeUndefined();
    expect(vm.searchState.userId).toBeUndefined();
    expect(vm.queryTenantId(orgField)).toBe('tenant-b');
  });
});

describe('显式只读记录不能通过自定义更新入口绕过', () => {
  function unrestrictedPolicy() {
    return {
      ...policy(),
      restricted: false,
      groups: [],
      nodes: {},
      requestRoots: [],
      responseRoot: null,
      viewRoots: { request: [], response: [] },
    };
  }

  async function mountRecord(
    record: Record<string, any>,
    loadEditRecord?: (
      record: Record<string, any>,
    ) => Promise<Record<string, any>>,
  ) {
    const update = vi.fn(async () => ({}));
    const list = vi.fn(async () => ({ items: [record], totals: 1 }));
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          fields: [
            { key: 'name', label: '名称' },
            {
              key: 'enabled',
              label: '启用',
              type: 'switch',
              table: true,
              valueType: 'boolean',
            },
          ],
          apiService: { list, update },
          updatePath: '/Customer/updateCustomer',
          editVisibleOn: 'true',
          loadEditRecord,
          dataAttrPolicyProvider: async () => unrestrictedPolicy(),
        }),
      },
    });
    await flushPromises();
    return { vm: setupState(wrapper), update };
  }

  it('自定义路径不放开只读行的编辑和启用开关，陈旧事件不发送写入', async () => {
    const record = {
      id: 'readonly',
      name: '客户',
      enabled: true,
      editable: false,
      optimisticLock: 1,
    };
    const callback = vi.fn(async () => ({ ...record, editable: true }));
    const { vm, update } = await mountRecord(record, callback);
    const field = {
      key: 'enabled',
      label: '启用',
      type: 'switch',
      valueType: 'boolean',
    };
    expect(vm.canShowBuiltinEdit(record)).toBe(false);
    expect(vm.canQuickUpdateBooleanEnableField(field, record)).toBe(false);
    await vm.handleEdit(record);
    expect(callback).not.toHaveBeenCalled();
    expect(vm.modalOpen).toBe(false);
    await vm.updateBooleanEnableField(record, field, false);
    expect(record.enabled).toBe(true);
    expect(update).not.toHaveBeenCalled();
    expect(mocks.put).not.toHaveBeenCalled();
    vm.editingRecord = record;
    vm.formState.name = '不应写入';
    await vm.handleSubmit();
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it('加载完整详情后发现记录只读，不打开编辑表单', async () => {
    const record = { id: 'changed', name: '客户', editable: true };
    const { vm } = await mountRecord(record, async () => ({
      ...record,
      editable: false,
    }));
    await vm.handleEdit(record);
    expect(vm.modalOpen).toBe(false);
  });

  it('原可写记录保留普通用户编辑，超级管理员可编辑只读记录', async () => {
    const writable = {
      id: 'writable',
      name: '客户',
      enabled: true,
      editable: true,
    };
    const { vm } = await mountRecord(writable);
    expect(vm.canShowBuiltinEdit(writable)).toBe(true);
    Object.assign(mocks.user.userInfo, { superAdmin: true });
    expect(vm.canShowBuiltinEdit({ ...writable, editable: false })).toBe(true);
  });
});

describe('更新保留原记录的租户定位上下文', () => {
  const unrestrictedPolicy = async () => ({
    ...policy(),
    restricted: false,
    groups: [],
    nodes: {},
    requestRoots: [],
    responseRoot: null,
    viewRoots: { request: [], response: [] },
  });

  it.each([false, true])(
    '租户表单字段不参与提交时仍保留原租户，自定义路径=%s',
    async (customPath) => {
      Object.assign(mocks.user.userInfo, {
        superAdmin: true,
        platformUser: true,
      });
      const record = {
        id: '1',
        tenantId: 'original-tenant',
        editable: false,
        name: '原备注',
        optimisticLock: 2,
      };
      const update = vi.fn(async (_payload: Record<string, any>) => ({}));
      const wrapper = shallowMount(CrudPage, {
        global: { config: { errorHandler: () => {} } },
        props: {
          config: config({
            fields: [
              { key: 'name', label: '备注', form: true },
              { key: 'tenantId', label: '租户', form: false, formEdit: false },
            ],
            apiService: { update },
            updatePath: customPath ? '/Customer/updateCustomer' : undefined,
            dataAttrPolicyProvider: unrestrictedPolicy,
          }),
        },
      });
      await flushPromises();
      const vm = setupState(wrapper);
      await vm.handleEdit(record);
      vm.formState.name = '新备注';
      await vm.handleSubmit();
      const payload = customPath
        ? mocks.put.mock.calls[0]?.[1]
        : update.mock.calls[0]?.[0];
      expect(payload).toMatchObject({
        id: '1',
        tenantId: 'original-tenant',
        name: '新备注',
        optimisticLock: 2,
      });
      expect(payload.forceUpdateFields || []).not.toContain('tenantId');
    },
  );

  it('行内启用更新也带原记录租户而不使用全局租户', async () => {
    Object.assign(mocks.user.userInfo, { tenantId: 'unrelated-global-tenant' });
    const record = {
      id: '1',
      tenantId: 'original-tenant',
      editable: true,
      enabled: true,
      optimisticLock: 2,
    };
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          fields: [{ key: 'enabled', label: '启用', type: 'switch' }],
          updatePath: '/Customer/updateCustomer',
          dataAttrPolicyProvider: unrestrictedPolicy,
        }),
      },
    });
    await flushPromises();
    await setupState(wrapper).updateBooleanEnableField(
      record,
      { key: 'enabled', label: '启用', type: 'switch' },
      false,
    );
    expect(mocks.put.mock.calls[0]?.[1]).toMatchObject({
      id: '1',
      tenantId: 'original-tenant',
      enabled: false,
      autoForceUpdateField: false,
    });
  });
});

describe('标准 crud 的属性组策略', () => {
  it.each(['本地版本检查', '服务端冲突'])('%s失败时保留编辑内容和窗口', async (kind) => {
    const conflict = new Error('报表状态或版本已变化，请重新读取');
    const update = vi.fn(async () => {
      if (kind === '服务端冲突') showApiErrorMessage(conflict.message, conflict);
      throw conflict;
    });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({
        apiService: { update },
        fields: [{ key: 'name', label: '名称', form: true }],
        dataAttrPolicyProvider: () => ({ ...policy(), restricted: false, groups: [], nodes: {},
          requestRoots: [], responseRoot: null, viewRoots: { request: [], response: [] } }),
      }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleEdit({ id: '1', name: '原名称', amount: 500 });
    vm.formState.name = '尚未保存的名称';
    mocks.error.mockClear();
    await vm.handleSubmit();
    expect(update).toHaveBeenCalledTimes(1);
    expect(vm.formState.name).toBe('尚未保存的名称');
    expect(vm.modalOpen).toBe(true);
    expect(vm.submitting).toBe(false);
    expect(mocks.error).toHaveBeenCalledTimes(1);
    if (kind === '服务端冲突') {
      expect(mocks.error).toHaveBeenCalledWith(expect.objectContaining({ content: conflict.message }));
    } else {
      expect(mocks.error).toHaveBeenCalledWith(conflict.message);
    }
  });

  it('保存请求没有服务端提示时使用统一兜底', async () => {
    const create = vi.fn().mockRejectedValue({ response: { data: {} } });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: { create },
          dataAttrTargets: {
            create: { method: 'POST', path: '/Contract/create' },
          },
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleCreate();
    vm.formState.name = '保留草稿';
    mocks.error.mockClear();
    await vm.handleSubmit();
    expect(mocks.error).toHaveBeenCalledTimes(1);
    expect(mocks.error).toHaveBeenCalledWith(
      expect.objectContaining({ content: '发生服务器异常' }),
    );
    expect(vm.formState.name).toBe('保留草稿');
  });

  it('保存失败已由请求层提示时不重复弹错，并保留表单草稿', async () => {
    const failure = new Error('当前账号未归属租户组织，无法签发邀请链接');
    const create = vi.fn(async () => {
      showApiErrorMessage(failure.message, failure);
      throw failure;
    });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: { create },
          dataAttrTargets: {
            create: { method: 'POST', path: '/Contract/create' },
          },
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    const exposed = wrapper.vm as unknown as { isFormOpen: () => boolean };
    expect(exposed.isFormOpen()).toBe(false);
    await vm.handleCreate();
    expect(exposed.isFormOpen()).toBe(true);
    vm.formState.name = '保留草稿';
    mocks.error.mockClear();
    await vm.handleSubmit();
    expect(create).toHaveBeenCalledTimes(1);
    expect(mocks.error).toHaveBeenCalledTimes(1);
    expect(mocks.error).toHaveBeenCalledWith(
      expect.objectContaining({ content: failure.message }),
    );
    expect(vm.formState.name).toBe('保留草稿');
    expect(exposed.isFormOpen()).toBe(true);
    expect(vm.submitting).toBe(false);
  });

  it('请求客户端改抛响应数据后也只展示一次具体原因', async () => {
    const responseData = { msg: '推荐人必须属于租户组织' };
    const create = vi.fn(async () => {
      showApiErrorMessage(responseData.msg, {
        response: { data: responseData },
      });
      throw responseData;
    });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: { create },
          dataAttrTargets: {
            create: { method: 'POST', path: '/Contract/create' },
          },
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleCreate();
    vm.formState.name = '保留草稿';
    mocks.error.mockClear();
    await vm.handleSubmit();
    expect(mocks.error).toHaveBeenCalledTimes(1);
    expect(mocks.error).toHaveBeenCalledWith(
      expect.objectContaining({ content: responseData.msg }),
    );
    expect(vm.formState.name).toBe('保留草稿');
    expect(
      (wrapper.vm as unknown as { isFormOpen: () => boolean }).isFormOpen(),
    ).toBe(true);
  });

  it('未经过请求层的本地保存错误仍显示一次', async () => {
    const create = vi.fn(async () => {
      throw new Error('填写的日期无效');
    });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: { create },
          dataAttrTargets: {
            create: { method: 'POST', path: '/Contract/create' },
          },
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleCreate();
    mocks.error.mockClear();
    await vm.handleSubmit();
    expect(mocks.error).toHaveBeenCalledTimes(1);
    expect(mocks.error).toHaveBeenCalledWith('填写的日期无效');
  });

  it('页面 UI 设置点击前不挂载编辑内容，点击后挂载且关闭时销毁', async () => {
    mocks.user.userInfo = { ...{ id: 'tester', isSuperAdmin: true } };
    const wrapper = shallowMount(CrudPage, {
      global: {
        plugins: [createPinia()],
        config: {
          errorHandler: (error) => {
            throw error;
          },
        },
        stubs: {
          Page: { template: '<div><slot /></div>' },
          ATable: { inheritAttrs: false, template: '<div />' },
        },
      },
      props: { config: config() },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(wrapper.findComponent(PageDisplaySettingsDrawer).exists()).toBe(
      false,
    );
    vm.pageDisplaySettingsOpen = true;
    await flushPromises();
    expect(wrapper.findComponent(PageDisplaySettingsDrawer).exists()).toBe(
      true,
    );
    expect(vm.pageDisplaySettingsOpen).toBe(true);
    vm.pageDisplaySettingsOpen = false;
    await flushPromises();
    expect(wrapper.findComponent(PageDisplaySettingsDrawer).exists()).toBe(
      false,
    );
  });

  it('默认角色选择器沿用页面模块地址并合并同页相同查询', async () => {
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ apiModuleBase: '/custom/V1/api' }) },
    });
    await flushPromises();
    mocks.get.mockClear();
    const loader = setupState(wrapper).getDefaultOptionsLoader({
      type: 'role-select',
    });
    await Promise.all([loader('角色关键词'), loader('角色关键词')]);
    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(mocks.get).toHaveBeenCalledWith(
      '/custom/V1/api/Role/listUserRoleCode',
      {
        baseURL: '',
        params: {
          codeForKey: false,
          pageIndex: 1,
          pageSize: 500,
          containsName: '角色关键词',
        },
      },
    );
  });

  it('普通用户缺少列表权限时不请求列表策略也不弹内部错误', async () => {
    mocks.permissionAllowed = false;
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config() },
    });
    await flushPromises();
    const vm = setupState(wrapper);

    expect(vm.canQuery).toBe(false);
    expect(
      mocks.get.mock.calls.some(([path]) => String(path).includes('/list')),
    ).toBe(false);
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it('缓存页失活期间的列表刷新不弹内部权限错误，恢复后仍可读取列表', async () => {
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config() },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    mocks.error.mockClear();
    mocks.get.mockClear();

    vm.pageActive = false;
    await vm.loadList();
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.get).not.toHaveBeenCalled();

    vm.pageActive = true;
    await vm.loadList();
    expect(
      mocks.get.mock.calls.some(([path]) => String(path).includes('/list')),
    ).toBe(true);
  });

  it('活动页的旧字段策略失效时重试新策略，不把上下文变化显示给用户', async () => {
    let resolveOldPolicy!: (value: DataAttrPolicy) => void;
    const oldPolicy = new Promise<DataAttrPolicy>((resolve) => {
      resolveOldPolicy = resolve;
    });
    let listPolicyCalls = 0;
    const provider = vi.fn((operation: string) => {
      if (operation === 'list' && ++listPolicyCalls === 1) return oldPolicy;
      return Promise.resolve(policy());
    });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ dataAttrPolicyProvider: provider }) },
    });
    await flushPromises();
    clearDataAttrPolicies();
    await flushPromises();
    resolveOldPolicy(policy());
    await flushPromises();

    expect(listPolicyCalls).toBeGreaterThan(1);
    expect(
      mocks.get.mock.calls.some(([path]) => String(path).includes('/list')),
    ).toBe(true);
    expect(mocks.error).not.toHaveBeenCalled();
    expect(setupState(wrapper).dataSource).toEqual([
      { id: '1', name: '合同甲' },
    ]);
  });

  it('默认隐藏仍保留设置候选，运行时应用字段缺省并尊重显式设置', async () => {
    const field = {
      key: 'tenantId',
      label: '租户',
      form: true,
      table: true,
      search: true,
      defaultHidden: { create: true, query: true, list: true },
      defaultVisibleRoleCodes: [],
    };
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ fields: [field] }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(
      vm.effectiveFields.some(
        (item: { key: string }) => item.key === 'tenantId',
      ),
    ).toBe(true);
    expect(vm.getPageDisplayField('create', 'tenantId')).toMatchObject({
      hidden: true,
      visibleRoleCodes: [],
    });
    expect(vm.getPageDisplayHeader('tenantId')).toMatchObject({
      visible: { mode: 'hidden' },
      visibleRoleCodes: [],
    });
    vm.pageDisplayConfig.create = {
      fields: [
        { key: 'tenantId', hidden: false, visibleRoleCodes: ['CUSTOM'] },
      ],
    };
    expect(vm.getPageDisplayField('create', 'tenantId')).toMatchObject({
      hidden: false,
      visibleRoleCodes: ['CUSTOM'],
    });
  });

  it('页面显式设置身份区分同路由的模型，迟到编辑不得覆盖后发新增', async () => {
    let finishEdit!: (record: Record<string, any>) => void;
    const loadEditRecord = vi.fn(
      () =>
        new Promise<Record<string, any>>((resolve) => {
          finishEdit = resolve;
        }),
    );
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({ pageDisplaySettingCode: '/models/a', loadEditRecord }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(vm.pageDisplaySettingCode).toBe('/models/a');
    const edit = vm.handleEdit({ id: '1' });
    await vm.handleCreate();
    finishEdit({ id: '1', name: '迟到记录', optimisticLock: 4 });
    await edit;
    expect(vm.editingRecord).toBeNull();
    expect(vm.modalOpen).toBe(true);
    expect(vm.formState.name).not.toBe('迟到记录');
  });

  it('新增上下文失败不开窗，准备默认值保持新增模式并刷新当前策略', async () => {
    const prepareCreate = vi
      .fn()
      .mockRejectedValueOnce(new Error('上下文失败'))
      .mockResolvedValue({ name: '默认名称' });
    const dataAttrPolicyProvider = vi.fn(async () => policy());
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ prepareCreate, dataAttrPolicyProvider }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleCreate();
    expect(vm.modalOpen).toBe(false);
    dataAttrPolicyProvider.mockClear();
    await vm.handleCreate();
    expect(dataAttrPolicyProvider).toHaveBeenCalledWith('create');
    expect(vm.modalOpen).toBe(true);
    expect(vm.editingRecord).toBeNull();
    expect(vm.formState.name).toBe('默认名称');
  });

  it('编辑加载失败不开窗，完整响应替换列表行并提交编辑专属字段和最新版本', async () => {
    const loadEditRecord = vi
      .fn()
      .mockRejectedValueOnce(new Error('上下文失败'))
      .mockResolvedValue({
        id: '1',
        name: '完整名称',
        editOnly: '编辑专属',
        optimisticLock: 9,
      });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          loadEditRecord,
          fields: [
            { key: 'name', label: '名称', form: true },
            { key: 'editOnly', label: '编辑专属', form: true },
          ],
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    const row = { id: '1', staleSecret: '旧无权字段', optimisticLock: 1 };
    await vm.handleEdit(row);
    expect(vm.modalOpen).toBe(false);
    await vm.handleEdit(row);
    expect(vm.formState.editOnly).toBe('编辑专属');
    expect(vm.editingRecord).not.toHaveProperty('staleSecret');
    await vm.handleSubmit();
    expect(mocks.put.mock.calls.at(-1)?.[1]).toMatchObject({
      optimisticLock: 9,
      editOnly: '编辑专属',
    });
  });

  it('单独JSON编辑也读取完整记录，失败保持关闭', async () => {
    const field = {
      key: 'config',
      label: '配置',
      type: 'json' as const,
      form: true,
      jsonSchemaEditor: true,
      jsonSchema: { type: 'object' },
    };
    const loadEditRecord = vi
      .fn()
      .mockRejectedValueOnce(new Error('失败'))
      .mockResolvedValue({
        id: '1',
        config: { current: true },
        optimisticLock: 7,
      });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ loadEditRecord, fields: [field] }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleJsonFieldEdit({ id: '1' }, field);
    expect(vm.modalOpen).toBe(false);
    await vm.handleJsonFieldEdit({ id: '1', staleSecret: '旧字段' }, field);
    expect(loadEditRecord).toHaveBeenCalledTimes(2);
    expect(vm.modalOpen).toBe(true);
    expect(vm.editingRecord).toEqual({
      id: '1',
      config: { current: true },
      optimisticLock: 7,
    });
  });

  it('同路由模型按显式设置身份隔离本地列偏好，静态页面保持原存储键', async () => {
    const fields = [
      { key: 'name', label: '名称', table: true },
      { key: 'other', label: '其它', table: true },
    ];
    const dataAttrPolicyProvider = async () => policy();
    const configuration = (code?: string) =>
      config({ fields, dataAttrPolicyProvider, pageDisplaySettingCode: code });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: configuration() },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    const legacyKey = vm.tableColumnPreferenceStorageKey;
    expect(legacyKey).toBe('vben:crud-table-columns:/contracts:default');
    await wrapper.setProps({
      config: configuration('/models/local-columns-a'),
    });
    await flushPromises();
    const firstKey = vm.tableColumnPreferenceStorageKey;
    expect(firstKey).not.toBe(legacyKey);
    vm.columnSettingsOpen = true;
    await flushPromises();
    vm.shiftTableColumn(0, 1);
    const fieldKey = (field: CrudFieldConfig) => field.key;
    expect(vm.orderedTableFields.map(fieldKey)).toEqual(['other', 'name']);
    expect(JSON.parse(window.localStorage.getItem(firstKey)!)).toMatchObject({
      hiddenKeys: [],
      orderedKeys: ['other', 'name'],
    });
    vm.setTableColumnVisible('name', false);
    vm.columnSettingsOpen = false;
    await flushPromises();
    expect(vm.visibleTableFields.map(fieldKey)).toEqual(['other']);
    await wrapper.setProps({
      config: configuration('/models/local-columns-b'),
    });
    await flushPromises();
    const secondKey = vm.tableColumnPreferenceStorageKey;
    expect(secondKey).not.toBe(firstKey);
    expect(vm.hiddenTableColumnKeys).toEqual([]);
    vm.setTableColumnVisible('other', false);
    await wrapper.setProps({
      config: configuration('/models/local-columns-a'),
    });
    await flushPromises();
    expect(vm.hiddenTableColumnKeys).toEqual(['name']);
    expect(vm.orderedTableColumnKeys).toEqual(['other', 'name']);
    vm.setAllTableColumnsVisible(true);
    expect(JSON.parse(window.localStorage.getItem(firstKey)!)).toMatchObject({
      hiddenKeys: [],
      orderedKeys: ['other', 'name'],
    });
    vm.resetTableColumns();
    expect(window.localStorage.getItem(firstKey)).toBeNull();
    expect(window.localStorage.getItem(secondKey)).not.toBeNull();
    await wrapper.setProps({ config: configuration() });
    await flushPromises();
    expect(vm.tableColumnPreferenceStorageKey).toBe(legacyKey);
    window.localStorage.removeItem(firstKey);
    window.localStorage.removeItem(secondKey);
  });

  it('只读启用字段仅展示且不发送更新，原可写快捷开关继续生效', async () => {
    const record = { id: '1', enabled: true, optimisticLock: 2 };
    const update = vi.fn().mockResolvedValue({});
    const list = vi.fn().mockResolvedValue({ items: [record], totals: 1 });
    const dataAttrPolicyProvider = async () => policy();
    const field = {
      key: 'enabled',
      label: '启用',
      type: 'select' as const,
      valueType: 'boolean' as const,
      form: false,
      table: true,
      readOnly: true,
    };
    const Table = defineComponent({
      props: { dataSource: { type: Array, default: () => [] } },
      setup(props, { slots }) {
        return () =>
          h(
            'div',
            props.dataSource?.length
              ? slots.bodyCell?.({
                  column: { key: 'enabled' },
                  record: props.dataSource[0],
                })
              : [],
          );
      },
    });
    const wrapper = shallowMount(CrudPage, {
      global: {
        config: { errorHandler: () => {} },
        renderStubDefaultSlot: true,
        stubs: { ATable: Table, ListBeautifyCell: false, ATag: false },
      },
      props: {
        config: config({
          fields: [field],
          apiService: { list, update },
          dataAttrPolicyProvider,
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(wrapper.findComponent({ name: 'ASwitch' }).exists()).toBe(false);
    expect(wrapper.text()).toContain('启用');
    await vm.updateBooleanEnableField(record, field, false);
    expect(update).not.toHaveBeenCalled();
    expect(record.enabled).toBe(true);
    await wrapper.setProps({
      config: config({
        fields: [{ ...field, readOnly: false }],
        apiService: { list, update },
        dataAttrPolicyProvider,
      }),
    });
    await flushPromises();
    const toggle = wrapper.findComponent({ name: 'ASwitch' });
    expect(toggle.exists()).toBe(true);
    toggle.vm.$emit('change', false);
    await flushPromises();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '1',
        enabled: false,
        optimisticLock: 2,
        autoForceUpdateField: false,
      }),
    );
  });

  it('查询停用时通配授权也不请求列表或加载查询策略，仍可新增', async () => {
    const list = vi.fn().mockResolvedValue({ items: [], totals: 0 });
    const dataAttrPolicyProvider = vi.fn(async (_operation: string) =>
      policy(),
    );
    const wrapper = shallowMount(CrudPage, {
      global: {
        config: { errorHandler: () => {} },
        renderStubDefaultSlot: true,
      },
      props: {
        config: config({
          allowQuery: false,
          allowCreate: true,
          apiService: { list },
          dataAttrPolicyProvider,
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(vm.canQuery).toBe(false);
    expect(wrapper.find('.vben-crud-search-actions').exists()).toBe(false);
    await vm.loadList();
    expect(list).not.toHaveBeenCalled();
    expect(
      dataAttrPolicyProvider.mock.calls.some(
        ([operation]) => operation === 'list',
      ),
    ).toBe(false);
    await vm.handleCreate();
    expect(vm.modalOpen).toBe(true);
    expect(dataAttrPolicyProvider).toHaveBeenCalledWith('create');
  });

  it('导出等待期间修改查询和排序时后续页保留开始时的条件快照', async () => {
    const list = vi.fn().mockResolvedValue({ items: [], totals: 0 });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          // 手动查询场景：修改条件时不另发首页请求，单独验证导出快照。
          defaultQueryAutoSearch: false,
          apiService: { list },
          dataAttrPolicyProvider: async () => policy(),
          fields: [
            {
              key: 'name',
              label: '名称',
              search: true,
              table: true,
              sortable: true,
            },
          ],
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    vm.searchState.name = '原条件';
    vm.tableSorterState.field = 'name';
    vm.tableSorterState.order = 'ascend';
    let finishFirstPage: (result: {
      items: Array<{ id: string; name: string }>;
      totals: number;
    }) => void = () => {
      throw new Error('首页请求尚未发出');
    };
    list.mockClear();
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirstPage = resolve;
        }),
    );
    list.mockResolvedValueOnce({ items: [], totals: 2001 });
    const exporting = vm.fetchExportRecords();
    await flushPromises();
    const initialParams = { ...list.mock.calls[0]?.[0] };
    expect(initialParams).toMatchObject({
      name: '原条件',
      pageIndex: 1,
      pageSize: 2000,
    });
    vm.searchState.name = '新条件';
    vm.tableSorterState.order = 'descend';
    finishFirstPage({
      items: Array.from({ length: 2000 }, (_, index) => ({
        id: String(index),
        name: '原条件记录',
      })),
      totals: 2001,
    });
    expect(await exporting).toHaveLength(2000);
    expect(list.mock.calls[1]?.[0]).toEqual({ ...initialParams, pageIndex: 2 });
    expect(vm.searchState.name).toBe('新条件');
    expect(vm.tableSorterState.order).toBe('descend');
  });

  it('导出在服务端裁剪页大小后继续读取全部分页', async () => {
    const list = vi.fn().mockResolvedValue({ items: [], totals: 0 });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: { list },
          dataAttrPolicyProvider: async () => policy(),
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    list.mockClear();
    list.mockImplementation(async ({ pageIndex }: { pageIndex: number }) => {
      const start = (pageIndex - 1) * 100;
      return {
        items: Array.from(
          { length: Math.max(0, Math.min(100, 250 - start)) },
          (_, index) => ({
            id: String(start + index),
            name: `记录${start + index}`,
          }),
        ),
        pageIndex,
        pageSize: 100,
        totals: 250,
      };
    });

    const records = await vm.fetchExportRecords();
    expect(records).toHaveLength(250);
    expect(list.mock.calls.map(([params]) => params.pageIndex)).toEqual([
      1, 2, 3,
    ]);
    expect(list.mock.calls.every(([params]) => params.pageSize === 2000)).toBe(
      true,
    );
  });

  it('导出总数未知时继续读取短页直到空页', async () => {
    const list = vi.fn().mockResolvedValue({ items: [], totals: 0 });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: { list },
          dataAttrPolicyProvider: async () => policy(),
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    list.mockClear();
    const pages = [
      [
        { id: '1', name: '首页甲' },
        { id: '2', name: '首页乙' },
      ],
      [{ id: '3', name: '次页甲' }],
    ];
    list.mockImplementation(async ({ pageIndex }: { pageIndex: number }) => ({
      items: pages[pageIndex - 1] ?? [],
      pageIndex,
      pageSize: 2,
      totals: -1,
    }));

    const records = await vm.fetchExportRecords();
    expect(records).toHaveLength(3);
    expect(list.mock.calls.map(([params]) => params.pageIndex)).toEqual([
      1, 2, 3,
    ]);
  });

  it('导出遇到服务端重复返回首页时拒绝生成数据', async () => {
    const list = vi.fn().mockResolvedValue({ items: [], totals: 0 });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: { list },
          dataAttrPolicyProvider: async () => policy(),
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    list.mockClear();
    list.mockResolvedValue({
      items: [
        { id: '1', name: '首页甲' },
        { id: '2', name: '首页乙' },
      ],
      pageIndex: 1,
      pageSize: 2,
      totals: 4,
    });

    vm.exportSelectedFieldKeys = ['name'];
    await vm.handleExportConfirm();
    expect(list).toHaveBeenCalledTimes(2);
    expect(mocks.download).not.toHaveBeenCalled();
    expect(vm.exporting).toBe(false);
  });

  it('导出末次空页等待期间策略失效时拒绝下载已读取记录', async () => {
    const list = vi.fn().mockResolvedValue({ items: [], totals: 0 });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: { list },
          dataAttrPolicyProvider: async () => policy(),
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    vm.exportSelectedFieldKeys = ['name'];
    expect(vm.selectedExportFields).toHaveLength(1);
    let finishEmptyPage: (result: {
      items: never[];
      totals: number;
    }) => void = () => {
      throw new Error('末页请求尚未发出');
    };
    list.mockClear();
    list.mockResolvedValueOnce({
      items: Array.from({ length: 2000 }, (_, index) => ({
        id: String(index),
        name: '已读取记录',
      })),
      totals: 2001,
    });
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishEmptyPage = resolve;
        }),
    );
    const exporting = vm.handleExportConfirm();
    await flushPromises();
    expect(list).toHaveBeenCalledTimes(2);
    clearDataAttrPolicies();
    finishEmptyPage({ items: [], totals: 2000 });
    await exporting;
    expect(mocks.download).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith(
      '权限上下文已变化，请重新确认后保存',
    );
    expect(vm.exporting).toBe(false);
  });

  it('导出复用列表服务，显式路径保持HTTP请求', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ items: [{ id: '1', name: '服务记录' }], totals: 1 });
    const dataAttrPolicyProvider = vi.fn(async () => policy());
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({ apiService: { list }, dataAttrPolicyProvider }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(vm.dataSource[0]?.name).toBe('服务记录');
    list.mockClear();
    expect(await vm.fetchExportRecords()).toEqual([
      { id: '1', name: '服务记录' },
    ]);
    expect(list).toHaveBeenCalledOnce();
    await wrapper.setProps({
      config: config({
        apiService: { list },
        dataAttrPolicyProvider,
        listPath: '/Contract/custom-list',
      }),
    });
    await flushPromises();
    list.mockClear();
    mocks.get.mockClear();
    await vm.fetchExportRecords();
    expect(list).not.toHaveBeenCalled();
    expect(mocks.get).toHaveBeenCalledWith(
      '/Contract/custom-list',
      expect.anything(),
    );
  });

  it('自定义删除收到第三参数完整记录，默认删除请求仍只传主键', async () => {
    const remove = vi.fn().mockResolvedValue({});
    const dataAttrPolicyProvider = vi.fn(async () => policy());
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: { delete: remove },
          dataAttrPolicyProvider,
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    const record = { id: '1', optimisticLock: 8, name: '记录' };
    await vm.handleDelete(record);
    expect(remove).toHaveBeenCalledWith({ id: '1' }, undefined, record);
    await wrapper.setProps({ config: config({ dataAttrPolicyProvider }) });
    await flushPromises();
    await vm.handleDelete(record);
    expect(mocks.delete).toHaveBeenCalledWith(
      '/Contract/delete',
      expect.objectContaining({ params: { id: '1' } }),
    );
  });

  it('禁用批量接口的策略失败时不打开导入表单', async () => {
    const batchCreate = vi.fn();
    const apiService = { batchCreate };
    ResAuthorize({ domain: 'contract', type: '合同', action: '批量新增' })(
      apiService,
      'batchCreate',
      { value: batchCreate },
    );
    const loader = vi.fn(async (query: PolicyQuery) => {
      if ('operation' in query && query.operation.endsWith('批量新增'))
        throw new Error('请求参数异常');
      const result = policy('operation' in query ? query.operation : '');
      result.restricted = false;
      return { version: 1, policies: [result] };
    });
    configureDataAttrPolicyLoader(loader);
    const wrapper = shallowMount(CrudPage, {
      global: {
        config: { errorHandler: () => {} },
        renderStubDefaultSlot: true,
      },
      props: { config: config({ apiService }) },
    });
    await flushPromises();
    expect(
      loader.mock.calls.some(
        ([query]) =>
          'operation' in query && query.operation.endsWith('批量新增'),
      ),
    ).toBe(false);

    const state = setupState(wrapper);
    await state.openImportModal();

    expect(state.importModalOpen).toBe(false);
    expect(mocks.error).toHaveBeenCalled();
    expect(batchCreate).not.toHaveBeenCalled();
  });

  it('组织对象由全组织权限用户清空时提交空值与强制更新标记', async () => {
    Object.assign(mocks.user.userInfo, { canAccessAllOrg: true, admin: true, roleList: ['R_ADMIN'] });
    configureDataAttrPolicyLoader(async (query) => {
      const result = policy('operation' in query ? query.operation : 'contract:合同::操作');
      Object.assign(result, { restricted: false, groups: [], nodes: {}, requestRoots: [], viewRoots: { request: [], response: [] }, responseRoot: null });
      return { version: 1, policies: [result] };
    });
    const update = vi.fn().mockResolvedValue(true);
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ organizedObject: true, apiService: { update }, dataAttrTargets: { update: { method: 'PUT', path: '/Contract/update' } }, fields: [{ key: 'orgId', label: '组织', type: 'org-tree-select' }] }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleEdit({ id: '1', orgId: 'org-1' });
    vm.formState.orgId = undefined;
    await vm.handleSubmit();
    expect(mocks.error.mock.calls).toEqual([]);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ orgId: null, forceUpdateFields: ['orgId'] }));
  });

  it.each([
    ['更换', 'tenant-new', 'tenant-new'],
    ['清空', undefined, null],
  ])('平台超管%s租户时检查真实组件提交载荷', async (_case, chosen, expected) => {
    Object.assign(mocks.user.userInfo, { id: 'sa', roles: ['R_PLATFORM_SA'] });
    configureDataAttrPolicyLoader(async (query) => {
      const result = policy('operation' in query ? query.operation : 'contract:合同::操作');
      Object.assign(result, { restricted: false, groups: [], nodes: {}, requestRoots: [], viewRoots: { request: [], response: [] }, responseRoot: null });
      return { version: 1, policies: [result] };
    });
    const update = vi.fn().mockResolvedValue(true);
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ apiService: { update }, dataAttrTargets: { update: { method: 'PUT', path: '/Contract/update' } }, fields: [{ key: 'tenantId', label: '租户', type: 'select' }, { key: 'name', label: '名称' }] }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleEdit({ id: '1', tenantId: 'tenant-old', name: '旧名称' });
    vm.pageDisplayConfig.edit.fields = [{ key: 'tenantId', hidden: false }];
    vm.formState.tenantId = chosen;
    vm.formState.name = '新名称';
    await vm.handleSubmit();
    expect(update).toHaveBeenCalledOnce();
    expect(update.mock.calls[0]?.[0]).toMatchObject({ id: '1', tenantId: expected, name: '新名称' });
  });

  it('平台超管编辑默认展提，主动隐藏后保留原记录租户定位上下文', async () => {
    Object.assign(mocks.user.userInfo, { id: 'sa', roles: ['R_PLATFORM_SA'] });
    const update = vi.fn().mockResolvedValue(true);
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ apiService: { update }, dataAttrPolicyProvider: () => ({ ...policy(), restricted: false, groups: [], nodes: {}, requestRoots: [], responseRoot: null, viewRoots: { request: [], response: [] } }), fields: [{ key: 'tenantId', label: '租户', type: 'select' }, { key: 'name', label: '名称' }] }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(vm.getPageDisplayField('edit', 'tenantId').hidden).toBe(false);
    vm.pageDisplayConfig.edit.fields = [
      { key: 'tenantId', hidden: true, tenantSubmitModeExplicit: true },
    ];
    expect(vm.getPageDisplayField('edit', 'tenantId').hidden).toBe(true);
    expect(vm.getPageDisplayField('create', 'tenantId').hidden).toBe(false);
    await vm.handleEdit({ id: '1', tenantId: 'tenant-old', name: '旧名称' });
    vm.formState.tenantId = 'tenant-new';
    vm.formState.name = '新名称';
    await vm.handleSubmit();
    expect(update).toHaveBeenCalledOnce();
    expect(update.mock.calls[0]?.[0]).toMatchObject({ id: '1', tenantId: 'tenant-old', name: '新名称' });
  });

  it('查询组织字段通过通用选择器回填组织 ID', async () => {
    Object.assign(mocks.user.userInfo, { admin: true, roleList: ['R_ADMIN'] });
    configureDataAttrPolicyLoader(async (query) => {
      const result = policy(
        'operation' in query ? query.operation : 'contract:合同::操作',
      );
      result.restricted = false;
      result.groups = [];
      result.nodes = {};
      result.requestRoots = [];
      result.viewRoots = { request: [], response: [] };
      result.responseRoot = null;
      return { version: 1, policies: [result] };
    });
    const wrapper = shallowMount(CrudPage, {
      global: {
        config: { errorHandler: () => {} },
        renderStubDefaultSlot: true,
      },
      props: {
        config: config({
          fields: [
            {
              key: 'orgId',
              label: '所属组织',
              type: 'org-tree-select',
              search: true,
              form: true,
            },
          ],
        }),
      },
    });
    await flushPromises();

    expect(
      setupState(wrapper).searchFields.map(
        (field: { key: string }) => field.key,
      ),
    ).toContain('orgId');
    const selector = wrapper.findComponent(UserOrgSelector);
    expect(selector.exists()).toBe(true);
    expect(selector.props('selectableTypes')).toEqual(['org']);
    expect(selector.props('valueMode')).toBe('id');
    selector.vm.$emit('update:modelValue', 'org-2');
    const state = setupState(wrapper);
    expect(state.searchState.orgId).toBe('org-2');

    await state.handleCreate();
    await flushPromises();
    expect(
      state.visibleFormFields.map((field: { key: string }) => field.key),
    ).toContain('orgId');
    state.updateFormFieldInput(state.visibleFormFields[0], 'org-3');
    expect(state.formState.orgId).toBe('org-3');

    await state.handleEdit({ id: 'record-1', orgId: 'org-1' });
    await flushPromises();
    expect(state.formState.orgId).toBe('org-1');
  });

  it('平台表单切换租户清除关联字段并阻止未选租户时选择', async () => {
    Object.assign(mocks.user.userInfo, {
      platformUser: true,
      roleList: ['R_PLATFORM_SA'],
    });
    configureDataAttrPolicyLoader(async (query) => {
      const result = policy(
        'operation' in query ? query.operation : 'contract:合同::操作',
      );
      Object.assign(result, {
        restricted: false,
        groups: [],
        nodes: {},
        requestRoots: [],
        viewRoots: { request: [], response: [] },
        responseRoot: null,
      });
      return { version: 1, policies: [result] };
    });
    const unscoped = vi.fn(async () => []);
    const scoped = vi.fn(async () => []);
    let resolveOld!: (value: { label: string; value: string }[]) => void;
    const tenantLoadOptions = vi.fn((tenantId: string) =>
      tenantId === 'tenant-a'
        ? new Promise<{ label: string; value: string }[]>((resolve) => {
            resolveOld = resolve;
          })
        : Promise.resolve([{ label: '乙伙伴', value: 'partner-b' }]),
    );
    const wrapper = shallowMount(CrudPage, {
      global: {
        config: { errorHandler: () => {} },
        renderStubDefaultSlot: true,
      },
      props: {
        config: config({
          fields: [
            { key: 'tenantId', label: '租户', type: 'select' },
            { key: 'orgId', label: '组织', type: 'org-tree-select' },
            { key: 'ownerId', label: '用户', type: 'user-tree-select' },
            {
              key: 'partnerId',
              label: '伙伴',
              type: 'select',
              tenantDependent: true,
              tenantLoadOptions,
            },
            {
              key: 'domain',
              label: '完整域名',
              type: 'select',
              allowInput: true,
              tenantDependent: true,
              allowWithoutTenant: true,
              loadOptions: unscoped,
              tenantLoadOptions: scoped,
            },
          ],
        }),
      },
    });
    await flushPromises();
    const state = setupState(wrapper);
    await state.handleCreate();
    await flushPromises();
    const field = (key: string) =>
      state.visibleFormFields.find((item: { key: string }) => item.key === key);
    expect(state.isFormFieldInteractionDisabled(field('orgId'))).toBe(true);
    state.updateFormFieldInput(field('tenantId'), 'tenant-a');
    state.updateFormFieldInput(field('orgId'), 'org-a');
    expect(state.isFormFieldInteractionDisabled(field('ownerId'))).toBe(false);
    state.updateFormFieldInput(field('ownerId'), 'user-a');
    expect(state.formState.ownerId).toBe('user-a');
    state.updateFormFieldInput(field('partnerId'), 'partner-a');
    expect(state.isFormFieldInteractionDisabled(field('orgId'))).toBe(false);
    state.updateFormFieldInput(field('domain'), 'a.test');
    await state.hydrateInitialChoiceValue(field('domain'), state.formState);
    expect(scoped).toHaveBeenCalledWith('tenant-a', '');
    const oldRequest = state.loadFieldOptions(field('partnerId'), '', true);
    state.updateFormFieldInput(field('tenantId'), 'tenant-b');
    await state.loadFieldOptions(field('partnerId'), '', true);
    resolveOld([{ label: '甲伙伴', value: 'partner-a' }]);
    await oldRequest;
    expect(state.optionState.partnerId).toEqual([
      { label: '乙伙伴', value: 'partner-b' },
    ]);
    expect(state.formState.orgId).toBeUndefined();
    expect(state.formState.ownerId).toBeUndefined();
    expect(state.formState.partnerId).toBeUndefined();
    expect(state.formState.domain).toBeUndefined();
    state.updateFormFieldInput(field('tenantId'), undefined);
    expect(state.isFormFieldInteractionDisabled(field('domain'))).toBe(false);
    await state.loadFieldOptions(field('domain'), '', true);
    expect(unscoped).toHaveBeenCalledTimes(1);
    await state.handleEdit({
      id: 'site-b',
      tenantId: 'tenant-b',
      domain: 'manual.test',
    });
    await flushPromises();
    expect(scoped).toHaveBeenLastCalledWith('tenant-b', '');
    expect(state.formState.domain).toBe('manual.test');
    state.modalOpen = false;
    await flushPromises();
    expect(state.optionLoadedState.domain).toBe(false);
  });

  it('用户字段在查询和表单使用仅用户单选，保持 ID 和自定义授权加载器', async () => {
    Object.assign(mocks.user.userInfo, { admin: true, roleList: ['R_ADMIN'] });
    configureDataAttrPolicyLoader(async (query) => {
      const result = policy(
        'operation' in query ? query.operation : 'contract:合同::操作',
      );
      result.restricted = false;
      result.groups = [];
      result.nodes = {};
      result.requestRoots = [];
      result.viewRoots = { request: [], response: [] };
      result.responseRoot = null;
      return { version: 1, policies: [result] };
    });
    const loader = vi.fn(async () => []);
    const resolver = vi.fn(async () => []);
    const wrapper = shallowMount(CrudPage, {
      global: {
        config: { errorHandler: () => {} },
        renderStubDefaultSlot: true,
      },
      props: {
        config: config({
          fields: [
            {
              key: 'ownerId',
              label: '负责人',
              type: 'user-tree-select',
              search: true,
              form: true,
              userLoadApi: loader,
              userResolveRecords: resolver,
            },
          ],
        }),
      },
    });
    await flushPromises();
    const selector = wrapper.findComponent(UserOrgSelector);
    expect(selector.props('selectableTypes')).toEqual(['user']);
    expect(selector.props('maxSelectCount')).toBe(1);
    expect(selector.props('multiple')).toBe(false);
    expect(selector.props('userLoadApi')).toBe(loader);
    expect(selector.props('resolveRecords')).toBe(resolver);
    selector.vm.$emit('update:modelValue', 'user-2');
    const state = setupState(wrapper);
    expect(state.searchState.ownerId).toBe('user-2');
    await state.handleCreate();
    await flushPromises();
    state.updateFormFieldInput(state.visibleFormFields[0], 'user-3');
    expect(state.formState.ownerId).toBe('user-3');
    await state.handleEdit({ id: 'record-1', ownerId: 'user-1' });
    await flushPromises();
    expect(state.formState.ownerId).toBe('user-1');
  });

  it('辅助选项失败在当前授权上下文只尝试一次，权限变化允许重试且停用页不加载', async () => {
    const loader = vi
      .fn()
      .mockRejectedValue(new Error('Unauthorized operation'));
    const field = {
      key: 'level',
      label: '用户等级',
      table: false,
      loadOptions: loader,
    };
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ fields: [field] }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.loadTableDisplayOptions(field);
    clearDataAttrPolicies();
    await flushPromises();
    await vm.loadTableDisplayOptions(field);
    expect(loader).toHaveBeenCalledOnce();
    expect(mocks.warning).toHaveBeenCalledWith(
      expect.stringContaining('暂显示原始值'),
    );
    vm.pageActive = false;
    mocks.access.accessCodes = ['new-grant'];
    await vm.loadTableDisplayOptions(field);
    expect(loader).toHaveBeenCalledOnce();
    vm.pageActive = true;
    loader.mockResolvedValue([{ label: '普通', value: 'Normal' }]);
    await vm.loadTableDisplayOptions(field);
    expect(loader).toHaveBeenCalledTimes(2);
    mocks.access.accessCodes = [];
  });
  it('真实组件排除无权必填字段，并在默认值和转换器回填之后裁剪最终创建载荷', async () => {
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          defaultFormValues: { amount: 600 },
          transformSubmit: (values) => ({
            ...values,
            amount: null,
            forceUpdateFields: ['amount', 'name'],
          }),
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleCreate();
    vm.formState.name = '新合同';
    expect(
      vm.visibleFormFields.map((field: { key: string }) => field.key),
    ).not.toContain('amount');
    expect(
      vm.submittableFormFields.map((field: { key: string }) => field.key),
    ).not.toContain('amount');
    await vm.handleSubmit();
    expect(mocks.post).toHaveBeenCalledWith(
      '/Contract/create',
      expect.objectContaining({ name: '新合同', forceUpdateFields: ['name'] }),
      expect.anything(),
    );
    expect(mocks.post.mock.calls.at(-1)?.[1]).not.toHaveProperty('amount');
  });
  it('新增和编辑仅展示有权复杂对象分组，并排除无权对象', async () => {
    const restricted = policy();
    restricted.groups = [
      { id: 'bank', name: '结算账户信息', allowed: true },
      { id: 'invoice', name: '开票信息', allowed: false },
    ];
    restricted.nodes = {
      dto: {
        kind: 'object',
        fields: [
          { name: 'name', wireName: 'name', groupIds: [], nodeId: 'value' },
          {
            name: 'bankAccount',
            wireName: 'bankAccount',
            groupIds: ['bank'],
            nodeId: 'bank',
          },
          {
            name: 'invoiceInfo',
            wireName: 'invoiceInfo',
            groupIds: ['invoice'],
            nodeId: 'invoice',
          },
        ],
      },
      bank: {
        kind: 'object',
        fields: [
          {
            name: 'bankName',
            wireName: 'bankName',
            groupIds: [],
            nodeId: 'value',
          },
        ],
      },
      invoice: {
        kind: 'object',
        fields: [
          { name: 'taxNo', wireName: 'taxNo', groupIds: [], nodeId: 'value' },
        ],
      },
      value: { kind: 'value' },
    };
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          dataAttrPolicyProvider: async () => restricted,
          fields: [
            { key: 'name', label: '名称', form: true },
            { key: 'bankName', label: '开户行名称', complexGroupKey: 'bank' },
            {
              key: 'invoiceTaxNo',
              label: '纳税人识别号',
              complexGroupKey: 'invoice',
            },
          ],
          complexGroups: [
            {
              key: 'bank',
              title: '结算账户信息',
              submitKey: 'bankAccount',
              fieldMappings: { bankName: 'bankName' },
            },
            {
              key: 'invoice',
              title: '开票信息',
              submitKey: 'invoiceInfo',
              fieldMappings: { invoiceTaxNo: 'taxNo' },
            },
          ],
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleCreate();
    await flushPromises();
    expect(
      vm.visibleFormFields.map((field: { key: string }) => field.key),
    ).toContain('bankName');
    expect(
      vm.visibleFormFields.map((field: { key: string }) => field.key),
    ).not.toContain('invoiceTaxNo');
    expect(
      vm.displayedFormBlocks.map(
        (block: { complexGroupKey?: string }) => block.complexGroupKey,
      ),
    ).toContain('bank');
    expect(
      vm.displayedFormBlocks.map(
        (block: { complexGroupKey?: string }) => block.complexGroupKey,
      ),
    ).not.toContain('invoice');
    vm.formState.name = '测试';
    vm.formState.bankName = '测试银行';
    vm.formState.invoiceTaxNo = '不能提交';
    vm.complexGroupEnabled.bank = true;
    vm.complexGroupEnabled.invoice = true;
    await vm.handleSubmit();
    expect(mocks.post.mock.calls.at(-1)?.[1]).toMatchObject({
      bankAccount: { bankName: '测试银行' },
    });
    expect(mocks.post.mock.calls.at(-1)?.[1]).not.toHaveProperty('invoiceInfo');
    await vm.handleEdit({
      id: '1',
      name: '测试',
      bankAccount: { bankName: '测试银行' },
      invoiceInfo: { taxNo: '不能读取' },
    });
    await flushPromises();
    expect(
      vm.visibleFormFields.map((field: { key: string }) => field.key),
    ).toContain('bankName');
    expect(
      vm.visibleFormFields.map((field: { key: string }) => field.key),
    ).not.toContain('invoiceTaxNo');
  });
  it('真实组件更新保留显式空值，清理转换器恢复的字段和forceUpdateFields', async () => {
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          transformSubmit: (values) => ({
            ...values,
            amount: [],
            forceUpdateFields: ['amount', 'name'],
          }),
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleEdit({
      id: '1',
      name: '原名称',
      amount: 100,
      optimisticLock: 2,
    });
    vm.formState.name = '';
    await vm.handleSubmit();
    const payload = mocks.put.mock.calls.at(-1)?.[1];
    expect(payload).toMatchObject({
      id: '1',
      // 文本输入默认把完全为空的值提交为 null，仍作为显式空值参与更新。
      name: null,
      optimisticLock: 2,
      forceUpdateFields: ['name'],
    });
    expect(payload).not.toHaveProperty('amount');
  });

  it('组合列只提交所选真实字段，撤销映射或选择无权字段后不复用旧排序', async () => {
    const list = {
      ...policy(),
      sortFields: {
        name: { stringLength: 128 },
        amount: {},
        code: { stringLength: 64 },
      },
    };
    const wrapper = shallowMount(CrudPage, {
      props: {
        config: config({
          dataAttrPolicyProvider: async () => list,
          fields: [
            ...config().fields,
            { key: 'code', label: '编码', table: true },
            { key: 'fakeName', label: '前端名称', table: true, sortable: true },
          ],
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(vm.sortTargets.map((item: { value: string }) => item.value)).toEqual(
      ['name', 'code'],
    );
    expect(
      vm.isTableFieldSortable({
        key: 'fakeName',
        label: '前端名称',
        sortable: true,
      }),
    ).toBe(false);
    const header = {
      key: 'virtual_combo',
      label: '组合显示',
      virtual: true,
      sortable: true,
      sortField: 'code',
    };
    vm.previewPageDisplay({ version: 1, list: { headers: [header] } });
    await flushPromises();
    const column = vm.tableFields.find(
      (item: { key: string }) => item.key === header.key,
    );
    expect(vm.isTableFieldSortable(column)).toBe(true);
    Object.assign(
      vm.tableSorterState,
      vm.normalizeTableSorter({
        columnKey: header.key,
        column: { sortField: vm.getTableSortField(column) },
        order: 'ascend',
      }),
    );
    expect(vm.buildSortParams()).toEqual({ orderBy: 'code', orderDir: 'Asc' });
    vm.tableSorterState.order = 'descend';
    expect(vm.buildSortParams()).toEqual({ orderBy: 'code', orderDir: 'Desc' });
    for (const sortField of ['amount', 'fakeName', 'name,code', '']) {
      vm.previewPageDisplay({
        version: 1,
        list: { headers: [{ ...header, sortField }] },
      });
      await flushPromises();
      expect(vm.isTableFieldSortable(column)).toBe(false);
      expect(vm.buildSortParams()).toEqual({});
    }
  });

  it('固定条件和查询草稿含受限属性时阻止发送，旧排序不携带受限字段', async () => {
    mocks.route.meta = { fixedQuery: { amount: 100 } };
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config() },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.loadList();
    expect(vm.listError).toContain('属性');
    expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining('属性'));
    expect(
      mocks.get.mock.calls.filter(([path]) => String(path).includes('/list')),
    ).toHaveLength(0);
    wrapper.unmount();
    mocks.route.meta = {};
    const second = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config() },
    });
    await flushPromises();
    const state = setupState(second);
    mocks.get.mockClear();
    state.tableSorterState.field = 'amount';
    state.tableSorterState.order = 'ascend';
    await state.loadList();
    // 金额列默认不可排序，遗留状态不进入请求；受限属性的查询草稿仍需拦截。
    expect(state.listError).toBe('');
    expect(mocks.get).toHaveBeenCalledWith(
      '/Contract/list',
      expect.not.objectContaining({ orderBy: 'amount' }),
    );
    state.tableSorterState.field = undefined;
    state.tableSorterState.order = undefined;
    state.searchState.amount = 300;
    mocks.get.mockClear();
    await state.loadList();
    expect(state.listError).toContain('属性');
    expect(mocks.get).not.toHaveBeenCalled();
    expect(state.searchState.amount).toBe(300);
  });

  it('apiService别名通过唯一操作策略加载，前端不按create名字猜路径', async () => {
    const queryLog: unknown[] = [];
    configureDataAttrPolicyLoader(async (query) => {
      queryLog.push(query);
      return {
        version: 1,
        policies: [
          policy(
            'operation' in query ? query.operation : 'contract:合同::操作',
          ),
        ],
      };
    });
    const create = vi.fn().mockResolvedValue({});
    const service = { create };
    ResAuthorize({
      domain: 'contract',
      type: '合同',
      action: '提交专用',
      onlyRequireAuthenticated: true,
    })(service, 'create', { value: create });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ apiService: service }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleCreate();
    vm.formState.name = '测试';
    await vm.handleSubmit();
    expect(queryLog).toContainEqual({ operation: 'contract:合同::提交专用' });
    expect(queryLog).not.toContainEqual({
      method: 'POST',
      path: '/Contract/create',
    });
    expect(create).toHaveBeenCalledWith(
      expect.not.objectContaining({ amount: expect.anything() }),
    );
  });

  it('列表、导出候选和响应记录排除无权字段；策略失效时立即禁用旧权限', async () => {
    let allowed = true;
    configureDataAttrPolicyLoader(async (query) => {
      const result = policy(
        'operation' in query ? query.operation : 'contract:合同::操作',
      );
      const finance = result.groups[0];
      if (finance) finance.allowed = allowed;
      return { version: 1, policies: [result] };
    });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config() },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(
      vm.exportableFields.map((field: { key: string }) => field.key),
    ).toContain('amount');
    vm.exportSelectedFieldKeys = ['amount', 'name'];
    await vm.handleExportConfirm();
    const authorizedExport = new TextDecoder().decode(
      mocks.download.mock.calls.at(-1)?.[0] as Uint8Array,
    );
    expect(authorizedExport).toContain('金额');
    expect(authorizedExport).toContain('500');

    allowed = false;
    clearDataAttrPolicies();
    expect(
      vm.visibleTableFields.map((field: { key: string }) => field.key),
    ).not.toContain('amount');
    await flushPromises();
    expect(
      vm.exportableFields.map((field: { key: string }) => field.key),
    ).not.toContain('amount');
    mocks.download.mockClear();
    await vm.handleExportConfirm();
    expect(mocks.download).toHaveBeenCalledOnce();
    const unauthorizedExport = new TextDecoder().decode(
      mocks.download.mock.calls[0]?.[0] as Uint8Array,
    );
    expect(unauthorizedExport).not.toContain('金额');
    expect(unauthorizedExport).not.toContain('500');
    expect(
      vm.selectedExportFields.map((field: { key: string }) => field.key),
    ).not.toContain('amount');
    await vm.loadList();
    expect(vm.dataSource[0]).not.toHaveProperty('amount');
  });

  it('批量导入仅提供有权字段映射，并忽略无权列继续导入', async () => {
    let allowed = true;
    const batchCreate = vi.fn().mockResolvedValue({});
    const provider = async () => {
      const result = policy();
      const finance = result.groups[0];
      if (finance) finance.allowed = allowed;
      return result;
    };
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          apiService: { batchCreate },
          dataAttrPolicyProvider: provider,
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.dataAttrAccess.ensure('batchCreate');
    vm.importSheet = { headers: ['名称', '金额'], rows: [['合同甲', '500']] };
    vm.importMappings = [
      { fieldKey: 'name', header: '名称', converter: 'trim' },
      { fieldKey: 'amount', header: '金额', converter: 'trim' },
    ];

    expect(
      vm.importableFields.map((field: { key: string }) => field.key),
    ).toContain('amount');
    await vm.handleImportConfirm();
    expect(batchCreate).toHaveBeenCalledWith([
      { name: '合同甲', amount: '500' },
    ]);

    allowed = false;
    await vm.dataAttrAccess.ensure('batchCreate', true);
    expect(
      vm.importableFields.map((field: { key: string }) => field.key),
    ).not.toContain('amount');
    vm.importMappings = [
      { fieldKey: 'name', header: '名称', converter: 'trim' },
    ];
    batchCreate.mockClear();
    await vm.handleImportConfirm();
    expect(batchCreate).toHaveBeenCalledWith([{ name: '合同甲' }]);

    wrapper.unmount();
  });

  it('无组策略重复使用缓存，默认值保持原提交行为', async () => {
    const loader = vi.fn(async () => {
      const result = policy();
      result.restricted = false;
      result.groups = [];
      result.nodes = {};
      result.requestRoots = [];
      result.viewRoots = { request: [], response: [] };
      result.responseRoot = null;
      return { version: 1, policies: [result] };
    });
    configureDataAttrPolicyLoader(loader);
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ defaultFormValues: { amount: 800 } }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleCreate();
    vm.formState.name = '公开记录';
    await vm.handleSubmit();
    expect(mocks.post.mock.calls.at(-1)?.[1]).toMatchObject({
      name: '公开记录',
      amount: 800,
    });
    const count = loader.mock.calls.length;
    await vm.dataAttrAccess.ensure('create');
    await vm.dataAttrAccess.ensure('create');
    expect(loader).toHaveBeenCalledTimes(count);
  });

  it('提交期间撤权保留草稿，不自动重写或重试保存', async () => {
    let finish: ((payload: Record<string, any>) => void) | undefined;
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          transformSubmit: (_values) =>
            new Promise((resolve) => {
              finish = resolve;
            }),
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleCreate();
    vm.formState.name = '保留草稿';
    const saving = vm.handleSubmit();
    await flushPromises();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    configureDataAttrPolicyLoader(async (query) => ({
      version: 1,
      policies: [
        policy('operation' in query ? query.operation : 'contract:合同::操作'),
      ],
    }));
    await flushPromises();
    finish?.({ name: '保留草稿' });
    await saving;
    expect(mocks.post).not.toHaveBeenCalled();
    expect(vm.formState.name).toBe('保留草稿');
    expect(vm.modalOpen).toBe(true);
    expect(vm.submitting).toBe(false);
    errorLog.mockRestore();
  });
  it('受限主键不可被裁剪成更宽的更新，普通名称也不发送', async () => {
    configureDataAttrPolicyLoader(async (query) => {
      const result = policy(
        'operation' in query ? query.operation : 'contract:合同::操作',
      );
      result.nodes.dto?.fields?.push({
        name: 'id',
        wireName: 'id',
        groupIds: ['finance'],
        nodeId: 'value',
      });
      return { version: 1, policies: [result] };
    });
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config() },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleEdit({ id: '1', name: '原名称' });
    vm.formState.name = '新名称';
    await vm.handleSubmit();
    expect(mocks.put).not.toHaveBeenCalled();
    expect(vm.modalOpen).toBe(true);
    expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining('id'));
    errorLog.mockRestore();
  });

  it('非表单范围参数无权时整次拒绝，不把范围裁剪后继续更新', async () => {
    configureDataAttrPolicyLoader(async (query) => {
      const result = policy(
        'operation' in query ? query.operation : 'contract:合同::操作',
      );
      result.nodes.dto?.fields?.push({
        name: 'scope',
        wireName: 'scope',
        groupIds: ['finance'],
        nodeId: 'value',
      });
      return { version: 1, policies: [result] };
    });
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          transformSubmit: (values) => ({ ...values, scope: 'ORG_A' }),
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleEdit({ id: '1', name: '原名称' });
    vm.formState.name = '新名称';
    await vm.handleSubmit();
    expect(mocks.put).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining('scope'));
    errorLog.mockRestore();
  });

  it('裁剪后没有业务赋值时阻止空更新，不影响允许服务端默认值的新增', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          fields: [
            { key: 'amount', label: '金额', form: true, required: true },
          ],
          defaultFormValues: { amount: 600 },
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleEdit({ id: '1', amount: 100 });
    await vm.handleSubmit();
    expect(mocks.put).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith(
      expect.stringContaining('没有可更新'),
    );
    await vm.handleCreate();
    await vm.handleSubmit();
    expect(mocks.post).toHaveBeenCalledWith(
      '/Contract/create',
      {},
      expect.anything(),
    );
    errorLog.mockRestore();
  });
  it('撤权后已打开详情和已有列表的嵌套响应立即重新投影，不展示缓存中的子字段', async () => {
    let allowed = true;
    configureDataAttrPolicyLoader(async (query) => {
      const result = policy(
        'operation' in query ? query.operation : 'contract:合同::操作',
      );
      const finance = result.groups[0];
      if (finance) finance.allowed = allowed;
      result.nodes.dto?.fields?.push({
        name: 'detail',
        wireName: 'detail',
        groupIds: [],
        nodeId: 'nested',
      });
      result.nodes.nested = {
        kind: 'object',
        fields: [
          {
            name: 'amount',
            wireName: 'amount',
            groupIds: ['finance'],
            nodeId: 'value',
          },
          {
            name: 'comment',
            wireName: 'comment',
            groupIds: [],
            nodeId: 'value',
          },
        ],
      };
      return { version: 1, policies: [result] };
    });
    const record = {
      id: '1',
      name: '合同',
      detail: { amount: 500, comment: '公开说明' },
    };
    mocks.get.mockImplementation(async (path: string) => {
      if (path.includes('/list')) return { items: [record], totals: 1 };
      if (path.includes('/retrieve')) return record;
      return [];
    });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({
          fields: [
            { key: 'name', label: '名称', form: true, table: true },
            { key: 'detail', label: '详情', type: 'json', table: true },
          ],
        }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleRetrieve(record);
    expect(vm.visibleActionResultData.detail.amount).toBe(500);
    allowed = false;
    clearDataAttrPolicies();
    expect(vm.visibleDataSource).toEqual([]);
    expect(vm.visibleActionResultData).toBeUndefined();
    await flushPromises();
    expect(vm.visibleDataSource[0].detail).toEqual({ comment: '公开说明' });
    expect(vm.visibleActionResultData.detail).toEqual({ comment: '公开说明' });
  });
});

// 通过真实组件验证请求与错误边界，默认总数分页保持原有协议。
describe('标准 CRUD 游标与默认分页兼容', () => {
  async function mountList(overrides: Partial<CrudPageConfig> = {}, initialListView?: CrudListViewState) {
    configureDataAttrPolicyLoader(async () => {
      const result = policy();
      result.restricted = false;
      result.groups = [];
      result.nodes = {};
      result.requestRoots = [];
      result.viewRoots = { request: [], response: [] };
      result.responseRoot = null;
      return { version: 1, policies: [result] };
    });
    const wrapper = shallowMount(CrudPage, {
      global: {
        config: { errorHandler: () => {} },
        renderStubDefaultSlot: true,
      },
      props: {
        initialListView,
        config: config({
          fields: [{ key: 'name', label: '名称', table: true, search: true }],
          dataAttrTargets: { list: { method: 'GET', path: '/Contract/list' } },
          ...overrides,
        }),
      },
    });
    await flushPromises();
    return wrapper;
  }
  it('可选的单列表快照在重挂首个请求前恢复筛选、排序和分页，不复用记录或重置值', async () => {
    const list = vi.fn().mockResolvedValue({ items: [{ id: 'old' }], totals: 200 });
    const config = { apiService: { list }, sortFields: { name: {} } };
    const first = await mountList(config);
    const original = setupState(first);
    original.searchState.name = '星河';
    original.searchExpanded = true;
    await flushPromises();
    original.handleTableChange({ current: 3, pageSize: 20 }, {}, { field: 'name', order: 'descend' });
    await flushPromises();
    const view = original.captureListView();
    expect(view.query.name).toBe('星河');
    expect(view).not.toHaveProperty('dataSource');
    expect(view).not.toHaveProperty('selectedRows');
    original.searchState.name = '新内容';
    first.unmount();
    list.mockReset().mockResolvedValue({ items: [{ id: 'new' }], totals: 200 });
    const reopened = await mountList(config, view);
    const restored = setupState(reopened);
    expect(list).toHaveBeenCalledTimes(1);
    expect(list.mock.calls[0]?.[0]).toMatchObject({ name: '星河', orderBy: 'name', orderDir: 'Desc', pageIndex: 3, pageSize: 20 });
    expect(restored.searchState.name).toBe('星河');
    expect(restored.searchExpanded).toBe(true);
    expect(restored.dataSource).toEqual([{ id: 'new' }]);
    restored.resetSearch();
    await flushPromises();
    expect(restored.searchState.name).toBeUndefined();
    expect(restored.pagination.current).toBe(1);
    expect(restored.tableSorterState.order).toBeUndefined();
    reopened.unmount();
    list.mockClear();
    await mountList(config, { ...view, listKey: 'different' });
    expect(list.mock.calls[0]?.[0]).not.toHaveProperty('name');
    expect(list.mock.calls[0]?.[0].pageIndex).toBe(1);
  });

  it.each([
    ['排序参数可用', true, true, true, true],
    ['普通列仍需同名输入', false, true, true, false],
    ['排序方向未授权', true, false, true, false],
    ['输出字段未授权', true, true, false, false],
  ] as const)('筛选属性与排序字段独立校验 %s', async (_, separate, direction, output, expected) => {
    const dto = policy();
    const attr = (name: string, allowed: boolean) => ({
      name, wireName: name, nodeId: 'value', groupIds: allowed ? [] : ['finance'],
    });
    dto.nodes.dto!.fields = [
      attr('name', false), attr('__query_f_name_contains', true),
      attr('orderBy', true), attr('orderDir', direction),
    ];
    dto.nodes.result = { kind: 'object', fields: [attr('name', output)] };
    dto.nodes.dto!.selectorNodeId = 'result';
    dto.responseRoot = 'result';
    dto.viewRoots.response = ['result'];
    const list = vi.fn().mockResolvedValue({ items: [], totals: 0 });
    const wrapper = await mountList({
      fields: [{ key: 'name', label: '名称', table: true }],
      apiService: { list },
      sortFields: { name: separate ? { inputMode: 'sortParams' } : {} },
      dataAttrPolicyProvider: async () => dto,
    });
    try {
      const vm = setupState(wrapper);
      expect(vm.sortTargets.map((item: { value: string }) => item.value)).toEqual(expected ? ['name'] : []);
      const column = vm.tableColumns.find((item: { key: string }) => item.key === 'name');
      expect(Boolean(column?.sorter)).toBe(expected);
      if (expected) {
        vm.handleTableChange({}, {}, { column, columnKey: 'name', order: 'ascend' }, { action: 'sort' });
        await flushPromises();
        expect(list.mock.lastCall?.[0]).toMatchObject({ orderBy: 'name', orderDir: 'Asc' });
      }
    } finally {
      wrapper.unmount();
    }
  });

  it('排序失败保留第二页、方向和数据，继续排序成功后才回首页', async () => {
    const list = vi.fn().mockResolvedValue({ items: [{ id: 'old' }], totals: 300 });
    const wrapper = await mountList({ apiService: { list }, sortFields: { name: {} } });
    const vm = setupState(wrapper);
    vm.pagination.current = 2;
    Object.assign(vm.tableSorterState, { field: 'name', order: 'ascend' });
    await vm.loadList();
    const sort = () => vm.handleTableChange({}, {}, { columnKey: 'name', order: 'descend' }, { action: 'sort' });
    list.mockRejectedValueOnce(new Error('查询失败'));
    sort();
    await flushPromises();
    expect(list.mock.lastCall?.[0]).toMatchObject({ orderBy: 'name', orderDir: 'Desc', pageIndex: 1 });
    expect(vm.pagination.current).toBe(2);
    expect(vm.tableSorterState.order).toBe('ascend');
    expect(vm.dataSource).toEqual([{ id: 'old' }]);
    expect(vm.listLocked).toBe(false);
    expect(wrapper.find('.crud-list-frame').element.hasAttribute('inert')).toBe(false);
    sort();
    await flushPromises();
    expect(vm.pagination.current).toBe(1);
    expect(vm.tableSorterState.order).toBe('descend');
    wrapper.unmount();
  });

  it('游标排序失败保留续页，过期响应不能覆盖新排序', async () => {
    const list = vi.fn().mockResolvedValue({ items: [{ id: 'old' }], hasMore: true, nextCursor: 'next' });
    const wrapper = await mountList({ paginationMode: 'cursor', apiService: { list }, sortFields: { name: {} } });
    const vm = setupState(wrapper);
    vm.changeCursorPage('next');
    await flushPromises();
    const sort = (order: string) => vm.handleTableChange({}, {}, { columnKey: 'name', order }, { action: 'sort' });
    list.mockRejectedValueOnce(new Error('查询失败'));
    sort('ascend');
    await flushPromises();
    expect(vm.activeCursorState.index).toBe(1);
    expect(vm.listLocked).toBe(false);
    await vm.loadList();
    expect(list.mock.lastCall?.[0].cursor).toBe('next');
    let late!: (result: unknown) => void;
    list.mockImplementationOnce(() => new Promise(resolve => { late = resolve; }));
    sort('ascend');
    await flushPromises();
    list.mockResolvedValueOnce({ items: [{ id: 'new' }] });
    sort('descend');
    await flushPromises();
    late({ items: [{ id: 'late' }] });
    await flushPromises();
    expect(vm.activeCursorState.index).toBe(0);
    expect(vm.tableSorterState.order).toBe('descend');
    expect(vm.dataSource).toEqual([{ id: 'new' }]);
    wrapper.unmount();
  });

  it('单列表配置重算时保留第五页和查询状态', async () => {
    let resolvePage!: (result: {
      items: { id: string }[];
      totals: number;
    }) => void;
    const pendingPage = new Promise<{
      items: { id: string }[];
      totals: number;
    }>((resolve) => {
      resolvePage = resolve;
    });
    const list = vi
      .fn()
      .mockResolvedValueOnce({ items: [{ id: 'first' }], totals: 100 })
      .mockReturnValueOnce(pendingPage);
    const wrapper = await mountList({
      apiService: { list },
      defaultQueryAutoSearch: false,
      listTables: [],
    });
    const vm = setupState(wrapper);
    vm.searchState.name = '测试';
    vm.handleTableChange({ current: 5, pageSize: 10 }, {}, {});
    await wrapper.setProps({
      config: { ...wrapper.props('config'), listTables: [] },
    });
    await flushPromises();
    expect(vm.pagination.current).toBe(5);
    expect(vm.searchState.name).toBe('测试');
    resolvePage({ items: [{ id: 'fifth' }], totals: 100 });
    await flushPromises();
    expect(vm.dataSource[0].id).toBe('fifth');
  });
  it('游标使用真实 size/cursor 并能回首页，默认模式保留 pageIndex/pageSize/totals', async () => {
    const list = vi.fn().mockResolvedValue({
      items: [{ id: '1' }],
      hasMore: true,
      nextCursor: 'next:20',
    });
    const wrapper = await mountList({
      paginationMode: 'cursor',
      defaultQuery: { pageSize: 20 },
      apiService: { list },
    });
    expect(list.mock.calls[0]?.[0]).toMatchObject({ size: 20 });
    expect(list.mock.calls[0]?.[0]).not.toHaveProperty('pageIndex');
    expect(list.mock.calls[0]?.[0]).not.toHaveProperty('pageSize');
    setupState(wrapper).changeCursorPage('next');
    await flushPromises();
    expect(list.mock.calls[1]?.[0]).toMatchObject({
      size: 20,
      cursor: 'next:20',
    });
    setupState(wrapper).loadSearchFromFirstPage();
    await flushPromises();
    expect(list.mock.calls[2]?.[0]).not.toHaveProperty('cursor');
    wrapper.unmount();
    const normalList = vi.fn().mockResolvedValue({ items: [], totals: 13 });
    const normal = await mountList({
      apiService: { list: normalList },
      defaultQuery: { pageSize: 20 },
    });
    expect(normalList.mock.calls[0]?.[0]).toMatchObject({
      pageIndex: 1,
      pageSize: 20,
    });
    expect(setupState(normal).pagination.total).toBe(13);
  });
  it('多列表分别保留真实游标，切换时不串表', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ items: [], hasMore: true, nextCursor: 'next:20' });
    const wrapper = await mountList({
      paginationMode: 'cursor',
      listTables: [{ key: 'a' }, { key: 'b' }],
      apiService: { list },
    });
    const vm = setupState(wrapper);
    vm.changeCursorPage('next');
    await flushPromises();
    expect(list.mock.calls.at(-1)?.[0].cursor).toBe('next:20');
    vm.handleListTableChange('b');
    await flushPromises();
    expect(list.mock.calls.at(-1)?.[0]).not.toHaveProperty('cursor');
    vm.handleListTableChange('a');
    await flushPromises();
    expect(list.mock.calls.at(-1)?.[0].cursor).toBe('next:20');
  });

  it('初始条件可清空，重置恢复但不请求，缺少下一游标不能前进', async () => {
    const list = vi.fn().mockResolvedValue({ items: [], hasMore: true });
    const wrapper = await mountList({
      paginationMode: 'cursor',
      initialQuery: { name: '初始名称' },
      apiService: { list },
    });
    const vm = setupState(wrapper);
    expect(list.mock.calls[0]?.[0]).toMatchObject({ name: '初始名称' });
    vm.searchState.name = '';
    await vm.loadList();
    expect(list.mock.calls.at(-1)?.[0].name).not.toBe('初始名称');
    const count = list.mock.calls.length;
    vm.resetSearch();
    await flushPromises();
    expect(vm.searchState.name).toBe('初始名称');
    expect(list).toHaveBeenCalledTimes(count);
    vm.changeCursorPage('next');
    await flushPromises();
    expect(list).toHaveBeenCalledTimes(count);
  });

  it('拒绝访问时清除原列表和选择，不能回显旧行', async () => {
    const list = vi.fn().mockResolvedValue({ items: [{ id: 'old' }], totals: 1 });
    const wrapper = await mountList({ apiService: { list } });
    const vm = setupState(wrapper);
    expect(vm.dataSource).toHaveLength(1);
    vm.selectedRows = [...vm.dataSource];
    vm.selectedRowKeys = ['old'];
    list.mockRejectedValueOnce({ response: { status: 403 } });
    await vm.loadList();
    expect(vm.dataSource).toEqual([]);
    expect(vm.selectedRows).toEqual([]);
    expect(vm.selectedRowKeys).toEqual([]);
    expect(vm.loading).toBe(false);
    wrapper.unmount();
  });

  it('刷新错误保留只读旧列表，迟到及卸载响应不可覆盖数据', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ items: [{ id: 'old' }], hasMore: false });
    const wrapper = await mountList({
      paginationMode: 'cursor',
      apiService: { list },
    });
    let finishOld!: (value: unknown) => void;
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    );
    const oldRequest = (wrapper.vm as any).reload();
    await flushPromises();
    list.mockRejectedValueOnce(new Error('真实列表错误'));
    await (wrapper.vm as any).reload();
    expect(setupState(wrapper).dataSource).toEqual([{ id: 'old' }]);
    expect(setupState(wrapper).listError).toBe('真实列表错误');
    expect(setupState(wrapper).listLocked).toBe(true);
    finishOld({ items: [{ id: 'late' }] });
    await oldRequest;
    expect(setupState(wrapper).dataSource).toEqual([{ id: 'old' }]);
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    );
    const lastRequest = (wrapper.vm as any).reload();
    await flushPromises();
    const vm = setupState(wrapper);
    wrapper.unmount();
    finishOld({ items: [{ id: 'unmounted' }] });
    await lastRequest;
    expect(vm.dataSource).toEqual([{ id: 'old' }]);
  });
});

describe('归属租户五视图身份与角色', () => {
  it.each([
    { platformUser: true, roles: [], selected: undefined, allowed: true },
    { platformUser: true, roles: [], selected: [], allowed: true },
    { platformUser: true, roles: [], selected: ['R_PLATFORM_SA'], allowed: false },
    { platformUser: true, roles: ['CUSTOM'], selected: ['CUSTOM'], allowed: true },
    { platformUser: true, roles: ['OTHER'], selected: ['CUSTOM'], allowed: false },
    { platformUser: false, roles: ['CUSTOM'], selected: ['CUSTOM'], allowed: false },
    { platformUser: false, roles: [], selected: [], allowed: false },
  ])('五视图遵守平台身份和显式角色 %#', async ({ platformUser, roles, selected, allowed }) => {
    Object.assign(mocks.user.userInfo, { platformUser, roles });
    const fields = [
      { key: 'tenantId', label: '租户', search: true, detail: true, table: true },
      { key: '__tenant', label: '归属租户', table: true, form: false },
    ];
    const wrapper = shallowMount(CrudPage, {
      props: { config: config({ fields, detailFields: fields }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    const roleConfig = selected ? { visibleRoleCodes: selected } : {};
    const item = { key: 'tenantId', visibleForPlatformUser: false, ...roleConfig };
    const views = ['query', 'create', 'edit', 'detail'];
    vm.displayRem = {
      version: 1,
      ...Object.fromEntries(views.map((view) => [view, { fields: [item] }])),
      list: { headers: [item, { ...item, key: '__tenant' }] },
    };
    for (const view of views) {
      expect(vm.isPageDisplayRoleVisible(view, 'tenantId'), view).toBe(allowed);
    }
    for (const field of fields) {
      expect(vm.isPageDisplayHeaderVisible(field.key), field.key).toBe(allowed);
      expect(vm.exportableFields.some((item: { key: string }) => item.key === field.key)).toBe(allowed);
    }
  });

  it.each([false, true])(
    '平台身份 %s 按默认角色决定租户字段可见性',
    async (platformUser) => {
      Object.assign(mocks.user.userInfo, { platformUser });
      const wrapper = shallowMount(CrudPage, {
        global: { config: { errorHandler: () => {} } },
        props: {
          config: config({
            fields: [
              {
                key: 'tenantId',
                label: '归属租户',
                type: 'select',
                disabledOnEdit: true,
              },
            ],
          }),
        },
      });
      await flushPromises();
      const vm = setupState(wrapper);
      expect(vm.isPageDisplayRoleVisible('create', 'tenantId')).toBe(
        platformUser,
      );
      expect(vm.isPageDisplayRoleVisible('edit', 'tenantId')).toBe(
        platformUser,
      );
      // 未修改角色的设置保存后，字段保留但不含 visibleRoleCodes。
      vm.pageDisplayConfig.edit.fields = [{ key: 'tenantId', hidden: false }];
      expect(vm.isPageDisplayRoleVisible('edit', 'tenantId')).toBe(
        platformUser,
      );
      vm.editingRecord = { id: '1', tenantId: 'tenant-1' };
      expect(
        vm.isFieldDisabledOnEdit({ key: 'tenantId', disabledOnEdit: true }),
      ).toBe(true);
    },
  );

  it('显式角色设置优先，普通用户角色不能冒充平台身份', async () => {
    Object.assign(mocks.user.userInfo, {
      platformUser: false,
      platformAdmin: true,
      roles: ['R_PLATFORM_ADMIN'],
    });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: {
        config: config({ fields: [{ key: 'tenantId', label: '租户' }] }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(vm.isPageDisplayRoleVisible('edit', 'tenantId')).toBe(false);
    vm.displayRem = { version: 1, edit: { fields: [
      { key: 'tenantId', visibleRoleCodes: ['R_PLATFORM_ADMIN'] },
    ] } };
    expect(vm.isPageDisplayRoleVisible('edit', 'tenantId')).toBe(false);
  });

  it('平台用户清空详情角色后恢复默认，查询的历史角色独立保留', async () => {
    Object.assign(mocks.user.userInfo, { platformUser: true, roles: [] });
    const wrapper = shallowMount(CrudPage, {
      props: { config: config({ fields: [{ key: 'tenantId', label: '租户' }] }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    vm.displayRem = {
      version: 1,
      query: { fields: [{ key: 'tenantId', visibleRoleCodes: ['R_PLATFORM_SA'] }] },
      detail: { fields: [{ key: 'tenantId', visibleRoleCodes: ['CUSTOM'] }] },
    };
    expect(vm.isPageDisplayRoleVisible('detail', 'tenantId')).toBe(false);
    vm.displayRem.detail.fields[0].visibleRoleCodes = [];
    expect(vm.isPageDisplayRoleVisible('detail', 'tenantId')).toBe(true);
    expect(vm.isPageDisplayRoleVisible('query', 'tenantId')).toBe(false);
  });
});

describe('组织和用户摘要列表与详情', () => {
  it('批量获取名称状态并在详情中复用列表缓存', async () => {
    const record = { id: 'r1', businessOrgId: 'o1', businessUserId: 'u1' };
    mocks.post.mockImplementation(async (path: string) => path.includes('loadUserAndOrgById')
      ? { organizations: [{ id: 'o1', label: '商务组织', enable: true, status: 'Normal' }], users: [{ id: 'u1', label: '张三', enable: false, status: 'Freeze' }] }
      : []);
    const fields = [
      { key: 'businessOrgId', label: '商务组织', type: 'org-tree-select' as const, table: true },
      { key: 'businessUserId', label: '商务人员', type: 'user-tree-select' as const, table: true },
    ];
    const wrapper = shallowMount(CrudPage, { global: { config: { errorHandler: () => {} } }, props: { config: config({
      fields, apiService: { list: vi.fn().mockResolvedValue({ items: [record], totals: 1 }), retrieve: vi.fn().mockResolvedValue(record) },
      dataAttrPolicyProvider: () => ({ ...policy(), restricted: false, groups: [], nodes: {}, requestRoots: [], responseRoot: null, viewRoots: { request: [], response: [] } }),
    }) } });
    await flushPromises();
    const vm = setupState(wrapper);
    expect(vm.getTableCellValue(record, 'businessOrgId')).toBe('商务组织');
    expect(vm.getTableCellValue(record, 'businessUserId')).toBe('张三');
    await vm.handleRetrieve(record);
    await flushPromises();
    expect(vm.actionResultEntries.map((item: any) => item.value)).toEqual(expect.arrayContaining(['商务组织', '张三']));
    expect(vm.actionResultEntries.find((item: any) => item.key === 'businessUserId').summaryParts[0].disabled).toBe(true);
    expect(mocks.post.mock.calls.filter(([path]) => path.includes('loadUserAndOrgById'))).toHaveLength(1);
  });
});

it('导出组织和用户时补查未缓存记录并拆分名称与 ID', async () => {
  const first = { id: 'a', orgId: 'o1', ownerId: 'u1' };
  const second = { id: 'b', orgId: 'o2', ownerId: 'u2' };
  mocks.post.mockImplementation(async (path: string, data: any) => path.includes('loadUserAndOrgById')
    ? { organizations: (data.targetOrgIdList || []).map((id: string) => ({ id, label: `组织${id}`, enable: true, status: 'Normal' })), users: (data.userIdList || []).map((id: string) => ({ id, label: `用户${id}`, enable: true, status: 'Normal' })) }
    : []);
  const list = vi.fn().mockResolvedValueOnce({ items: [first], totals: 1 }).mockResolvedValue({ items: [first, second], totals: 2 });
  const wrapper = shallowMount(CrudPage, { global: { config: { errorHandler: () => {} } }, props: { config: config({
    fields: [ { key: 'orgId', label: '组织', type: 'org-tree-select', table: true }, { key: 'ownerId', label: '用户', type: 'user-tree-select', table: true } ],
    apiService: { list }, dataAttrPolicyProvider: () => ({ ...policy(), restricted: false, groups: [], nodes: {}, requestRoots: [], responseRoot: null, viewRoots: { request: [], response: [] } }),
  }) } });
  await flushPromises();
  const vm = setupState(wrapper);
  vm.exportSelectedFieldKeys = ['orgId', 'ownerId'];
  await vm.handleExportConfirm();
  expect(mocks.download).toHaveBeenCalledTimes(1);
  const workbook = new TextDecoder().decode(mocks.download.mock.calls[0][0]);
  expect(workbook).toContain('组织名称');
  expect(workbook).toContain('组织 ID');
  expect(workbook).toContain('用户名称');
  expect(workbook).toContain('用户 ID');
  expect(workbook).toContain('组织o2');
  expect(workbook).toContain('用户u2');
});

it('详情单独声明仍识别组织类型，摘要缺失时保留原 ID', async () => {
  const record = { id: 'a', orgId: 'original-org' };
  mocks.post.mockImplementation(async (path: string) => path.includes('loadUserAndOrgById') ? { organizations: [], users: [] } : []);
  const wrapper = shallowMount(CrudPage, { global: { config: { errorHandler: () => {} } }, props: { config: config({
    fields: [{ key: 'orgId', label: '组织', type: 'org-tree-select', table: true }],
    detailFields: [{ key: 'orgId', label: '所属组织' }],
    apiService: { list: vi.fn().mockResolvedValue({ items: [record], totals: 1 }), retrieve: vi.fn().mockResolvedValue(record) },
    dataAttrPolicyProvider: () => ({ ...policy(), restricted: false, groups: [], nodes: {}, requestRoots: [], responseRoot: null, viewRoots: { request: [], response: [] } }),
  }) } });
  await flushPromises();
  const vm = setupState(wrapper);
  expect(vm.getTableCellValue(record, 'orgId')).toBe('original-org');
  await vm.handleRetrieve(record);
  await flushPromises();
  expect(vm.actionResultEntries.find((item: any) => item.key === 'orgId')).toMatchObject({ value: 'original-org', summaryId: 'original-org' });
});

it('摘要展示不预加载组织候选，选择控件仍可按需加载', async () => {
  const loader = vi.fn().mockResolvedValue([{ label: '组织', value: 'org-a' }]);
  const field = { key: 'businessOrgId', label: '组织', type: 'org-tree-select' as const, table: true, search: true, loadOptions: loader };
  const wrapper = shallowMount(CrudPage, { global: { config: { errorHandler: () => {} } }, props: { config: config({
    fields: [field], apiService: { list: vi.fn().mockResolvedValue({ items: [{ id: 'a', businessOrgId: 'org-a' }], totals: 1 }) },
    dataAttrPolicyProvider: () => ({ ...policy(), restricted: false, groups: [], nodes: {}, requestRoots: [], responseRoot: null, viewRoots: { request: [], response: [] } }),
  }) } });
  await flushPromises();
  const vm = setupState(wrapper);
  await vm.loadTableDisplayOptions(field);
  expect(loader).not.toHaveBeenCalled();
  await vm.loadFieldOptions(field);
  expect(loader).toHaveBeenCalledTimes(1);
});

describe('标准列表名称或 ID 查询', () => {
  it('公共查询栏把归属条件放在名称或 ID 之前，尊重已保存顺序', async () => {
    Object.assign(mocks.user.userInfo, { platformUser: true });
    const key = 'containsNameOrIdList';
    const dto = policy();
    dto.nodes.dto!.fields!.push({
      name: key,
      wireName: key,
      nodeId: 'names',
      groupIds: [],
    });
    dto.nodes.names = { kind: 'array', elementNodeId: 'value' };
    const fields = ['code', 'orgIdList', 'tenantId'].map((name) => ({
      key: name,
      label: name,
      search: true,
    }));
    const wrapper = shallowMount(CrudPage, {
      props: {
        config: config({ fields, dataAttrPolicyProvider: async () => dto }),
      },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    const keys = () =>
      vm.searchFields.map((field: { key: string }) => field.key);
    expect(keys()).toEqual(['tenantId', 'orgIdList', key, 'code']);
    vm.previewPageDisplay({
      version: 1,
      query: {
        fields: [key, 'code', 'tenantId', 'orgIdList'].map((name, order) => ({
          key: name,
          order,
        })),
      },
    });
    await flushPromises();
    expect(keys()[0]).toBe(key);
  });

  it('查询和导出保留相同的字符串列表，撤权后删除当前页与缓存中的旧条件', async () => {
    const key = 'containsNameOrIdList';
    const list = vi.fn().mockResolvedValue({ items: [{ id: '1', name: '甲' }], totals: 1 });
    function configuration(allowed: boolean) {
      const dto = policy();
      dto.nodes.dto!.fields!.push({
        name: key, wireName: key, nodeId: 'names',
        groupIds: allowed ? [] : ['finance'],
      });
      dto.nodes.names = { kind: 'array', elementNodeId: 'value' };
      return config({
        apiService: { list },
        dataAttrPolicyProvider: async () => dto,
      });
    }
    const wrapper = shallowMount(CrudPage, { props: { config: configuration(true) } });
    await flushPromises();
    const vm = setupState(wrapper);
    const terms = ['001', '甲', '90071992547409931234'];
    vm.searchState[key] = ['001，甲', '001', terms[2]];
    expect(vm.buildListQueryParams(1, 10)[key]).toEqual(terms);
    vm.captureListTableState();
    list.mockClear();
    vm.exportSelectedFieldKeys = ['name'];
    await vm.handleExportConfirm();
    expect(list.mock.calls[0]?.[0]?.[key]).toEqual(terms);

    await wrapper.setProps({ config: configuration(false) });
    await flushPromises();
    expect(vm.searchState[key]).toBeUndefined();
    vm.restoreListTableState();
    expect(vm.buildListQueryParams(1, 10)[key]).toBeUndefined();
    await wrapper.setProps({ config: configuration(true) });
    await flushPromises();
    expect(vm.buildSearchParams()[key]).toBeUndefined();
  });

  it.each(['available', 'missing', 'denied'])('按接口和权限决定查询项 %s', async (mode) => {
    const dto = policy();
    const key = 'containsNameOrIdList';
    if (mode !== 'missing') {
      dto.nodes.dto!.fields!.push({
        name: key, wireName: key, nodeId: 'names',
        groupIds: mode === 'denied' ? ['finance'] : [],
      });
      dto.nodes.names = { kind: 'array', elementNodeId: 'value' };
    }
    const wrapper = shallowMount(CrudPage, {
      props: { config: config({
        fields: [
          { key: 'id', label: 'ID', search: true },
          { key: 'containsName', label: '名称', search: true },
        ],
        apiService: { list: vi.fn().mockResolvedValue({ items: [], totals: 0 }) },
        dataAttrPolicyProvider: async () => dto,
      }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    const keys = () => vm.searchFields.map((field: { key: string }) => field.key);
    if (mode !== 'available') {
      expect(keys()).toContain('containsName');
      expect(keys()).not.toContain(key);
      return;
    }
    expect(keys()).toEqual([key]);
    // 运行配置由 REM 设置计算得到，更新设置源才能触发查询项重算。
    vm.displayRem = {
      ...vm.displayEditorConfig,
      query: { fields: [{ key: 'containsName', hidden: false }] },
    };
    expect(keys()).toContain('containsName');
    vm.searchState[key] = ['甲 001', '甲'];
    vm.captureListTableState('initial');
    vm.searchState[key] = [];
    vm.restoreListTableState('initial');
    expect(vm.buildListQueryParams(1, 10)[key]).toEqual(['甲', '001']);
    expect(vm.buildListQueryParams(1, 200)[key]).toEqual(['甲', '001']);
    vm.resetSearch();
    expect(vm.buildSearchParams()[key]).toBeUndefined();
  });
});

describe('平台字段运行范围', () => {
  it.each([true, false])(
    '五个视图、列设置及导出遵守平台身份 %s',
    async (platformUser) => {
      mocks.user.userInfo = {
        ...{ id: 'tenant-user', platformUser, roles: ['R_PLATFORM_ADMIN'] },
      };
      const fields = [
        { key: 'name', label: '名称', search: true, table: true, detail: true },
        {
          key: 'tenantName',
          label: '归属租户',
          search: true,
          table: true,
          detail: true,
          visibleForPlatformUser: true,
        },
      ];
      const wrapper = shallowMount(CrudPage, {
        props: {
          config: config({
            fields,
            detailFields: fields,
            dataAttrPolicyProvider: async () => ({
              ...policy(),
              restricted: false,
            }),
          }),
        },
      });
      await flushPromises();
      const vm = setupState(wrapper);
      const row = {
        key: 'name',
        visibleForPlatformUser: true,
        visibleRoleCodes: [],
        visibility: { expression: 'true' },
      };
      const owner = {
        ...row,
        key: 'tenantName',
        visibleForPlatformUser: false,
      };
      vm.displayRem = vm.displayEditorConfig;
      for (const view of ['query', 'create', 'edit', 'detail']) {
        vm.displayRem[view].fields = [{ ...row }, { ...owner }];
        expect(
          vm
            .applyPageDisplayFields(fields, view)
            .map((f: { key: string }) => f.key),
        ).toEqual(platformUser ? ['name', 'tenantName'] : []);
      }
      vm.displayRem.list.headers = [row, owner].map((field) => ({
        ...field,
        visible: { mode: 'script', expression: 'true' },
      }));
      expect(vm.tableFields).toHaveLength(platformUser ? 2 : 0);
      expect(vm.orderedTableFields).toHaveLength(platformUser ? 2 : 0);
      expect(vm.exportableFields).toHaveLength(platformUser ? 2 : 0);
      vm.displayRem.query.fields[0].visibleForPlatformUser = false;
      expect(vm.searchFields.map((f: { key: string }) => f.key)).toContain(
        'name',
      );
      expect(vm.tableFields).toHaveLength(platformUser ? 2 : 0);
    },
  );
});

describe('页面助手继承真实 CRUD 权限投影', () => {
  const path = '/contracts';
  const nav = () => ({ path, menus: [{ path }], open: vi.fn() });
  it('普通用户无法把被拒绝的财务字段作为条件、列表值或表单输入', async () => {
    const { pageTools } = await import('../../app/ai-agent/page');
    shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({ dataAttrPolicyProvider: async () => policy() }) },
    });
    await flushPromises();
    const tools = pageTools(nav, '查询并新增合同')!;
    const snapshot = JSON.stringify(tools.context);
    expect(snapshot).toContain('名称');
    expect(snapshot).not.toMatch(/amount|500|金额/);
    for (const action of ['query','create']) {
      await expect(tools.skill.execute!({action,values:'{"amount":10}'},false)).rejects.toThrow();
    }
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it('无列表权限的普通用户不登记活动能力', async () => {
    const { pageTools } = await import('../../app/ai-agent/page');
    mocks.permissionAllowed = false;
    shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config() },
    });
    await flushPromises();
    expect(pageTools(nav,'查询合同')).toBeUndefined();
  });
});

it('共享业务按钮按行、详情、工具栏及批量位置发现，撤权不执行旧动作', async () => {
  const { operationSession } = await import('../page-operations');
  const handler = vi.fn().mockResolvedValue(undefined);
  const record = { id: 'order-1', name: '合同甲', optimisticLock: 1 };
  const wrapper = shallowMount(CrudPage, {
    global: { config: { errorHandler: () => {} } },
    props: { config: config({
      apiService: {list:vi.fn().mockResolvedValue({items:[record],totals:1})},
      dataAttrPolicyProvider: async () => ({ ...policy(), restricted:false, groups:[], nodes:{}, requestRoots:[],responseRoot:null,viewRoots:{request:[],response:[]} }),
      rowActions: [
        {label:'核对订单',handler,permission:'check',reloadAfterAction:false},
        {label:'生成清单',handler,opRefTargetType:'ListTable'},
        {label:'批量核对',handler,opRefTargetType:'MultipleRow'},
        {label:'隐藏操作',handler,visible:()=>false},
      ]
    }) },
  });
  try{
    await flushPromises();
    const vm = setupState(wrapper);
    // 使用已完成加载的授权快照，独立验证操作发现与撤权。
    await vm.dataAttrAccess.ensure('list');
    vm.dataSource = [record];
    vm.listError = '';
    vm.loading = false;
    await flushPromises();
    const session=operationSession(()=>({path:'/contracts',captureSessionGuard:()=>async()=>{}}),async()=>true);
    const labels=()=>session.inspect().actions.map(item=>item.label);
    expect(labels()).toContain('核对订单');
    expect(labels()).toContain('生成清单');
    expect(labels()).not.toContain('批量核对');
    expect(labels()).not.toContain('隐藏操作');
    vm.selectedRows=[record]; vm.selectedRowKeys=['order-1'];
    expect(labels()).toContain('批量核对');
    const find=()=>session.inspect().actions.find(action=>action.label==='核对订单')!.id;
    await session.execute(find());
    expect(handler).toHaveBeenCalledOnce();
    vm.detailSource=vm.visibleDataSource[0];vm.actionResultUsesRetrievePolicy=true;vm.actionResultOpen=true;
    expect(labels()).toContain('核对订单');
    expect(labels()).not.toContain('生成清单');
    const id=find();
    mocks.permissionAllowed=false;
    await expect(session.execute(id)).rejects.toThrow();
    expect(handler).toHaveBeenCalledOnce();
  }finally{mocks.permissionAllowed=true; wrapper.unmount()}
});


it('详情定档仅计算当前记录可见且已授权的底部操作，排除详情自身和工具栏', async () => {
  const record = { id: 'drawer', name: '合同' };
  const handler = vi.fn();
  mocks.permissionCodes = ['contract:合同::查看'];
  const wrapper = shallowMount(CrudPage, {
    global: { config: { errorHandler: () => {} } },
    props: { config: config({
      allowEdit: false, allowDelete: false, allowRetrieve: true,
      apiService: { list: async () => ({ items: [record], totals: 1 }) },
      dataAttrPolicyProvider: async () => ({
        ...policy(), restricted: false, groups: [], nodes: {}, requestRoots: [],
        responseRoot: null, viewRoots: { request: [], response: [] },
      }),
      rowActions: [
        ...Array.from({ length: 6 }, (_, i) => ({ label: '操作' + i, handler })),
        { label: '禁用操作', handler, permission: 'contract:合同::修改' },
        { label: '隐藏操作', handler, visible: () => false },
        { label: '列表操作', handler, opRefTargetType: 'ListTable' },
        { label: '额外操作', handler, visible: (row) => row.extra === true },
      ],
    }) },
  });
  try {
    await flushPromises();
    const vm = setupState(wrapper);
    vm.viewportWidth = 1600;
    vm.viewportHeight = 1000;
    vm.dataSource = [record];
    vm.listError = '';
    vm.loading = false;
    vm.detailSource = vm.visibleDataSource[0];
    expect(vm.drawerButtons).toHaveLength(6);
    expect(vm.drawerLayout.width).toBe('35rem');
    vm.dataSource = [{ ...record, extra: true }];
    expect(vm.drawerButtons).toHaveLength(7);
    expect(vm.drawerLayout.width).toBe('35rem');
    vm.dataSource = [];
    expect(vm.drawerButtons).toHaveLength(0);
    expect(vm.drawerLayout.width).toBe('35rem');
    expect(handler).not.toHaveBeenCalled();
  } finally {
    mocks.permissionCodes = null;
    wrapper.unmount();
  }
});

it('仅通过自定义行操作插槽提供的按钮，也会按当前记录带进详情底部', async () => {
  const record = { id: 'slot-only', name: '合同', showAction: true };
  const wrapper = shallowMount(CrudPage, {
    global: { config: { errorHandler: () => {} } },
    props: { config: config({
      allowRetrieve: true, allowEdit: false, allowDelete: false,
      apiService: { list: async () => ({ items: [record], totals: 1 }) },
      dataAttrPolicyProvider: async () => ({
        ...policy(), restricted: false, groups: [], nodes: {}, requestRoots: [],
        responseRoot: null, viewRoots: { request: [], response: [] },
      }),
    }) },
    slots: {
      'row-actions': (props: any) => props.record.showAction
        ? h('button', { class: 'custom-detail-action' }, '专属操作')
        : null,
    },
  });
  try {
    await flushPromises();
    const vm = setupState(wrapper);
    vm.dataSource = [record];
    vm.listError = '';
    vm.loading = false;
    await flushPromises();
    vm.detailSource = vm.visibleDataSource[0];
    vm.actionResultUsesRetrievePolicy = true;
    vm.actionResultMode = 'showForm';
    vm.actionResultOpen = true;
    expect(vm.drawerButtons).toHaveLength(0);
    expect(vm.drawerSlotHasActions).toBe(true);
    expect(vm.drawerHasActions).toBe(true);

    vm.dataSource = [{ ...record, showAction: false }];
    vm.detailSource = vm.visibleDataSource[0];
    expect(vm.drawerSlotHasActions).toBe(false);
    expect(vm.drawerHasActions).toBe(false);
  } finally {
    wrapper.unmount();
  }
});

it('授权列降序起排、单列切换回首页，重置还原无排序请求', async () => {
  const list = vi.fn().mockResolvedValue({ items: [{ id: '1', name: 'A' }], totals: 100 });
  const wrapper = shallowMount(CrudPage, {
    global: { config: { errorHandler: () => {} } },
    props: { config: config({
      apiService: { list },
      fields: ['name', 'code', 'readonly'].map(key => ({ key, label: key, table: true, sortable: true })),
      dataAttrPolicyProvider: async () => ({
        ...policy(), restricted: false, groups: [], requestRoots: [], responseRoot: null,
        nodes: {}, viewRoots: { request: [], response: [] },
        sortFields: { name: { stringLength: 128 }, code: { stringLength: 64 } },
      }),
    }) },
  });
  try {
    await flushPromises();
    const vm = setupState(wrapper);
    const column = (key: string) => vm.tableColumns.find((c: any) => c.key === key);
    expect(column('readonly').sorter).toBe(false);
    expect(column('name').sortDirections).toEqual(['descend', 'ascend', 'descend']);
    for (const [key, order] of [['name', 'descend'], ['name', 'ascend'], ['code', 'descend']] as const) {
      vm.handleTableChange({ current: 2, pageSize: 10 }, {}, { column: column(key), columnKey: key, order }, { action: 'sort' });
      await flushPromises();
      expect(list.mock.lastCall?.[0]).toMatchObject({ pageIndex: 1, orderBy: key, orderDir: order === 'ascend' ? 'Asc' : 'Desc' });
      expect(column(key).sortOrder).toBe(order);
    }
    expect(column('name').sortOrder).toBeUndefined();
    vm.resetSearch();
    await flushPromises();
    expect(vm.buildSortParams()).toEqual({});
    expect(list.mock.lastCall?.[0]).not.toHaveProperty('orderBy');
  } finally { wrapper.unmount(); }
});


it('助手配置保存由真实宿主按保存ID回读，而不是拿当前账号适配配置作证', async () => {
  Object.assign(mocks.user.userInfo, { superAdmin: true, platformUser: true });
  let stored: Record<string, any>;
  mocks.saveSettings.mockImplementationOnce(async (data: Record<string, any>) => { stored = { ...data, id: 'saved-config' }; return { id: 'saved-config' }; });
  const originalGet = mocks.get.getMockImplementation();
  mocks.get.mockImplementation(async (path: string, options: any) => options?.params?.id === 'saved-config' ? stored : originalGet?.(path, options));
  const wrapper = shallowMount(CrudPage, { props: { config: config({ allowQuery: false }) } });
  await flushPromises();
  const vm = (wrapper.vm as any).$.setupState;
  const result = await vm.pageDisplayAgentContext.save({ config: { version: 1, keepAlive: true, edit: { fields: [{ key: 'name', forceUpdate: false }] } }, scope: { tenantId: 'target-tenant' } });
  expect(result.verified).toBe(true);
  expect(mocks.saveSettings).toHaveBeenCalledOnce();
  expect(mocks.get).toHaveBeenCalledWith(expect.any(String), { params: { id: 'saved-config' } });
});

it('助手配置保存结果不明不伪报成功，非超管不能调用宿主保存入口', async () => {
  Object.assign(mocks.user.userInfo, { superAdmin: true, platformUser: true });
  mocks.saveSettings.mockRejectedValueOnce(new Error('测试上传中断'));
  const wrapper = shallowMount(CrudPage, { props: { config: config({ allowQuery: false }) } });
  await flushPromises(); const vm = (wrapper.vm as any).$.setupState;
  const payload = { config: { version: 1 }, scope: {} };
  const result = await vm.pageDisplayAgentContext.save(payload);
  expect(result).toMatchObject({ verified: false });
  expect(result.message).toContain('未确定');
  mocks.saveSettings.mockClear();
  Object.assign(mocks.user.userInfo, { superAdmin: false, roles: [], roleList: [] });
  await expect(vm.pageDisplayAgentContext.save(payload)).rejects.toThrow();
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});

it('配置已写入后撤权时停止回读应用，不把旧账号配置带到新上下文', async () => {
  Object.assign(mocks.user.userInfo, { superAdmin: true, platformUser: true });
  let stored: Record<string, any>;
  mocks.saveSettings.mockImplementationOnce(async (data: Record<string, any>) => { stored = { ...data, id: 'saved-before-revoke' }; return { id: 'saved-before-revoke' }; });
  const originalGet = mocks.get.getMockImplementation();
  mocks.get.mockImplementation(async (path: string, options: any) => {
    if (options?.params?.id === 'saved-before-revoke') {
      Object.assign(mocks.user.userInfo, { superAdmin: false });
      return stored;
    }
    return originalGet?.(path, options);
  });
  const wrapper = shallowMount(CrudPage, { props: { config: config({ allowQuery: false }) } });
  await flushPromises(); const vm = (wrapper.vm as any).$.setupState;
  await expect(vm.pageDisplayAgentContext.save({ config: { version: 1 }, scope: {} })).rejects.toThrow('权限');
  expect(mocks.saveSettings).toHaveBeenCalledOnce();
  expect(vm.pageDisplayTitleRecord?.id).not.toBe('saved-before-revoke');
});

describe('单页新增', () => {
  it('锁定本次带入的归属，阻止改写和丢失，普通新增清除归属，编辑仅提交精简资料', async () => {
    const create = vi.fn().mockResolvedValue({});
    const update = vi.fn().mockResolvedValue({});
    const prepareCreate = vi.fn().mockResolvedValueOnce({ parentId: 'parent' });
    const wrapper = shallowMount(CrudPage, {
      global: { config: { errorHandler: () => {} } },
      props: { config: config({
        apiService: { create, update },
        prepareCreate,
        fields: [
          { key: 'code', label: '编码' },
          { key: 'parentId', label: '上级' },
          { key: 'name', label: '名称', required: true },
        ],
        singlePageForm: { fields: ['name', 'parentId'], columns: 2, lockPreparedFields: ['parentId'] },
        dataAttrPolicyProvider: () => ({ ...policy(), restricted: false, groups: [], nodes: {},
          requestRoots: [], responseRoot: null, viewRoots: { request: [], response: [] } }),
      }) },
    });
    await flushPromises();
    const vm = setupState(wrapper);
    await vm.handleCreate();
    const keys = () => vm.visibleFormFields.map((field: { key: string }) => field.key);
    expect(keys()).toEqual(['name', 'parentId']);
    expect(vm.isFormFieldInteractionDisabled(vm.visibleFormFields[1])).toBe(true);
    vm.updateFormFieldInput(vm.visibleFormFields[1], 'other');
    expect(vm.formState.parentId).toBe('parent');
    vm.formState.name = '新组织';
    vm.formState.parentId = undefined;
    await vm.handleSubmit();
    expect(create).not.toHaveBeenCalled();
    vm.formState.parentId = 'parent';
    await vm.handleSubmit();
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0]?.[0]).toMatchObject({ parentId: 'parent', name: '新组织' });
    await vm.handleCreate();
    expect(vm.formState.parentId).toBeFalsy();
    expect(vm.isFormFieldInteractionDisabled(vm.visibleFormFields[1])).toBe(false);
    await vm.handleEdit({ id: '1', code: 'old', name: '原名称', tenantId: 't', optimisticLock: 2 });
    expect(keys()).toEqual(['name', 'parentId']);
    expect(vm.isFormFieldInteractionDisabled(vm.visibleFormFields[1])).toBe(false);
    vm.formState.name = '修改名称';
    await vm.handleSubmit();
    expect(update).toHaveBeenCalledOnce();
    const payload = update.mock.calls[0]?.[0];
    expect(payload).toMatchObject({ id: '1', optimisticLock: 2, name: '修改名称', tenantId: 't' });
    expect(payload).not.toHaveProperty('code');
    expect(payload.forceUpdateFields || []).not.toContain('code');
    wrapper.unmount();
  });
});
