/** 仅归纳当前可见记录。角色直接声明不等同于用户最终的有效授权。 */
export function roleSources(
  codes: string[], tenant: null | string | undefined,
  roles: Array<Record<string, any>>,
) {
  const selected = new Set(codes);
  const byCode = new Map<string, Record<string, any>>();
  if (tenant !== undefined) {
    for (const role of roles) {
      if (!selected.has(role.code)) continue;
      if (role.tenantId === undefined && role.publicRole === true) {
        if (!byCode.has(role.code)) byCode.set(role.code, { ...role, tenantId: null });
        continue;
      }
      if (role.tenantId !== null && role.tenantId !== tenant) continue;
      if (!byCode.has(role.code) || role.tenantId === tenant) byCode.set(role.code, role);
    }
  }
  return [...selected].map(code => {
    const role = byCode.get(code);
    const permissions = role?.permissionList;
    return {
      code,
      name: role?.name || code,
      scope: role ? (role.tenantId === null ? '平台公共' : '租户') : '来源未知',
      permissions: Array.isArray(permissions) ? permissions.map(String) : undefined,
    };
  });
}
