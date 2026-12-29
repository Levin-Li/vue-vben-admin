import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import type { ScopeKind } from './scope-display';

import { computed, ref, watch } from 'vue';

import { rbacService } from '@levin/admin-framework/framework-commons/app/api/rbac-service';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';

import { roleService, RoleService } from '../../api/role-service';
import { standardCrudDataAttrTargets, fixedCrudDataAttrTargets } from '../../api/standard-crud-data-attr-targets';
import { useProfileAuthorizationEdit, roleAuthorizationFields } from '../../profile-authorization-edit';
import {
  confidentialLevelOptionsLoader,
  DEFAULT_CRUD_MODAL_WIDTH,
  buildModuleDictOptionsLoader,
  roleOptionsLoader,
  tenantOptionsLoader,
} from '../api-module';
import {
  getDataPermissionBadgeItems,
  getResourcePermissionBadgeItems,
} from '../permission-action-counts';
import { formatScope } from './scope-display';

// 页面专用的无状态服务实例；原角色分配服务及方法权限元数据保持独立。
const roleMaintenanceService = new RoleService();
roleMaintenanceService.list = roleMaintenanceService.maintenanceList;

const roleTypeOptionsLoader = buildModuleDictOptionsLoader(
  'com.levin.oak.base.entities.Role.type',
);

function normalizeRoleConstraintValues(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (item === null || item === undefined) {
        return '';
      }

      return String(item).trim();
    })
    .filter(Boolean);
}

async function validateRoleConstraintSubmit(values: Record<string, any>) {
  const exclusiveRoles = new Set(
    normalizeRoleConstraintValues(values.exclusiveRoleList),
  );
  const duplicatedRoles = normalizeRoleConstraintValues(
    values.coexistRoleList,
  ).filter((role) => exclusiveRoles.has(role));

  if (duplicatedRoles.length > 0) {
    throw new Error(
      `互斥角色列表和必须共存角色列表不能同时包含：${duplicatedRoles.join('、')}`,
    );
  }

  return values;
}

export const pageMeta = {
  name: 'Role',
  title: '角色管理',
  description: '维护角色、资源权限和组织数据权限。',
} as const;

