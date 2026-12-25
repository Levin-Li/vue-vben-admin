import { expect, it, vi } from 'vitest';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { RoleService, roleService } from './role-service';

it('角色维护列表与分配候选使用不同入口并保留列表操作授权', async () => {
  const roleMaintenanceService = new RoleService();
  roleMaintenanceService.list = roleMaintenanceService.maintenanceList;
  const pageGet = vi
    .spyOn(roleMaintenanceService as any, 'get')
    .mockResolvedValue({ items: [] });
  const candidateGet = vi
    .spyOn(roleService as any, 'get')
    .mockResolvedValue({ items: [] });
  const params = { pageIndex: 1 };
  await roleMaintenanceService.list(params);
  await roleService.list(params);
  expect(pageGet).toHaveBeenCalledWith('maintenanceList', { params });
  expect(candidateGet).toHaveBeenCalledWith('list', { params });
  expect(buildApiMethodPermissions(roleMaintenanceService, 'list')).toEqual(
    buildApiMethodPermissions(roleService, 'list'),
  );
  vi.restoreAllMocks();
});
