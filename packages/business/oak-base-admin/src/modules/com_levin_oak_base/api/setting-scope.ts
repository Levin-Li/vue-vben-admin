export const scopeNames = {
  PERSONAL: '私有',
  ORGANIZATION: '组织公有',
  TENANT: '租户公有',
  PLATFORM: '平台公有',
};
export type SettingScope = keyof typeof scopeNames;
export function scopeFor(row: {
  ownerId?: unknown;
  orgId?: unknown;
  tenantId?: unknown;
}): SettingScope {
  return row.ownerId
    ? 'PERSONAL'
    : row.orgId
      ? 'ORGANIZATION'
      : row.tenantId
        ? 'TENANT'
        : 'PLATFORM';
}
