import { computed } from 'vue';

import { useUserStore } from '@vben/runtime/stores';

import {
  currentGlobalUserOrgRecords,
  globalOrgContextRevision,
} from '@levin/admin-framework/framework-commons/app/global-org-context-state';

/** 优先使用明确的全局选择；多选或不完整选择不能回退到登录默认组织。 */
export function useContractServiceScope() {
  const user = useUserStore();
  const selected = computed(() => {
    const records = currentGlobalUserOrgRecords.value;
    if (records.length > 1) return { tenant: '', org: '' };
    if (records.length === 1)
      return {
        tenant: String(records[0]?.tenantId || ''),
        org: String(records[0]?.orgId || ''),
      };
    return {
      tenant: String(user.userInfo?.tenantId || ''),
      org: String(user.userInfo?.orgId || ''),
    };
  });
  return {
    tenant: computed(() => selected.value.tenant),
    org: computed(() => selected.value.org),
    revision: globalOrgContextRevision,
  };
}
