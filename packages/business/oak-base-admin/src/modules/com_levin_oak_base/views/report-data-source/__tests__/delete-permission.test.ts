import { describe, expect, it, vi } from 'vitest';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { reportDataSourceService } from '../../../api/report-data-source-service';

describe('数据源删除动作权限', () => {
  it('从实际服务方法解析删除权限，不能退化为空权限', () => {
    expect(
      buildApiMethodPermissions(reportDataSourceService, 'delete'),
    ).toEqual(['com.levin.oak.base:平台数据-报表数据源::删除']);
  });

  it('删除错误由页面按当前上下文提示，禁止全局拦截器提前提示', async () => {
    const post = vi
      .spyOn(reportDataSourceService as any, 'post')
      .mockResolvedValue(true);
    try {
      await reportDataSourceService.delete({
        id: 'source-a',
        optimisticLock: 4,
      });
      expect(post).toHaveBeenCalledWith('delete', {
        data: { id: 'source-a', optimisticLock: 4 },
        __silentError: true,
      });
    } finally {
      post.mockRestore();
    }
  });
});
