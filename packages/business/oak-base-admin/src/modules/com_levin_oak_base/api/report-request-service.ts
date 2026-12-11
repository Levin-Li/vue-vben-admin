import { RequestService } from '@levin/admin-framework';
import type { RequestOptions } from '@levin/admin-framework/framework-commons/request-service';
import { computed, ref } from 'vue';

// 默认公共视角。站点视角只发送固定标识，租户由服务端可信站点信息推导。
const siteTenantView = ref(false);
// 外部数据集全链路及权限验收完成前不开放设计器入口。
export const REPORT_EXTERNAL_DATASET_UI_READY = false;
const viewBlockers = new Set<() => boolean>();
export const reportTenantViewRevision = ref(0);
export const reportTenantView = computed(() => siteTenantView.value);

export function setReportTenantView(site: boolean, available: boolean): boolean {
  if (site && !available) return false;
  if (site !== siteTenantView.value && [...viewBlockers].some((blocked) => blocked())) return false;
  if (siteTenantView.value !== site) { siteTenantView.value = site; reportTenantViewRevision.value++; }
  return true;
}
export function resetReportTenantView(): void {
  if (siteTenantView.value) { siteTenantView.value = false; reportTenantViewRevision.value++; }
}
export function registerReportTenantViewBlocker(blocked: () => boolean): () => void {
  viewBlockers.add(blocked);
  return () => viewBlockers.delete(blocked);
}

/** 仅用于报表相关服务；公共视角不附加新请求头。 */
export class ReportRequestService extends RequestService {
  protected override async request<T>(options: RequestOptions): Promise<T> {
    // 租约请求可固定在获取时的视角，避免视角切换后无法释放旧租约。
    const { __reportSiteView, ...request } = options;
    const site = typeof __reportSiteView === 'boolean' ? __reportSiteView : siteTenantView.value;
    const headers = { ...(request.headers || {}) };
    delete headers['X-Report-Tenant-View'];
    if (site) headers['X-Report-Tenant-View'] = 'site';
    return super.request<T>(Object.keys(headers).length ? { ...request, headers } : request);
  }
}
