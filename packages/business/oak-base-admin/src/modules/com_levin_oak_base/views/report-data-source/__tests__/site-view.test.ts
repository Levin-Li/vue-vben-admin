import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetReportTenantView, setReportTenantView } from '../../../api/report-request-service';

vi.mock('@vben/runtime/stores', () => ({ useAccessStore: () => ({ accessToken: 'token' }), useUserStore: () => ({ userInfo: {} }) }));
vi.mock('@levin/admin-framework/framework-commons/shared/crud-permissions', () => ({ buildApiMethodPermissions: () => [] }));
import Page from '../index.vue';

describe('数据源管理的站点视角边界', () => {
  afterEach(resetReportTenantView);
  it('站点视角显示不支持提示，不挂载会发请求的 CRUD', () => {
    expect(setReportTenantView(true, true)).toBe(true);
    const wrapper = mount(Page, { global: { stubs: { AAlert: { props: ['message'], template: '<div>{{ message }}</div>' }, DynamicCrudPage: { template: '<div data-crud />' } } } });
    expect(wrapper.text()).toContain('当前站点租户视角暂不支持数据源管理');
    expect(wrapper.find('[data-crud]').exists()).toBe(false);
    wrapper.unmount();
  });
});
