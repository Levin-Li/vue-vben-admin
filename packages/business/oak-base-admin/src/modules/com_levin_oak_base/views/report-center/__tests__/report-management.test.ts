import { flushPromises, mount } from '@vue/test-utils';
import { reactive, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ capabilities: vi.fn(), push: vi.fn() }));
const orgRevision = ref(0);
const accessState = reactive({ accessCodes: [] as string[], accessToken: 'session-one' });
vi.mock('vue-router', () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => ({ userInfo: { id: 'actor' } }),
  useAccessStore: () => accessState }));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({ useRbacAccess: () => ({ hasPermission: () => true }) }));
vi.mock('@levin/admin-framework/framework-commons/app/global-org-context-state', async (original) => ({
  ...(await original<typeof import('@levin/admin-framework/framework-commons/app/global-org-context-state')>()),
  get globalOrgContextRevision() { return orgRevision; },
}));
vi.mock('../../../api/report-definition-management-service', () => ({
  ReportDefinitionManagementService: class { constructor() { return state; } },
}));
vi.mock('../report-crud-config', () => ({ createReportCrudConfig: (_service: unknown, options: unknown) => options }));

import Management from '../index.vue';

const crud = { props: ['config'], template: '<div data-crud />' };
const stubs = { DynamicCrudPage: crud, AAlert: { props: ['message'], template: '<div>{{ message }}</div>' } };

describe('报表标准管理页能力控制', () => {
  it('确认写入可用后开放设计入口', async () => {
    state.capabilities.mockResolvedValueOnce({ writeEnabled: true });
    const wrapper = mount(Management, { global: { stubs } });
    await flushPromises();
    const config = wrapper.getComponent(crud).props('config') as { writeEnabled: boolean; openDesign: (id: string) => Promise<void> };
    expect(config.writeEnabled).toBe(true);
    await config.openDesign('report-1');
    expect(state.push).toHaveBeenCalledWith({ path: '/clob/V1/ReportDesigner', query: { reportId: 'report-1' } });
    wrapper.unmount();
  });

  it('能力获取失败时保持只读', async () => {
    state.capabilities.mockRejectedValueOnce(new Error('不可用'));
    const wrapper = mount(Management, { global: { stubs } });
    await flushPromises();
    const config = wrapper.getComponent(crud).props('config') as { writeEnabled: boolean };
    expect(config.writeEnabled).toBe(false);
    expect(wrapper.text()).toContain('无法确认报表写入能力');
    wrapper.unmount();
  });

  it('写入关闭时有查看能力的普通管理员仍可进入设计页', async () => {
    vi.clearAllMocks();
    state.capabilities.mockResolvedValueOnce({ writeEnabled: false, savedPreviewEnabled: false });
    const wrapper = mount(Management, { global: { stubs } });
    await flushPromises();
    const config = wrapper.getComponent(crud).props('config') as { openDesign: (id: string) => Promise<void> };
    await config.openDesign('report-1');
    expect(state.push).toHaveBeenCalledWith({ path: '/clob/V1/ReportDesigner', query: { reportId: 'report-1' } });
    wrapper.unmount();
  });

  it('组织范围变化时清除旧列表并重新确认能力', async () => {
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true });
    const wrapper = mount(Management, { global: { stubs } });
    await flushPromises();
    const previous = wrapper.get('[data-crud]').element;
    orgRevision.value += 1;
    await flushPromises();
    expect(wrapper.get('[data-crud]').element).not.toBe(previous);
    expect(state.capabilities).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it('相同账号的新会话不会沿用旧列表', async () => {
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true });
    accessState.accessToken = 'session-one';
    const wrapper = mount(Management, { global: { stubs } });
    await flushPromises();
    const previous = wrapper.get('[data-crud]').element;
    accessState.accessToken = 'session-two';
    await flushPromises();
    expect(wrapper.get('[data-crud]').element).not.toBe(previous);
    expect(state.capabilities).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
});
