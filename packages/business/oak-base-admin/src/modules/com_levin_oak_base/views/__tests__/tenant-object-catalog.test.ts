import { describe, expect, it } from 'vitest';

import { isDeclaredTenantObject } from '../tenant-object-catalog';

describe('开发时声明的租户对象', () => {
  it('识别实体继承租户接口的控制器，不从字段值推断', () => {
    expect(isDeclaredTenantObject('/Role', '/base', '/base')).toBe(true);
    expect(isDeclaredTenantObject('/Customer', '/base', '/base')).toBe(true);
    expect(isDeclaredTenantObject('/Tenant', '/base', '/base')).toBe(false);
    expect(isDeclaredTenantObject('/Role', '/another', '/base')).toBe(false);
  });
});
