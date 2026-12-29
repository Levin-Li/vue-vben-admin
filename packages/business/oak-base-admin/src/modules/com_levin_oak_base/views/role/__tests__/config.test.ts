import { describe, expect, it, vi } from 'vitest';

import { tenantOptionsLoader } from '../../api-module';
import { useRolePageConfig } from '../config';

vi.mock(
  '@levin/admin-framework/framework-commons/app/api/rbac-service',
  () => ({
    rbacService: {
      fetchAuthorizedOrgTree: vi.fn().mockResolvedValue([]),
      fetchAuthorizedPlatformDomainOptions: vi.fn().mockResolvedValue([]),
    },
  }),
);

vi.mock('../../../api/role-service', () => ({
  RoleService: class {
    buildRequestPath(path: string) { return `/com.levin.oak.base/V1/api/Role/${path}`; }
    async list() { return {items: []}; }
    async maintenanceList() { return {items: []}; }
  },
  roleService: {
    buildRequestPath: (path: string) =>
      `/com.levin.oak.base/V1/api/Role/${path}`,
  },
}));

vi.mock('../../api-module', () => ({
  confidentialLevelOptionsLoader: async () => [],
  DEFAULT_CRUD_MODAL_WIDTH: 'min(80vw, 80rem)',
  buildModuleDictOptionsLoader: () => async () => [],
  roleOptionsLoader: async () => [],
  tenantOptionsLoader: vi.fn(async () => []),
}));

vi.mock(
  '@levin/admin-framework/framework-commons/shared/crud-permissions',
  () => ({
    buildApiMethodPermissions: () => ['Role:list'],
  }),
);

describe('role page config', () => {
  it('组织范围列复用允许组织字段授权，禁止排序、导出和表单提交', () => {
    const { config } = useRolePageConfig();
    const columns = config.value.fields.filter((item) => item.key === 'orgScopeList');
    expect(columns).toHaveLength(1);
    expect(columns[0]).toMatchObject({
      label: '组织范围', table: true, form: false, sortable: false, export: false,
    });
  });

  it('资源权限保留列表展示但不进入角色详情', () => {
    const { config } = useRolePageConfig();
    const field = config.value.fields.find((item) => item.key === 'permissionList');
    expect(field).toMatchObject({ table: true, detail: false });
  });
  it('formats both allowed and denied scope fields with readable names', () => {
    const { config } = useRolePageConfig();
    const format = (key: string, values: string[]) =>
      config.value.detailExtraFields
        ?.find((field) => field.key === key)
        ?.detailFormatter?.(values);
    expect(format('tenantScopeList', ['_DEFAULT_'])).toBe('用户默认租户');
    expect(format('deniedTenantScopeList', ['_NONE_'])).toBe('无租户');
    expect(format('domainScopeList', ['_ALL_'])).toBe('全部领域');
    expect(format('deniedDomainScopeList', ['_NONE_'])).toBe('无领域');
    expect(format('orgScopeList', ['_ALL_ROOT_|SelfAndAllChild'])).toBe(
      '全部根组织（自身及全部下级）',
    );
    expect(format('deniedOrgScopeList', ['unknown|Self'])).toBe(
      '未能解析的组织（仅自身）',
    );
  });
  it('does not request platform tenant options for a tenant user', () => {
    vi.mocked(tenantOptionsLoader).mockClear();
    useRolePageConfig().loadScopeNames(false);
    expect(tenantOptionsLoader).not.toHaveBeenCalled();
  });
  it('queries field policies through the actual CRUD endpoints', () => {
    const { config } = useRolePageConfig();
    expect(config.value.dataAttrTargets).toMatchObject({
      create: {
        method: 'POST',
        path: '/com.levin.oak.base/V1/api/Role/create',
      },
      update: { method: 'PUT', path: '/com.levin.oak.base/V1/api/Role/update' },
      delete: {
        method: 'DELETE',
        path: '/com.levin.oak.base/V1/api/Role/delete',
      },
      list: { method: 'GET', path: '/com.levin.oak.base/V1/api/Role/maintenanceList' },
      retrieve: {
        method: 'GET',
        path: '/com.levin.oak.base/V1/api/Role/retrieve',
      },
    });
  });
  it('shows role constraint fields as single-line tooltip table columns', () => {
    const { config } = useRolePageConfig();
    const fields = config.value.fields;

    for (const key of [
      'coexistRoleList',
      'exclusiveRoleList',
      'assignPreCondition',
    ]) {
      const field = fields.find((item) => item.key === key) as any;

      expect(field, key).toBeTruthy();
      expect(field.table, key).toBe(true);
      expect(field.cellSingleLine, key).toBe(true);
      expect(field.cellTooltip, key).not.toBe(false);
      expect(field.help, key).toEqual(expect.any(String));
      expect(field.help.length, key).toBeGreaterThan(30);
    }
  });

  it('lays out role list constraints as separate full-width form rows', () => {
    const { config } = useRolePageConfig();

    for (const key of ['exclusiveRoleList', 'coexistRoleList']) {
      const field = config.value.fields.find((item) => item.key === key) as any;

      expect(field, key).toBeTruthy();
      expect(field.layoutNewRow, key).toBe(true);
      expect(field.fullRow, key).toBe(true);
    }
  });

  it('uses the shared large modal width for balanced form columns', () => {
    const { config } = useRolePageConfig();

    expect(config.value.modalWidth).toBe('min(80vw, 80rem)');
  });

  it('keeps role code visible but immutable in edit forms', () => {
    const { config } = useRolePageConfig();
    const field = config.value.fields.find((item) => item.key === 'code');

    expect(field).toMatchObject({
      disabledOnEdit: true,
      omitOnEdit: true,
    });
  });

  it('limits role assignment precondition form field to super admins', () => {
    const { config } = useRolePageConfig();
    const field = config.value.fields.find(
      (item) => item.key === 'assignPreCondition',
    ) as any;

    expect(field).toBeTruthy();
    expect(field.formVisibleForSuperAdmin).toBe(true);
  });

  it('rejects creating overlapping mutually exclusive and coexisting roles', async () => {
    const { config } = useRolePageConfig();

    await expect(
      config.value.transformSubmit?.(
        {
          coexistRoleList: ['R_ADMIN', 'R_CUSTOMER'],
          exclusiveRoleList: ['R_CUSTOMER', 'R_AGENT'],
        },
        null,
      ),
    ).rejects.toThrow('互斥角色列表和必须共存角色列表不能同时包含：R_CUSTOMER');
  });

  it('rejects editing overlapping mutually exclusive and coexisting roles', async () => {
    const { config } = useRolePageConfig();

    await expect(
      config.value.transformSubmit?.(
        {
          coexistRoleList: ['R_ADMIN', 'R_CUSTOMER'],
          exclusiveRoleList: ['R_CUSTOMER', 'R_AGENT'],
        },
        { id: 'role-1' },
      ),
    ).rejects.toThrow('互斥角色列表和必须共存角色列表不能同时包含：R_CUSTOMER');
  });

  it('allows saving role constraints when the role lists do not overlap', async () => {
    const { config } = useRolePageConfig();

    await expect(
      config.value.transformSubmit?.(
        {
          coexistRoleList: ['R_ADMIN'],
          exclusiveRoleList: ['R_CUSTOMER'],
        },
        { id: 'role-1' },
      ),
    ).resolves.toMatchObject({
      coexistRoleList: ['R_ADMIN'],
      exclusiveRoleList: ['R_CUSTOMER'],
    });
  });
});

