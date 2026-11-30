import { flushPromises, mount } from '@vue/test-utils';
import { nextTick, reactive } from 'vue';

import { setCurrentGlobalUserOrgRecords } from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Onboarding from '../platform-service-onboarding.vue';

const api = vi.hoisted(() => ({
  platformServiceStatus: vi.fn(),
  openPlatformService: vi.fn(),
  refreshPlatformService: vi.fn(),
}));
const actor = vi.hoisted(() => ({
  userInfo: { tenantId: 'tenant-a', orgId: 'org-a' },
}));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => actor }));
vi.mock('../../../api/electronic-contract-service', () => ({
  electronicContractService: api,
}));
vi.mock('@levin/admin-framework/framework-commons/app/api', () => ({
  notifyApiErrorOnce: vi.fn(),
}));
vi.mock('ant-design-vue', () => ({
  Button: {
    name: 'Button',
    template: '<button @click="$emit(\'click\')"><slot /></button>',
  },
  Modal: { name: 'Modal', template: '<div><slot /></div>' },
  message: { success: vi.fn() },
}));

describe('商户电子合同开通', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setCurrentGlobalUserOrgRecords([]);
    actor.userInfo = reactive({ tenantId: 'tenant-a', orgId: 'org-a' });
    api.platformServiceStatus.mockResolvedValue(null);
  });
  it('读取最近状态，获取认证入口并在完成后调用服务端核验', async () => {
    api.platformServiceStatus.mockResolvedValue({
      authorizationId: 'old',
      status: 'PENDING',
    });
    api.openPlatformService.mockResolvedValue({
      authorizationId: 'new',
      authenticationUrl: 'https://sign.example.test/auth',
    });
    api.refreshPlatformService.mockResolvedValue('VERIFIED');
    const wrapper = mount(Onboarding, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    expect(wrapper.text()).toContain('等待完成认证和授权');
    await (wrapper.vm as any).startAuthentication();
    expect(wrapper.find('a').attributes('href')).toBe(
      'https://sign.example.test/auth',
    );
    await (wrapper.vm as any).checkAuthentication();
    expect(api.refreshPlatformService).toHaveBeenCalledWith({
      authorizationId: 'new',
      tenantId: 'tenant-a',
      orgId: 'org-a',
    });
    expect(wrapper.text()).toContain('上次核验：已完成认证和授权');
    expect(wrapper.find('a').exists()).toBe(false);
  });

  it('拒绝非 HTTPS 的认证入口', async () => {
    api.openPlatformService.mockResolvedValue({
      authorizationId: 'new',
      authenticationUrl: 'http://evil.test/auth',
    });
    const wrapper = mount(Onboarding, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    await (wrapper.vm as any).startAuthentication();
    expect(wrapper.find('a').exists()).toBe(false);
  });

  it('本机开发环境允许回环模拟认证入口', async () => {
    api.openPlatformService.mockResolvedValue({
      authorizationId: 'new',
      authenticationUrl: 'http://127.0.0.1:8081/auth',
    });
    const wrapper = mount(Onboarding, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    await (wrapper.vm as any).startAuthentication();
    expect(wrapper.find('a').attributes('href')).toBe(
      'http://127.0.0.1:8081/auth',
    );
  });

  it('请求期间切换组织时丢弃旧认证入口', async () => {
    let resolveEntry!: (value: unknown) => void;
    api.openPlatformService.mockReturnValue(
      new Promise((resolve) => {
        resolveEntry = resolve;
      }),
    );
    const wrapper = mount(Onboarding, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    const pending = (wrapper.vm as any).startAuthentication();
    actor.userInfo.orgId = 'org-b';
    await nextTick();
    resolveEntry({
      authorizationId: 'old',
      authenticationUrl: 'https://openapi.esign.cn/auth',
    });
    await pending;
    await flushPromises();
    expect(wrapper.find('a').exists()).toBe(false);
    expect(wrapper.text()).toContain('所属组织已变化');
    expect(api.openPlatformService).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      orgId: 'org-a',
    });
  });

  it('使用全局选中的组织，选择变化时旧入口失效', async () => {
    setCurrentGlobalUserOrgRecords({
      kind: 'org',
      id: 'chosen-org',
      tenantId: 'chosen-tenant',
    });
    api.openPlatformService.mockResolvedValue({
      authorizationId: 'flow',
      authenticationUrl: 'https://openapi.esign.cn/auth',
    });
    const wrapper = mount(Onboarding, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    await (wrapper.vm as any).startAuthentication();
    expect(api.openPlatformService).toHaveBeenCalledWith({
      tenantId: 'chosen-tenant',
      orgId: 'chosen-org',
    });
    expect(wrapper.find('a').exists()).toBe(true);
    setCurrentGlobalUserOrgRecords({
      kind: 'user',
      id: 'user-2',
      tenantId: 'chosen-tenant',
      orgId: 'chosen-org',
    });
    await nextTick();
    expect(wrapper.find('a').exists()).toBe(false);
    expect(wrapper.text()).toContain('所属组织已变化');
  });

  it('全局多选时不回退到登录用户默认组织', async () => {
    setCurrentGlobalUserOrgRecords(
      [
        { kind: 'org', id: 'one', tenantId: 'tenant-a' },
        { kind: 'org', id: 'two', tenantId: 'tenant-a' },
      ],
      true,
    );
    const wrapper = mount(Onboarding, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    expect(api.platformServiceStatus).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('无法确定当前商户');
  });

  it('状态查询失败时提示重试，不误显示尚未开通', async () => {
    api.platformServiceStatus.mockRejectedValueOnce(new Error('查询失败'));
    const wrapper = mount(Onboarding, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    expect(wrapper.text()).toContain('暂时无法获取开通状态');
    expect(wrapper.text()).not.toContain('当前组织尚未完成开通');
    expect(wrapper.text()).not.toContain('开始认证');
  });

  it('再次核验失败后不继续显示已核验成功', async () => {
    api.platformServiceStatus.mockResolvedValue({
      authorizationId: 'old',
      status: 'VERIFIED',
    });
    api.refreshPlatformService.mockRejectedValueOnce(
      new Error('服务商暂不可用'),
    );
    const wrapper = mount(Onboarding, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    expect(wrapper.text()).toContain('上次核验：已完成认证和授权');
    await (wrapper.vm as any).checkAuthentication();
    expect(wrapper.text()).toContain('暂时无法确认认证授权状态');
    expect(wrapper.text()).not.toContain('上次核验：已完成认证和授权');
    expect(wrapper.find('a').exists()).toBe(false);
  });
});
