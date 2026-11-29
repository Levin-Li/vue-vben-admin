import { describe, expect, it, vi } from 'vitest';
import type { ReportDefinitionManagementService } from '../../../api/report-definition-management-service';
import { createReportCrudAdapter } from '../report-crud-adapter';

describe('报表基本信息 CRUD 适配', () => {
  it('只转发业务允许的字段，并拒绝过期的编辑版本', async () => {
    const service = {
      list: vi.fn().mockResolvedValue({ items: [{ reportId: 'report', name: '原名称', menuId: 'menu', optimisticLock: 4,
        definitionVersion: 3, draftReviewStatus: 'AuditPending', supportEventsByCurrentStatus: ['审核通过'] }], totals: 1 }),
      getDraft: vi.fn().mockResolvedValue({ reportId: 'report', name: '原名称', orgId: 'org',
        optimisticLock: 4, definitionVersion: 3, publishedVersion: 2,
        draft: { secret: '设计内容' }, menuId: 'menu' }),
      createBasic: vi.fn().mockResolvedValue('new-report'),
      updateBasic: vi.fn().mockResolvedValue(undefined),
    };
    const adapter = createReportCrudAdapter(service as unknown as ReportDefinitionManagementService);
    const page = await adapter.list!({ pageIndex: 2, pageSize: 20, name: ' 报表 ', tenantId: 'forged' });
    expect(page.items[0]).not.toHaveProperty('menuId');
    expect(page.items[0]).toMatchObject({ optimisticLock: 4, definitionVersion: 3, draftReviewStatus: 'AuditPending' });
    expect(page.items[0]).not.toHaveProperty('supportEventsByCurrentStatus');
    expect(service.list).toHaveBeenCalledWith({ pageIndex: 2, pageSize: 20, name: '报表' });
    const details = await adapter.retrieve!({ reportId: 'report' });
    expect(details).not.toHaveProperty('draft');
    expect(details).not.toHaveProperty('menuId');
    await adapter.create!({ name: '新报表', orgId: 'org', tenantId: 'forged', design: { invalid: true } });
    expect(service.createBasic).toHaveBeenCalledWith({ name: '新报表', orgId: 'org' });
    await adapter.update!({ reportId: 'report', optimisticLock: 4, name: '修改', draft: { invalid: true } });
    expect(service.updateBasic).toHaveBeenCalledWith({ reportId: 'report', expectedLock: 4, expectedDefinitionVersion: 3, name: '修改' });
    await expect(adapter.update!({ reportId: 'report', optimisticLock: 3, name: '旧版本' })).rejects.toThrow('已被修改');
    await expect(adapter.update!({ reportId: 'report', name: '缺少版本' })).rejects.toThrow('版本不可用');
    expect(service.updateBasic).toHaveBeenCalledTimes(1);
  });
});