describe('角色权限操作', () => {
  it('按两类分配权限独立切换名称和打开方式，缺少快照时隐藏查看入口', async () => {
    const check = vi.fn();
    const page = useRolePageConfig({ canEdit: (kind) => kind === 'scope', check });
    const [resource, data] = page.config.value.rowActions.slice(-2);
    if (!resource?.visible || !resource.rowLabel || !data?.rowLabel) throw new Error('缺少角色权限入口');
    const row = { id: 'role', permissionList: [] };
    expect(resource.visible({ id: 'role' })).toBe(false);
    expect(resource.visible(row)).toBe(true);
    expect(resource.rowLabel(row)).toBe('资源权限查看');
    expect(data.rowLabel(row)).toBe('数据权限分配');
    await resource.handler(row);
    expect(page.resourceReadOnly.value).toBe(true);
    expect(check).not.toHaveBeenCalled();
    await data.handler(row);
    expect(page.dataReadOnly.value).toBe(false);
    expect(check).toHaveBeenCalledWith('scope', row);
  });
});

it('两项都只读时保留两个查看入口，缺失范围时拒绝打开数据权限', async () => {
  const check = vi.fn();
  const page = useRolePageConfig({ canEdit: () => false, check });
  const row = { id: 'public', tenantId: null, permissionList: [], orgScopeList: [] };
  const actions = page.config.value.rowActions.slice(-2);
  expect(actions.map((item) => item.rowLabel?.(row))).toEqual(['资源权限查看', '数据权限查看']);
  expect(actions.every((item) => item.visible?.(row))).toBe(true);
  const data = actions[1]!;
  await expect(data.handler({ id: 'public' })).rejects.toThrow('无可查看');
  await data.handler(row);
  expect(page.dataReadOnly.value).toBe(true);
  expect(page.dataPermissionDialogOpen.value).toBe(true);
  expect(check).not.toHaveBeenCalled();
});
