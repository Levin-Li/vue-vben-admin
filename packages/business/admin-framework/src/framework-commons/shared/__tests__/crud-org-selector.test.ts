import { describe, expect, it, vi } from 'vitest';

import { filterOrganizationsForLoad, getAuthorizedOrgTenantId, getCrudOrgLoadApi } from '../crud-org-selector';

const fetchTree = vi.hoisted(() => vi.fn());
const fetchAuthorized = vi.hoisted(() => vi.fn());
vi.mock('../../app/api/rbac-service', () => ({
  rbacService: { fetchAuthorizedOrgTreeByTenant: fetchTree, fetchAuthorizedOrgTree: fetchAuthorized },
}));

describe('公共 CRUD 组织选择器适配', () => {
  it('仅从授权组织树确定人员候选租户，缺失或冲突时失败关闭', async () => {
    fetchAuthorized.mockResolvedValueOnce([{ id: 'parent', tenantId: 'a', children: [{ id: 'child', tenantId: 'a' }] }]);
    expect(await getAuthorizedOrgTenantId('child')).toBe('a');
    expect(fetchAuthorized).toHaveBeenCalledWith({ assembleTree: true });
    fetchAuthorized.mockResolvedValueOnce([{ id: 'child' }]);
    await expect(getAuthorizedOrgTenantId('child')).rejects.toThrow('授权租户不可确定');
    fetchAuthorized.mockResolvedValueOnce([{ id: 'child', tenantId: 'a' }, { id: 'child', tenantId: 'b' }]);
    await expect(getAuthorizedOrgTenantId('child')).rejects.toThrow('授权租户不可确定');
    fetchAuthorized.mockResolvedValueOnce([{ id: 'other', tenantId: 'a' }]);
    await expect(getAuthorizedOrgTenantId('child')).rejects.toThrow('授权租户不可确定');
  });
  it('无页面候选时交给通用选择器加载当前授权组织', () => {
    expect(
      getCrudOrgLoadApi({
        key: 'orgId',
        label: '所属组织',
        type: 'org-tree-select',
      }),
    ).toBeUndefined();
  });

  it('默认授权树请求显式传递租户并过滤错误租户', async () => {
    fetchTree.mockResolvedValue([
      { id: 'a', tenantId: 'a' },
      { id: 'b', tenantId: 'b' },
    ]);
    const load = getCrudOrgLoadApi({ key: 'orgId', label: '组织' }, 'a');
    expect(await load?.({} as never)).toEqual([
      { id: 'a', tenantId: 'a', children: [] },
    ]);
    expect(fetchTree).toHaveBeenCalledWith('a');
  });

  it('组织加载器按类型与类别裁剪已授权组织，保留符合条件的后代', async () => {
    fetchTree.mockResolvedValueOnce([
      { id: 'parent', type: 'Department', tenantId: 'a', children: [
        { id: 'wanted', type: 'SupplierPartner', category: '版权', tenantId: 'a' },
        { id: 'other-category', type: 'SupplierPartner', category: '服务', tenantId: 'a' },
        { id: 'other-type', type: 'Department', category: '版权', tenantId: 'a' },
      ] },
      { id: 'cross', type: 'SupplierPartner', category: '版权', tenantId: 'b' },
    ]);
    const load = getCrudOrgLoadApi({ key: 'orgId', label: '组织' }, 'a');
    const context = { orgTypes: ['SupplierPartner'], orgCategories: ['版权'],
      onlyShowTypeMatchNode: true, orgLoadMode: 'all' } as const;
    expect(await load?.(context as never)).toEqual([
      { id: 'wanted', type: 'SupplierPartner', category: '版权', tenantId: 'a', children: [] },
    ]);
    expect(fetchTree).toHaveBeenCalledWith('a');
  });

  it('只限制供应伙伴类型时保留所有组织类别', async () => {
    fetchTree.mockResolvedValueOnce([
      { id: 'a', type: 'SupplierPartner', category: '快捷开户', tenantId: 'a' },
      { id: 'b', type: 'SupplierPartner', category: '其他', tenantId: 'a' },
      { id: 'c', type: 'Department', category: '快捷开户', tenantId: 'a' },
    ]);
    const load = getCrudOrgLoadApi({ key: 'orgId', label: '组织' }, 'a');
    const context = { orgTypes: ['SupplierPartner'], orgCategories: [],
      onlyShowTypeMatchNode: true, orgLoadMode: 'all' } as const;
    expect((await load?.(context as never))?.map(item => item.id)).toEqual(['a', 'b']);
  });

  it('懒加载器不提前删除不匹配的父节点', () => {
    const tree = [{ id: 'root', type: 'Department', hasChildren: true }];
    expect(filterOrganizationsForLoad(tree, { orgTypes: ['SupplierPartner'], orgCategories: [],
      onlyShowTypeMatchNode: true, orgLoadMode: 'lazy' } as never)).toEqual(tree);
  });

  it('所选租户范围只保留有匹配归属的组织，调用业务限定加载器', async () => {
    const tenantLoadOptions = vi.fn(async () => [
      { value: 'a', label: '甲', tenantId: 'a' },
      { value: 'b', label: '乙', tenantId: 'b' },
      { value: 'missing', label: '无归属' },
    ]);
    const load = getCrudOrgLoadApi(
      { key: 'orgId', label: '组织', tenantLoadOptions },
      'a',
    );
    expect(await load?.({} as never)).toEqual([
      { value: 'a', label: '甲', tenantId: 'a', children: [] },
    ]);
    expect(tenantLoadOptions).toHaveBeenCalledWith('a', '');
  });

  it('保留页面显式远程候选和固定树候选的优先级', async () => {
    const options = [
      {
        label: '组织甲',
        value: 'org-a',
        children: [{ label: '组织乙', value: 'org-b' }],
      },
    ];
    const loadOptions = vi.fn(async () => options);
    const remote = getCrudOrgLoadApi({
      key: 'orgId',
      label: '所属组织',
      type: 'org-tree-select',
      loadOptions,
      options: [],
    });
    const staticLoader = getCrudOrgLoadApi({
      key: 'orgId',
      label: '所属组织',
      type: 'org-tree-select',
      options,
    });

    expect(await remote?.({} as never)).toEqual(options);
    expect(loadOptions).toHaveBeenCalledWith('');
    expect(await staticLoader?.({} as never)).toEqual(options);
  });
});
