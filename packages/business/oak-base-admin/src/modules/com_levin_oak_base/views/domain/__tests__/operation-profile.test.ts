import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent } from 'vue';

import { message, Modal } from 'ant-design-vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DomainPage from '../index.vue';

const mocks = vi.hoisted(() => ({
  operationProfile: vi.fn(),
  checkEmailReceiving: vi.fn(),
  syncEmailReceiving: vi.fn(),
  syncDomainStatus: vi.fn(),
  renewDomain: vi.fn(),
  providerOptions: vi.fn(async () => []),
  tenantOptions: vi.fn(async () => []),
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@vben/runtime/icons', () => ({ IconifyIcon: { render: () => null } }));
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({ userInfo: { platformUser: true } }),
}));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({
  useRbacAccess: () => ({ hasPermission: () => true }),
}));
vi.mock(
  '@levin/admin-framework/framework-commons/shared/crud-permissions',
  () => ({ buildApiMethodPermissions: () => [] }),
);
vi.mock('../../../api/domain-service', () => ({
  domainService: {
    operationProfile: mocks.operationProfile,
    checkEmailReceiving: mocks.checkEmailReceiving,
    syncEmailReceiving: mocks.syncEmailReceiving,
    syncDomainStatus: mocks.syncDomainStatus,
    renewDomain: mocks.renewDomain,
  },
}));
vi.mock('../../api-module', () => ({
  getTenantSiteSuffixApplyApi: vi.fn(),
  getTenantSiteVendorApplyApi: vi.fn(),
  getTenantSiteVendorDomainRenewBeforeDays: vi.fn(),
  getTenantSiteVendorOnboardingGuidance: vi.fn(),
  getTenantSiteVendorSuffixOptions: () => [],
  tenantOptionsLoader: mocks.tenantOptions,
  tenantSiteVendorOptionsLoader: mocks.providerOptions,
}));
vi.mock('../config', () => ({ domainPageCrudConfig: {} }));
vi.mock('../dns-record-manager.vue', () => ({ default: {} }));
vi.mock('../../crud-page.vue', () => ({
  default: defineComponent({
    name: 'CrudPage',
    props: { config: { type: Object, required: true } },
    template:
      '<div><slot name="toolbar-extra" :is-list-operation-visible="() => true" /></div>',
  }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function createPage() {
  return mount(DomainPage, {
    global: { stubs: { Button: { template: '<button><slot /></button>' } } },
  });
}
beforeEach(() => {
  vi.clearAllMocks();
});

describe('域名行操作画像请求', () => {
  it.each([
    ['检查邮件接收', 'checkEmailReceiving'],
    ['同步修复邮件接收', 'syncEmailReceiving'],
    ['同步状态', 'syncDomainStatus'],
  ] as const)('%s 失败展示全部步骤，只允许确认关闭', async (label, method) => {
    mocks.operationProfile.mockResolvedValue({
      operations: { syncStatus: { visible: true, enabled: true } },
    });
    const warn = vi
      .spyOn(Modal, 'warning')
      .mockReturnValue({ destroy: vi.fn(), update: vi.fn() } as any);
    const wrapper = createPage();
    try {
      const action = wrapper
        .findComponent({ name: 'CrudPage' })
        .props('config')
        .rowActions.find((a: any) => a.label === label);
      mocks[method].mockResolvedValue({
        success: false,
        steps: [
          { name: '检查一', state: 'PASSED', detail: '正常' },
          { name: '检查二', state: 'FAILED', detail: '超时' },
          { name: '检查三', state: 'SKIPPED', detail: '前置条件未满足' },
        ],
      });
      const record = { id: 'one', name: 'example.test' };
      await Promise.all([action.handler(record), action.handler(record)]);
      expect(mocks[method]).toHaveBeenCalledTimes(1);
      expect(mocks[method].mock.calls[0]!.at(-1).params.diagnostics).toBe(true);
      expect(warn).toHaveBeenCalledTimes(1);
      const options = warn.mock.calls[0]![0];
      expect(options).toMatchObject({
        closable: false,
        keyboard: false,
        maskClosable: false,
        okText: '确认',
      });
      const panel = mount(
        defineComponent({ render: () => options.content as any }),
      );
      expect(panel.findAll('li')).toHaveLength(3);
      expect(panel.text()).toContain('通过');
      expect(panel.text()).toContain('失败');
      expect(panel.text()).toContain('未执行');
      panel.unmount();
    } finally {
      wrapper.unmount();
      warn.mockRestore();
    }
  });

  it('收件通过仅提示可用，网络中断仍需确认', async () => {
    const success = vi.spyOn(message, 'success').mockImplementation(vi.fn());
    const warn = vi
      .spyOn(Modal, 'warning')
      .mockReturnValue({ destroy: vi.fn(), update: vi.fn() } as any);
    const wrapper = createPage();
    try {
      const check = wrapper.findComponent({ name: 'CrudPage' }).props('config')
        .rowActions[0];
      mocks.checkEmailReceiving.mockResolvedValueOnce({
        success: true,
        steps: [{ state: 'PASSED' }],
      });
      await check.handler({ id: 'test' });
      expect(success).toHaveBeenCalledWith('邮件接收功能可用');
      expect(warn).not.toHaveBeenCalled();
      mocks.checkEmailReceiving.mockRejectedValueOnce(new Error('SECRET'));
      await check.handler({ id: 'test' });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(success).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
      warn.mockRestore();
      success.mockRestore();
    }
  });

  it('续期订单受理后只提示同步，不提前宣布成功', async () => {
    mocks.operationProfile.mockResolvedValue({
      operations: { renew: { enabled: true, visible: true } },
    });
    mocks.renewDomain.mockResolvedValue({ domainApplyStatus: 'Renewing' });
    const info = vi.spyOn(message, 'info').mockImplementation(vi.fn());
    const success = vi.spyOn(message, 'success').mockImplementation(vi.fn());
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation((options) => {
      options.onOk?.();
      return { destroy: vi.fn(), update: vi.fn() };
    });
    const wrapper = createPage();
    try {
      const renew = wrapper
        .findComponent({ name: 'CrudPage' })
        .props('config')
        .rowActions.find((action: any) => action.label === '续期域名');
      const record = {
        id: 'pending-order',
        domainExpiredTime: new Date(),
        name: 'test.example',
      };
      expect(await renew.beforeRequest(record)).toBe(true);
      await renew.handler(record);
      expect(info).toHaveBeenCalledWith(
        '域名续期已受理，请稍后同步状态，勿重复提交',
      );
      expect(success).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
      confirm.mockRestore();
      info.mockRestore();
      success.mockRestore();
    }
  });

  it('合并同一行渲染期间的重复查询，并在完成后复用画像', async () => {
    const request = deferred<any>();
    mocks.operationProfile.mockReturnValue(request.promise);
    const wrapper = createPage();
    const actions = wrapper
      .findComponent({ name: 'CrudPage' })
      .props('config')
      .rowActions.slice(3);
    const record = { id: 'domain-1' };
    for (let render = 0; render < 4; render++)
      actions.forEach((action: any) =>
        expect(action.visible(record)).toBe(false),
      );
    expect(mocks.operationProfile).toHaveBeenCalledTimes(1);
    request.resolve({
      operations: {
        dnsRecords: { visible: true, enabled: true },
        renew: { visible: false },
      },
    });
    await flushPromises();
    expect(actions[0].visible(record)).toBe(true);
    expect(actions[2].visible(record)).toBe(false);
    await actions[0].handler(record);
    expect(mocks.operationProfile).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('不同行独立请求，失败画像不随渲染循环重试', async () => {
    mocks.operationProfile.mockRejectedValue(new Error('加载失败'));
    const wrapper = createPage();
    const actions = wrapper
      .findComponent({ name: 'CrudPage' })
      .props('config')
      .rowActions.slice(3);
    for (const id of ['domain-1', 'domain-2'])
      actions.forEach((action: any) => action.visible({ id }));
    await flushPromises();
    for (const id of ['domain-1', 'domain-2'])
      actions.forEach((action: any) =>
        expect(action.visible({ id })).toBe(false),
      );
    expect(mocks.operationProfile).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
  it('申请弹窗选项目录在首次打开时加载并在重复打开时复用', async () => {
    const wrapper = createPage();
    await flushPromises();
    expect(mocks.providerOptions).not.toHaveBeenCalled();
    expect(mocks.tenantOptions).not.toHaveBeenCalled();
    const button = wrapper
      .findAll('button')
      .find((item) => item.text().includes('申请域名'));
    if (!button) throw new Error('申请入口未显示');
    await button.trigger('click');
    await flushPromises();
    await button.trigger('click');
    await flushPromises();
    expect(mocks.providerOptions).toHaveBeenCalledTimes(1);
    expect(mocks.tenantOptions).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
});
