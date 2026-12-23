import type { UserOrgSelectorRecord } from '@levin/admin-framework/framework-commons/shared/user-org-selector-types';
import type { Router } from 'vue-router';

import { memberScope } from './structure';

// 只把本次导航交给成员管理页，避免组织名称或租户标识进入 URL、历史记录和新标签。
let pending: UserOrgSelectorRecord | undefined;

export async function viewMembers(router: Router, row: Record<string, any>) {
  const scope = memberScope(row);
  if (!scope) return;
  const target: UserOrgSelectorRecord = {
    id: scope.orgId,
    tenantId: scope.tenantId,
    kind: 'org',
    name: row.name || scope.orgId,
  };
  pending = target;
  try {
    const failure = await router.push('/clob/V1/MemberManagement');
    if (
      (failure ||
        router.currentRoute.value.path !== '/clob/V1/MemberManagement') &&
      pending === target
    )
      pending = undefined;
  } catch (error) {
    if (pending === target) pending = undefined;
    throw error;
  }
}
export function takeMemberFilter() {
  const target = pending;
  pending = undefined;
  return target;
}
