import { describe, expect, it, vi } from 'vitest';

import { createAssignmentAccess } from '../assignment-access';

function fixture() {
  const permissions = new Set(['retrieve','update','list','assignRoles']);
  const readable = new Set(['permissionList','roleList']);
  const writable = new Set(['permissionList','roleList']);
  const api = {};
  const canCall = vi.fn((_service: object, name: string) => permissions.has(name));
  const forMethod = vi.fn(async () => ({
    canReadField: (path: string) => readable.has(path),
    canWriteField: (path: string) => writable.has(path),
  }));
  return { access: createAssignmentAccess({canCall, forMethod}, api), permissions, readable, writable, forMethod };
}

describe('权限分配入口', () => {
  it('只有资料更新不能分配用户角色，未授权时不加载字段策略', async () => {
    const f = fixture();
    f.permissions.delete('assignRoles');
    expect(f.access.canOpen('roles')).toBe(false);
    await expect(f.access.require('roles')).rejects.toThrow();
    expect(f.forMethod).not.toHaveBeenCalled();
  });
  it('原授权不可见或提交字段不可写时拒绝，保存重新核对', async () => {
    const f = fixture();
    await f.access.require('resources');
    f.readable.clear();
    await expect(f.access.require('resources')).rejects.toThrow();
    f.writable.clear();
    await expect(f.access.require('roles')).rejects.toThrow();
    await expect(f.access.require('scope')).rejects.toThrow();
  });
  it('打开后撤权不允许保存', async () => {
    const f = fixture();
    await f.access.require('roles');
    f.permissions.clear();
    await expect(f.access.require('roles')).rejects.toThrow();
  });
});
