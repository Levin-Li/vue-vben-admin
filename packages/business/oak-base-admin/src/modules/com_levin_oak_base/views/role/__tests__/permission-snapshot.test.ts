import { describe, expect, it } from 'vitest';

import { createDataPermissionSnapshot, createResourcePermissionSnapshot } from '../permission-snapshot';

describe('角色列表权限快照', () => {
  it('保留权限列表，缺少或非数组时不冒充空权限', () => {
    expect(createResourcePermissionSnapshot({ id: 1, permissionList: ['a', 'b'] }).permissions).toEqual(['a', 'b']);
    expect(createResourcePermissionSnapshot({ id: 1, permissionList: [] }).permissions).toEqual([]);
    expect(createResourcePermissionSnapshot({ id: 1 }).permissions).toBeUndefined();
    expect(createResourcePermissionSnapshot({ id: 1, permissionList: null }).permissions).toBeUndefined();
  });
  it('仅从已加载规则和名称构造组织项，不猜测缺失字段', () => {
    const row = { id: 'r', orgScopeList: ['o1|Self', 'o2|Self', '_DEFAULT_|Self'], deniedOrgScopeList: ['o1|SelfAndAllChild'] };
    const snapshot = createDataPermissionSnapshot(row, { org: { o1: '组织一' }, domain: {}, tenant: {} });
    expect(snapshot.orgTree).toEqual([{ id: 'o1', name: '组织一' }, { id: 'o2', name: 'o2' }]);
    expect(snapshot.detail).toBe(row);
    expect(Object.hasOwn(snapshot.detail, 'domainScopeList')).toBe(false);
  });
});
