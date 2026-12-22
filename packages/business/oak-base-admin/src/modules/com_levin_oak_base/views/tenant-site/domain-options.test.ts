import { expect, it, vi } from 'vitest';

import { tenantSiteDnsDomainOptionsLoader } from '../api-module';

const list = vi.hoisted(() => vi.fn());
vi.mock('@levin/admin-framework', () => ({ fetchCrudList: list }));
vi.mock('../../api/import-export-template-service', () => ({
  importExportTemplateService: {},
}));
vi.mock(
  '@levin/admin-framework/framework-commons/app/api/rbac-service',
  () => ({
    rbacService: {},
  }),
);

it('仅展开所选租户的域名和解析，未选时省略租户参数', async () => {
  list.mockResolvedValue({
    items: ['a', 'b', undefined].map((tenantId) => ({
      id: tenantId || 'public',
      tenantId,
      name: `${tenantId || 'public'}.test`,
      dnsRecords: [{ host: 'www', recordType: 'A' }],
    })),
  });
  const scoped = await tenantSiteDnsDomainOptionsLoader('a');
  expect(list.mock.calls[0]?.[0]).toBe('/Domain/list');
  expect(list.mock.calls[0]?.[1]).toMatchObject({ tenantId: 'a' });
  expect(scoped.map(({ value }) => value)).toEqual(['a.test', 'www.a.test']);
  const all = await tenantSiteDnsDomainOptionsLoader();
  expect(list.mock.calls[1]?.[1]).not.toHaveProperty('tenantId');
  expect(all).toHaveLength(6);
});
