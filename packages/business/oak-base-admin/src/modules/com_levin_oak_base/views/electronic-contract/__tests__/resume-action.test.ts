import { flushPromises, mount } from '@vue/test-utils';

import { describe, expect, it, vi } from 'vitest';

import ContractPage from '../index.vue';

const state = vi.hoisted(() => ({
  phase: 'FILE_READY',
  mode: 'PLATFORM',
  permitted: true,
  resume: vi.fn().mockResolvedValue({}),
  reload: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({
  useRbacAccess: () => ({ hasPermission: () => state.permitted }),
}));
vi.mock(
  '@levin/admin-framework/framework-commons/shared/crud-permissions',
  () => ({
    buildApiMethodPermissions: () => ['test-permission'],
  }),
);
vi.mock('@levin/admin-framework/framework-commons/app/api', () => ({
  notifyApiErrorOnce: vi.fn(),
}));
vi.mock('../../../api/electronic-contract-service', () => ({
  electronicContractService: { resumePlatformSigning: state.resume },
}));
vi.mock('ant-design-vue', () => ({
  Button: {
    name: 'Button',
    template: '<button @click="$emit(\'click\')"><slot /></button>',
  },
  Modal: { name: 'Modal', template: '<div><slot /></div>', info: vi.fn() },
  Input: { name: 'Input', template: '<input />' },
  message: { error: vi.fn(), success: vi.fn() },
}));
vi.mock('../../crud-page.vue', () => ({
  default: {
    name: 'CrudPage',
    props: ['config'],
    data: () => ({
      record: {
        id: 'contract',
        status: 'Draft',
        serviceMode: state.mode,
        signingSubmissionPhase: state.phase,
      },
      reload: state.reload,
    }),
    template:
      '<div><slot name="row-actions" :record="record" :reload="reload" /></div>',
  },
}));
vi.mock('../contract-counterparty-picker.vue', () => ({ default: {} }));
vi.mock('../contract-template-values.vue', () => ({ default: {} }));
vi.mock('../contract-preview-panel.vue', () => ({ default: {} }));
vi.mock('../platform-service-onboarding.vue', () => ({
  default: { template: '<span />' },
}));
vi.mock('../own-service-settings.vue', () => ({
  default: { template: '<span />' },
}));

describe('继续签署申请', () => {
  it('只对文件已准备且有权限的合同显示，并在完成后刷新列表', async () => {
    state.phase = 'FILE_READY';
    state.permitted = true;
    const wrapper = mount(ContractPage);
    const button = wrapper
      .findAll('button')
      .find((item) => item.text().includes('继续签署申请'));
    if (!button) throw new Error('未显示继续签署申请');
    await button.trigger('click');
    await flushPromises();
    expect(state.resume).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'contract' }),
    );
    expect(state.reload).toHaveBeenCalled();
  });

  it('发送结果不明或缺少权限时不显示继续操作', () => {
    state.phase = 'SUBMITTING';
    state.permitted = true;
    expect(mount(ContractPage).text()).not.toContain('继续签署申请');
    state.phase = 'FILE_READY';
    state.permitted = false;
    expect(mount(ContractPage).text()).not.toContain('继续签署申请');
  });

  it('只允许有权限的人员核对平台服务中结果不明的申请', () => {
    state.phase = 'SUBMITTING';
    state.mode = 'PLATFORM';
    state.permitted = true;
    expect(mount(ContractPage).text()).toContain('核对签署申请');
    state.mode = 'MERCHANT';
    expect(mount(ContractPage).text()).not.toContain('核对签署申请');
    state.mode = 'PLATFORM';
    state.permitted = false;
    expect(mount(ContractPage).text()).not.toContain('核对签署申请');
  });
});
