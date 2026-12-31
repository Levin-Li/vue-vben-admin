import { flushPromises, mount } from '@vue/test-utils';
import { Modal, message } from 'ant-design-vue';
import { defineComponent, h, KeepAlive, reactive, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  testConnection: vi.fn(),
  syncMetadata: vi.fn(),
  tableModel: vi.fn(),
}));
const permissions = vi.hoisted(() => ({ allowed: true, metadata: true }));
const notify = vi.hoisted(() => vi.fn());
const reload = vi.hoisted(() => vi.fn());
const access = reactive({ accessToken: 'one', accessCodes: ['delete'] });
const user = reactive({ userInfo: { id: 'user-one' } });

vi.mock('../../../api/report-data-source-service', () => ({
  reportDataSourceService: api,
}));
vi.mock('../../../api/standard-crud-data-attr-targets', () => ({
  fixedCrudDataAttrTargets: () => ({}),
}));
vi.mock('@vben/runtime/stores', () => ({
  useAccessStore: () => access,
  useUserStore: () => user,
}));
vi.mock('@levin/admin-framework/framework-commons/app/api', () => ({
  notifyApiErrorOnce: notify,
}));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({
  useRbacAccess: () => ({ hasPermission: () => permissions.allowed }),
}));
vi.mock(
  '@levin/admin-framework/framework-commons/shared/crud-permissions',
  () => ({
    buildApiMethodPermissions: (_service: unknown, method: string) =>
      method === 'delete' && !permissions.metadata ? [] : [method],
  }),
);

import Page from '../index.vue';
import {
  resetReportTenantView,
  setReportTenantView,
} from '../../../api/report-request-service';
import { setCurrentGlobalOrgId, setGlobalUserOrgContextEnabled } from '@levin/admin-framework/framework-commons/app/global-org-context-state';

const CrudStub = defineComponent({
  props: ['config'],
  setup(_props, { expose }) {
    expose({ reload });
    return () => h('div', { 'data-crud': '' });
  },
});
const row = () => ({
  id: 'source-a',
  name: '测试来源',
  optimisticLock: 4,
  systemDefault: false,
  deleteCandidate: true,
});

