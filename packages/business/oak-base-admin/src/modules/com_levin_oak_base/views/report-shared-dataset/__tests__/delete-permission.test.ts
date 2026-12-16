import { describe, expect, it, vi } from 'vitest';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { reportSharedDatasetService } from '../../../api/report-shared-dataset-service';

describe('共享数据集删除权限', () => {
  it('从真实方法解析删除权限', () => {
    expect(buildApiMethodPermissions(reportSharedDatasetService, 'delete'))
      .toEqual(['com.levin.oak.base:平台数据-报表数据集::删除']);
  });

  it('共享外部目录按创建或修改动作解析真实权限', () => {
    for (const method of ['create', 'createDesignSources', 'createDesignMetadata']) {
      expect(buildApiMethodPermissions(reportSharedDatasetService, method))
        .toEqual(['com.levin.oak.base:平台数据-报表数据集::新增']);
    }
    for (const method of ['save', 'updateDesignSources', 'updateDesignMetadata']) {
      expect(buildApiMethodPermissions(reportSharedDatasetService, method))
        .toEqual(['com.levin.oak.base:平台数据-报表数据集::更新']);
    }
  });

  it('删除错误由当前页面判断上下文后提示', async () => {
    const post = vi.spyOn(reportSharedDatasetService as any, 'post').mockResolvedValue(undefined);
    try {
      const data = { id: 'shared-a', expectedLock: 4, expectedDefinitionVersion: 7 };
      await reportSharedDatasetService.delete(data);
      expect(post).toHaveBeenCalledWith('delete', { data, __silentError: true });
    } finally { post.mockRestore(); }
  });

  it('仅管理页可静默处理列表错误，其他调用保留原有提示', async () => {
    const post = vi.spyOn(reportSharedDatasetService as any, 'post').mockResolvedValue({ items: [], totals: 0 });
    try {
      const data = { pageIndex: 1, pageSize: 20, publishedOnly: false };
      await reportSharedDatasetService.list(data, true);
      expect(post).toHaveBeenLastCalledWith('list', { data, __silentError: true });
      await reportSharedDatasetService.list(data);
      expect(post).toHaveBeenLastCalledWith('list', { data });
    } finally { post.mockRestore(); }
  });
});
