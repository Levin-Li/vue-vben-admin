import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { canCopy, siteOrigin } from '../access-params';
import ClientAppPage from '../index.vue';

const mocks = vi.hoisted(() => ({
  store: { userInfo: {} as Record<string, unknown> },
  list: vi.fn(),
  current: vi.fn(),
  writeText: vi.fn(),
  message: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => mocks.store }));
vi.mock(
  '@levin/admin-framework/framework-commons/app/api/rbac-service',
  () => ({
    rbacService: { getTenantSiteInfo: mocks.current },
  }),
);
vi.mock('../../../api/tenant-site-service', () => ({
  tenantSiteService: { list: mocks.list },
}));
vi.mock('../config', () => ({ clientAppPageCrudConfig: {} }));
vi.mock('../../pattern-list-form-field.vue', () => ({ default: {} }));
vi.mock('ant-design-vue', () => ({
  Button: 'button',
  Modal: 'section',
  Select: 'div',
  message: mocks.message,
}));
vi.mock('../../crud-page.vue', () => ({
  default: defineComponent({
    setup(_, { slots }) {
      return () => h('div', slots['row-actions']?.({ record: row }));
    },
  }),
}));

const row = {
  id: '987654321012345678',
  appSignSecret: 'demo-only',
  tenantId: 'A',
};
const own = { tenantAdmin: true, tenantId: 'A' };

describe('复制对接参数', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.store.userInfo = own;
    vi.stubGlobal('navigator', { clipboard: { writeText: mocks.writeText } });
    mocks.current.mockResolvedValue({
      tenantId: 'A',
      domain: 'a.example.test',
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('不向普通用户、其他租户管理员及空租户管理员显示入口', () => {
    for (const user of [
      {},
      { tenantId: 'A' },
      { ...own, tenantId: 'B' },
      { tenantAdmin: true },
    ]) {
      mocks.store.userInfo = user;
      expect(mount(ClientAppPage).text()).not.toContain('复制对接参数');
    }
    expect(canCopy(own, { ...row, appSignSecret: null })).toBe(false);
    expect(canCopy(own, { ...row, appSignSecret: 'bad\nvalue' })).toBe(false);
    expect(canCopy({ tenantAdmin: true }, { ...row, tenantId: null })).toBe(
      false,
    );
  });

  it('同租户管理员一键复制三行且不在页面渲染密钥', async () => {
    const page = mount(ClientAppPage);
    expect(page.html()).not.toContain(row.appSignSecret);
    await page.get('button').trigger('click');
    await flushPromises();
    expect(mocks.writeText).toHaveBeenCalledWith(
      'appId: 987654321012345678\nappSecure: demo-only\ndomain: https://a.example.test',
    );
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.message.success).toHaveBeenCalledOnce();
  });

  it('超管跨租户只使用目标站点，拒绝停用、过期、外租户和非法域名', async () => {
    mocks.store.userInfo = { superAdmin: true };
    mocks.current.mockResolvedValue({ tenantId: 'B', domain: 'other.test' });
    mocks.list.mockResolvedValue({
      items: [
        { tenantId: 'B', domain: 'other.test' },
        { tenantId: 'A', domain: 'disabled.test', enable: false },
        { tenantId: 'A', domain: 'expired.test', expiredTime: '2020-01-01' },
        { tenantId: 'A', domain: 'api.test:8443' },
      ],
    });
    await mount(ClientAppPage).get('button').trigger('click');
    await flushPromises();
    expect(mocks.writeText).toHaveBeenCalledWith(
      expect.stringContaining('domain: https://api.test:8443'),
    );
    expect(siteOrigin({ tenantId: 'A', domain: 'wrong.test/path' }, 'A')).toBe(
      '',
    );
  });

  it('没有匹配站点或域名不唯一时不自动复制', async () => {
    mocks.current.mockResolvedValue(null);
    for (const domains of [[], ['a.test', 'b.test']]) {
      mocks.list.mockResolvedValue({
        items: domains.map((domain) => ({ tenantId: 'A', domain })),
      });
      await mount(ClientAppPage).get('button').trigger('click');
      await flushPromises();
      expect(mocks.writeText).not.toHaveBeenCalled();
    }
  });

  it('域名跨页时不会直接复制第一页的站点', async () => {
    mocks.current.mockResolvedValue(null);
    mocks.list
      .mockResolvedValueOnce({
        items: [{ tenantId: 'A', domain: 'a.test' }],
        totals: 2,
      })
      .mockResolvedValueOnce({
        items: [{ tenantId: 'A', domain: 'b.test' }],
        totals: 2,
      });
    await mount(ClientAppPage).get('button').trigger('click');
    await flushPromises();
    expect(mocks.list).toHaveBeenCalledTimes(2);
    expect(mocks.writeText).not.toHaveBeenCalled();
  });

  it('剪贴板拒绝时不报成功也不泄露错误内容', async () => {
    mocks.writeText.mockRejectedValue(new Error(row.appSignSecret));
    await mount(ClientAppPage).get('button').trigger('click');
    await flushPromises();
    expect(mocks.message.success).not.toHaveBeenCalled();
    expect(mocks.message.error).toHaveBeenCalledWith(
      '复制失败，请检查 HTTPS 和剪贴板权限',
    );
  });
});
