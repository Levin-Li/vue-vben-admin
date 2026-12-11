import { describe, expect, it } from 'vitest';
import { canOperateTenantRecord } from '../crud-tenant-record-access';

describe('tenant record access', () => {
  it('denies explicit public records but leaves missing tenant attributes alone', () => {
    expect(canOperateTenantRecord(true, { tenantId: null }, false)).toBe(false);
    expect(canOperateTenantRecord(true, {}, false)).toBe(true);
    expect(canOperateTenantRecord(true, { tenantId: '' }, false)).toBe(true);
    expect(canOperateTenantRecord(true, { tenantId: 'tenant-a' }, false)).toBe(true);
  });
  it('preserves platform and non-tenant entity behavior', () => {
    expect(canOperateTenantRecord(true, { tenantId: null }, true)).toBe(true);
    expect(canOperateTenantRecord(false, { tenantId: null }, false)).toBe(true);
  });
});
