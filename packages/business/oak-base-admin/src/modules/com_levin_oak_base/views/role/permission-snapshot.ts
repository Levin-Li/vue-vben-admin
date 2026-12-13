export function createResourcePermissionSnapshot(row: Record<string, any>) {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    code: row.code,
    permissions: Array.isArray(row.permissionList)
      ? row.permissionList.map(String)
      : undefined,
  };
}

export function createDataPermissionSnapshot(
  row: Record<string, any>,
  names: Record<'domain' | 'org' | 'tenant', Record<string, string>>,
) {
  const rules = [
    ...(Array.isArray(row.orgScopeList) ? row.orgScopeList : []),
    ...(Array.isArray(row.deniedOrgScopeList) ? row.deniedOrgScopeList : []),
  ];
  const ids = rules
    .map((rule) => String(rule).split('|')[0])
    .filter((id): id is string => Boolean(id) && !id!.startsWith('_'));
  const options = (items: Record<string, string>) =>
    Object.entries(items).map(([value, label]) => ({ value, label }));
  return {
    detail: row,
    orgTree: [...new Set(ids)].map((id) => ({ id, name: names.org[id] || id })),
    domainOptions: options(names.domain),
    tenantOptions: options(names.tenant),
  };
}