export const rolePageCrudConfig: CrudPageConfig = {
  apiBase: '/Role',
  domainObject: true,
  tenantObject: true,
  apiService: roleService,
  dataAttrTargets: standardCrudDataAttrTargets(roleService),
  allowRetrieve: true,
  defaultFormValues: {
    editable: true,
    enable: true,
    orderCode: 100,
  },
  defaultQuery: {
    pageIndex: 1,
    pageSize: 10,
  },
  description:
    '普通资料与授权变更分别校验；覆盖不足时权限字段只读，实际修改授权将整次拒绝。',
  detailExtraFields: [
    { visibleForPlatformUser: true, key: 'tenantName', label: '租户名称', detail: false },
    {
      key: 'tenantScopeList',
      label: '允许租户范围',
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutGroupTitle: '分配规则',
      layoutOrder: 70,
    },
    {
      key: 'deniedTenantScopeList',
      label: '拒绝租户范围',
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutGroupTitle: '分配规则',
      layoutOrder: 80,
    },
    {
      key: 'domainScopeList',
      label: '允许领域范围',
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutGroupTitle: '分配规则',
      layoutOrder: 90,
    },
    {
      key: 'deniedDomainScopeList',
      label: '拒绝领域范围',
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutGroupTitle: '分配规则',
      layoutOrder: 100,
    },
    {
      key: 'orgScopeList',
      label: '允许组织范围',
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutGroupTitle: '分配规则',
      layoutOrder: 110,
    },
    {
      key: 'deniedOrgScopeList',
      label: '拒绝组织范围',
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutGroupTitle: '分配规则',
      layoutOrder: 120,
    },
    { key: 'transientExInfo', label: '临时扩展信息', detail: false },
    {
      key: 'domainId',
      label: '领域标识',
      layoutGroup: 'maintenance',
      layoutGroupTitle: '补充与维护',
      layoutOrder: 10,
    },
    {
      key: 'creator',
      label: '创建者',
      layoutGroup: 'maintenance',
      layoutGroupTitle: '补充与维护',
      layoutOrder: 20,
    },
    { key: 'optimisticLock', label: '乐观锁版本号', detail: false },
  ],
  fields: [
    {
      key: 'tenantId',
      label: '归属租户',
      disabledOnEdit: true,
      layoutOrder: 10,
      loadOptions: tenantOptionsLoader,
      remoteSearch: true,
      search: true,
      type: 'select',
      visibleForPlatformUser: true,
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutGroupTitle: '基础信息',
    },
    {
      key: '__tenant',
      detail: false,
      label: '归属租户',
      fixed: 'left',
      form: false,
      table: true,
      type: 'tenant',
      visibleForPlatformUser: true,
      width: 180,
    },
    {
      key: 'id',
      label: '角色ID',
      fixed: 'left',
      form: false,
      search: true,
      table: true,
      width: 180,
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 20,
    },
    { key: 'containsName', label: '角色名称', form: false, search: true },
    {
      key: 'name',
      label: '角色名称',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutGroupTitle: '基础信息',
      layoutOrder: 30,
      required: true,
      table: true,
      width: 150,
    },
    { key: 'containsCode', label: '角色编码', form: false, search: true },
    {
      key: 'code',
      label: '角色编码',
      disabledOnEdit: true,
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutOrder: 40,
      omitOnEdit: true,
      required: true,
      table: true,
      width: 160,
      layoutGroupTitle: '基础信息',
    },
    {
      key: 'orgScopeList',
      label: '组织范围',
      form: false,
      table: true,
      sortable: false,
      export: false,
      width: 260,
    },
    {
      key: 'exclusiveRoleList',
      label: '互斥角色列表',
      cellSingleLine: true,
      help: '把当前角色分配给用户时，用户不能已拥有这里选择的任一角色；用于配置不能同时拥有的角色组合。留空表示不限制互斥角色。',
      fullRow: true,
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutGroupTitle: '分配规则',
      layoutNewRow: true,
      layoutOrder: 10,
      loadOptions: roleOptionsLoader,
      multiple: true,
      placeholder: '选择互斥角色',
      remoteSearch: true,
      table: true,
      type: 'role-select',
      width: 220,
    },
    {
      key: 'coexistRoleList',
      label: '必须共存角色列表',
      cellSingleLine: true,
      help: '把当前角色分配给用户时，用户必须已拥有这里选择的全部角色；用于配置分配当前角色前必须具备的前置角色。留空表示不要求共存角色。',
      fullRow: true,
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutNewRow: true,
      layoutOrder: 20,
      loadOptions: roleOptionsLoader,
      multiple: true,
      placeholder: '选择必须共存的角色',
      remoteSearch: true,
      table: true,
      type: 'role-select',
      width: 220,
    },
    {
      key: 'inType',
      label: '角色类型',
      form: false,
      loadOptions: roleTypeOptionsLoader,
      multiple: true,
      search: true,
      type: 'select',
    },
    {
      key: 'type',
      label: '角色类型',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutOrder: 50,
      loadOptions: roleTypeOptionsLoader,
      table: true,
      type: 'select',
      width: 120,
      layoutGroupTitle: '基础信息',
    },
    {
      key: 'gteExpiredTime',
      label: '过期时间开始',
      form: false,
      search: true,
      type: 'datetime',
    },
    {
      key: 'lteExpiredTime',
      label: '过期时间结束',
      form: false,
      search: true,
      type: 'datetime',
    },
    {
      key: 'expiredTime',
      label: '过期时间',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutOrder: 80,
      table: true,
      type: 'datetime',
      width: 180,
      layoutGroupTitle: '基础信息',
    },
    {
      key: 'icon',
      label: '图标',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutOrder: 90,
      table: true,
      type: 'image',
      width: 90,
      layoutGroupTitle: '基础信息',
    },
    {
      key: 'confidentialLevel',
      label: '机密等级',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutOrder: 60,
      loadOptions: confidentialLevelOptionsLoader,
      search: true,
      table: true,
      type: 'select',
      valueType: 'number',
      width: 120,
      layoutGroupTitle: '基础信息',
    },
    {
      key: 'confidentialDataAccessLevel',
      label: '机密数据访问级别',
      layoutGroup: 'basic',
      layoutGroupOrder: 10,
      layoutOrder: 70,
      loadOptions: confidentialLevelOptionsLoader,
      search: true,
      table: true,
      type: 'select',
      valueType: 'number',
      width: 160,
      layoutGroupTitle: '基础信息',
    },
    {
      key: 'permissionList',
      label: '资源权限列表',
      detail: false,
      cellTooltip: false,
      fullRow: true,
      form: false,
      placeholder: '一行一个权限表达式',
      table: true,
      type: 'string-array',
      width: 220,
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutGroupTitle: '分配规则',
      layoutOrder: 50,
    },
    {
      key: 'assignPreCondition',
      label: '角色分配前置条件',
      cellSingleLine: true,
      formVisibleForSuperAdmin: true,
      fullRow: true,
      help: '填写角色分配前置条件表达式，默认按 Groovy 表达式判断；可使用 _tenant（当前租户）、_user（被分配用户）、_role（当前角色）变量，表达式满足时才允许分配。示例：_user.type == "2"。留空表示不限制。',
      placeholder: '例如：_user.type == "2" && _tenant != null；留空表示不限制',
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutOrder: 30,
      table: true,
      type: 'textarea',
      width: 260,
    },
    {
      key: 'exInfo',
      label: '扩展信息',
      layoutOrder: 60,
      type: 'json',
      layoutGroup: 'assignment',
      layoutGroupOrder: 20,
      layoutGroupTitle: '分配规则',
    },
    {
      key: 'orderCode',
      label: '排序代码',
      layoutGroup: 'maintenance',
      layoutGroupOrder: 90,
      layoutGroupTitle: '补充与维护',
      layoutOrder: 30,
      type: 'number',
    },
    {
      key: 'enable',
      label: '是否启用',
      layoutGroup: 'maintenance',
      layoutGroupOrder: 90,
      layoutOrder: 40,
      search: true,
      table: true,
      type: 'switch',
      valueType: 'boolean',
      width: 100,
      layoutGroupTitle: '补充与维护',
    },
    {
      key: 'editable',
      label: '是否可编辑',
      layoutGroup: 'maintenance',
      layoutGroupOrder: 90,
      layoutOrder: 50,
      search: true,
      table: true,
      type: 'switch',
      valueType: 'boolean',
      width: 110,
      layoutGroupTitle: '补充与维护',
    },
    {
      key: 'createTime',
      label: '创建时间',
      form: false,
      table: true,
      type: 'datetime',
      width: 180,
      layoutGroup: 'audit',
      layoutGroupOrder: 100,
      layoutGroupTitle: '维护时间',
      layoutOrder: 10,
    },
    {
      key: 'lastUpdateTime',
      label: '更新时间',
      form: false,
      table: true,
      type: 'datetime',
      width: 180,
      layoutGroup: 'audit',
      layoutGroupOrder: 100,
      layoutGroupTitle: '维护时间',
      layoutOrder: 20,
    },
    {
      key: 'remark',
      label: '备注',
      fullRow: true,
      layoutOrder: 60,
      search: true,
      type: 'textarea',
      layoutGroup: 'maintenance',
      layoutGroupOrder: 90,
      layoutGroupTitle: '补充与维护',
    },
  ],
  formMaxColumns: 3,
  modalWidth: DEFAULT_CRUD_MODAL_WIDTH,
  title: '角色管理',
  transformSubmit: validateRoleConstraintSubmit,
};

