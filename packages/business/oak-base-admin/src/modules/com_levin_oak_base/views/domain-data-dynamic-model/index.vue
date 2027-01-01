<script setup lang="ts">
import { defineAdminAsyncComponent as defineAsyncComponent } from '@levin/admin-framework/framework-commons/shared/async-component';
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import type {
  DataModelDefinition,
  DataModelField,
  DataModelNamingPreview,
  DataModelPermissionGroup,
  DataModelPreview,
  DataModelSystemField,
  SaveDataModelFieldsInput,
} from '../../api/data-model-service';
import type { FieldSourceFilter } from './field-table';

import { computed, ref, shallowRef, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';

import {
  useAccessStore,
  useTabbarStore,
  useUserStore,
} from '@vben/runtime/stores';

import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import {
  isTenantAdminUser,
  isTopSuperAdminUser,
} from '@levin/admin-framework/framework-commons/shared/user-identity';
import {
  Alert,
  Button,
  Collapse,
  Descriptions,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Select,
  Spin,
  Switch,
  Table,
  Tag,
} from 'ant-design-vue';

import { dataModelService } from '../../api/data-model-service';
import { dictService } from '../../api/dict-service';
import { menuService } from '../../api/menu-service';
import { confidentialLevelOptionsLoader } from '../api-module';
import { confidentialLevelOptions } from './confidential-level';
import { definitionCrudConfig } from './definition-crud-adapter';
import { validateFixedOptions } from './field-options';
import {
  buildFieldTableRows,
  cloneDataModelDto,
  fieldSaveRequest,
  removeBusinessField,
  upsertBusinessField,
} from './field-table';
import {
  allowedQueryOperators,
  queryOperatorLabels,
  reservedModelFieldNames,
  withFieldUsageDefaults,
} from './field-usage';
import { scopeOptions } from './model-form';
import { DesignVersionDialogs, formatVersionLabel } from '../design-versions';
import { useModelVersions } from './model-versions';
import ModelSnapshot from './model-snapshot.vue';
import { useModelMetadataContext } from './model-metadata';
import RelationEditor from './relation-editor.vue';
import { checkRule, validLinks, sources } from '../data-model-record/relations';
import { addOption } from './builder';
import OperationsManager from './operations-manager.vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const BuildGuide = defineAsyncComponent(() => import('./build-guide.vue'));

const PublishRoles = defineAsyncComponent(() => import('./publish-roles.vue'));

const fieldTypes = [
  ['RELATION', '关联数据'],
  ['STRING', '单行文本'],
  ['TEXT', '长文本'],
  ['INTEGER', '整数'],
  ['BIG_INTEGER', '大整数'],
  ['DECIMAL', '精确小数'],
  ['MONEY', '金额'],
  ['BOOLEAN', '是或否'],
  ['DATE', '日期'],
  ['TIME', '时间'],
  ['DATETIME', '日期时间'],
  ['UUID', '唯一编号（UUID）'],
  ['JSON', '结构化数据（JSON）'],
].map(([value, label]) => ({ value, label }));
const { hasPermission } = useRbacAccess();
const router = useRouter();
const userStore = useUserStore();
const metadataContext = useModelMetadataContext();
const canChooseOwner = computed(
  () =>
    isTopSuperAdminUser(userStore.userInfo) ||
    isTenantAdminUser(userStore.userInfo),
);
const hasTrustedTenant = computed(() => Boolean(userStore.userInfo?.tenantId));
const hasTrustedOrg = computed(
  () => hasTrustedTenant.value && Boolean(userStore.userInfo?.orgId),
);
const availableScopes = computed(() =>
  scopeOptions.filter(
    (item) =>
      (['ORG', 'PRIVATE'].includes(item.value) && hasTrustedOrg.value) ||
      (item.value === 'TENANT' &&
        hasTrustedTenant.value &&
        canChooseOwner.value) ||
      (item.value === 'PLATFORM' && isTopSuperAdminUser(userStore.userInfo)),
  ),
);
const allowed = (method: string) =>
  hasPermission(buildApiMethodPermissions(dataModelService, method));
const canGenerateMenu = () =>
  allowed('generateMenu') &&
  hasPermission(buildApiMethodPermissions(menuService, 'create'));
const definitionList = ref<{ reload: () => Promise<void> }>();
const guideOpen = ref(false);
const guideSource = ref<DataModelDefinition>();
const resumeGuide = ref(false);
const revision = ref(0);

const menuReady = ref<DataModelDefinition>();
const includeNew = ref(true);
const newFields = computed(
  () =>
    fieldsDraft.value?.fields.filter(
      (field) => !savedFieldKeys.value.has(field.key),
    ) || [],
);
function startGuide(source?: DataModelDefinition, resume = false) {
  guideSource.value = source;
  resumeGuide.value = resume;
  guideOpen.value = true;
}
const current = ref<DataModelDefinition>();
const fieldsDraft = ref<SaveDataModelFieldsInput>();
// 固定字段只用于服务端目录展示，不进入字段保存草稿。
const systemFields = ref<DataModelSystemField[]>([]);
const fieldsOpen = ref(false);
const fieldSourceFilter = ref<FieldSourceFilter>('BUSINESS');
const fieldsSaving = ref(false);
const rowEditorOpen = ref(false);
const rowDraft = ref<DataModelField>();
const rowIndex = ref(-1);
const savedFieldKeys = ref(new Set<string>());
const identifierLocked = ref(false);
const rowOptionText = ref('[]');
const rowOptionError = ref('');
const dictionaryCandidates = ref<Array<{ label: string; value: string }>>([]);
const dictionaryItems = ref<
  Array<{ code: string; disabled?: boolean; name: string }>
>([]);
const dictionaryLoading = ref(false);
const dictionaryError = ref('');
let dictionaryLoadVersion = 0;
const groupEditorOpen = ref(false);
const groupDraft = ref<DataModelPermissionGroup>();
const groupIndex = ref(-1);
const confidentialOptions = ref<Array<{ label: string; value: number }>>([]);
const preview = ref<DataModelPreview>();
const previewOpen = ref(false);
const namingPreview = ref<DataModelNamingPreview>();
const namingOpen = ref(false);
const namingBusy = ref(false);

const generatingMenu = ref<string>();
const operationModel = ref<DataModelDefinition>();
const operationsOpen = ref(false);
const operationsLoading = ref(false);

const fieldModel = ref<DataModelDefinition>();
const dialogs = shallowRef<InstanceType<typeof DesignVersionDialogs>>();
const {
  busy: reviewBusy,
  canOnline,
  design,
  history,
  offline,
  openReview,
  opinion,
  publish,
  reset: resetVersions,
  review,
  reviewing,
  snapshot,
  snapshotLabel,
  submit,
} = useModelVersions({
  allowed,
  dialogs,
  context: () => metadataContext.value,
  refresh: load,
  submitted() {
    guideOpen.value = fieldsOpen.value = operationsOpen.value = false;
    fieldsDraft.value = fieldModel.value = operationModel.value = undefined;
  },
  switched(before, after) {
    // 回滚仅切换线上指针。同步并发标记，不重新填充尚未保存的字段或操作。
    if (
      fieldsDraft.value?.key === before.key &&
      fieldsDraft.value.expectedVersion === before.version
    )
      fieldsDraft.value.expectedVersion = Number(after.version);
    for (const model of [fieldModel.value, operationModel.value]) {
      if (model?.key === before.key && model.version === before.version) {
        model.version = after.version;
        model.onlineVersion = after.onlineVersion;
        model.onlineVersionAt = after.onlineVersionAt;
        model.syncedVersion = after.syncedVersion;
      }
    }
    revision.value++;
  },
});

function canDesign(row: Record<string, unknown>) {
  return (
    allowed('getDefinition') &&
    allowed('saveFields') &&
    (row.status === 'Draft' ||
      (row.status === 'Approved' &&
        allowed('beginDesign') &&
        allowed('versions')))
  );
}

const fieldColumns = [
  { title: '来源', key: 'source', width: 118, ellipsis: true },
  {
    title: '显示名称',
    dataIndex: 'title',
    key: 'title',
    width: 160,
    ellipsis: true,
  },
  { title: '类型', dataIndex: 'type', key: 'type', width: 112, ellipsis: true },
  { title: '数据权限组', key: 'permissionGroup', width: 160, ellipsis: true },
  { title: '用途', key: 'usage', width: 260 },
  { title: '操作', key: 'fieldActions', width: 168, fixed: 'right' as const },
];
const parameterColumns = [
  { title: '协议路径', key: 'wirePath', width: 190 },
  { title: '参数名', dataIndex: 'name' },
  { title: '中文名称', dataIndex: 'title' },
  { title: '类型', dataIndex: 'type' },
  { title: '可空', key: 'nullable' },
  { title: '来源', dataIndex: 'source' },
  { title: '服务端管理', key: 'serverManaged' },
  { title: '受控筛选', key: 'controlledFilter' },
  { title: '操作符', key: 'operators' },
  { title: '默认值', key: 'defaultValue' },
  { title: '可选项', key: 'options' },
  { title: '描述', dataIndex: 'description' },
];
const groupColumns = [
  { title: '稳定标识', dataIndex: 'key' },
  { title: '中文标题', dataIndex: 'title' },
  { title: '说明', dataIndex: 'description' },
  { title: '机密级别', dataIndex: 'confidentialLevel' },
  { title: '操作', key: 'groupActions' },
];
const fieldRows = computed(() =>
  buildFieldTableRows(
    fieldsDraft.value?.fields || [],
    systemFields.value,
    fieldSourceFilter.value,
  ),
);

function fieldUsageSummary(field: DataModelField) {
  return (
    [
      field.queryEnabled && '查询',
      field.listEnabled !== false && '列表',
      field.createEnabled !== false && '新增',
      field.editEnabled !== false && '编辑',
      field.detailEnabled !== false && '详情',
    ]
      .filter(Boolean)
      .join(' · ') || '—'
  );
}

function fieldUsageDescription(field: DataModelField) {
  return (
    [
      field.queryEnabled && '查询',
      field.listEnabled !== false && '列表',
      field.createEnabled !== false && '新增',
      field.editEnabled !== false && '编辑',
      field.detailEnabled !== false && '详情',
    ]
      .filter(Boolean)
      .join('、') || '未用于运行页面'
  );
}

function fieldSourceLabel(source: string) {
  if (source === 'MODEL_ATTRIBUTE') return '基本信息';
  if (source === 'RECORD_SYSTEM') return '系统信息';
  return '业务字段';
}

// 弹窗保存后只刷新当前定义列表，保持其查询、分页、排序和列偏好。
async function load() {
  await definitionList.value?.reload();
}
const managementConfig = computed(() =>
  definitionCrudConfig({
    context: () => metadataContext.value,
    ownerAllowed: canChooseOwner.value,
    onSaved: (model) => {
      if (canDesign({ status: model.status })) startGuide(model, true);
    },
    scopes: availableScopes.value,
    rowActions: [
      {
        label: '设计',
        displayKey: 'resumeBuilder',
        visible: canDesign,
        permission: buildApiMethodPermissions(dataModelService, 'saveFields'),
        successMessage: false,
        reloadAfterAction: false,
        handler: async (row) => {
          const draft = await design(String(row.key));
          if (draft) startGuide(draft, true);
        },
      },
      {
        label: '提交审核',
        displayKey: 'submit',
        permission: buildApiMethodPermissions(dataModelService, 'submit'),
        visible: (row) => row.status === 'Draft',
        successMessage: false,
        reloadAfterAction: false,
        handler: (row) => submit(row as DataModelDefinition),
      },
      {
        label: '审核',
        displayKey: 'review',
        permission: buildApiMethodPermissions(dataModelService, 'approve'),
        visible: (row) => row.status === 'Review' && allowed('getDefinition'),
        successMessage: false,
        reloadAfterAction: false,
        handler: (row) => openReview(String(row.key)),
      },
      {
        label: '发布上线',
        displayKey: 'online',
        loading: 'modelVersion',
        permission: buildApiMethodPermissions(dataModelService, 'online'),
        visible: (row) =>
          canOnline(row as DataModelDefinition) &&
          allowed('versions') &&
          (Number(row.latestVersion) > 1 ||
            (Number(row.latestVersion) > 0 && !row.onlineVersion)),
        successMessage: false,
        reloadAfterAction: false,
        handler: (row) => publish(row as DataModelDefinition),
      },
      {
        label: '下线',
        displayKey: 'offline',
        loading: 'modelVersion',
        permission: buildApiMethodPermissions(dataModelService, 'offline'),
        visible: (row) => !!row.onlineVersion,
        confirmText:
          '下线后将暂停此模型的业务访问，保留全部版本和记录。确认下线吗？',
        successMessage: false,
        reloadAfterAction: false,
        handler: (row) => offline(row as DataModelDefinition),
      },
      {
        label: '历史版本',
        displayKey: 'versions',
        permission: buildApiMethodPermissions(dataModelService, 'versions'),
        successMessage: false,
        reloadAfterAction: false,
        handler: (row) => history(row as DataModelDefinition),
      },
      {
        label: '页面预览',
        displayKey: 'previewPage',
        permission: buildApiMethodPermissions(
          dataModelService,
          'getDefinition',
        ),
        successMessage: false,
        reloadAfterAction: false,
        handler: async (row) => {
          const scope = metadataContext.value;
          const detail = await dataModelService.getDefinition(String(row.key));
          if (scope !== metadataContext.value) return;
          snapshotLabel.value = undefined;
          snapshot.value = detail;
        },
      },
      {
        label: '复制',
        displayKey: 'copyStructure',
        permission: buildApiMethodPermissions(dataModelService, 'save'),
        visible: () => allowed('getDefinition') && allowed('saveFields'),
        successMessage: false,
        reloadAfterAction: false,
        handler: async (row) => startGuide(row as DataModelDefinition),
      },
      {
        label: '字段管理',
        displayKey: 'fields',
        visible: canDesign,
        successMessage: false,
        reloadAfterAction: false,
        permission: buildApiMethodPermissions(dataModelService, 'saveFields'),
        handler: (row) => openFields(row as DataModelDefinition),
      },
      {
        label: '操作设置',
        displayKey: 'operations',
        successMessage: false,
        reloadAfterAction: false,
        permission: buildApiMethodPermissions(
          dataModelService,
          'getDefinition',
        ),
        handler: (row) => openOperations(row as DataModelDefinition),
      },
      {
        label: '检查变更',
        displayKey: 'structure',
        successMessage: false,
        reloadAfterAction: false,
        permission: buildApiMethodPermissions(dataModelService, 'preview'),
        handler: (row) => openPreview(row as DataModelDefinition),
      },
      {
        label: '升级字段命名',
        displayKey: 'migrateNaming',
        successMessage: false,
        reloadAfterAction: false,
        permission: buildApiMethodPermissions(
          dataModelService,
          'migrateNaming',
        ),
        visible: (row) => row.requiresNamingMigration === true,
        handler: async (row) => {
          namingPreview.value = undefined;
          namingOpen.value = true;
          namingPreview.value = await dataModelService.previewNamingMigration(
            row.key,
          );
        },
      },
      {
        label: '添加到菜单',
        displayKey: 'generate',
        successMessage: false,
        visible: (row) =>
          !row.requiresNamingMigration &&
          row.enabled === true &&
          Number(row.onlineVersion) > 0 &&
          canGenerateMenu(),
        permission: buildApiMethodPermissions(dataModelService, 'generateMenu'),
        handler: (row) => generateMenu(row as DataModelDefinition),
      },
      {
        label: '删除定义',
        displayKey: 'deleteDefinition',
        visible: (row) => row.status !== 'Review' && !row.onlineVersion,
        permission: buildApiMethodPermissions(dataModelService, 'deleteModel'),
        confirmText: '仅当数据表尚未创建或表内没有记录时才能删除，确定继续吗？',
        handler: (row) => deleteDefinition(row as DataModelDefinition),
      },
      {
        label: '启用/禁用',
        displayKey: 'enabled',
        visible: (row) => row.status !== 'Review',
        rowLabel: (row) => (row.enabled ? '停用模型' : '启用模型'),
        permission: buildApiMethodPermissions(
          dataModelService,
          'setModelEnabled',
        ),
        confirmText: '确定调整该模型的启用状态吗？',
        handler: (row) => toggleModelEnabled(row as DataModelDefinition),
      },
    ],
  }),
);

function newField(): DataModelField {
  const used = new Set(
    fieldsDraft.value?.fields.flatMap(({ key, name }) => [key, name]),
  );
  let identifier: string;
  do {
    const bytes = crypto.getRandomValues(new Uint32Array(2));
    identifier = 'field_' + Array.from(bytes, (n) => n.toString(36)).join('');
  } while (used.has(identifier));
  return withFieldUsageDefaults({
    key: identifier,
    name: identifier,
    title: '',
    type: 'STRING',
    nullable: true,
    length: 255,
  });
}

function setFieldType(
  field: DataModelField,
  type: DataModelField['type'] | 'RELATION',
) {
  if (!['STRING', 'INTEGER', 'BIG_INTEGER', 'UUID'].includes(type))
    field.uniqueValue = false;
  if (type === 'RELATION') {
    field.type = 'TEXT';
    field.relation = { target: 'USER', label: 'name' };
    field.defaultValue = undefined;
    field.optionSource = undefined;
    field.optionRef = undefined;
    field.options = undefined;
    field.queryOperators = ['EQ'];
    rowOptionError.value = '';
    return;
  }
  field.relation = undefined;
  field.type = type;
  if (type === 'STRING') field.length ??= 255;
  if (type === 'DECIMAL' || type === 'MONEY') {
    field.precision ??= 38;
    field.scale ??= type === 'MONEY' ? 2 : 6;
  }
  field.queryOperators = (field.queryOperators || []).filter((operator) =>
    allowedQueryOperators(type).includes(operator),
  );
  if (type === 'JSON') field.queryEnabled = false;
}

function populateFields(latest: DataModelDefinition) {
  fieldModel.value = latest;
  if (!Number.isInteger(latest.version)) throw new Error('缺少定义版本');
  includeNew.value = true;
  savedFieldKeys.value = new Set(
    (latest.fields || []).map((field) => field.key),
  );
  fieldsDraft.value = {
    key: latest.key,
    expectedVersion: Number(latest.version),
    fields: (latest.fields || []).map((field) =>
      withFieldUsageDefaults(cloneDataModelDto(field)),
    ),
    permissionGroups: (latest.permissionGroups || []).map((group) =>
      cloneDataModelDto(group),
    ),
  };
  systemFields.value = cloneDataModelDto(latest.systemFields || []);
}

async function openFields(model: DataModelDefinition) {
  if (!allowed('saveFields') || !allowed('getDefinition')) return;
  try {
    const latest = await design(model.key);
    if (!latest) return;
    populateFields(latest);
    fieldSourceFilter.value = 'BUSINESS';
    fieldsOpen.value = true;
    void loadConfidentialLevels();
  } catch (error_) {
    notifyApiErrorOnce(error_);
  }
}

async function loadConfidentialLevels() {
  try {
    const options = await confidentialLevelOptionsLoader();
    confidentialOptions.value = confidentialLevelOptions(options);
  } catch {
    confidentialOptions.value = [];
  }
}

async function openOperations(model: DataModelDefinition) {
  if (!allowed('getDefinition')) return;
  operationModel.value = undefined;
  operationsLoading.value = true;
  try {
    const scope = metadataContext.value;
    const selected =
      allowed('saveOperations') && model.status !== 'Review'
        ? await design(model.key)
        : await dataModelService.getDefinition(model.key);
    if (!selected || scope !== metadataContext.value) return;
    operationModel.value = selected;
    operationsOpen.value = true;
  } catch (error_) {
    notifyApiErrorOnce(error_);
  } finally {
    operationsLoading.value = false;
  }
}

function validateFields(model: SaveDataModelFieldsInput): string | undefined {
  const groupKeys = new Set<string>();
  for (const group of model.permissionGroups || []) {
    if (
      !/^[a-z][a-z0-9_]{0,47}$/.test(group.key) ||
      !group.title.trim() ||
      group.title.length > 128 ||
      (group.description?.length || 0) > 2000 ||
      !Number.isInteger(group.confidentialLevel)
    )
      return `数据权限组 ${group.key || '未命名'} 的标识、标题或机密级别无效`;
    if (groupKeys.has(group.key)) return `数据权限组 ${group.key} 重复`;
    groupKeys.add(group.key);
  }
  const names = new Set<string>();
  const keys = new Set<string>();
  if (!validLinks(model.fields))
    return '关联条件引用了已移除的字段，或字段之间互相依赖';
  for (const field of model.fields) {
    const link = field.relation;
    if (
      link &&
      (!link.label ||
        (link.target === 'MODEL' && !link.model) ||
        !checkRule(link.rule))
    )
      return '请补全关联对象、显示内容和筛选条件';
    if (!/^[a-z][a-z0-9_]{0,47}$/.test(field.key))
      return `字段 ${field.title || field.name || '未命名'} 的稳定标识不合法`;
    if (!/^[a-z]\w{0,47}$/.test(field.name))
      return `字段 ${field.title || field.name || '未命名'} 的名称不合法`;
    if (reservedModelFieldNames.has(field.name))
      return `字段 ${field.name} 是系统固定属性，不能作为业务字段`;
    if (field.permissionGroupKey && !groupKeys.has(field.permissionGroupKey))
      return `字段 ${field.name} 引用了不存在的数据权限组`;
    if (!field.title.trim()) return `请填写字段 ${field.name} 的标题`;
    if (keys.has(field.key)) return `字段标识 ${field.key} 重复`;
    if (names.has(field.name)) return `字段 ${field.name} 重复`;
    keys.add(field.key);
    names.add(field.name);
    const fixedOptionError = validateFixedOptions(field);
    if (fixedOptionError) return `字段 ${field.name}：${fixedOptionError}`;
    if (field.optionSource === 'DICT' && !field.optionRef?.trim())
      return `字段 ${field.name} 请选择字典`;
    if (
      !field.nullable &&
      field.createEnabled === false &&
      (field.defaultValue === undefined || field.defaultValue === null)
    )
      return `字段 ${field.name} 不可空且不在新增表单展示，必须提供默认值`;
    if (
      field.queryEnabled &&
      (!field.queryOperators?.length ||
        field.queryOperators.some(
          (operator) => !allowedQueryOperators(field.type).includes(operator),
        ))
    )
      return `字段 ${field.name} 的查询操作符与类型不匹配`;
  }
  return undefined;
}

function groupTitle(key?: null | string) {
  return key
    ? fieldsDraft.value?.permissionGroups?.find((group) => group.key === key)
        ?.title || key
    : '未分组';
}

function editGroup(index = -1) {
  if (!fieldsDraft.value) return;
  groupIndex.value = index;
  const current = fieldsDraft.value.permissionGroups?.[index];
  groupDraft.value = current
    ? cloneDataModelDto(current)
    : {
        key: '',
        title: '',
        description: '',
        confidentialLevel: confidentialOptions.value[0]?.value ?? 0,
      };
  groupEditorOpen.value = true;
}

function saveGroup() {
  if (!groupDraft.value || !fieldsDraft.value) return;
  const draft = groupDraft.value;
  if (
    !/^[a-z][a-z0-9_]{0,47}$/.test(draft.key) ||
    !draft.title.trim() ||
    draft.title.length > 128 ||
    (draft.description?.length || 0) > 2000 ||
    !confidentialOptions.value.some(
      (item) => item.value === draft.confidentialLevel,
    )
  ) {
    message.error('请填写合法分组标识、标题并选择机密级别');
    return;
  }
  const groups = [...(fieldsDraft.value.permissionGroups || [])];
  if (
    groups.some(
      (group, index) => index !== groupIndex.value && group.key === draft.key,
    )
  ) {
    message.error('数据权限组标识重复');
    return;
  }
  if (groupIndex.value < 0) groups.push(cloneDataModelDto(draft));
  else groups[groupIndex.value] = cloneDataModelDto(draft);
  fieldsDraft.value.permissionGroups = groups;
  if (groupIndex.value < 0 && rowEditorOpen.value && rowDraft.value)
    rowDraft.value.permissionGroupKey = draft.key;
  groupEditorOpen.value = false;
}

function removeGroup(index: number) {
  if (!fieldsDraft.value?.permissionGroups) return;
  const key = fieldsDraft.value.permissionGroups[index]?.key;
  if (
    fieldsDraft.value.fields.some((field) => field.permissionGroupKey === key)
  ) {
    message.error('该权限组仍被业务字段使用，请先调整字段分组');
    return;
  }
  fieldsDraft.value.permissionGroups.splice(index, 1);
}

function editField(index = -1) {
  if (!fieldsDraft.value) return;
  const candidate = index < 0 ? newField() : fieldsDraft.value.fields[index];
  if (!candidate) return;
  identifierLocked.value = savedFieldKeys.value.has(candidate.key);
  rowIndex.value = index;
  rowDraft.value = cloneDataModelDto(candidate);
  rowOptionText.value = JSON.stringify(rowDraft.value.options || [], null, 2);
  rowOptionError.value = '';
  rowEditorOpen.value = true;
  if (rowDraft.value.optionSource === 'DICT') void loadDictionaries();
}

// 字典列表与详情均由当前登录身份访问；切换弹窗时丢弃过期响应。
async function loadDictionaries(search = '') {
  const version = ++dictionaryLoadVersion;
  dictionaryLoading.value = true;
  dictionaryError.value = '';
  try {
    const query = {
      enable: true,
      pageIndex: 1,
      pageSize: 200,
    };
    const results = (await Promise.all([
      dictService.list({
        ...query,
        ...(search ? { containsName: search } : {}),
      }),
      ...(search ? [dictService.list({ ...query, code: search })] : []),
    ])) as Array<{
      items?: Array<{ code: string; enable?: boolean; name?: string }>;
    }>;
    if (version !== dictionaryLoadVersion) return;
    const available = new Map<string, { label: string; value: string }>();
    for (const result of results)
      for (const item of result.items || [])
        if (item.enable !== false && item.code)
          available.set(item.code, {
            value: item.code,
            label: `${item.name || item.code}（${item.code}）`,
          });
    dictionaryCandidates.value = [...available.values()];
    if (rowDraft.value?.optionSource === 'DICT' && rowDraft.value.optionRef)
      await loadDictionaryItems(rowDraft.value.optionRef, version);
  } catch {
    if (version === dictionaryLoadVersion) {
      dictionaryCandidates.value = [];
      dictionaryItems.value = [];
      dictionaryError.value = '字典候选读取失败，请检查字典查询权限后重试';
    }
  } finally {
    if (version === dictionaryLoadVersion) dictionaryLoading.value = false;
  }
}

async function loadDictionaryItems(
  code: string,
  version = dictionaryLoadVersion,
) {
  dictionaryItems.value = [];
  if (!code) return;
  try {
    const detail = (await dictService.retrieveByCode({ code })) as {
      code?: string;
      itemList?: Array<{ code: string; disabled?: boolean; name: string }>;
      name?: string;
    };
    if (version !== dictionaryLoadVersion || rowDraft.value?.optionRef !== code)
      return;
    dictionaryItems.value = (detail.itemList || []).filter(
      (item) => !item.disabled,
    );
    if (!dictionaryCandidates.value.some((item) => item.value === code))
      dictionaryCandidates.value.push({
        value: code,
        label: `${detail.name || code}（${code}）`,
      });
    dictionaryError.value = '';
  } catch {
    if (version === dictionaryLoadVersion) {
      dictionaryError.value = `字典 ${code} 不可访问或未启用`;
    }
  }
}

function changeOptionSource(source?: DataModelField['optionSource']) {
  if (!rowDraft.value) return;
  rowDraft.value.optionSource = source;
  rowDraft.value.optionRef = undefined;
  rowDraft.value.options = undefined;
  rowOptionText.value = '[]';
  rowOptionError.value = '';
  dictionaryItems.value = [];
  dictionaryError.value = '';
  if (source === 'DICT') void loadDictionaries();
}

function setFixedOptions(text: string) {
  if (!rowDraft.value) return;
  rowOptionText.value = text;
  try {
    const parsed: unknown = JSON.parse(text);
    if (
      !Array.isArray(parsed) ||
      !parsed.every(
        (item) =>
          item &&
          typeof item === 'object' &&
          ['boolean', 'number', 'string'].includes(typeof item.value) &&
          typeof item.label === 'string' &&
          item.label.trim(),
      )
    ) {
      throw new Error('选项格式无效');
    }
    rowDraft.value.options = parsed;
    rowOptionError.value = '';
  } catch {
    rowOptionError.value = '固定选项必须是有效的 value/label 数组';
  }
}

function saveFieldRow() {
  if (!rowDraft.value || !fieldsDraft.value) return;
  if (rowDraft.value.optionSource === 'DICT' && dictionaryError.value) {
    message.error(dictionaryError.value);
    return;
  }
  if (rowOptionError.value) {
    message.error(rowOptionError.value);
    return;
  }
  if (!rowDraft.value.title.trim()) {
    message.error('请填写显示名称，例如采购物品');
    return;
  }
  const nextFields = upsertBusinessField(
    fieldsDraft.value.fields,
    rowIndex.value,
    rowDraft.value,
  );
  const problem = validateFields({ ...fieldsDraft.value, fields: nextFields });
  if (problem) {
    message.error(problem);
    return;
  }
  fieldsDraft.value.fields = nextFields;
  rowEditorOpen.value = false;
}

function removeField(index: number) {
  if (!fieldsDraft.value) return;
  fieldsDraft.value.fields = removeBusinessField(
    fieldsDraft.value.fields,
    index,
  );
}

async function saveFields(send = false) {
  if (
    fieldsSaving.value ||
    !fieldsDraft.value ||
    !fieldModel.value ||
    !allowed('saveFields')
  )
    return;
  const problem = validateFields(fieldsDraft.value);
  if (problem) {
    message.error(problem);
    return;
  }
  fieldsSaving.value = true;
  try {
    const request = fieldSaveRequest(fieldsDraft.value);
    if (newFields.value.length) request.includeNewFields = includeNew.value;
    if (send) {
      await submit(fieldModel.value, (changeNote) =>
        dataModelService.saveFields({ ...request, changeNote }),
      );
      return;
    }
    const scope = metadataContext.value;
    const saved = await dataModelService.saveFields(request);
    if (scope !== metadataContext.value) return;
    populateFields(saved);
    revision.value++;
    message.success('业务字段已保存到草稿');
    await load();
  } catch (error_) {
    notifyApiErrorOnce(error_);
  } finally {
    fieldsSaving.value = false;
  }
}

async function toggleModelEnabled(model: DataModelDefinition) {
  if (model.status === 'Review' || !allowed('setModelEnabled')) return;
  try {
    await dataModelService.setModelEnabled(model.key, model.enabled !== true);
    message.success(model.enabled ? '模型已禁用' : '模型已启用');
    await load();
  } catch (error_) {
    notifyApiErrorOnce(error_);
  }
}

async function generateMenu(model: DataModelDefinition) {
  if (!canGenerateMenu() || model.enabled !== true || !model.onlineVersion)
    return;
  generatingMenu.value = model.key;
  try {
    await dataModelService.generateMenu(model.key);
    guideOpen.value = false;
    menuReady.value = model;
  } catch (error_) {
    notifyApiErrorOnce(error_);
  } finally {
    generatingMenu.value = undefined;
  }
}
async function finishMenu() {
  menuReady.value = undefined;
  try {
    useAccessStore().setIsAccessChecked(false);
    await router.replace(router.currentRoute.value.fullPath);
    await useTabbarStore().invalidateCachedRouteViews(router);
    message.success('已添加到菜单，导航已刷新');
  } catch {
    message.warning('已添加到菜单，导航暂未刷新，请刷新当前页面');
  }
}

async function deleteDefinition(model: DataModelDefinition) {
  if (!allowed('deleteModel')) return;
  if (!Number.isInteger(model.version) || Number(model.version) < 1) {
    message.error('定义版本缺失，请刷新列表后重试');
    return;
  }
  try {
    await dataModelService.deleteModel(model.key, Number(model.version));
  } catch (error) {
    notifyApiErrorOnce(error);
    return;
  }
  let navigationUpdated = true;
  try {
    await load();
  } catch {
    navigationUpdated = false;
  }
  try {
    useAccessStore().setIsAccessChecked(false);
    await router.replace(router.currentRoute.value.fullPath);
    await useTabbarStore().invalidateCachedRouteViews(router);
  } catch {
    navigationUpdated = false;
  }
  if (navigationUpdated) message.success('定义已删除，关联菜单已移除');
  else message.warning('定义已删除，请刷新页面以更新列表和导航');
}

async function openPreview(model: DataModelDefinition) {
  if (!allowed('preview')) return;
  preview.value = undefined;
  current.value = model;
  previewOpen.value = true;
  try {
    preview.value = await dataModelService.preview(model.key);
  } catch (error_) {
    notifyApiErrorOnce(error_);
  }
}

async function migrateNaming() {
  const checked = namingPreview.value;
  if (!checked || checked.risks.length > 0 || !allowed('migrateNaming')) return;
  namingBusy.value = true;
  try {
    await dataModelService.migrateNaming(
      checked.key,
      checked.definitionVersion,
      checked.fingerprint,
    );
    namingOpen.value = false;
    message.success('字段命名已升级');
    await load();
  } catch (error_) {
    notifyApiErrorOnce(error_);
  } finally {
    namingBusy.value = false;
  }
}

// 真实身份与权限范围变化时清理弹窗内旧定义；同主体凭据续期不触发此上下文。
watch(metadataContext, () => {
  guideOpen.value = false;
  guideSource.value = undefined;
  resetVersions();
  fieldModel.value = undefined;
  menuReady.value = undefined;
  // 身份切换后旧租户的字典候选与在途响应均不可复用。
  dictionaryLoadVersion++;
  dictionaryCandidates.value = [];
  dictionaryItems.value = [];
  dictionaryLoading.value = false;
  dictionaryError.value = '';
  namingOpen.value = false;
  namingPreview.value = undefined;
  fieldsOpen.value = false;
  rowEditorOpen.value = false;
  groupEditorOpen.value = false;
  operationsOpen.value = false;
  previewOpen.value = false;
  fieldsDraft.value = undefined;
  operationModel.value = undefined;
  current.value = undefined;
});
</script>

<template>
  <DesignVersionDialogs ref="dialogs" />
  <DynamicCrudPage
    :key="metadataContext"
    ref="definitionList"
    :config="managementConfig"
  >
    <template #toolbar-extra>
      <Button
        v-if="
          allowed('save') && allowed('saveFields') && allowed('getDefinition')
        "
        @click="startGuide()"
        >引导创建</Button
      >
    </template>
    <template #row-actions="{ record }">
      <RouterLink
        v-if="
          record.enabled &&
          Number(record.onlineVersion) > 0 &&
          !record.requiresNamingMigration
        "
        :to="{
          path: '/clob/V1/DataModelRecord',
          query: { modelKey: record.key },
        }"
      >
        打开页面
      </RouterLink>
    </template>
  </DynamicCrudPage>
  <Modal
    v-model:open="guideOpen"
    title="搭建业务页面"
    :width="designModalWidth('57.5rem')"
    :footer="null"
    :mask-closable="false"
  >
    <BuildGuide
      v-if="guideOpen"
      :revision="revision"
      :source="guideSource"
      :resume="resumeGuide"
      :scopes="availableScopes"
      :can-preview="allowed('preview')"
      :can-history="allowed('versions')"
      :can-submit="allowed('submit')"
      :can-configure="allowed('saveOperations')"
      @fields="openFields"
      @operations="openOperations"
      @preview="openPreview"
      @history="history"
      @submit="submit"
      @saved="load"
      @close="guideOpen = false"
    />
  </Modal>
  <Modal
    :open="!!snapshot"
    :title="`${snapshot?.title} · ${snapshotLabel || '页面预览'}`"
    :width="designModalWidth('60rem')"
    :footer="null"
    @cancel="snapshot = undefined"
  >
    <ModelSnapshot v-if="snapshot" :model="snapshot" />
  </Modal>
  <Modal
    :open="!!reviewing"
    :title="`${reviewing?.title} · 审核`"
    :width="designModalWidth('60rem')"
    :mask-closable="false"
    :closable="!reviewBusy"
    :keyboard="!reviewBusy"
    @cancel="reviewing = undefined"
  >
    <ModelSnapshot v-if="reviewing" :model="reviewing" />
    <Form
      layout="vertical"
      name="modelReview"
      id="data-model-review"
      data-form-id="data-model-review"
      data-form-name="模型审核"
    >
      <Form.Item label="审核描述">
        <Input.TextArea
          v-model:value="opinion"
          :disabled="reviewBusy"
          :maxlength="1000"
          placeholder="打回时请填写原因"
        />
      </Form.Item>
    </Form>
    <template #footer>
      <Button :disabled="reviewBusy" @click="reviewing = undefined"
        >取消</Button
      >
      <Button
        v-if="allowed('reject')"
        danger
        :disabled="reviewBusy"
        @click="review('reject')"
        >打回</Button
      >
      <Button
        v-if="allowed('approve')"
        :disabled="reviewBusy"
        @click="review('approve')"
        >审核通过</Button
      >
      <Button
        v-if="reviewing && canOnline(reviewing) && allowed('approveAndOnline')"
        type="primary"
        :loading="reviewBusy"
        @click="review('approveAndOnline')"
        >审核并上线</Button
      >
    </template>
  </Modal>
  <Modal
    width="32.5rem"
    :open="!!menuReady"
    title="菜单已添加"
    :footer="null"
    @cancel="finishMenu"
  >
    <PublishRoles
      v-if="menuReady"
      :model-key="menuReady.key"
      :title="menuReady.title"
    />
    <div class="mt-4 text-right">
      <Button @click="finishMenu">完成并刷新菜单</Button>
    </div>
  </Modal>

  <Modal
    v-model:open="namingOpen"
    title="升级字段命名"
    :width="designModalWidth('50rem')"
    :confirm-loading="namingBusy"
    :ok-button-props="{
      disabled: !namingPreview || namingPreview.risks.length > 0,
    }"
    ok-text="确认升级"
    @ok="migrateNaming"
  >
    <Spin :spinning="!namingPreview">
      <template v-if="namingPreview">
        <Alert
          type="info"
          message="升级会保留现有记录，完成后请重新打开数据页面。"
          class="mb-3"
        />
        <Alert
          v-for="risk in namingPreview.risks"
          :key="risk"
          type="error"
          :message="risk"
          class="mb-2"
        />
        <pre class="overflow-auto whitespace-pre-wrap">{{
          namingPreview.sql.join('\n')
        }}</pre>
      </template>
    </Spin>
  </Modal>

  <Modal
    v-model:open="fieldsOpen"
    title="模型字段管理"
    :width="designModalWidth('72.5rem')"
    :closable="!fieldsSaving"
    :keyboard="!fieldsSaving"
    :mask-closable="false"
  >
    <template #footer>
      <Button :disabled="fieldsSaving" @click="fieldsOpen = false">关闭</Button>
      <Button :loading="fieldsSaving" @click="saveFields()">保存草稿</Button>
      <Button
        v-if="allowed('submit')"
        type="primary"
        :disabled="fieldsSaving"
        @click="saveFields(true)"
        >保存并提审</Button
      >
    </template>
    <div v-if="fieldsDraft" :inert="fieldsSaving || undefined">
      <Alert
        type="info"
        show-icon
        class="mb-3"
        message="先添加需要填写的内容，例如采购物品、数量和金额。系统字段仅供查看。"
      />
      <div class="mb-3 flex flex-wrap items-center gap-3">
        <Button type="primary" @click="editField()">新增字段</Button>
        <Button
          v-if="fieldModel && allowed('versions')"
          @click="history(fieldModel)"
          >历史版本</Button
        >
        <span v-if="fieldModel?.baseVersion">
          基础版本 {{ formatVersionLabel(fieldModel.baseVersion, fieldModel.baseVersionAt) }}
        </span>
        <span v-if="fieldModel?.onlineVersion">
          当前线上 {{ formatVersionLabel(fieldModel.onlineVersion, fieldModel.onlineVersionAt) }}
        </span>
        <span v-if="fieldModel?.rejectionReason"
          >打回原因：{{ fieldModel.rejectionReason }}</span
        >
      </div>
      <div v-if="newFields.length" class="mb-3">
        <Switch v-model:checked="includeNew" /> 按所选用途将新增字段加入标准操作
        <p>
          {{
            newFields.map((f) => f.title).join('、')
          }}。已有组合查询需要在操作设置中手动添加条件。自定义操作保持原样。
        </p>
      </div>
      <Collapse class="mb-3">
        <Collapse.Panel key="permission-groups" header="数据权限组">
          <div class="mb-2">
            <Button @click="editGroup()">新建权限组</Button>
          </div>
          <Table
            :columns="groupColumns"
            :data-source="fieldsDraft.permissionGroups || []"
            row-key="key"
            size="small"
            :pagination="false"
          >
            <template #bodyCell="{ column, index }">
              <template v-if="column.key === 'groupActions'">
                <Button type="link" @click="editGroup(index)">编辑</Button>
                <Popconfirm
                  title="移除该权限组？仍被字段引用时会拒绝。"
                  @confirm="removeGroup(index)"
                >
                  <Button danger type="link">移除</Button>
                </Popconfirm>
              </template>
            </template>
          </Table>
        </Collapse.Panel>
      </Collapse>
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span>字段来源</span>
          <Select
            v-bind="selectViewport.select"
            v-model:value="fieldSourceFilter"
            class="w-44"
            :options="[
              { label: '业务字段', value: 'BUSINESS' },
              { label: '全部字段', value: 'ALL' },
              { label: '基本信息', value: 'MODEL_ATTRIBUTE' },
              { label: '系统信息', value: 'RECORD_SYSTEM' },
            ]"
          />
          <span class="text-gray-500">
            业务字段 {{ fieldsDraft.fields.length }} 项
          </span>
        </div>
        <span
          >保存后请检查“操作设置”中各项操作是否包含新增字段，确认后提交审核。</span
        >
      </div>
      <Table
        :columns="fieldColumns"
        :data-source="fieldRows"
        row-key="key"
        class="data-model-field-table"
        :pagination="{ pageSize: 10, showSizeChanger: false }"
        :scroll="{ x: 1000 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'source'">
            <Tag :color="record.source === 'BUSINESS' ? 'blue' : 'default'">
              {{ fieldSourceLabel(record.source) }}
            </Tag>
          </template>
          <template v-else-if="column.key === 'type'">
            {{
              record.relation
                ? sources[record.relation.target as keyof typeof sources]
                : fieldTypes.find((item) => item.value === record.type)
                    ?.label || record.type
            }}
          </template>
          <template v-else-if="column.key === 'permissionGroup'">
            {{
              record.source === 'BUSINESS'
                ? groupTitle(record.permissionGroupKey)
                : '系统保护'
            }}
          </template>
          <template v-else-if="column.key === 'usage'">
            <span
              :title="
                record.source === 'BUSINESS'
                  ? fieldUsageDescription(record as DataModelField)
                  : '固定系统字段'
              "
            >
              {{
                record.source === 'BUSINESS'
                  ? fieldUsageSummary(record as DataModelField)
                  : '固定'
              }}
            </span>
          </template>
          <template v-else-if="column.key === 'fieldActions'">
            <Button
              v-if="record.source === 'BUSINESS'"
              type="link"
              @click="editField(Number(record.businessIndex))"
            >
              编辑
            </Button>
            <span v-else class="text-gray-500">只读</span>
            <Popconfirm
              v-if="record.source === 'BUSINESS'"
              title="确定移除此字段吗？已保存的历史数据仍会保留。"
              @confirm="removeField(Number(record.businessIndex))"
            >
              <Button type="link" danger>删除</Button>
            </Popconfirm>
          </template>
        </template>
      </Table>
    </div>
  </Modal>

  <Modal
    v-model:open="rowEditorOpen"
    :title="rowIndex < 0 ? '新增业务字段' : '编辑业务字段'"
    :width="designModalWidth('60rem')"
    ok-text="确定"
    @ok="saveFieldRow"
  >
    <Form
      v-if="rowDraft"
      id="data-model-business-field-edit"
      name="dataModelBusinessFieldEdit"
      data-form-id="data-model-business-field-edit"
      data-form-name="编辑业务字段"
      layout="vertical"
    >
      <div
        class="grid gap-2"
        style="
          grid-template-columns: repeat(
            auto-fit,
            minmax(min(100%, 12.5rem), 1fr)
          );
        "
      >
        <Form.Item label="显示名称" required>
          <Input v-model:value="rowDraft.title" placeholder="例如采购物品" />
        </Form.Item>
        <Form.Item label="类型">
          <Select
            v-bind="selectViewport.select"
            :value="rowDraft.relation ? 'RELATION' : rowDraft.type"
            :options="fieldTypes"
            @change="
              (value) =>
                setFieldType(rowDraft!, value as DataModelField['type'])
            "
          />
        </Form.Item>
        <RelationEditor
          v-if="rowDraft.relation && fieldsDraft"
          :relation="rowDraft.relation"
          :model-key="fieldsDraft.key"
          :fields="fieldsDraft.fields.filter((_, i) => i !== rowIndex)"
          @change="rowDraft!.relation = $event"
        />
        <Form.Item label="允许留空">
          <Switch v-model:checked="rowDraft.nullable" />
        </Form.Item>
        <Form.Item
          v-if="
            ['STRING', 'INTEGER', 'BIG_INTEGER', 'UUID'].includes(rowDraft.type)
          "
          label="租户内唯一"
        >
          <Switch
            v-model:checked="rowDraft.uniqueValue"
            aria-label="租户内唯一"
          />
          <span class="ml-2 text-xs">非空值不得重复，生效后不能直接取消</span>
        </Form.Item>
        <Form.Item label="数据权限组">
          <div class="flex gap-2">
            <Select
              v-bind="selectViewport.select"
              :value="rowDraft.permissionGroupKey || undefined"
              allow-clear
              @update:value="
                (value) =>
                  (rowDraft!.permissionGroupKey =
                    typeof value === 'string' ? value : undefined)
              "
              :options="
                (fieldsDraft?.permissionGroups || []).map((group) => ({
                  label: group.title,
                  value: group.key,
                }))
              "
              placeholder="未分组，沿用当前操作权限"
              class="min-w-0 flex-1"
            />
            <Button @click="editGroup()">新建组</Button>
          </div>
        </Form.Item>
        <Form.Item label="列表展示">
          <Switch v-model:checked="rowDraft.listEnabled" />
        </Form.Item>
        <Form.Item label="新增表单">
          <Switch v-model:checked="rowDraft.createEnabled" />
        </Form.Item>
        <Form.Item label="编辑表单">
          <Switch v-model:checked="rowDraft.editEnabled" />
        </Form.Item>
        <Form.Item label="详情展示">
          <Switch v-model:checked="rowDraft.detailEnabled" />
        </Form.Item>
        <Form.Item label="允许查询">
          <Switch
            v-model:checked="rowDraft.queryEnabled"
            :disabled="rowDraft.type === 'JSON'"
            @update:checked="
              (value) => {
                if (value && !rowDraft?.queryOperators?.length)
                  rowDraft!.queryOperators = ['EQ'];
              }
            "
          />
        </Form.Item>
        <Form.Item
          v-if="rowDraft.queryEnabled && !rowDraft.relation"
          label="匹配方式"
        >
          <Select
            v-bind="selectViewport.select"
            v-model:value="rowDraft.queryOperators"
            mode="multiple"
            :options="
              allowedQueryOperators(rowDraft.type).map((operator) => ({
                label: queryOperatorLabels[operator],
                value: operator,
              }))
            "
          />
        </Form.Item>
        <Form.Item v-if="rowDraft.type === 'STRING'" label="长度">
          <InputNumber v-model:value="rowDraft.length" :min="1" />
        </Form.Item>
        <Form.Item
          v-if="rowDraft.type === 'DECIMAL' || rowDraft.type === 'MONEY'"
          label="总位数"
        >
          <InputNumber
            v-model:value="rowDraft.precision"
            :min="1"
            :max="1000"
          />
        </Form.Item>
        <Form.Item
          v-if="rowDraft.type === 'DECIMAL' || rowDraft.type === 'MONEY'"
          label="小数位"
        >
          <InputNumber v-model:value="rowDraft.scale" :min="0" />
        </Form.Item>
        <Form.Item v-if="!rowDraft.relation" label="默认值">
          <Switch
            v-if="rowDraft.type === 'BOOLEAN'"
            :checked="rowDraft.defaultValue === true"
            @update:checked="rowDraft.defaultValue = $event"
          />
          <InputNumber
            v-else-if="rowDraft.type === 'INTEGER'"
            :value="
              typeof rowDraft.defaultValue === 'number'
                ? rowDraft.defaultValue
                : undefined
            "
            @update:value="rowDraft.defaultValue = $event ?? undefined"
          />
          <Input
            v-else
            :value="
              rowDraft.defaultValue == null ? '' : String(rowDraft.defaultValue)
            "
            @update:value="rowDraft.defaultValue = $event || undefined"
          />
        </Form.Item>
        <Form.Item v-if="!rowDraft.relation" label="选项来源">
          <Select
            v-bind="selectViewport.select"
            :value="rowDraft.optionSource"
            allow-clear
            :options="[
              { value: 'FIXED', label: '固定选项' },
              { value: 'ENUM', label: '枚举' },
              { value: 'DICT', label: '字典' },
            ]"
            @update:value="
              (value) =>
                changeOptionSource(value as DataModelField['optionSource'])
            "
          />
        </Form.Item>
        <Form.Item v-if="rowDraft.optionSource === 'DICT'" label="字典编码">
          <Select
            v-bind="selectViewport.select"
            v-model:value="rowDraft.optionRef"
            show-search
            :filter-option="false"
            :loading="dictionaryLoading"
            :options="dictionaryCandidates"
            placeholder="选择当前可访问的启用字典"
            @search="loadDictionaries"
            @update:value="(code) => loadDictionaryItems(String(code || ''))"
          />
          <Button
            type="link"
            :loading="dictionaryLoading"
            @click="() => loadDictionaries()"
          >
            刷新字典
          </Button>
          <div v-if="dictionaryError" class="text-red-600">
            {{ dictionaryError }}
          </div>
          <div v-else-if="rowDraft.optionRef && dictionaryItems.length > 0">
            可选值：{{
              dictionaryItems
                .map((item) => `${item.name}（${item.code}）`)
                .join('、')
            }}
          </div>
        </Form.Item>
        <Form.Item v-if="rowDraft.optionSource === 'ENUM'" label="枚举引用">
          <Input v-model:value="rowDraft.optionRef" />
        </Form.Item>
        <Form.Item class="col-span-full" label="描述">
          <Input v-model:value="rowDraft.description" />
        </Form.Item>
      </div>
      <details :key="rowIndex" class="mb-3">
        <summary class="cursor-pointer">高级设置（系统对接）</summary>
        <p class="my-2">系统自动填写，保存草稿后两项均不能修改。</p>
        <Form.Item
          label="稳定字段标识"
          extra="小写字母开头，可包含小写字母、数字和下划线，最多 48 位"
        >
          <Input v-model:value="rowDraft.key" :disabled="identifierLocked" />
        </Form.Item>
        <Form.Item
          label="字段名"
          extra="小写字母开头，可包含字母、数字和下划线，最多 48 位"
        >
          <Input v-model:value="rowDraft.name" :disabled="identifierLocked" />
        </Form.Item>
      </details>
      <Form.Item v-if="rowDraft.optionSource === 'FIXED'" label="固定选项">
        <p>
          填写要显示的文字，保存值由系统生成。已有数据使用的值请勿随意更改。
        </p>
        <div
          v-for="(item, i) in rowDraft.options"
          :key="i"
          class="my-2 flex flex-wrap gap-2"
        >
          <Input
            v-model:value="item.label"
            class="min-w-40 flex-1"
            placeholder="显示名称，例如待审核"
            :maxlength="128"
          />
          <Switch
            v-if="rowDraft.type === 'BOOLEAN'"
            :checked="item.value === true"
            checked-children="是"
            un-checked-children="否"
            @update:checked="(v) => (item.value = Boolean(v))"
          />
          <InputNumber
            v-else-if="rowDraft.type === 'INTEGER'"
            :value="Number(item.value)"
            :precision="0"
            @change="(v) => (item.value = v == null ? '' : Number(v))"
          />
          <Input
            v-else
            class="w-36"
            :value="String(item.value)"
            placeholder="保存值"
            @update:value="(v) => (item.value = v)"
          />
          <Button danger type="link" @click="rowDraft.options?.splice(i, 1)"
            >移除</Button
          >
        </div>
        <Button
          :disabled="
            (rowDraft.options?.length || 0) >=
            (rowDraft.type === 'BOOLEAN' ? 2 : 100)
          "
          @click="addOption(rowDraft)"
          >添加选项</Button
        >
        <details
          class="mt-3"
          @toggle="
            rowOptionText = JSON.stringify(rowDraft?.options || [], null, 2)
          "
        >
          <summary class="cursor-pointer">高级设置（批量编辑）</summary>
          <Input.TextArea
            :value="
              rowOptionError
                ? rowOptionText
                : JSON.stringify(rowDraft.options || [], null, 2)
            "
            :rows="5"
            @update:value="setFixedOptions"
          />
        </details>
        <div v-if="rowOptionError" class="text-red-600">
          {{ rowOptionError }}
        </div>
      </Form.Item>
    </Form>
  </Modal>

  <Modal
    v-model:open="groupEditorOpen"
    :title="groupIndex < 0 ? '新建数据权限组' : '编辑数据权限组'"
    :width="designModalWidth('40rem')"
    ok-text="确定"
    @ok="saveGroup"
  >
    <Form
      v-if="groupDraft"
      id="data-model-permission-group-edit"
      name="dataModelPermissionGroupEdit"
      data-form-id="data-model-permission-group-edit"
      data-form-name="编辑数据权限组"
      layout="vertical"
    >
      <Form.Item label="稳定标识" required>
        <Input v-model:value="groupDraft.key" :disabled="groupIndex >= 0" />
      </Form.Item>
      <Form.Item label="中文标题" required>
        <Input v-model:value="groupDraft.title" />
      </Form.Item>
      <Form.Item label="说明">
        <Input v-model:value="groupDraft.description" />
      </Form.Item>
      <Form.Item label="机密级别" required>
        <Select
          v-bind="selectViewport.select"
          v-model:value="groupDraft.confidentialLevel"
          :options="confidentialOptions"
          placeholder="选择现有 RBAC 机密级别"
        />
      </Form.Item>
    </Form>
  </Modal>

  <Modal
    v-model:open="previewOpen"
    title="检查变更"
    :width="designModalWidth('56.25rem')"
    :footer="null"
  >
    <template v-if="preview">
      <Alert
        :type="preview.risks.length > 0 ? 'warning' : 'info'"
        show-icon
        :message="
          preview.risks.length > 0
            ? '这些变更可能影响已有数据，暂时无法生效。请联系管理员处理下方问题。'
            : '结构检查通过。请提交审核，审核通过后可发布上线。'
        "
      />
      <p class="my-3">
        {{ current?.title }} ·
        {{
          preview.sql.length
            ? current?.syncedVersion
              ? '将调整已有表单的数据存储方式'
              : '首次生效后即可保存业务记录'
            : '无需调整数据存储方式'
        }}
        （共 {{ preview.sql.length }} 项变更）
      </p>
      <details class="mb-3">
        <summary class="cursor-pointer">查看技术详情</summary>
        <p class="break-all">
          结构指纹
          {{ preview.fingerprint }}
        </p>
        <pre class="max-h-80 overflow-auto rounded bg-gray-100 p-3">{{
          preview.sql.join('\n') || '无结构变化'
        }}</pre>
      </details>
      <ul>
        <li v-for="risk in preview.risks" :key="risk">{{ risk }}</li>
      </ul>
    </template>
  </Modal>
  <Modal
    v-model:open="operationsOpen"
    title="操作设置"
    :width="designModalWidth('71.875rem')"
    :footer="null"
  >
    <Spin :spinning="operationsLoading">
      <div v-if="operationModel" class="mb-3 flex flex-wrap items-center gap-3">
        <Button v-if="allowed('versions')" @click="history(operationModel)"
          >历史版本</Button
        >
        <span v-if="operationModel.baseVersion">
          基础版本 {{ formatVersionLabel(operationModel.baseVersion, operationModel.baseVersionAt) }}
        </span>
        <span v-if="operationModel.onlineVersion">
          当前线上 {{ formatVersionLabel(operationModel.onlineVersion, operationModel.onlineVersionAt) }}
        </span>
        <span v-if="operationModel.status === 'Review'">待审核，只读</span>
        <span v-if="operationModel.rejectionReason"
          >打回原因：{{ operationModel.rejectionReason }}</span
        >
      </div>
      <OperationsManager
        v-if="operationModel"
        :model="operationModel"
        :editable="
          operationModel.status === 'Draft' && allowed('saveOperations')
        "
        :submit="allowed('submit') ? submit : undefined"
        @saved="
          (model) => {
            revision++;
            operationModel = model;
            void load();
          }
        "
      />
      <details class="mt-5">
        <summary class="cursor-pointer">查看已生效的操作和对接信息</summary>
        <Alert
          type="info"
          show-icon
          class="mb-3"
          message="展开操作可查看对接信息。实际可用的操作取决于当前账号的权限。"
        />
        <Collapse v-if="operationModel?.operations?.length">
          <Collapse.Panel
            v-for="operation in operationModel.operations"
            :key="operation.code"
            :header="`${operation.title}（${operation.code}）`"
          >
            <Descriptions bordered :column="2" size="small">
              <Descriptions.Item label="状态">
                {{ operation.available ? '可用' : '不可用' }}
              </Descriptions.Item>
              <Descriptions.Item label="当前授权">
                {{ operation.authorized ? '已授权' : '未授权' }}
              </Descriptions.Item>
              <Descriptions.Item label="HTTP 方法">
                {{ operation.method }}
              </Descriptions.Item>
              <Descriptions.Item label="通用接口">
                {{ operation.path }}
              </Descriptions.Item>
              <Descriptions.Item label="权限表达式" :span="2">
                {{ operation.permissionExpr }}
              </Descriptions.Item>
            </Descriptions>
            <h4 class="my-3">请求参数</h4>
            <p v-if="operation.code === 'QUERY'" class="mb-2 text-gray-500">
              查询值通过固定参数名写入 queryValues，查询语义已在接口定义中固定。
            </p>
            <Table
              :columns="parameterColumns"
              :data-source="operation.requestParams"
              row-key="name"
              size="small"
              :pagination="false"
              :scroll="{ x: 1450 }"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'nullable'">
                  {{ record.nullable ? '是' : '否' }}
                </template>
                <template v-else-if="column.key === 'wirePath'">
                  {{ record.wirePath || record.name }}
                </template>
                <template v-else-if="column.key === 'serverManaged'">
                  {{ record.serverManaged ? '是' : '否' }}
                </template>
                <template v-else-if="column.key === 'controlledFilter'">
                  {{ record.controlledFilter ? '是' : '否' }}
                </template>
                <template v-else-if="column.key === 'operators'">
                  {{ record.operators?.join('、') || '—' }}
                </template>
                <template v-else-if="column.key === 'defaultValue'">
                  {{
                    record.defaultValue === undefined
                      ? '—'
                      : JSON.stringify(record.defaultValue)
                  }}
                </template>
                <template v-else-if="column.key === 'options'">
                  {{
                    record.options?.length
                      ? JSON.stringify(record.options)
                      : '—'
                  }}
                </template>
              </template>
            </Table>
            <h4 class="my-3">响应参数</h4>
            <Table
              :columns="parameterColumns"
              :data-source="operation.responseParams"
              row-key="name"
              size="small"
              :pagination="false"
              :scroll="{ x: 1450 }"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'nullable'">
                  {{ record.nullable ? '是' : '否' }}
                </template>
                <template v-else-if="column.key === 'wirePath'">
                  {{ record.wirePath || record.name }}
                </template>
                <template v-else-if="column.key === 'serverManaged'">
                  {{ record.serverManaged ? '是' : '否' }}
                </template>
                <template v-else-if="column.key === 'controlledFilter'">
                  {{ record.controlledFilter ? '是' : '否' }}
                </template>
                <template v-else-if="column.key === 'operators'">
                  {{ record.operators?.join('、') || '—' }}
                </template>
                <template v-else-if="column.key === 'defaultValue'">
                  {{
                    record.defaultValue === undefined
                      ? '—'
                      : JSON.stringify(record.defaultValue)
                  }}
                </template>
                <template v-else-if="column.key === 'options'">
                  {{
                    record.options?.length
                      ? JSON.stringify(record.options)
                      : '—'
                  }}
                </template>
              </template>
            </Table>
          </Collapse.Panel>
        </Collapse>
        <Alert
          v-else-if="!operationsLoading"
          type="info"
          message="尚无线上操作。正式版本上线后可查看对接信息。"
        />
      </details>
    </Spin>
  </Modal>
</template>

<style scoped>
.data-model-field-table :deep(.ant-table-thead > tr > th),
.data-model-field-table :deep(.ant-table-tbody > tr > td) {
  white-space: nowrap;
  vertical-align: middle;
}
</style>
