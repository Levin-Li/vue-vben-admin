import { RequestService } from '@levin/admin-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerReportTenantViewBlocker, ReportRequestService, resetReportTenantView, setReportTenantView } from '../report-request-service';
import { ReportDefinitionManagementService } from '../report-definition-management-service';

class Probe extends ReportRequestService {
  send() { return this.request({ path: 'probe', method: 'GET' }); }
}
describe('报表租户视角请求', () => {
  afterEach(() => { resetReportTenantView(); vi.restoreAllMocks(); });
  it('缺少服务端能力时不能启用，公共视角不增加请求头', async () => {
    const request = vi.spyOn(RequestService.prototype as never, 'request' as never).mockResolvedValue(undefined as never);
    expect(setReportTenantView(true, false)).toBe(false);
    await new Probe().send();
    expect(request).toHaveBeenCalledWith({ path: 'probe', method: 'GET' });
  });
  it('启用站点视角只发送固定标识，不发送客户端租户', async () => {
    const request = vi.spyOn(RequestService.prototype as never, 'request' as never).mockResolvedValue(undefined as never);
    expect(setReportTenantView(true, true)).toBe(true);
    await new Probe().send();
    expect(request).toHaveBeenCalledWith({ path: 'probe', method: 'GET', headers: { 'X-Report-Tenant-View': 'site' } });
  });
  it('跨视角切换时续期和释放沿用租约获取时的视角', async () => {
    let finish!: (value: string) => void;
    const request = vi.spyOn(RequestService.prototype as never, 'request' as never)
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }) as never)
      .mockResolvedValue(true as never);
    const service = new ReportDefinitionManagementService();
    const acquiring = service.acquireEditLease('report');
    setReportTenantView(true, true);
    finish('lease'); await acquiring;
    await service.renewEditLease('report', 'lease');
    await service.releaseEditLease('report', 'lease');
    expect(request.mock.calls[1]?.[0]).not.toHaveProperty('headers.X-Report-Tenant-View');
    expect(request.mock.calls[2]?.[0]).not.toHaveProperty('headers.X-Report-Tenant-View');
  });
  it('站点视角租约切回公共视角后仍以站点视角释放', async () => {
    const request = vi.spyOn(RequestService.prototype as never, 'request' as never)
      .mockResolvedValueOnce('lease' as never).mockResolvedValue(true as never);
    setReportTenantView(true, true);
    const service = new ReportDefinitionManagementService();
    const lease = await service.acquireEditLease('report');
    setReportTenantView(false, false);
    await service.releaseEditLease('report', lease);
    expect(request.mock.calls[1]?.[0]).toMatchObject({ adapter: 'fetch', fetchOptions: { keepalive: true }, headers: { 'X-Report-Tenant-View': 'site' } });
  });
  it('打开编辑器时拒绝切换，身份失效仍可强制重置', () => {
    expect(setReportTenantView(true, true)).toBe(true);
    const unregister = registerReportTenantViewBlocker(() => true);
    expect(setReportTenantView(false, true)).toBe(false);
    resetReportTenantView();
    unregister();
    expect(setReportTenantView(true, true)).toBe(true);
  });
});