export function useRolePageConfig(entry?: {
  canEdit(kind: 'resources' | 'scope', record: Record<string, any>): boolean;
  check(kind: 'resources' | 'scope', record: Record<string, any>): Promise<void>;
}) {
  const scopeNames = ref<Record<ScopeKind, Record<string, string>>>({
    tenant: {},
    domain: {},
    org: {},
  });
  function loadScopeNames(isPlatformUser: boolean) {
    void Promise.allSettled([
      ...(isPlatformUser
        ? [
            tenantOptionsLoader().then((items) => {
              scopeNames.value.tenant = Object.fromEntries(
                items.map((item) => [String(item.value), String(item.label)]),
              );
            }),
          ]
        : []),
      rbacService.fetchAuthorizedPlatformDomainOptions().then((items) => {
        scopeNames.value.domain = Object.fromEntries(
          items.map((item) => [String(item.value), String(item.label)]),
        );
      }),
      rbacService.fetchAuthorizedOrgTree().then((items) => {
        const names: Record<string, string> = {};
        const visit = (nodes: any[]) =>
          nodes.forEach((node) => {
            if (node.id && (node.name || node.title))
              names[String(node.id)] = String(node.name || node.title);
            visit(node.children || []);
          });
        visit(items || []);
        scopeNames.value.org = names;
      }),
    ]);
  }
  // 只读查看仅使用维护列表实际返回的权限，不从缺失字段推断授权。
  const canPreview = (kind: 'resources' | 'scope', row: Record<string, any>) =>
    kind === 'resources'
      ? Array.isArray(row.permissionList)
      : ['tenantScopeList', 'deniedTenantScopeList', 'domainScopeList',
          'deniedDomainScopeList', 'orgScopeList', 'deniedOrgScopeList']
          .some((key) => Array.isArray(row[key]));
  const resourceReadOnly = ref(true);
  const dataReadOnly = ref(true);
  const dataPermissionDialogOpen = ref(false);
  const pageKey = ref(0);
  const resourcePermissionDialogOpen = ref(false);
  const selectedDataPermissionRecord = ref<null | Record<string, any>>(null);
  const selectedResourcePermissionRecord = ref<null | Record<string, any>>(
    null,
  );

  function permissionAction(kind: 'resources' | 'scope') {
    const resources = kind === 'resources';
    const label = resources ? '资源权限' : '数据权限';
    const selected = resources ? selectedResourcePermissionRecord : selectedDataPermissionRecord;
    const readOnly = resources ? resourceReadOnly : dataReadOnly;
    const open = resources ? resourcePermissionDialogOpen : dataPermissionDialogOpen;
    return {
      allowTenantPublicReadonly: true,
      badgeItems: resources ? getResourcePermissionBadgeItems : getDataPermissionBadgeItems,
      label: label + '分配',
      permission: buildApiMethodPermissions(roleMaintenanceService, 'maintenanceList'),
      visible: (row: Record<string, any>) =>
        Boolean(entry && (entry.canEdit(kind, row) || canPreview(kind, row))),
      rowLabel: (row: Record<string, any>) =>
        label + (entry?.canEdit(kind, row) ? '分配' : '查看'),
      handler: async (row: Record<string, any>) => {
        if (!entry) throw new Error('缺少分配入口权限配置');
        const editable = entry.canEdit(kind, row);
        if (editable) await entry.check(kind, row);
        else if (!canPreview(kind, row)) throw new Error('无可查看的' + label);
        // 打开时固定模式，避免字段策略刷新把列表快照提升为可编辑详情。
        readOnly.value = !editable;
        selected.value = row;
        open.value = true;
      },
      reloadAfterAction: false,
      successMessage: false as const,
    };
  }

  const profileEdit = useProfileAuthorizationEdit(roleService, roleAuthorizationFields);
  const config = computed(() => ({
    ...profileEdit.decorate(rolePageCrudConfig),
    apiService: roleMaintenanceService,
    dataAttrTargets: {
      ...standardCrudDataAttrTargets(roleMaintenanceService),
      ...fixedCrudDataAttrTargets(roleMaintenanceService, {
        list: { method: 'GET', path: 'maintenanceList' },
      }),
    },
    detailExtraFields: rolePageCrudConfig.detailExtraFields?.map((field) => {
      let kind: ScopeKind | undefined;
      if (/^(?:denied)?tenantScopeList$/i.test(field.key)) kind = 'tenant';
      if (/^(?:denied)?domainScopeList$/i.test(field.key)) kind = 'domain';
      if (/^(?:denied)?orgScopeList$/i.test(field.key)) kind = 'org';
      return kind
        ? {
            ...field,
            detailFormatter: (value: unknown) =>
              formatScope(kind, value, scopeNames.value[kind]),
          }
        : field;
    }),
    rowActions: [
      ...(rolePageCrudConfig.rowActions || []),
      permissionAction('resources'),
      permissionAction('scope'),
    ],
  }));

  function handleSaved() {
    pageKey.value += 1;
  }

  watch(dataPermissionDialogOpen, (open) => {
    if (!open) {
      selectedDataPermissionRecord.value = null;
    }
  });

  watch(resourcePermissionDialogOpen, (open) => {
    if (!open) {
      selectedResourcePermissionRecord.value = null;
    }
  });

  return {
    config,
    dataPermissionDialogOpen,
    handleSaved,
    loadScopeNames,
    pageKey,
    resourcePermissionDialogOpen,
    dataReadOnly,
    resourceReadOnly,
    selectedDataPermissionRecord,
    selectedResourcePermissionRecord,
    scopeNames,
  };
}
