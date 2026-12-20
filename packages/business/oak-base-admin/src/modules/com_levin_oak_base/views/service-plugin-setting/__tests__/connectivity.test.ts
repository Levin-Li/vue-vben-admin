import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PluginConnectivity from '../../plugin-connectivity.vue';

const mock = vi.hoisted(() => ({
  allowed: true,
  platform: false,
  checkConnectivity: vi.fn(),
  confirm: vi.fn(),
  info: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
}));
vi.mock('ant-design-vue', () => ({
  Button: 'button',
  Modal: mock,
  message: mock,
}));
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({ userInfo: {} }),
}));
vi.mock('@levin/admin-framework/framework-commons/app/api', () => ({
  notifyApiErrorOnce: vi.fn(),
}));
vi.mock('@levin/admin-framework/framework-commons/permission', () => ({
  usePermission: () => ({ canCall: () => mock.allowed }),
}));
vi.mock(
  '@levin/admin-framework/framework-commons/shared/user-identity',
  () => ({ isPlatformUser: () => mock.platform }),
);
vi.mock('../../../api/service-plugin-setting-service', () => ({
  servicePluginSettingService: mock,
}));
const record = {
  id: 's1',
  tenantId: 't1',
  optimisticLock: 2,
  value: { key: 'DO_NOT_SEND' },
};
const render = () => mount(PluginConnectivity, { props: { record } });
beforeEach(() => {
  vi.clearAllMocks();
  mock.allowed = true;
  mock.platform = false;
});
describe('已保存插件连通性检查', () => {
  it('无权限隐藏入口', () => {
    mock.allowed = false;
    expect(render().find('button').exists()).toBe(false);
  });
  it('确认前不联网，普通租户不提交配置或租户参数', async () => {
    mock.checkConnectivity.mockResolvedValue({
      valid: true,
      network: 'NotTested',
      message: '未测试网络',
    });
    await render().get('button').trigger('click');
    expect(mock.checkConnectivity).not.toHaveBeenCalled();
    await mock.confirm.mock.calls[0]![0].onOk();
    expect(mock.checkConnectivity).toHaveBeenCalledWith({ id: 's1' }, 2);
    expect(mock.info).toHaveBeenCalled();
    expect(mock.success).not.toHaveBeenCalled();
  });
  it('平台使用记录的归属，TLS 失败显示警告', async () => {
    mock.platform = true;
    mock.checkConnectivity.mockResolvedValue({
      valid: true,
      network: 'Failed',
      message: 'TLS 失败',
    });
    await render().get('button').trigger('click');
    await mock.confirm.mock.calls[0]![0].onOk();
    expect(mock.checkConnectivity).toHaveBeenCalledWith(
      { id: 's1', tenantId: 't1' },
      2,
    );
    expect(mock.warning).toHaveBeenCalled();
  });
  it('确认前撤权时停止检查', async () => {
    await render().get('button').trigger('click');
    mock.allowed = false;
    await mock.confirm.mock.calls[0]![0].onOk();
    expect(mock.checkConnectivity).not.toHaveBeenCalled();
  });
  it('确认期间变更版本时拒绝继续', async () => {
    const wrapper = render();
    await wrapper.get('button').trigger('click');
    await wrapper.setProps({ record: { ...record, optimisticLock: 3 } });
    await mock.confirm.mock.calls[0]![0].onOk();
    expect(mock.checkConnectivity).not.toHaveBeenCalled();
  });
});
