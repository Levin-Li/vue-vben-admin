import { flushPromises, mount } from '@vue/test-utils';
import { reactive, shallowRef } from 'vue';

import { getServiceMeta } from '@levin/admin-framework';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withUserPageScope } from '../api/user-page-scope';
import { UserService, userService } from '../api/user-service';
import { viewMembers } from '../views/org-structure/member-navigation';
import MemberPage from '../views/member-management/index.vue';
import UserPage from '../views/user/index.vue';

const sessionRevision = shallowRef(0);
const calls = vi.hoisted(() => ({
  request: vi.fn(),
  organizations: vi.fn(),
  organizationsByTenant: vi.fn(),
  unmounted: vi.fn(),
  actor: {} as Record<string, unknown>,
}));
vi.mock('@levin/admin-framework/framework-commons/permission', () => ({
  usePermission: () => ({ canCall: () => false }),
}));
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({
    get userInfo() {
      return { ...calls.actor, revision: sessionRevision.value };
    },
  }),
}));
vi.mock('@levin/admin-framework', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@levin/admin-framework')>();
  return {
    ...actual,
    rbacService: {
      fetchAuthorizedOrgTree: calls.organizations,
      fetchAuthorizedOrgTreeByTenant: calls.organizationsByTenant,
    },
    UserOrgSelector: {
      name: 'UserOrgSelector',
      props: ['loadOrgTree'],
      emits: ['update:selectedRecords'],
      template: '<div>授权组织选择</div>',
    },
    RequestService: class {
      get(path: string, options: Record<string, unknown> = {}) {
        return this.request({ ...options, path, method: 'GET' });
      }
      post(path: string, options: Record<string, unknown> = {}) {
        return this.request({ ...options, path, method: 'POST' });
      }
      put(path: string, options: Record<string, unknown> = {}) {
        return this.request({ ...options, path, method: 'PUT' });
      }
      request(options: Record<string, unknown>) {
        return calls.request(options);
      }
    },
  };
});
vi.mock(
  '@levin/admin-framework/framework-commons/shared/data-permission-dialog.vue',
  () => ({ default: { template: '<div />' } }),
);
vi.mock('../views/crud-page.vue', async () => {
  const { onBeforeUnmount, reactive } = await import('vue');
  return {
    default: {
      name: 'CrudPage',
      props: ['config'],
      setup(props: { config: { initialQuery?: Record<string, unknown> } }) {
        const query = reactive({ ...props.config.initialQuery });
        onBeforeUnmount(calls.unmounted);
        return { query };
      },
      template:
        '<div>用户列表<slot name="search-field-orgId" :search-state="query" /></div>',
    },
  };
});

