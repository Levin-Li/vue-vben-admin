import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import {
  createPageUserOrgSummaryCache,
  formatUserOrgSummary,
  usePageUserOrgSummaryCache,
} from '../page-user-org-summary';

const identity = vi.hoisted(() => ({ userInfo: null as null | Record<string, unknown> }));
vi.mock('@vben/runtime/stores', async (original) => ({
  ...await original<typeof import('@vben/runtime/stores')>(),
  useUserStore: () => identity,
  useAccessStore: () => ({ accessCodes: [], accessToken: 'local' }),
}));
vi.mock('../../app/api/request', () => ({ requestClient: { post: vi.fn() } }));
vi.mock('../../app/api/rbac-service', () => ({
  rbacService: { buildRequestPath: (path: string) => path },
}));

describe('页面组织与用户摘要', () => {
  it('去重、复用和按租户及类别隔离，只缓存响应中的目标', async () => {
    const loader = vi.fn(async ({ orgIds, userIds }: any) => ({
      organizations: orgIds
        .filter((id: string) => id !== 'missing')
        .map((id: string) => ({
          id,
          label: '组织',
          enable: false,
          status: 'Freeze',
        })),
      users: userIds.map((id: string) => ({
        id,
        label: '用户',
        enable: true,
        status: 'Normal',
      })),
    }));
    const cache = createPageUserOrgSummaryCache(loader);
    await cache.load({
      tenantId: 'a',
      orgIds: ['1', '1', 'missing'],
      userIds: ['1'],
    });
    expect(loader).toHaveBeenCalledTimes(1);
    expect(formatUserOrgSummary(cache.get('org', '1', 'a') as any)).toBe(
      '组织',
    );
    expect(formatUserOrgSummary(cache.get('user', '1', 'a') as any)).toBe(
      '用户',
    );
    await cache.load({ tenantId: 'a', orgIds: ['1'], userIds: ['1'] });
    expect(loader).toHaveBeenCalledTimes(1);
    expect(cache.get('org', '1', 'b')).toBeUndefined();
    await cache.load({ tenantId: 'a', orgIds: ['missing'] });
    expect(loader).toHaveBeenCalledTimes(1);
    cache.clear();
    await cache.load({ tenantId: 'a', orgIds: ['missing'] });
    expect(loader).toHaveBeenCalledTimes(2);
  });
  it('合并并发请求，清除后丢弃旧响应并允许失败重试', async () => {
    let resolve!: (value: any) => void;
    const loader = vi.fn(
      () =>
        new Promise<any>((done) => {
          resolve = done;
        }),
    );
    const cache = createPageUserOrgSummaryCache(loader);
    const a = cache.load({ orgIds: ['1'] });
    const b = cache.load({ orgIds: ['1'] });
    expect(loader).toHaveBeenCalledTimes(1);
    cache.clear();
    resolve({ organizations: [{ id: '1', label: '旧名称' }] });
    await Promise.all([a, b]);
    expect(cache.get('org', '1')).toBeUndefined();
    const failure = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ organizations: [{ id: '1', label: '新名称' }] });
    const retry = createPageUserOrgSummaryCache(failure);
    await expect(retry.load({ orgIds: ['1'] })).rejects.toThrow();
    await retry.load({ orgIds: ['1'] });
    expect(retry.get('org', '1')?.label).toBe('新名称');
  });
  it('未命中在 30 分钟后重新请求', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const loader = vi.fn(async () => ({ organizations: [], users: [] }));
    const cache = createPageUserOrgSummaryCache(loader);
    await cache.load({ orgIds: ['missing'] });
    clock.mockReturnValue(1_800_999);
    await cache.load({ orgIds: ['missing'] });
    expect(loader).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(1_801_000);
    await cache.load({ orgIds: ['missing'] });
    expect(loader).toHaveBeenCalledTimes(2);
    clock.mockRestore();
  });
  it('超过接口上限时分批', async () => {
    const loader = vi.fn(async (_request: any) => ({}));
    await createPageUserOrgSummaryCache(loader).load({
      orgIds: Array.from({ length: 1001 }, (_, i) => String(i)),
      userIds: Array.from({ length: 1001 }, (_, i) => String(i)),
    });
    expect(loader.mock.calls).toHaveLength(2);
    expect(loader.mock.calls[0]?.[0].orgIds).toHaveLength(1000);
    expect(loader.mock.calls[1]?.[0].orgIds).toHaveLength(1);
    expect(loader.mock.calls[0]?.[0].userIds).toHaveLength(1000);
    expect(loader.mock.calls[1]?.[0].userIds).toHaveLength(1);
  });
});

