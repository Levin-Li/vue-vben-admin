import {
  isSuperAdminUser,
  isTenantAdminUser,
  isTopSuperAdminUser,
} from '@levin/admin-framework/framework-commons/shared/user-identity';

export interface ClientCredentials {
  appSignSecret?: null | string;
  id?: string;
  tenantId?: null | string;
}

export interface Site {
  domain?: null | string;
  enable?: boolean;
  expiredTime?: null | string;
  tenantId?: null | string;
}

function singleLine(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && !/[\r\n]/.test(value);
}

export function canCopy(user: unknown, record: ClientCredentials) {
  if (!singleLine(record.id) || !singleLine(record.appSignSecret)) return false;
  if (isSuperAdminUser(user) || isTopSuperAdminUser(user)) return true;
  return (
    isTenantAdminUser(user) &&
    singleLine(record.tenantId) &&
    record.tenantId === (user as { tenantId?: string }).tenantId
  );
}

// 只使用目标租户的有效站点，避免把管理后台所在域名误发给其他租户。
export function siteOrigin(
  site: Site | null,
  tenantId: ClientCredentials['tenantId'],
) {
  if (
    !site ||
    (site.tenantId || null) !== (tenantId || null) ||
    site.enable === false
  )
    return '';
  if (site.expiredTime && !(Date.parse(site.expiredTime) > Date.now()))
    return '';
  const host = site.domain?.trim();
  if (!host || !/^[a-z\d.-]+(:\d+)?$/i.test(host)) return '';
  try {
    return new URL(`https://${host}`).origin;
  } catch {
    return '';
  }
}
