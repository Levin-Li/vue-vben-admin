import { flushPromises, mount } from '@vue/test-utils';
import { nextTick, reactive } from 'vue';

import { setCurrentGlobalUserOrgRecords } from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import OwnServiceSettings from '../own-service-settings.vue';

const state = vi.hoisted(() => ({
  user: { userInfo: { tenantId: 'tenant-a', orgId: 'org-a' } },
  read: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  toggle: vi.fn(),
}));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => state.user }));
vi.mock('@levin/admin-framework/framework-commons/app/api', () => ({
  notifyApiErrorOnce: vi.fn(),
}));
vi.mock('../../../api/electronic-contract-service', () => ({
  electronicContractService: {
    ownServiceSettings: state.read,
    createOwnServiceSettings: state.create,
    updateOwnServiceSettings: state.update,
    setOwnServiceEnabled: state.toggle,
  },
}));
vi.mock('ant-design-vue', () => ({
  Button: { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  Input: {
    props: ['value'],
    template:
      '<input :value="value" @input="$emit(\'update:value\', $event.target.value)" />',
    Password: {
      props: ['value', 'placeholder'],
      template:
        '<input type="password" :placeholder="placeholder" :value="value" @input="$emit(\'update:value\', $event.target.value)" />',
    },
  },
  Select: {
    props: ['value', 'options'],
    template: '<select :value="value"><slot /></select>',
  },
  Modal: { template: '<div><slot /></div>', confirm: vi.fn() },
  message: { error: vi.fn(), success: vi.fn() },
}));

describe('自有电子合同服务', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setCurrentGlobalUserOrgRecords([]);
    state.user.userInfo = { tenantId: 'tenant-a', orgId: 'org-a' };
    state.read.mockResolvedValue({
      configured: true,
      enabled: false,
      version: 3,
      fields: {
        appId: 'app',
        apiBaseUrl: 'https://smlopenapi.esign.cn',
        configuredSecrets: { appSecret: true },
      },
    });
    state.update.mockResolvedValue({});
  });
  it('不回显密钥，留空保存时不发送旧密钥', async () => {
    const wrapper = mount(OwnServiceSettings, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    expect(state.read).toHaveBeenCalledWith({
      provider: 'esign',
      tenantId: 'tenant-a',
      orgId: 'org-a',
    });
    const inputs = wrapper.findAll('input');
    expect((inputs[1]?.element as HTMLInputElement).value).toBe('');
    expect(inputs[1]?.attributes('placeholder')).toContain('留空保持不变');
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '保存资料')
      ?.trigger('click');
    await flushPromises();
    expect(state.update).toHaveBeenCalledWith(
      expect.objectContaining({
        version: 3,
        tenantId: 'tenant-a',
        fields: expect.not.objectContaining({ appSecret: expect.anything() }),
      }),
    );
  });
  it('首次保存时提交新密钥并在保存后清除输入', async () => {
    state.read.mockResolvedValue({
      configured: false,
      enabled: false,
      fields: { configuredSecrets: {} },
    });
    state.create.mockResolvedValue({});
    const wrapper = mount(OwnServiceSettings, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    const inputs = wrapper.findAll('input');
    await inputs[0]?.setValue('new-app');
    await inputs[1]?.setValue('new-secret');
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '保存资料')
      ?.trigger('click');
    await flushPromises();
    expect(state.create).toHaveBeenCalledWith(
      expect.objectContaining({
        fields: expect.objectContaining({
          appId: 'new-app',
          appSecret: 'new-secret',
        }),
      }),
    );
    expect(
      (wrapper.findAll('input')[1]?.element as HTMLInputElement).value,
    ).toBe('');
  });
  it('切换租户时禁止继续保存', async () => {
    state.user.userInfo = reactive({ tenantId: 'tenant-a', orgId: 'org-a' });
    const wrapper = mount(OwnServiceSettings, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    await wrapper.findAll('input')[1]?.setValue('unsaved-secret');
    state.user.userInfo.tenantId = 'tenant-b';
    await nextTick();
    expect(wrapper.text()).toContain('请关闭窗口后重新进入');
    expect(
      wrapper.findAll('button').some((button) => button.text() === '保存资料'),
    ).toBe(false);
    expect(state.update).not.toHaveBeenCalled();
    await wrapper.setProps({ open: false });
    state.user.userInfo.tenantId = 'tenant-a';
    await wrapper.setProps({ open: true });
    await flushPromises();
    expect(
      (wrapper.findAll('input')[1]?.element as HTMLInputElement).value,
    ).toBe('');
  });

  it('跟随全局选择且多选时不读取默认租户配置', async () => {
    setCurrentGlobalUserOrgRecords({
      kind: 'org',
      id: 'chosen-org',
      tenantId: 'chosen-tenant',
    });
    const wrapper = mount(OwnServiceSettings, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await flushPromises();
    expect(state.read).toHaveBeenCalledWith({
      provider: 'esign',
      tenantId: 'chosen-tenant',
      orgId: 'chosen-org',
    });
    await wrapper.setProps({ open: false });
    vi.clearAllMocks();
    setCurrentGlobalUserOrgRecords(
      [
        { kind: 'org', id: 'a', tenantId: 'tenant-a' },
        { kind: 'org', id: 'b', tenantId: 'tenant-a' },
      ],
      true,
    );
    await wrapper.setProps({ open: true });
    await flushPromises();
    expect(state.read).not.toHaveBeenCalled();
  });

  it('关闭并重新打开后不应用上一次迟到的读取结果', async () => {
    let resolveOld!: (value: unknown) => void;
    state.read.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
    );
    state.read.mockResolvedValueOnce({
      configured: true,
      enabled: false,
      version: 5,
      fields: {
        appId: 'new-app',
        apiBaseUrl: 'https://smlopenapi.esign.cn',
        configuredSecrets: { appSecret: true },
      },
    });
    const wrapper = mount(OwnServiceSettings, { props: { open: false } });
    await wrapper.setProps({ open: true });
    await wrapper.setProps({ open: false });
    await wrapper.setProps({ open: true });
    await flushPromises();
    resolveOld({
      configured: true,
      enabled: true,
      version: 2,
      fields: {
        appId: 'old-app',
        apiBaseUrl: 'https://smlopenapi.esign.cn',
        configuredSecrets: { appSecret: true },
      },
    });
    await flushPromises();
    expect(
      (wrapper.findAll('input')[0]?.element as HTMLInputElement).value,
    ).toBe('new-app');
    expect(wrapper.text()).toContain('已停用');
  });
});
