import { describe, expect, it, vi } from 'vitest';
import { ReportDefinitionManagementService } from '../../../api/report-definition-management-service';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { createReportCrudConfig } from '../report-crud-config';

describe('报表标准 CRUD 配置', () => {
  it('只声明基本信息、受控接口及有权限的设计动作', async () => {
    const service = new ReportDefinitionManagementService(true);
    const openDesign = vi.fn().mockResolvedValue(undefined);
    const config = createReportCrudConfig(service, { writeEnabled: true, openDesign });
    expect(config.recordKey).toBe('reportId');
    expect(config.apiModuleBase).toBe('/com.levin.oak.base/V1/api');
    expect(config.allowDelete).toBe(false);
    expect(config.editVisibleOn).toContain("draftReviewStatus == 'Published'");
    expect(config.editVisibleOn).not.toContain('AuditPending');
    expect(config.allowExport).toBe(false);
    expect(config.dataAttrTargets?.create).toMatchObject({ method: 'POST', path: expect.stringMatching(/\/createBasic$/) });
    expect(config.dataAttrTargets?.update).toMatchObject({ method: 'POST', path: expect.stringMatching(/\/updateBasic$/) });
    expect(config.createPermission?.length).toBeGreaterThan(0);
    expect(config.editPermission?.length).toBeGreaterThan(0);
    expect(config.fields.map((field) => field.key)).toEqual([
      'reportId', 'name', 'orgId', 'definitionVersion', 'publishedVersion',
      'publishedOnline', 'draftReviewStatus', 'optimisticLock',
    ]);
    expect(config.fields.find((field) => field.key === 'optimisticLock')?.detail).toBe(false);
    expect(config.detailPermission).toEqual(buildApiMethodPermissions(service, 'getDraft'));
    const design = config.rowActions?.find((action) => action.displayKey === 'report:design');
    expect(design?.permission?.length).toBeGreaterThan(0);
    expect(design?.permission).toEqual(buildApiMethodPermissions(service, 'getDraft'));
    expect(createReportCrudConfig(service, { writeEnabled: true, canEdit: false, openDesign }).rowActions?.[0]?.label).toBe('查看设计');
    await design!.handler({ reportId: 'report-1' });
    expect(openDesign).toHaveBeenCalledWith('report-1');
    const unavailable = createReportCrudConfig(service, { writeEnabled: false, openDesign });
    expect(unavailable.allowCreate).toBe(false);
    expect(unavailable.allowEdit).toBe(false);
    expect(unavailable.rowActions?.[0]?.label).toBe('查看设计');
    expect(unavailable.rowActions?.[0]?.permission).toEqual(buildApiMethodPermissions(service, 'getDraft'));
  });
});
