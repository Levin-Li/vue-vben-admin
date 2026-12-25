import { describe, expect, it, vi } from 'vitest';
import { RequestService } from '@levin/admin-framework';
import { withAgentOperation } from '@levin/admin-framework/framework-commons/agent-operation-policy';
import { ReportRuntimeService } from '../api/report-runtime-service';
import { ReportRequestService } from '../api/report-request-service';
import {
  agentReportCatalog,
  assertAgentReportProjection,
  tenantReportSource,
} from '../report-agent-boundary';
class Probe extends ReportRequestService {
  send(data: unknown) {
    return this.request({ path: 'workingQuery', method: 'POST', data });
  }
}
describe('报表不能成为租户对象的间接入口', () => {
  it('只识别来源，不误判身份和参数；目录裁剪不修改原数据', () => {
    expect(tenantReportSource({ datasets: [{ root: 'tenants' }] })).toBe(true);
    expect(
      tenantReportSource({
        datasets: [{ root: 'users', filters: [{ source: 'tenants' }] }],
      }),
    ).toBe(true);
    expect(
      tenantReportSource({
        root: 'users',
        tenantId: 'fixture',
        parameters: { source: 'tenants', root: 'tenants' },
        defaultContext: 'CURRENT_TENANT_ID',
      }),
    ).toBe(false);
    const catalog = {
      sources: [
        { id: 'users', entityName: 'User' },
        { id: 'tenants', entityName: 'Tenant' },
      ],
      relations: [{ leftSource: 'users', rightSource: 'tenants' }],
    };
    expect(agentReportCatalog(catalog)).toEqual({
      sources: [{ id: 'users', entityName: 'User' }],
      relations: [],
    });
    expect(catalog.sources).toHaveLength(2);
  });
  it('人工流程原样通过，AI租户设计在调用父服务前拒绝且带只收紧标记', async () => {
    const request = vi
      .spyOn(RequestService.prototype as any, 'request')
      .mockResolvedValue({ ok: true });
    try {
      await new Probe().send({ datasets: [{ root: 'tenants' }] });
      expect(request).toHaveBeenCalledOnce();
      request.mockClear();
      await expect(
        withAgentOperation(
          () =>
            new Probe().send({ design: { datasets: [{ root: 'tenants' }] } }),
          'ReportDefinition',
        ),
      ).rejects.toThrow('租户对象');
      expect(request).not.toHaveBeenCalled();
      await withAgentOperation(
        () => new Probe().send({ datasets: [{ root: 'users' }] }),
        'ReportDefinition',
      );
      expect(request).toHaveBeenLastCalledWith(
        expect.objectContaining({ headers: { 'X-Levin-AI-Operation': '1' } }),
      );
    } finally {
      request.mockRestore();
    }
  });
  it.each([undefined, true])(
    '未知或受限投影%s不能返回AI，不能发出组件查询',
    async (flag) => {
      const service = new ReportRuntimeService();
      const request = vi
        .spyOn(service as any, 'request')
        .mockResolvedValue({ snapshotId: '7', agentRestricted: flag });
      try {
        await expect(
          withAgentOperation(
            () => service.query('r', 'c', {}),
            'ReportDefinition',
          ),
        ).rejects.toThrow();
        expect(request.mock.calls.map((call) => (call[0] as any).path)).toEqual(
          ['page'],
        );
      } finally {
        request.mockRestore();
      }
    },
  );
  it('安全投影可用，多个组件查询只复用一次元数据，不产生逐组件预检', async () => {
    const service = new ReportRuntimeService();
    const request = vi
      .spyOn(service as any, 'request')
      .mockImplementation(async (options: any) =>
        options.path === 'page'
          ? { snapshotId: '7', agentRestricted: false }
          : { snapshotId: '7', rows: [] },
      );
    try {
      await withAgentOperation(async () => {
        await service.query('r', 'c1', {});
        await service.query('r', 'c2', {});
      }, 'ReportDefinition');
      expect(request.mock.calls.map((call) => (call[0] as any).path)).toEqual([
        'page',
        'query',
        'query',
      ]);
    } finally {
      request.mockRestore();
    }
  });
  it('运行页和预览页未知标记均拒绝，人工和设计元数据不受影响', () => {
    expect(() =>
      assertAgentReportProjection({ components: [], layout: 'GRID' }, true),
    ).toThrow();
    expect(() =>
      assertAgentReportProjection(
        { components: [], layout: 'GRID', agentRestricted: true },
        true,
      ),
    ).toThrow();
    expect(() =>
      assertAgentReportProjection(
        { components: [], layout: 'GRID', agentRestricted: false },
        true,
      ),
    ).not.toThrow();
    expect(() =>
      assertAgentReportProjection({ components: [], layout: 'GRID' }, false),
    ).not.toThrow();
    expect(() =>
      assertAgentReportProjection(
        { components: [], layout: 'GRID', datasets: [] },
        true,
      ),
    ).not.toThrow();
  });
});
