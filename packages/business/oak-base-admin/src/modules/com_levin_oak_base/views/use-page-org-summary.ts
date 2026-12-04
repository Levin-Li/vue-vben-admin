import { computed, watch } from 'vue';

import {
  formatUserOrgSummary,
  providePageUserOrgSummaryCache,
} from '@levin/admin-framework/framework-commons/shared/page-user-org-summary';

/** 自定义详情与子级 CRUD 共用本页组织摘要。 */
export function usePageOrgSummary(
  record: () => undefined | { orgId?: null | string; tenantId?: null | string },
) {
  const summaries = providePageUserOrgSummaryCache();
  watch(
    () =>
      [
        record()?.orgId,
        record()?.tenantId,
        summaries.contextRevision.value,
      ] as const,
    ([orgId, tenantId]) => {
      if (orgId)
        void summaries
          .load({ orgIds: [orgId], tenantId: tenantId || undefined })
          .catch(() => {});
    },
    { immediate: true },
  );
  return computed(() => {
    const value = record();
    if (!value?.orgId) return { label: '', disabled: false };
    const summary = summaries.get(
      'org',
      value.orgId,
      value.tenantId || undefined,
    );
    return { label: summary ? formatUserOrgSummary(summary) : value.orgId, disabled: summary?.enable === false };
  });
}