describe('普通用户原页面选择授权组织', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls.actor = reactive({
      id: 'reader',
      tenantId: 'tenant',
      orgId: 'parent',
    });
    calls.request.mockResolvedValue({ items: [], totals: 0 });
    calls.organizations.mockResolvedValue([
      { id: 'child', tenantId: 'tenant', kind: 'org' },
    ]);
    calls.organizationsByTenant.mockImplementation(async (tenantId) => [
      { id: `${tenantId}-org`, tenantId, kind: 'org' },
    ]);
  });

  it('同一服务类型保留真实方法元数据，列表详情更新固定当前单选组织且不改输入对象', async () => {
    const scope = { tenantId: 'tenant', orgId: 'child' };
    const service = new UserService(
      () => scope,
      () => calls.actor,
    );
    expect(getServiceMeta(service)).toEqual(getServiceMeta(userService));
    for (const method of ['list', 'retrieve', 'update']) {
      expect(buildApiMethodPermissions(service, method)).toEqual(
        buildApiMethodPermissions(userService, method),
      );
    }
    const params = { pageIndex: 1, orgIdList: ['parent', 'other'] };
    await service.list(params);
    await service.retrieve({ id: 'target' });
    await service.update({ id: 'target', name: '更新', orgIdList: ['other'] });
    expect(calls.request.mock.calls[0]?.[0].params).toEqual({
      pageIndex: 1,
      orgIdList: ['child'],
    });
    expect(calls.request.mock.calls[1]?.[0].params).toEqual({
      id: 'target',
      orgIdList: ['child'],
    });
    expect(calls.request.mock.calls[2]?.[0].data).toEqual({
      id: 'target',
      name: '更新',
      orgIdList: ['child'],
    });
    expect(calls.request.mock.calls[2]?.[0].params).toEqual({
      orgIdList: ['child'],
    });
    expect(params.orgIdList).toEqual(['parent', 'other']);
  });

  it('查看成员首次加载即限定来源组织，清除后不重复带入', async () => {
    const router = {
      push: vi.fn(),
      currentRoute: { value: { path: '/clob/V1/UserSimple' } },
    };
    await viewMembers(router as unknown as import('vue-router').Router, {
      id: 'child',
      tenantId: 'tenant',
      name: '研发',
    });
    expect(router.push).toHaveBeenCalledWith('/clob/V1/UserSimple');
    const wrapper = mount(MemberPage);
    const page = () =>
      wrapper.findComponent({ name: 'CrudPage' }).props('config');
    sessionRevision.value++;
    await flushPromises();
    expect(
      (wrapper.findComponent({ name: 'CrudPage' }).vm as any).query,
    ).toEqual({ tenantId: 'tenant', orgId: 'child' });
    await page().apiService.list({});
    expect(calls.request.mock.lastCall?.[0].params.orgIdList).toEqual([
      'child',
    ]);
    wrapper
      .findComponent({ name: 'UserOrgSelector' })
      .vm.$emit('update:selectedRecords', []);
    await flushPromises();
    await page().apiService.list({});
    expect(calls.request.mock.lastCall?.[0].params?.orgIdList).toBeUndefined();
    wrapper.unmount();
  });

  it('缓存的成员管理接收新组织并可重置，不影响独立用户管理', async () => {
    const router = {
      push: vi.fn(),
      currentRoute: { value: { path: '/clob/V1/UserSimple' } },
    };
    const wrapper = mount({
      components: { MemberPage },
      data: () => ({ shown: true }),
      template: '<KeepAlive><MemberPage v-if="shown" /></KeepAlive>',
    });
    const page = () =>
      wrapper.findComponent({ name: 'CrudPage' }).props('config');
    for (const id of ['child', 'peer']) {
      await wrapper.setData({ shown: false });
      await viewMembers(router as unknown as import('vue-router').Router, {
        id,
        tenantId: 'tenant',
        name: id,
      });
      await wrapper.setData({ shown: true });
      await flushPromises();
      expect(await page().prepareCreate()).toEqual({
        orgId: id,
        tenantId: 'tenant',
      });
      await page().apiService.list({});
      expect(calls.request.mock.lastCall?.[0].params.orgIdList).toEqual([id]);
    }
    const query = (wrapper.findComponent({ name: 'CrudPage' }).vm as any).query;
    query.tenantId = undefined;
    query.orgId = undefined;
    await flushPromises();
    expect(page().initialQuery).toBeUndefined();
    expect(await page().prepareCreate()).toBeUndefined();
    wrapper.unmount();
  });

  it('普通页面可选组织仅来自授权树，切换重新挂载旧记录与流程抽屉', async () => {
    const wrapper = mount(UserPage);
    expect(wrapper.text()).not.toContain('用户查询组织');
    const picker = wrapper.findComponent({ name: 'UserOrgSelector' });
    await picker.props('loadOrgTree')();
    expect(calls.organizations).toHaveBeenCalledWith({ assembleTree: true });
    const previous = wrapper.findComponent({ name: 'CrudPage' }).vm;
    picker.vm.$emit('update:selectedRecords', [
      { id: 'child', tenantId: 'tenant', kind: 'org' },
    ]);
    await flushPromises();
    expect(calls.unmounted).toHaveBeenCalledOnce();
    const next = wrapper.findComponent({ name: 'CrudPage' });
    expect(next.vm).not.toBe(previous);
    await next.props('config').apiService.list({ pageIndex: 1 });
    expect(calls.request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: { pageIndex: 1, orgIdList: ['child'] },
      }),
    );
    wrapper.unmount();
  });

  it('平台按查询租户加载组织，切换租户清除旧组织且保留其他查询', async () => {
    calls.actor = reactive({ id: 'operator', platformUser: true });
    const wrapper = mount(UserPage);
    const query = () =>
      (
        wrapper.findComponent({ name: 'CrudPage' }).vm as unknown as {
          query: Record<string, unknown>;
        }
      ).query;

    Object.assign(query(), { tenantId: 'tenant-a', containsName: '申请人' });
    await flushPromises();
    const picker = wrapper.findComponent({ name: 'UserOrgSelector' });
    await expect(picker.props('loadOrgTree')()).resolves.toEqual([
      { id: 'tenant-a-org', tenantId: 'tenant-a', kind: 'org' },
    ]);
    expect(calls.organizationsByTenant).toHaveBeenCalledWith('tenant-a');
    expect(calls.organizations).not.toHaveBeenCalled();

    picker.vm.$emit('update:selectedRecords', [
      { id: 'tenant-a-org', tenantId: 'tenant-a', kind: 'org' },
    ]);
    await flushPromises();
    expect(query()).toEqual({
      tenantId: 'tenant-a',
      orgId: 'tenant-a-org',
      containsName: '申请人',
    });
    const selectedPage = wrapper.findComponent({ name: 'CrudPage' });
    await selectedPage.props('config').apiService.list(query());
    expect(calls.request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: {
          tenantId: 'tenant-a',
          orgId: 'tenant-a-org',
          orgIdList: ['tenant-a-org'],
          containsName: '申请人',
        },
      }),
    );

    Object.assign(query(), { orgId: undefined, tenantId: 'tenant-b' });
    await flushPromises();
    const nextPage = wrapper.findComponent({ name: 'CrudPage' });
    expect(nextPage.vm).not.toBe(selectedPage.vm);
    await nextPage.props('config').apiService.list(query());
    expect(calls.request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: {
          tenantId: 'tenant-b',
          orgId: undefined,
          containsName: '申请人',
        },
      }),
    );
    const nextPicker = wrapper.findComponent({ name: 'UserOrgSelector' });
    await nextPicker.props('loadOrgTree')();
    expect(calls.organizationsByTenant).toHaveBeenLastCalledWith('tenant-b');
    wrapper.unmount();
  });

  it('跨租户引用在前端拒绝，后台拒绝组织时传播错误且不回退全部组织', async () => {
    expect(() =>
      withUserPageScope(
        { path: 'list' },
        { orgId: 'other', tenantId: 'other' },
        calls.actor,
      ),
    ).toThrow('当前会话租户');
    const service = new UserService(
      () => ({ orgId: 'child', tenantId: 'tenant' }),
      () => calls.actor,
    );
    calls.request.mockRejectedValue(new Error('当前用户无目标组织访问权限'));
    await expect(service.list({})).rejects.toThrow('无目标组织访问权限');
    expect(calls.request).toHaveBeenCalledOnce();
    expect(() =>
      withUserPageScope(
        { path: 'list', params: { tenantId: 'other' } },
        { orgId: 'child', tenantId: 'tenant' },
        calls.actor,
      ),
    ).toThrow('请求租户');
  });

  it('请求发出即固定所选范围，后续选择不改写旧请求；未选择仍保持默认组织行为', async () => {
    let scope: undefined | { orgId: string; tenantId: string };
    const service = new UserService(
      () => scope,
      () => calls.actor,
    );
    await service.list({ pageIndex: 1 });
    expect(calls.request.mock.calls[0]?.[0].params).toEqual({ pageIndex: 1 });
    let resolve!: (value: unknown) => void;
    calls.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    scope = { orgId: 'child', tenantId: 'tenant' };
    const pending = service.list({});
    scope = { orgId: 'parent', tenantId: 'tenant' };
    await service.list({});
    expect(calls.request.mock.calls[1]?.[0].params.orgIdList).toEqual([
      'child',
    ]);
    expect(calls.request.mock.calls[2]?.[0].params.orgIdList).toEqual([
      'parent',
    ]);
    resolve({ items: [], totals: 0 });
    await pending;
  });
});

it('成员无分配权限时只能查看可读快照，不增加重置权限或完整用户动作', async () => {
  const wrapper = mount(MemberPage);
  const config = wrapper.findComponent({ name: 'CrudPage' }).props('config');
  const [reset, roles, data] = config.rowActions;
  expect(config.rowActions.map((action: { label: string }) => action.label))
    .toEqual(['重置密码', '分配角色', '数据权限分配']);
  const row = { id: 'u', tenantId: 't', roleList: ['R_ONE'], orgScopeList: [] };
  expect(reset.visible({ id: calls.actor.id })).toBe(false);
  expect(roles.rowLabel(row)).toBe('角色查看');
  expect(data.rowLabel(row)).toBe('数据权限查看');
  for (const action of [roles, data]) {
    expect(action.visible(row)).toBe(true);
    expect(action.visible({ id: 'u' })).toBe(false);
    await expect(action.handler({ id: 'u' })).rejects.toThrow();
  }
  calls.request.mockClear();
  await roles.handler(row);
  await data.handler(row);
  await flushPromises();
  expect(calls.request).not.toHaveBeenCalled();
  wrapper.unmount();
});
