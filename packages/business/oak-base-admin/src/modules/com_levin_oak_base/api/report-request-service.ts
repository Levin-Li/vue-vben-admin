import { RequestService } from '@levin/admin-framework';
import type { RequestOptions } from '@levin/admin-framework/framework-commons/request-service';
import { computed, ref } from 'vue';
import { withinAgentOperation } from '@levin/admin-framework/framework-commons/agent-operation-policy';
import { assertAgentReport, assertAgentReportProjection, agentReportCatalog } from '../report-agent-boundary';

// 默认公共视角。站点视角只发送固定标识，租户由服务端可信站点信息推导。
const siteTenantView = ref(false);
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
    const assistant = withinAgentOperation();
    assertAgentReport(options.data);
    assertAgentReport(options.params);
    // 租约请求可固定在获取时的视角，避免视角切换后无法释放旧租约。
    const { __reportSiteView, ...request } = options;
    const site = typeof __reportSiteView === 'boolean' ? __reportSiteView : siteTenantView.value;
    const headers = { ...(request.headers || {}) };
    delete headers['X-Report-Tenant-View'];
    if (assistant) headers['X-Levin-AI-Operation'] = '1';
    if (site) headers['X-Report-Tenant-View'] = 'site';
    const result = await super.request<T>(Object.keys(headers).length ? { ...request, headers } : request);
    assertAgentReportProjection(result, assistant);
    return assistant ? agentReportCatalog(result) : result;
  }
}
