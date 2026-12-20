import { watch } from 'vue';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';
import { globalOrgContextRevision } from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { reportTenantViewRevision, resetReportTenantView } from './api/report-request-service';

// 授权集合仅用于使旧请求失效，不用于判权。同步处理撤权后立即恢复的情况。
export function watchReportAccessContext(invalidate: () => void, resetIdentity?: () => void) {
  const access = useAccessStore();
  const user = useUserStore();
  const identity = [() => access.accessToken, () => user.userInfo];
  watch(identity, () => {
    resetIdentity?.();
    resetReportTenantView();
  }, { deep: true, flush: 'sync' });
  watch([
    ...identity,
    () => access.accessCodes,
    globalOrgContextRevision,
    reportTenantViewRevision,
  ], invalidate, { deep: true, flush: 'sync' });
}