describe('数据源标准 CRUD 删除候选', () => {
  beforeEach(() => {
    setGlobalUserOrgContextEnabled(true);
    vi.clearAllMocks();
    access.accessToken = 'one';
    access.accessCodes = ['delete'];
    user.userInfo = { id: 'user-one' };
    permissions.allowed = true;
    permissions.metadata = true;
    resetReportTenantView();
    setCurrentGlobalOrgId(undefined);
    api.list.mockResolvedValue({ items: [row()], totals: 1 });
    api.delete.mockResolvedValue(true);
    reload.mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetReportTenantView();
    setCurrentGlobalOrgId(undefined);
  });

  async function setup() {
    const confirm = vi
      .spyOn(Modal, 'confirm')
      .mockImplementation(() => ({ destroy() {}, update() {} }));
    const success = vi
      .spyOn(message, 'success')
      .mockImplementation(() => ({}) as any);
    const wrapper = mount(Page, {
      global: { stubs: { DynamicCrudPage: CrudStub, AAlert: true } },
    });
    await flushPromises();
    const vm = wrapper.vm as unknown as { config: any };
    const page = await vm.config.apiService.list({
      pageIndex: 1,
      pageSize: 10,
    });
    return {
      wrapper,
      config: vm.config,
      record: page.items[0],
      action: vm.config.rowActions[0],
      confirm,
      success,
    };
  }

  it('会话失效后旧行操作不能再显示删除', async () => {
    const { wrapper, action, record } = await setup();
    try {
      expect(action.visible(record)).toBe(true);
      access.accessToken = '';
      expect(action.visible(record)).toBe(false);
    } finally { wrapper.unmount(); }
  });

  it('只同步已启用且可更新的来源，复用当前版本并拒绝失效页面', async()=>{
    const {wrapper,config}=await setup();
    const source={...row(),tenantId:'tenant-a',enable:true,editable:true,databaseType:'PostgreSQL'};
    api.list.mockResolvedValue({items:[source],totals:1});
    const page=await config.apiService.list({pageIndex:1,pageSize:10});
    const action=config.rowActions.find((a:any)=>a.label==='同步库表');
    const view=config.rowActions.find((a:any)=>a.label==='查看库表');
    const item=page.items[0];
    expect(action.visible(item)).toBe(true);
    expect(view.visible({...item,lastSyncTime:'2026-12-16T03:01:20'})).toBe(true);
    expect(action.visible({...item,enable:false})).toBe(false);
    expect(action.visible({...item,systemDefault:true})).toBe(false);
    expect(action.visible({...item,editable:false})).toBe(false);
    api.syncMetadata.mockResolvedValue(true);
    await action.handler(item);
    expect(api.syncMetadata).toHaveBeenCalledWith({id:item.id,optimisticLock:4,tenantId:'tenant-a'});
    expect(reload).toHaveBeenCalledOnce();
    permissions.allowed=false;
    await action.handler(item);
    expect(api.syncMetadata).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it('只测试当前已启用的真实来源，重复点击不重复发送，刷新后旧结果不提示', async () => {
    const { wrapper, config, success } = await setup();
    try {
      const action = config.rowActions.find((item: any) => item.label === '测试连接');
      expect(config.rowActions.indexOf(action) + 2).toBeLessThan(config.defaultVisibleActionCount);
      const source = { ...row(), tenantId: 'tenant-a', enable: true, databaseType: 'PostgreSQL' };
      api.list.mockResolvedValue({ items: [source], totals: 1 });
      const page = await config.apiService.list({ pageIndex: 1, pageSize: 10 });
      const item = page.items[0];
      expect(action.visible(item)).toBe(true);
      expect(action.visible({ ...item, databaseType: 'MySQL' })).toBe(true);
      for (const override of [{ enable: false }, { systemDefault: true }, { databaseType: undefined }])
        expect(action.visible({ ...item, ...override })).toBe(false);
      let finish!: (ok: boolean) => void;
      api.testConnection.mockReturnValueOnce(new Promise<boolean>((resolve) => { finish = resolve; }));
      const pending = action.handler(item);
      await action.handler(item);
      expect(api.testConnection).toHaveBeenCalledTimes(1);
      expect(api.testConnection).toHaveBeenCalledWith({ id: 'source-a', optimisticLock: 4, tenantId: 'tenant-a' });
      await config.apiService.list({ pageIndex: 1, pageSize: 10 });
      finish(true); await pending;
      expect(success).not.toHaveBeenCalled();
      permissions.allowed = false;
      await action.handler(item);
      expect(api.testConnection).toHaveBeenCalledTimes(1);
    } finally { wrapper.unmount(); }
  });

  it('连接失败不展示驱动原文，成功时提示对应的来源', async () => {
    const { wrapper, config, success } = await setup();
    const error = vi.spyOn(message, 'error').mockImplementation(() => ({}) as any);
    try {
      const action = config.rowActions.find((item: any) => item.label === '测试连接');
      api.list.mockResolvedValue({ items: [{ ...row(), enable: true, databaseType: 'PostgreSQL' }], totals: 1 });
      const record = (await config.apiService.list({})).items[0];
      api.testConnection.mockRejectedValueOnce(new Error('driver-private')).mockResolvedValueOnce(true);
      await action.handler(record);
      expect(error).toHaveBeenCalledWith(expect.stringContaining('连接测试未通过'));
      expect(JSON.stringify(error.mock.calls)).not.toContain('driver-private');
      await action.handler(record);
      expect(success).toHaveBeenCalledWith(expect.stringContaining('测试来源'));
    } finally { wrapper.unmount(); }
  });

  it.each([false, true])('删除所选租户的数据源时保留可信版本及目标租户，平台用户 %s', async (platformUser) => {
    Object.assign(user.userInfo, { platformUser });
    const { wrapper, config, action, confirm } = await setup();
    try {
      api.list.mockResolvedValueOnce({ items: [{ ...row(), tenantId: 'tenant-1' }], totals: 1 });
      const page = await config.apiService.list({ pageIndex: 1, pageSize: 10, tenantId: 'tenant-1' });
      await action.handler(page.items[0]);
      expect(confirm.mock.calls[0]![0].title).toBe('删除数据源“测试来源”？');
      const text = String(confirm.mock.calls[0]![0].content);
      expect(text).toContain('版本：4。');
      expect(text.includes('所属租户：tenant-1。')).toBe(platformUser);
      await confirm.mock.calls[0]![0].onOk?.(() => {});
      expect(api.delete).toHaveBeenCalledWith({ id: 'source-a', optimisticLock: 4, tenantId: 'tenant-1' });
    } finally { wrapper.unmount(); }
  });

  it('仅服务端候选和删除权限同时满足时显示，确认后提交可信版本', async () => {
    const { wrapper, config, record, action, confirm, success } = await setup();
    expect(config.allowDelete).toBe(false);
    expect(action.permission).toEqual(['delete']);
    expect(action.visible(record)).toBe(true);
    expect(action.visible({ ...record, deleteCandidate: false })).toBe(false);
    expect(action.visible({ ...record, deleteCandidate: undefined })).toBe(false);
    expect(action.visible({ ...record, systemDefault: true })).toBe(false);
    permissions.allowed = false;
    await action.handler(record);
    expect(confirm).not.toHaveBeenCalled();
    permissions.allowed = true;
    await action.handler(record);
    expect(confirm.mock.calls[0]![0].content).toContain('引用');
    await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(api.delete).toHaveBeenCalledWith({
      id: 'source-a',
      optimisticLock: 4,
    });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(success).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('删除权限元数据缺失时失败关闭', async () => {
    permissions.metadata = false;
    const { wrapper, record, action, confirm } = await setup();
    expect(action.permission).toEqual([]);
    expect(action.visible(record)).toBe(false);
    await action.handler(record);
    expect(confirm).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('确认期间撤权、切换组织或刷新同版本行均不能提交旧目标', async () => {
    const { wrapper, config, record, action, confirm } = await setup();
    await action.handler(record);
    permissions.allowed = false;
    await confirm.mock.calls[0]![0].onOk?.(() => {});
    permissions.allowed = true;
    await action.handler(record);
    setCurrentGlobalOrgId('other-org');
    await confirm.mock.calls[1]![0].onOk?.(() => {});
    expect(api.delete).not.toHaveBeenCalled();
    const refreshed = await config.apiService.list({
      pageIndex: 1,
      pageSize: 10,
    });
    await action.handler(refreshed.items[0]);
    await config.apiService.list({ pageIndex: 1, pageSize: 10 });
    await confirm.mock.calls[2]![0].onOk?.(() => {});
    expect(api.delete).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('冲突保留列表并显示服务端安全错误，重复确认仅请求一次', async () => {
    const { wrapper, record, action, confirm, success } = await setup();
    const conflict = {
      response: { data: { msg: '数据源已被引用，不能删除' } },
    };
    let reject!: (reason: unknown) => void;
    api.delete.mockReturnValueOnce(
      new Promise((_resolve, rejectPromise) => {
        reject = rejectPromise;
      }),
    );
    await action.handler(record);
    const onOk = confirm.mock.calls[0]![0].onOk!;
    const first = onOk(() => {});
    const second = onOk(() => {});
    expect(api.delete).toHaveBeenCalledTimes(1);
    reject(conflict);
    await first;
    await second;
    expect(notify).toHaveBeenCalledWith(conflict);
    expect(reload).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('删除接口未确认成功时不刷新或报告成功', async () => {
    const { wrapper, record, action, confirm, success } = await setup();
    api.delete.mockResolvedValueOnce(false);
    await action.handler(record);
    await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(notify).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('请求期间切换身份或视角时，迟到成功不影响新页面', async () => {
    const { wrapper, record, action, confirm, success } = await setup();
    let finish!: (result: boolean) => void;
    api.delete.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
    );
    await action.handler(record);
    const pending = confirm.mock.calls[0]![0].onOk?.(() => {});
    access.accessToken = 'two';
    finish(true);
    await pending;
    expect(reload).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    expect(setReportTenantView(true, true)).toBe(false); // 页面注册阻止未关闭时切换视角。
    wrapper.unmount();
  });

  it('请求失败在用户变化后返回时不向新页面显示错误', async () => {
    const { wrapper, record, action, confirm, success } = await setup();
    let reject!: (reason: unknown) => void;
    api.delete.mockReturnValueOnce(
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
    );
    await action.handler(record);
    const pending = confirm.mock.calls[0]![0].onOk?.(() => {});
    user.userInfo = { id: 'user-two' };
    reject({ response: { data: { msg: '数据源已被引用，不能删除' } } });
    await pending;
    expect(notify).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('请求期间权限撤销后即使恢复，旧响应也不能刷新或提示', async () => {
    const { wrapper, record, action, confirm, success } = await setup();
    let finish!: (result: boolean) => void;
    api.delete.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
    );
    await action.handler(record);
    const pending = confirm.mock.calls[0]![0].onOk?.(() => {});
    access.accessCodes = [];
    access.accessCodes = ['delete'];
    finish(true);
    await pending;
    expect(reload).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('删除成功提示在刷新前完成，刷新期间切换范围不产生迟到提示', async () => {
    const { wrapper, record, action, confirm, success } = await setup();
    let finish!: () => void;
    reload.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    await action.handler(record);
    const pending = confirm.mock.calls[0]![0].onOk?.(() => {});
    await flushPromises();
    expect(success).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    setCurrentGlobalOrgId('new-org');
    finish();
    await pending;
    expect(success).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('旧列表响应晚于新列表时不得恢复旧候选', async () => {
    const { wrapper, config, action, confirm } = await setup();
    let finish!: (page: { items: ReturnType<typeof row>[]; totals: number }) => void;
    api.list.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const old = config.apiService.list({ pageIndex: 1, pageSize: 10 });
    api.list.mockResolvedValueOnce({ items: [{ ...row(), optimisticLock: 5 }], totals: 1 });
    await config.apiService.list({ pageIndex: 1, pageSize: 10 });
    finish({ items: [row()], totals: 1 });
    const stale = await old;
    await action.handler(stale.items[0]);
    expect(confirm).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('缓存页面失活关闭旧确认，重新进入后只能使用新确认', async () => {
    const active = ref(true);
    const destroy = vi.fn();
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy, update() {} }));
    const wrapper = mount(defineComponent({ setup: () => () =>
      h(KeepAlive, null, { default: () => active.value ? h(Page) : null }) }),
      { global: { stubs: { DynamicCrudPage: CrudStub, AAlert: true } } });
    try {
      await flushPromises();
      const config = wrapper.getComponent(CrudStub).props('config');
      const page = await config.apiService.list({ pageIndex: 1, pageSize: 10 });
      await config.rowActions[0].handler(page.items[0]);
      active.value = false;
      await flushPromises();
      expect(destroy).toHaveBeenCalledTimes(1);
      active.value = true;
      await flushPromises();
      await confirm.mock.calls[0]![0].onOk?.(() => {});
      expect(api.delete).not.toHaveBeenCalled();
      await config.rowActions[0].handler(page.items[0]);
      await confirm.mock.calls[1]![0].onOk?.(() => {});
      expect(api.delete).toHaveBeenCalledTimes(1);
    } finally { wrapper.unmount(); }
  });

  it('页面关闭后旧确认不能发起删除', async () => {
    const { wrapper, record, action, confirm } = await setup();
    await action.handler(record);
    wrapper.unmount();
    await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(api.delete).not.toHaveBeenCalled();
  });
});
