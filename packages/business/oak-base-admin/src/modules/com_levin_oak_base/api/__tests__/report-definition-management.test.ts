import { getResAuthorizeMeta } from '@levin/admin-framework/framework-commons/api-authorize';
import { getServiceMeta } from '@levin/admin-framework';
import { describe, expect, it, vi } from 'vitest';

import { reportDefinitionManagementService as service, ReportDefinitionManagementService } from '../report-definition-management-service';

describe('报表管理接口契约', () => {
  it('使用后端控制器和对应的资源动作权限', () => {
    expect(getServiceMeta(service)).toMatchObject({
      basePath: '/ReportDefinition',
      controllerClass:
        'com.levin.oak.base.controller.ReportDefinitionManagementController',
      type: '平台数据-报表定义',
    });
    for (const [method, action] of Object.entries({
      catalog: '查询列表',
      capabilities: '查询列表',
      designCapabilities: '更新',
      create: '新增',
      getDraft: '查看详情',
      list: '查询列表',
      publish: '发布',
      saveDraft: '更新',
      startDraft: '更新',
      history: '历史版本',
      designVersions: '更新',
      onlineVersions: '发布',
      online: '发布',
      rollbackPublished: '发布',
      submitReview: '提交审核',
      saveAndSubmit: '提交审核',
      approveReview: '审核通过',
      approveAndOnline: '审核通过',
      rejectReview: '审核拒绝',
    })) {
      const fn = (service as unknown as Record<string, object>)[method];
      expect(getResAuthorizeMeta(fn)).toMatchObject({
        action,
        domain: 'com.levin.oak.base',
        type: '平台数据-报表定义',
      });
    }
  });

  it('以接口规定的方法和请求体传递版本，不传身份或授权范围', async () => {
    const transport = vi
      .spyOn(
        service as unknown as {
          request: (options: unknown) => Promise<unknown>;
        },
        'request',
      )
      .mockResolvedValue({});
    await service.catalog();
    expect(transport).toHaveBeenLastCalledWith({
      method: 'GET',
      path: 'catalog',
    });
    await service.designCapabilities('tenant-1');
    expect(transport).toHaveBeenLastCalledWith({ method: 'GET', path: 'designCapabilities', params: { tenantId: 'tenant-1' } });
    await service.list({ pageIndex: 1, pageSize: 20 });
    expect(transport).toHaveBeenLastCalledWith({
      method: 'POST',
      path: 'list',
      data: { pageIndex: 1, pageSize: 20 },
    });
    await service.renewEditLease('report-1', 'lease-1');
    expect(transport).toHaveBeenLastCalledWith({
      method: 'POST', path: 'editLease/renew', timeout: 10_000,
      data: { reportId: 'report-1', leaseId: 'lease-1' },
    });
    await service.publish({
      reportId: 'report-1',
      expectedLock: 3,
      expectedDefinitionVersion: 2,
    });
    expect(transport).toHaveBeenLastCalledWith({
      method: 'POST',
      path: 'publish',
      data: {
        reportId: 'report-1',
        expectedLock: 3,
        expectedDefinitionVersion: 2,
      },
    });
    transport.mockRestore();
  });

  it('正式版本只由审核产生，选版保持并发版本和租户，联合动作只发一次请求', async () => {
    const transport = vi.spyOn(service as unknown as { request: (options: unknown) => Promise<unknown> }, 'request').mockResolvedValue({});
    try {
      const target = { reportId: 'report', expectedLock: 7, expectedDefinitionVersion: 4, tenantId: 'tenant' };
      const action = { id: 'report', expectedLock: 7, expectedDefinitionVersion: 4, targetTenantId: 'tenant' };
      await service.submitReview(target, '修改分组');
      expect(transport).toHaveBeenCalledWith({ method: 'POST', path: 'submitReview', data: { ...action, changeDescription: '修改分组' } });
      await service.approveAndOnline(target, '核对通过');
      expect(transport).toHaveBeenCalledWith({ method: 'POST', path: 'approveAndOnline', data: { ...action, remark: '核对通过' } });
      for (const method of ['online', 'rollbackPublished', 'startDraft'] as const) {
        await service[method](target, 2);
        expect(transport).toHaveBeenLastCalledWith({ method: 'POST', path: method, data: { ...action, historyRevision: 2 } });
      }
      expect(transport).toHaveBeenCalledTimes(5);
    } finally { transport.mockRestore(); }
  });

  it('页面专用实例静默处理错误，业务方法参数保持不变', async () => {
    const pageService = new ReportDefinitionManagementService(true);
    expect(getServiceMeta(pageService)).toMatchObject({ basePath: '/ReportDefinition', type: '平台数据-报表定义' });
    expect(getResAuthorizeMeta(pageService.list as unknown as object)).toMatchObject({ action: '查询列表' });
    const transport = vi.spyOn(pageService as unknown as { request: (options: unknown) => Promise<unknown> }, 'request').mockResolvedValue({});
    await pageService.catalog();
    expect(transport).toHaveBeenLastCalledWith({ method: 'GET', path: 'catalog', __silentError: true });
    await pageService.list({ pageIndex: 1, pageSize: 20 });
    expect(transport).toHaveBeenLastCalledWith({ method: 'POST', path: 'list', data: { pageIndex: 1, pageSize: 20 }, __silentError: true });
    transport.mockRestore();
  });
});
