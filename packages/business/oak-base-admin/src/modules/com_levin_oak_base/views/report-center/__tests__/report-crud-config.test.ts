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
    expect(config.allowExport).toBe(true);
    for (const key of ['base', 'latest', 'online']) {
      const timeKey = key + 'ApprovedAt';
      const versionKey = key === 'latest' ? 'latestApprovedVersion' : key + 'Version';
      const field = config.fields.find(item => item.key === timeKey)!;
      expect(field.tableValue?.({ [versionKey]: 2, [timeKey]: '2026-12-01T11:00:00' })).toBe('V2 · 2026-12-01 11:00:00.000');
    }
    const onlineStatus = config.fields.find((field) => field.key === 'publishedOnline')!;
    expect(onlineStatus.tableValue?.({ publishedOnline: false, publishedVersion: null })).toBe('未上线');
    expect(onlineStatus.tableValue?.({ publishedOnline: false, publishedVersion: 1 })).toBe('未上线');
    expect(onlineStatus.tableValue?.({ publishedOnline: true, publishedVersion: 1 })).toBe('已上线');
    expect(config.dataAttrTargets?.create).toMatchObject({ method: 'POST', path: expect.stringMatching(/\/createBasic$/) });
    expect(config.dataAttrTargets?.update).toMatchObject({ method: 'POST', path: expect.stringMatching(/\/updateBasic$/) });
    expect(config.createPermission?.length).toBeGreaterThan(0);
    expect(config.editPermission?.length).toBeGreaterThan(0);
    expect(config.fields.filter((field) => field.search).map((field) => field.key)).toEqual(expect.arrayContaining([
      'tenantId', 'orgIdList', 'name', 'publishedOnline', 'inDraftReviewStatus',
      'gteCreateTime', 'lteCreateTime', 'gteLastUpdateTime', 'lteLastUpdateTime',
    ]));
    expect(config.fields.find((field: { key: string }) => field.key === 'orgIdList'))
      .toMatchObject({ type: 'org-tree-select', multiple: true, orgCheckStrictly: true });
    for (const key of ['id', 'idList', 'menuId', 'definitionVersion', 'publishedVersion', 'submittedDefinitionVersion',
      'creator', 'orderCode', 'enable', 'editable', 'remark'])
      expect(config.fields.find((field) => field.key === key)?.search, key).not.toBe(true);
    expect(config.fields.find((field) => field.key === 'draftReviewStatus')?.search).not.toBe(true);
    expect(config.fields.find((field) => field.key === 'notInDraftReviewStatus')?.search).not.toBe(true);
    expect(config.fields.find((field) => field.key === 'gteCreateTime')?.rangeQueryKey).toBe('betweenCreateTime');
    expect(config.fields.find((field) => field.key === 'tenantId')?.searchOrder).toBeLessThan(config.fields.find((field) => field.key === 'orgIdList')!.searchOrder!);
    expect(config.fields.find((field) => field.key === '__tenant')).toMatchObject({ fixed: 'left', table: true, detail: false });
    expect(config.fields.find((field) => field.key === 'optimisticLock')?.detail).toBe(false);
    expect(config.detailPermission).toEqual(buildApiMethodPermissions(service, 'getDraft'));
    const design = config.rowActions?.find((action) => action.displayKey === 'report:design');
    expect(design?.permission?.length).toBeGreaterThan(0);
    expect(design?.permission).toEqual(buildApiMethodPermissions(service, 'getDraft'));
    expect(createReportCrudConfig(service, { writeEnabled: true, canEdit: false, openDesign }).rowActions?.[0]?.label).toBe('查看设计');
    await design!.handler({ reportId: 'report-1' });
    expect(openDesign).toHaveBeenCalledWith('report-1');
    await design!.handler({ reportId: 'report-1', __selectedTenant: 'tenant-1' });
    expect(openDesign).toHaveBeenCalledWith('report-1', 'tenant-1');
    const site = createReportCrudConfig(service, { writeEnabled: true, siteTenantView: true, openDesign });
    expect(site.fields?.find((field) => field.key === 'orgId')?.placeholder).toBe('留空使用当前站点组织');
    const unavailable = createReportCrudConfig(service, { writeEnabled: false, openDesign });
    expect(unavailable.allowCreate).toBe(false);
    expect(unavailable.allowEdit).toBe(false);
    expect(unavailable.rowActions?.[0]?.label).toBe('查看设计');
    expect(unavailable.rowActions?.[0]?.permission).toEqual(buildApiMethodPermissions(service, 'getDraft'));
  });
});