it('使用 RBAC 批量摘要接口及准确的组织用户参数', async () => {
  const { requestClient } = await import('../../app/api/request');
  vi.mocked(requestClient.post).mockResolvedValue({
    organizations: [],
    users: [],
  });
  await createPageUserOrgSummaryCache().load({
    tenantId: 'tenant-a',
    orgIds: ['org-1'],
    userIds: ['user-1'],
  });
  expect(requestClient.post).toHaveBeenCalledWith(
    'loadUserAndOrgById',
    {
      targetOrgIdList: ['org-1'],
      userIdList: ['user-1'],
    },
    { params: { tenantId: 'tenant-a' } },
  );
});


it.each([
  [{ tenantId: 'tenant-a', platformUser: false }, undefined],
  [{ tenantId: 'tenant-a', platformUser: true }, 'tenant-a'],
  [{ tenantId: 'tenant-b', platformUser: false }, 'tenant-a'],
  [null, 'tenant-a'],
  [{ tenantUser: true }, 'tenant-a'],
] as const)('页面摘要只省略同租户普通账号的显式租户参数 %o', async (userInfo, expected) => {
  const { requestClient } = await import('../../app/api/request');
  identity.userInfo = userInfo;
  vi.mocked(requestClient.post).mockResolvedValue({ organizations: [{ id: 'org', label: '部门' }] });
  let cache!: ReturnType<typeof usePageUserOrgSummaryCache>;
  const wrapper = mount({ setup() { cache = usePageUserOrgSummaryCache(); return () => null; } });
  try {
    await cache.load({ tenantId: 'tenant-a', orgIds: ['org'] });
    expect(requestClient.post).toHaveBeenLastCalledWith('loadUserAndOrgById',
      { targetOrgIdList: ['org'], userIdList: [] }, { params: { tenantId: expected } });
    expect(cache.get('org', 'org', 'tenant-a')?.label).toBe('部门');
    expect(cache.get('org', 'org', 'tenant-b')).toBeUndefined();
  } finally { wrapper.unmount(); identity.userInfo = null; }
});

it('仅限声明组织归属的页面可在本人租户 ID 被裁剪时使用当前租户', async () => {
  const { requestClient } = await import('../../app/api/request');
  identity.userInfo = { tenantUser: true, platformUser: false };
  vi.mocked(requestClient.post).mockResolvedValue({});
  let cache!: ReturnType<typeof usePageUserOrgSummaryCache>;
  const wrapper = mount({ setup() {
    cache = usePageUserOrgSummaryCache({ tenantBoundOrganizations: true });
    return () => null;
  } });
  try {
    await cache.load({ tenantId: 'tenant-a', orgIds: ['org'] });
    expect(requestClient.post).toHaveBeenLastCalledWith('loadUserAndOrgById',
      { targetOrgIdList: ['org'], userIdList: [] }, { params: { tenantId: undefined } });
    await cache.load({ tenantId: 'tenant-a', userIds: ['user'] });
    expect(requestClient.post).toHaveBeenLastCalledWith('loadUserAndOrgById',
      { targetOrgIdList: [], userIdList: ['user'] }, { params: { tenantId: 'tenant-a' } });
  } finally { wrapper.unmount(); identity.userInfo = null; }
});
