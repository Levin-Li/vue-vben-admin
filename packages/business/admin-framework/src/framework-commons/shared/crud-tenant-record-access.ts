export function canOperateTenantRecord(
  tenantObject: boolean,
  record: Record<string, unknown>,
  isPlatformUser: boolean,
) {
  if (!tenantObject) return true;
  if (isPlatformUser) return true;
  return !Object.hasOwn(record, 'tenantId') || record.tenantId !== null;
}
