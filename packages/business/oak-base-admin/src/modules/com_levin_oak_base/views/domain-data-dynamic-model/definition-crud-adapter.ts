import type {
  CrudFieldConfig,
  CrudPageConfig,
  CrudRowAction,
} from '@levin/admin-framework/framework-commons/shared/types';

import type {
  DataModelDefinition,
  DataModelDefinitionSort,
  DataModelManagementQuery,
  DataModelScopeKind,
} from '../../api/data-model-service';
import { newModelKey } from './builder';
import type { DataModelBaseDraft } from './model-form';

import { formatDateTime } from '@vben/runtime/utils';

import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';

import { OAK_BASE_API_MODULE } from '../../api/_module';
import { formatVersionLabel } from '../design-versions';
import { dataModelService } from '../../api/data-model-service';
import {
  baseDraftOf,
  scopeKindOf,
  scopeOptions,
  toBaseSaveInput,
} from './model-form';
import { loadModelCrudPage } from './model-page-adapter';

const sortable = new Set([
  'createdAt',
  'enabled',
  'key',
  'name',
  'syncedVersion',
  'title',
  'version',
]);
export function definitionManagementQuery(
  input: Record<string, unknown>,
): DataModelManagementQuery {
  const query: DataModelManagementQuery = {};
  for (const key of [
    'key',
    'name',
    'title',
    'createdFrom',
    'createdTo',
  ] as const) {
    if (typeof input[key] === 'string' && input[key] !== '')
      query[key] =
        key === 'createdFrom' || key === 'createdTo'
          ? new Date(input[key]).toISOString()
          : input[key];
  }
  if (typeof input.enabled === 'boolean') query.enabled = input.enabled;
  if (typeof input.orderBy === 'string' && sortable.has(input.orderBy)) {
    query.sortBy = input.orderBy as DataModelDefinitionSort;
    query.sortDirection =
      String(input.orderDir).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
  }
  return query;
}
export function definitionCrudConfig(options: {
  context: () => string;
  ownerAllowed: boolean;
  onSaved?: (model: DataModelDefinition) => void;
  rowActions: CrudRowAction[];
  scopes: Array<{ label: string; value: DataModelScopeKind }>;
}): CrudPageConfig {
  let editing: DataModelDefinition | undefined;
  const save = (input: Record<string, unknown>) => {
    const draft = {
      ...baseDraftOf(editing),
      ...input,
      ...(editing
        ? {
            key: editing.key,
            version: editing.version,
            scopeKind: scopeKindOf(editing),
          }
        : {}),
    } as DataModelBaseDraft;
    const scope = options.context();
    return dataModelService
      .save(toBaseSaveInput(draft, options.ownerAllowed))
      .then((saved) => {
        if (scope === options.context() && saved?.status === 'Draft')
          options.onSaved?.(saved);
        return saved;
      });
  };
  const api = `${OAK_BASE_API_MODULE}/DataModel`;
  return {
    apiBase: '/DataModel',
    tenantObject: true,
    apiModuleBase: OAK_BASE_API_MODULE,
    queryPermission: buildApiMethodPermissions(dataModelService, 'queryModels'),
    createPermission: buildApiMethodPermissions(dataModelService, 'save'),
    editVisibleOn: "status == 'Draft'",
    editPermission: buildApiMethodPermissions(dataModelService, 'save'),
    title: '领域数据动态模型',
    recordKey: 'key',
    allowDelete: false,
    allowRetrieve: true,
    detailPermission: buildApiMethodPermissions(
      dataModelService,
      'getDefinition',
    ),
    dataAttrTargets: {
      list: { method: 'GET', path: `${api}/queryModels` },
      create: { method: 'POST', path: `${api}/save` },
      update: { method: 'POST', path: `${api}/save` },
      retrieve: { method: 'GET', path: `${api}/get` },
    },
    dataAttrConditionKeys: ['version'],
    createSubmitKeys: ['scopeKind', 'tenantShared', 'orgShared'],
    prepareCreate: async () => {
      editing = undefined;
      return { ...baseDraftOf(), key: newModelKey() };
    },
    loadEditRecord: async (row) => {
      editing = await dataModelService.getDefinition(String(row.key));
      if (editing.status !== 'Draft')
        throw new Error('仅草稿可编辑，请刷新后重新设计');
      return { ...editing, ...baseDraftOf(editing) };
    },
    apiService: {
      list: (input: Record<string, unknown> = {}) => {
        const query = definitionManagementQuery(input);
        return loadModelCrudPage(
          Number(input.pageIndex || 1),
          Number(input.pageSize || 20),
          (page, size) =>
            dataModelService.queryModels({ ...query, page, size }),
          options.context,
        );
      },
      retrieve: (input: Record<string, unknown>) =>
        dataModelService.getDefinition(String(input.key)),
      create: save,
      update: save,
    },
    fields: (
      [
        // 归属 ID 由服务端从可信身份确定，只在列表和详情回显。
        {
          key: 'tenantId',
          label: '归属租户',
          detail: true,
          fixed: 'left',
          form: false,
          layoutGroup: 'basic',
          layoutGroupOrder: -10,
          layoutGroupTitle: '基础信息',
          layoutOrder: 1,
          sortable: false,
          type: 'tenant',
          visibleForPlatformUser: true,
          width: 180,
        },
        {
          key: 'orgId',
          userOrgSummary: 'org',
          label: '归属组织',
          detail: true,
          fixed: 'left',
          form: false,
          layoutGroup: 'basic',
          layoutGroupOrder: -10,
          layoutGroupTitle: '基础信息',
          layoutOrder: 2,
          sortable: false,
          width: 150,
        },
        {
          key: 'key',
          label: '模型编号',
          help: '已自动生成。保存后不能修改。',
          layoutGroup: 'basic',
          layoutGroupOrder: -10,
          layoutGroupTitle: '基础信息',
          layoutOrder: 25,
          required: true,
          type: 'text',
          search: true,
          sortable: true,
          disabledOnEdit: true,
          width: 210,
          validator: (value) =>
            /^[a-z][a-z0-9_]{0,47}$/.test(String(value || ''))
              ? undefined
              : '须为1～48位小写字母、数字或下划线，以字母开头',
        },
        {
          key: 'name',
          label: '名称',
          help: '填写业务名称，例如采购申请。',
          layoutGroup: 'basic',
          layoutGroupOrder: -10,
          layoutGroupTitle: '基础信息',
          layoutOrder: 15,
          required: true,
          type: 'text',
          search: true,
          sortable: true,
          width: 180,
        },
        {
          key: 'title',
          label: '菜单名称',
          help: '用于菜单显示，例如采购申请管理。',
          layoutGroup: 'basic',
          layoutGroupOrder: -10,
          layoutGroupTitle: '基础信息',
          layoutOrder: 20,
          required: true,
          type: 'text',
          search: true,
          sortable: true,
          width: 180,
        },
        {
          key: 'description',
          label: '说明',
          layoutOrder: 925,
          type: 'textarea',
          table: false,
        },
        {
          key: 'scopeKind',
          label: '归属范围',
          layoutGroup: 'basic',
          layoutGroupOrder: -10,
          layoutGroupTitle: '基础信息',
          layoutOrder: 5,
          type: 'select',
          options: options.scopes,
          required: true,
          disabledOnEdit: true,
          width: 180,
          tableValue: (row) =>
            scopeOptions.find(
              (item) => item.value === scopeKindOf(row as DataModelDefinition),
            )?.label || '—',
        },
        {
          key: 'tenantShared',
          label: '与其他租户共享设置',
          layoutOrder: 910,
          type: 'switch',
          table: false,
        },
        {
          key: 'orgShared',
          label: '与其他组织共享设置',
          layoutOrder: 915,
          type: 'switch',
          table: false,
        },
        {
          key: 'ownerId',
          label: '私人模型所有者',
          layoutGroup: 'basic',
          layoutGroupOrder: -10,
          layoutGroupTitle: '基础信息',
          layoutOrder: 10,
          type: 'user-tree-select',
          form: options.ownerAllowed,
          table: false,
        },
        {
          key: 'enabled',
          label: '启用状态',
          type: 'select',
          valueType: 'boolean',
          options: [
            { label: '启用', value: true },
            { label: '禁用', value: false },
          ],
          readOnly: true,
          form: false,
          search: true,
          sortable: true,
          width: 110,
        },
        {
          key: 'createdAt',
          label: '创建时间',
          layoutOrder: 930,
          tableValue: (row: Record<string, unknown>) =>
            row.createdAt ? formatDateTime(String(row.createdAt)) : '—',
          type: 'datetime',
          form: false,
          readOnly: true,
          sortable: true,
          width: 190,
        },
        {
          key: 'createdFrom',
          label: '创建时间起',
          type: 'datetime',
          search: true,
          form: false,
          table: false,
          detail: false,
        },
        {
          key: 'createdTo',
          label: '创建时间止',
          type: 'datetime',
          search: true,
          form: false,
          table: false,
          detail: false,
        },
        {
          key: 'status',
          label: '设计状态',
          type: 'select',
          options: [
            { label: '草稿', value: 'Draft' },
            { label: '待审核', value: 'Review' },
            { label: '已审核', value: 'Approved' },
          ],
          form: false,
          readOnly: true,
          sortable: false,
          width: 110,
        },
        {
          key: 'latestVersionAt',
          label: '最新审核版本',
          type: 'text',
          form: false,
          readOnly: true,
          sortable: false,
          width: 275,
          tableValue: (row) => formatVersionLabel(row.latestVersion, row.latestVersionAt),
        },
        {
          key: 'onlineVersionAt',
          label: '当前线上',
          type: 'text',
          form: false,
          readOnly: true,
          sortable: false,
          width: 275,
          tableValue: (row) => {
            if (row.requiresNamingMigration) return '需升级字段命名';
            return row.onlineVersion
              ? formatVersionLabel(row.onlineVersion, row.onlineVersionAt)
              : '未上线';
          },
        },
        {
          key: 'changeDescription',
          label: '变更说明',
          type: 'text',
          form: false,
          readOnly: true,
          sortable: false,
          width: 200,
        },
        {
          key: 'rejectionReason',
          label: '打回原因',
          type: 'text',
          form: false,
          readOnly: true,
          sortable: false,
          width: 200,
        },
      ] satisfies CrudFieldConfig[]
    ).map((field) => ({
      table: true,
      form: true,
      cellSingleLine: true,
      cellTooltip: true,
      ...field,
    })),
    rowActions: options.rowActions,
    initialQuery: {},
    resetQueryInputsOnly: true,
    defaultQuery: { pageSize: 20 },
  };
}
