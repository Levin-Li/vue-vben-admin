import { flushPromises, shallowMount } from '@vue/test-utils';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { channelPartnerService } from '../../api/channel-partner-service';
import { customerService } from '../../api/customer-service';
import { legalSubjectService } from '../../api/legal-subject-service';
import { supplierPartnerService } from '../../api/supplier-partner-service';
import { channelPartnerPageCrudConfig } from '../channel-partner/config';
import CustomerPage from '../customer/index.vue';
import LegalSubjectPage from '../legal-subject/index.vue';
import PartnerPage from '../partner/partner-crud-page.vue';
import { supplierPartnerPageCrudConfig } from '../supplier-partner/config';

vi.mock('@vben/runtime/stores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vben/runtime/stores')>()),
  useUserStore: () => ({ userInfo: { id: 'u', orgId: 'o', tenantId: 't' } }),
}));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({
  useRbacAccess: () => ({ hasPermission: () => true }),
}));
vi.mock(
  '@levin/admin-framework/framework-commons/shared/crud-permissions',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('@levin/admin-framework/framework-commons/shared/crud-permissions')
    >()),
    buildApiMethodPermissions: () => [],
  }),
);

afterEach(() => vi.restoreAllMocks());

describe('四页新增我的入口', () => {
  it.each([
    ['客户', CustomerPage, customerService, undefined],
    ['法律主体', LegalSubjectPage, legalSubjectService, undefined],
    [
      '供应伙伴',
      PartnerPage,
      supplierPartnerService,
      { config: supplierPartnerPageCrudConfig, quickTarget: 'SupplierPartner' },
    ],
    [
      '渠道伙伴',
      PartnerPage,
      channelPartnerService,
      { config: channelPartnerPageCrudConfig, quickTarget: 'ChannelPartner' },
    ],
  ] as const)(
    '%s按资格显示并在已有信息时隐藏',
    async (_name, component, service, props) => {
      const query = vi
        .spyOn(service, 'mineCreateAvailable')
        .mockResolvedValueOnce(true);
      const wrapper = shallowMount(component as any, {
        props: props as any,
        global: {
          stubs: {
            CrudPage: {
              template:
                '<div><slot name="toolbar-before-create" :load-list="() => {}" :is-list-operation-visible="() => true" :open-create="() => {}" /></div>',
            },
            AButton: { template: '<button><slot /></button>' },
          },
        },
      });
      await flushPromises();
      expect(wrapper.text(), wrapper.html()).toContain('新增我的');
      expect(wrapper.text()).toContain('新增');
      wrapper.unmount();
      query.mockResolvedValue(false);
      const existing = shallowMount(component as any, {
        props: props as any,
        global: {
          stubs: {
            CrudPage: {
              template:
                '<div><slot name="toolbar-before-create" :load-list="() => {}" :is-list-operation-visible="() => true" :open-create="() => {}" /></div>',
            },
            AButton: { template: '<button><slot /></button>' },
          },
        },
      });
      await flushPromises();
      expect(existing.text()).not.toContain('新增我的');
      expect(existing.text()).toContain('新增');
      existing.unmount();
    },
  );
});
