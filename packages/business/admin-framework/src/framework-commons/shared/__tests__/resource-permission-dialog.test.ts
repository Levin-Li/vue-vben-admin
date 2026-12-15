/* eslint-disable vue/one-component-per-file -- Isolated UI boundary stubs for dialog persistence. */
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { defineComponent } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import ResourcePermissionDialog from '../resource-permission-dialog.vue';
import { rbacService } from '../../app/api/rbac-service';

const action = 'example:合同::试算';
const group = 'example:属性组:finance:试算';
const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), tree: vi.fn() }));
const targetCallbacks = {
  loadTarget: async () => {
    const detail = await mocks.get('/com.levin.oak.base/V1/api/Role/retrieve', {
      baseURL: '',
      params: { id: 'role' },
    });
    return {
      id: detail.id,
      name: detail.name || '角色',
      optimisticLock: detail.optimisticLock,
      permissions: detail.permissionList || [],
    };
  },
  saveTarget: (changes: {
    id: string;
    optimisticLock?: number;
    permissions: string[];
  }) =>
    mocks.put(
      '/com.levin.oak.base/V1/api/Role/update',
      {
        autoForceUpdateField: false,
        forceUpdateFields: ['permissionList'],
        id: changes.id,
        ...(changes.optimisticLock === undefined
          ? {}
          : { optimisticLock: changes.optimisticLock }),
        permissionList: changes.permissions,
      },
      { baseURL: '' },
    ),
};
vi.mock('@vben/runtime/hooks', () => ({
  useAppConfig: () => ({ apiURL: '/com.levin.oak.base/V1/api' }),
}));
vi.mock('../../runtime', () => ({
  requestClient: { get: mocks.get, put: mocks.put },
}));
vi.mock('../../app/api/rbac-service', () => ({
  rbacService: {
    fetchAuthorizedPermissionTree: mocks.tree,
    fetchAuthorizedResourceModules: vi.fn().mockResolvedValue([]),
    getAuthorizedMenuList: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock('ant-design-vue', () => ({
  Alert: defineComponent({
    props: { message: { type: String, default: '' } },
    template: '<div>{{ message }}</div>',
  }),
  Spin: defineComponent({ template: '<div><slot /></div>' }),
  Button: defineComponent({ template: '<button><slot /></button>' }),
  Modal: defineComponent({
    name: 'PermissionModal',
    props: { width: { type: String, default: '' } },
    emits: ['ok', 'cancel'],
    template:
      '<div><slot /><button data-test="save" @click="$emit(\'ok\')">保存</button></div>',
  }),
  message: { success: vi.fn() },
}));
vi.mock('../resource-permission-tree-editor.vue', () => ({
  default: defineComponent({
    name: 'PermissionEditor',
    props: {
      value: { type: Array, default: () => [] },
      permissionTree: { type: Array, default: () => [] },
      autoIncludeMenuAncestors: { type: Function, default: undefined },
    },
    emits: ['update:value'],
    template: '<div />',
  }),
}));
enableAutoUnmount(afterEach);

describe('资源授权保存属性组', () => {
  it('本地只读快照不请求角色详情，使用当前用户的权限目录', async () => {
    vi.clearAllMocks();
    mocks.tree.mockResolvedValue([{ id: 'action', name: '试算', nodeType: 'Action', permissionExpr: action }]);
    const loadTarget = vi.fn();
    const wrapper = mount(ResourcePermissionDialog, { props: { open: true, readOnly: true, localSnapshot: { id: 'role', name: '平台角色', permissions: [action] }, loadTarget, saveTarget: vi.fn() } });
    await flushPromises();
    expect(loadTarget).not.toHaveBeenCalled();
    expect(mocks.tree).toHaveBeenCalledOnce();
    expect(rbacService.fetchAuthorizedResourceModules).not.toHaveBeenCalled();
    expect(rbacService.getAuthorizedMenuList).toHaveBeenCalledOnce();
    expect(wrapper.findComponent({ name: 'PermissionEditor' }).props('value')).toEqual([action]);
  });

  it('空树才读取旧目录，按需统计且展示保存差异', async () => {
    vi.clearAllMocks();
    mocks.tree.mockResolvedValue([]);
    const preview = vi.fn().mockResolvedValue(12);
    const wrapper = mount(ResourcePermissionDialog, { props: {
      open: true, loadImpact: preview, loadTarget: async () => ({ id: 'r', name: '审阅', code: 'R', permissions: [] }),
      saveTarget: vi.fn(),
    } });
    await flushPromises();
    expect(rbacService.fetchAuthorizedResourceModules).toHaveBeenCalledOnce();
    expect(preview).not.toHaveBeenCalled();
    wrapper.findComponent({ name: 'PermissionEditor' }).vm.$emit('update:value', [action]);
    await flushPromises();
    expect(wrapper.text()).toContain('新增 1');
    await wrapper.get('[data-test="impact"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('12 人');
    expect(preview).toHaveBeenCalledWith('R');
  });

  it('同一操作普通和复合条款合并不计为移除，统计失败不显示零', async () => {
    const scoped = '@' + action + ':@财务';
    mocks.tree.mockResolvedValue([{ id: 'action', name: '试算', nodeType: 'Action', permissionExpr: action }]);
    const wrapper = mount(ResourcePermissionDialog, { props: {
      open: true, loadImpact: async () => { throw new Error('不可用'); },
      loadTarget: async () => ({ id: 'r', name: '审阅', code: 'R', permissions: [action, scoped] }),
      saveTarget: vi.fn(),
    } });
    await flushPromises();
    expect(wrapper.text()).not.toContain('本次变更');
    await wrapper.get('[data-test="impact"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('关联人数未知');
    expect(wrapper.text()).not.toContain('关联 0 人');
  });

  it('本地快照缺少权限字段时明确提示未知', async () => {
    mocks.tree.mockResolvedValue([]);
    const wrapper = mount(ResourcePermissionDialog, { props: { open: true, readOnly: true, localSnapshot: { id: 'role', name: '平台角色' }, loadTarget: vi.fn(), saveTarget: vi.fn() } });
    await flushPromises();
    expect(wrapper.text()).toContain('列表未返回资源权限数据');
  });

  it('权限目录无法映射已有表达式时明确提示', async () => {
    mocks.tree.mockResolvedValue([]);
    const wrapper = mount(ResourcePermissionDialog, { props: { open: true, readOnly: true, localSnapshot: { id: 'role', name: '平台角色', permissions: ['unknown:resource::read'] }, loadTarget: vi.fn(), saveTarget: vi.fn() } });
    await flushPromises();
    expect(wrapper.text()).toContain('部分已有权限不在当前可用目录中');
  });

  it('可编辑角色仍重新加载详情', async () => {
    mocks.tree.mockResolvedValue([]);
    const loadTarget = vi.fn().mockResolvedValue({ id: 'role', name: '角色', permissions: [] });
    mount(ResourcePermissionDialog, { props: { open: true, readOnly: false, localSnapshot: { id: 'role', name: '旧数据', permissions: [action] }, loadTarget, saveTarget: vi.fn() } });
    await flushPromises();
    expect(loadTarget).toHaveBeenCalledOnce();
  });
  it('只读时禁止保存且显示平台角色提示', async () => {
    mocks.tree.mockResolvedValue([]);
    const saveTarget = vi.fn();
    const wrapper = mount(ResourcePermissionDialog, { props: { open: true, readOnly: true, loadTarget: async () => ({ id: 'role', name: '平台角色', permissions: [] }), saveTarget } });
    await flushPromises();
    expect(wrapper.text()).toContain('平台公共角色，不可编辑');
    wrapper.findComponent({ name: 'PermissionModal' }).vm.$emit('ok');
    await flushPromises();
    expect(saveTarget).not.toHaveBeenCalled();
  });
  it('将可选父菜单策略传给编辑器，并保存自动补全的菜单权限', async () => {
    const root = 'module:系统数据-系统菜单:root:展示';
    const groupMenu = 'module:系统数据-系统菜单:root.reports:展示';
    const report = 'module:系统数据-系统菜单:root.reports.sales:展示';
    mocks.tree.mockResolvedValue([{ id: 'root', name: '根菜单', nodeType: 'Menu', permissionExpr: root, children: [
      { id: 'group', name: '报表中心', nodeType: 'Menu', permissionExpr: groupMenu, children: [
        { id: 'report', name: '经营报表', nodeType: 'Menu', permissionExpr: report },
      ] },
    ] }]);
    const saveTarget = vi.fn().mockResolvedValue(undefined);
    const policy = (path: string) => path === '/report/one';
    const wrapper = mount(ResourcePermissionDialog, { props: { open: true, autoIncludeMenuAncestors: policy,
      loadTarget: async () => ({ id: 'role', name: '角色', permissions: [] }), saveTarget } });
    await flushPromises();
    const editor = wrapper.findComponent({ name: 'PermissionEditor' });
    expect(editor.props('autoIncludeMenuAncestors')).toBe(policy);
    editor.vm.$emit('update:value', [report, root, groupMenu]);
    await wrapper.vm.$nextTick();
    await wrapper.get('[data-test="save"]').trigger('click');
    await flushPromises();
    expect(saveTarget).toHaveBeenCalledWith({ id: 'role', permissions: [report, root, groupMenu] });
  });

  it('回显并通过原permissionList保存组表达式，包含清空强制写入参数', async () => {
    mocks.get.mockResolvedValue({
      id: 'role',
      permissionList: [action, group],
    });
    mocks.put.mockResolvedValue({});
    mocks.tree.mockResolvedValue([
      {
        id: 'action',
        name: '试算',
        nodeType: 'Action',
        permissionExpr: action,
        attrGroups: [
          { name: '财务信息', permissionExpr: group, attributes: ['金额'] },
        ],
      },
    ]);
    const wrapper = mount(ResourcePermissionDialog, {
      props: { ...targetCallbacks, open: true },
    });
    await flushPromises();
    expect(
      wrapper.findComponent({ name: 'PermissionModal' }).props('width'),
    ).toBe('min(calc(var(--admin-interface-viewport-width, 100vw) - 2rem), max(67.5rem, calc(var(--admin-interface-viewport-width, 100vw) * 0.85)))');
    expect(
      wrapper.findComponent({ name: 'PermissionModal' }).attributes('style'),
    ).toContain('max-width: none');
    expect(mocks.get).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/retrieve',
      { baseURL: '', params: { id: 'role' } },
    );
    expect(
      wrapper.findComponent({ name: 'PermissionEditor' }).props('value'),
    ).toEqual([action, group]);
    await wrapper.get('[data-test="save"]').trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/update',
      {
        id: 'role',
        permissionList: [action, group],
        autoForceUpdateField: false,
        forceUpdateFields: ['permissionList'],
      },
      { baseURL: '' },
    );
  });
});
