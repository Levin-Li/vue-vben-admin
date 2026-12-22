import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { expect, it, vi } from 'vitest';
import { setCurrentGlobalUserOrgRecords, setGlobalUserOrgContextEnabled } from '../../app/global-org-context-state';
import { usePageUserOrgSummaryCache } from '../page-user-org-summary';

vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 'actor' } }),
  useAccessStore: () => ({ accessToken: 'token', accessCodes: [] }),
}));
vi.mock('../../app/api/rbac-service', () => ({ rbacService: { buildRequestPath: (path: string) => path } }));
vi.mock('../../app/api/request', () => ({ requestClient: { post: vi.fn(async () => ({ organizations: [{ id: 'o1', label: '组织' }], users: [] })) } }));

it('相同组织 ID 的单选多选模式变更仍清除页面缓存', async () => {
  setGlobalUserOrgContextEnabled(true);
  const component = defineComponent({ setup() { const cache = usePageUserOrgSummaryCache(); return { cache }; }, render: () => h('div') });
  const wrapper = mount(component);
  const cache = wrapper.vm.cache;
  const org = { id: 'o1', orgId: 'o1', tenantId: 't1', kind: 'org', name: '组织' };
  setCurrentGlobalUserOrgRecords([org], false);
  await cache.load({ orgIds: ['o1'], tenantId: 't1' });
  expect(cache.get('org', 'o1', 't1')?.label).toBe('组织');
  setCurrentGlobalUserOrgRecords([org], true);
  expect(cache.get('org', 'o1', 't1')).toBeUndefined();
  wrapper.unmount();
  setGlobalUserOrgContextEnabled(false);
});
