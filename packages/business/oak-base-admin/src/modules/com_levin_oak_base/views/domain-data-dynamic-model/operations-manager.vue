<script setup lang="ts">
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import type {
  DataModelActionType,
  DataModelContextVariable,
  DataModelDefinition,
  DataModelOperationDefinition,
  DataModelOperationParameter,
} from '../../api/data-model-service';
import type { EditableConditionNode } from '../data-model-record/condition-tree';

import { computed, ref, watch,defineAsyncComponent } from 'vue';
const ModelQueryEditor=defineAsyncComponent(()=>import('./model-query-editor.vue'));
const queryEditor=ref<{validate:()=>string|undefined}>();

import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import JsonEditorField from '@levin/admin-framework/framework-commons/shared/json-editor-field.vue';
import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Select,
  Switch,
  Table,
  Tag,
} from 'ant-design-vue';

import { dataModelService } from '../../api/data-model-service';
import QueryOutput from './query-output.vue';
import StandardQueryEditor from './standard-query-editor.vue';
import {
  buildConditionDefinition,
  newCondition,
} from '../data-model-record/condition-tree';
import { recordFailure } from '../data-model-record/record-errors';
import {
  serializeRecordValue,
  toDatetimeLocal,
} from '../data-model-record/record-fields';
import { cloneDataModelDto } from './field-table';
import { queryOperatorLabels } from './field-usage';
import {
  derivedQueryColumn,
  validateQueryInputMapping,
  withQueryMappingCandidate,
} from './query-input-mapping';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const props = defineProps<{
  editable: boolean;
  model: DataModelDefinition;
  submit?: (model: DataModelDefinition, save: (note: string) => Promise<DataModelDefinition>) => Promise<void>;
}>();
const emit = defineEmits<{ saved: [model: DataModelDefinition] }>();
const operations = ref<DataModelOperationDefinition[]>([]);
const saving = ref(false);
const editorOpen = ref(false);
const draft = ref<DataModelOperationDefinition>();
const conditionDraft = ref<EditableConditionNode>(newCondition('AND'));
const conditionEnabled = ref(false);
const hiddenRows = ref<
  { field: string; variable?: DataModelContextVariable }[]
>([]);
const visibleInputs = computed(() =>
  (draft.value?.queryInputs || []).filter(
    (input) => !hiddenRows.value.some((row) => row.field === input.field),
  ),
);
function queryIndex(index: number) {
  return draft.value!.queryInputs!.indexOf(visibleInputs.value[index]!);
}
const hiddenOptions = computed(() => {
  const options = [
    { value: 'tenantId', label: '归属租户', kind: 'tenant' },
    { value: 'orgId', label: '所属组织', kind: 'org' },
    { value: 'ownerId', label: '归属人', kind: 'user' },
    { value: 'creator', label: '创建人', kind: 'user' },
  ];
  for (const field of props.model.fields) {
    if (
      !field.queryEnabled ||
      !['STRING', 'TEXT'].includes(field.type) ||
      field.relation?.multiple
    )
      continue;
    if (field.relation && !['ORG', 'USER'].includes(field.relation.target))
      continue;
    options.push({
      value: field.name,
      label: field.title,
      kind: field.relation?.target.toLowerCase() || 'any',
    });
  }
  return options;
});
function variableOptions(field: string) {
  const kind = hiddenOptions.value.find((item) => item.value === field)?.kind;
  return [
    { value: 'authorizedOrgIds', label: '当前用户可访问的组织', kind: 'org' },
    { value: 'currentOrgId', label: '当前用户所属组织', kind: 'org' },
    { value: 'currentUserId', label: '当前用户', kind: 'user' },
    { value: 'currentTenantId', label: '当前租户', kind: 'tenant' },
  ].filter((option) => kind === 'any' || option.kind === kind);
}
function addHidden() {
  const first = hiddenOptions.value.find(
    (option) => !hiddenRows.value.some((row) => row.field === option.value),
  );
  if (first)
    hiddenRows.value.push({
      field: first.value,
      variable: variableOptions(first.value)[0]
        ?.value as DataModelContextVariable,
    });
}

const showQueryCodes = ref(false);
const hasCombination = ref(false);
// 固定条件仍然留在接口契约中，未提交前可取消。
function removeSystemInputs() {
  if (!draft.value || conditionEnabled.value || hasCombination.value) return;
  const removable = new Set(visibleInputs.value.filter(item => item.source === 'RECORD_SYSTEM').map(item=>item.key));
  draft.value.queryInputs = draft.value.queryInputs?.filter(item=>!removable.has(item.key));
}

function chooseQueryMode(combined: boolean) {
  if (combined && visibleInputs.value.length > 20 && !hasCombination.value) {
    message.warning('组合查询最多 20 项，请先移除不需要的查询条件');
    return;
  }
  if (combined && !hasCombination.value) {
    conditionDraft.value = {
      type: 'AND',
      children: visibleInputs.value.map(({ key }) => ({
        type: 'PARAM' as const,
        key,
      })),
    };
    hasCombination.value = true;
  }
  conditionEnabled.value = combined;
}
const editingIndex = ref(-1);
const customKey = ref('');
const assignments = ref<Array<{ field: string; value: unknown }>>([]);
const draftRowIds = new WeakMap<object, number>();
let nextDraftRowId = 0;
function draftRowKey(record: object): number {
  let id = draftRowIds.get(record);
  if (id === undefined) {
    id = ++nextDraftRowId;
    draftRowIds.set(record, id);
  }
  return id;
}
const invalidJson = ref<Record<string, boolean>>({});
const requestJson = ref('{}');
const responseJson = ref('{}');
const requestJsonTouched = ref(false);
const responseJsonTouched = ref(false);
const showIntegration = ref(false);
const columns = [
  { title: '操作名称', dataIndex: 'title' },
  { title: '动作标识', dataIndex: 'code' },
  { title: '分类', key: 'kind' },
  { title: '操作类型', key: 'actionType' },
  { title: 'HTTP 方法', key: 'httpMethod' },
  { title: '请求路径', key: 'requestPath' },
  { title: '适用范围', key: 'target' },
  { title: '启用', key: 'enabled' },
  { title: '操作', key: 'actions' },
];
const queryColumns = [
  { title: '内部名称', key: 'key', width: 180 },
  { title: '查询内容', key: 'field' },
  { title: '对应数据列', key: 'column', width: 170 },
  { title: '显示名称', key: 'title' },
  { title: '匹配方式', key: 'operator' },
  { title: '默认显示', key: 'visible' },
  { title: '操作', key: 'actions' },
];
const assignmentColumns = [
  { title: '业务字段', key: 'field' },
  { title: '固定值', key: 'value' },
  { title: '操作', key: 'actions' },
];
watch(
  [() => props.model.key, () => props.model.operationDefinitions],
  () => {
    operations.value = cloneDataModelDto(
      props.model.operationDefinitions || [],
    );
  },
  { immediate: true },
);

function isCustom(operation: DataModelOperationDefinition) {
  return (
    operation.classification === 'EXTENSION' ||
    (!operation.classification &&
      !operation.standardAction &&
      operation.code.startsWith('CUSTOM_'))
  );
}
function kindLabel(operation: DataModelOperationDefinition) {
  return isCustom(operation) ? '扩展' : '标准';
}
const actionTypeLabels: Record<DataModelActionType, string> = {
  QUERY: '查询',
  DETAIL: '详情',
  CREATE: '创建',
  UPDATE: '修改',
  DELETE: '删除',
  SET_ENABLED: '启停',
  EXTENSION_QUERY: '独立查询',
  EXTENSION_CREATE: '按预设新增',
  EXTENSION_UPDATE: '按预设修改',
  EXECUTE: '旧扩展动作',
};
function actionType(
  operation: DataModelOperationDefinition,
): DataModelActionType {
  // 旧扩展接口可能仍返回 CREATE、UPDATE 或 EXECUTE；按执行目标归一到新契约。
  if (isCustom(operation)) {
    if(operation.executionType==='QUERY_DATASET')return 'EXTENSION_QUERY';
    return operation.executionType === 'CREATE_RECORD' ||
      operation.target === 'OBJECT'
      ? 'EXTENSION_CREATE'
      : 'EXTENSION_UPDATE';
  }
  if (operation.actionType) return operation.actionType;
  if (operation.code === 'EDIT') return 'UPDATE';
  if (operation.code in actionTypeLabels)
    return operation.code as DataModelActionType;
  return 'UPDATE';
}
function runtimeOperation(operation: DataModelOperationDefinition) {
  return props.model.operations?.find((item) => item.code === operation.code);
}
function httpMethod(operation: DataModelOperationDefinition) {
  return (
    operation.httpMethod ||
    runtimeOperation(operation)?.httpMethod ||
    runtimeOperation(operation)?.method ||
    '同步后生成'
  );
}
function requestPath(operation: DataModelOperationDefinition) {
  return (
    operation.requestPath ||
    runtimeOperation(operation)?.requestPath ||
    runtimeOperation(operation)?.path ||
    '同步后生成'
  );
}
function contractJson(
  definition: Record<string, unknown> | undefined,
  fields: string[],
  queryInputs?: DataModelOperationDefinition['queryInputs'],
) {
  return JSON.stringify(
    {
      ...definition,
      fields,
      ...(queryInputs ? { queryInputs } : {}),
    },
    null,
    2,
  );
}
function parseContract(text: string, label: string) {
  try {
    const value: unknown = JSON.parse(text);
    if (!value || Array.isArray(value) || typeof value !== 'object')
      throw new Error('契约必须是 JSON 对象');
    const definition = value as Record<string, unknown>;
    if (
      !Array.isArray(definition.fields) ||
      !definition.fields.every((field) => typeof field === 'string')
    )
      throw new Error('fields 必须是字符串数组');
    return definition;
  } catch {
    message.error(`${label}必须是包含字符串 fields 数组的 JSON 对象`);
    return undefined;
  }
}
const requestCandidates = computed(() =>
  (draft.value?.requestFieldOptions || []).filter(
    (field) => !field.serverManaged && !field.readOnly,
  ),
);
const responseCandidates = computed(
  () => draft.value?.responseFieldOptions || [],
);
const queryCandidates = computed(() =>
  (draft.value?.queryInputOptions || []).filter(
    (input) => !hiddenRows.value.some((row) => row.field === input.field),
  ),
);
const assignmentCandidates = computed(() =>
  requestCandidates.value.filter((field) => field.source === 'BUSINESS'),
);
function fieldOptions(fields: DataModelOperationParameter[]) {
  return fields.map((field) => ({ value: field.name, label: field.title }));
}
function assignmentField(name: string) {
  return assignmentCandidates.value.find((field) => field.name === name);
}
function optionToken(value: unknown) {
  return `${typeof value}:${String(value)}`;
}

function edit(index: number) {
  const operation = operations.value[index];
  if (!operation || !props.editable) return;
  editingIndex.value = index;
  draft.value = cloneDataModelDto(operation);
  hiddenRows.value = Object.entries(operation.hiddenConditions || {}).map(
    ([field, variable]) => ({ field, variable }),
  );
  conditionDraft.value = operation.conditionTree
    ? cloneDataModelDto(operation.conditionTree)
    : newCondition('AND');
  conditionEnabled.value = Boolean(operation.conditionTree);
  hasCombination.value = conditionEnabled.value;
  showQueryCodes.value = false;
  requestJson.value = contractJson(
    operation.requestDefinition,
    operation.requestFields,
    operation.queryInputs,
  );
  responseJson.value = contractJson(
    operation.responseDefinition,
    operation.responseFields,
  );
  requestJsonTouched.value = false;
  responseJsonTouched.value = false;
  customKey.value = operation.code.replace(/^CUSTOM_/, '');
  assignments.value = Object.entries(operation.assignments || {}).map(
    ([field, value]) => ({
      field,
      value:
        assignmentField(field)?.type === 'DATETIME'
          ? toDatetimeLocal(value)
          : value,
    }),
  );
  invalidJson.value = {};
  editorOpen.value = true;
}
function addCustom() {
  if (!props.editable) return;
  editingIndex.value = -1;
  const base = operations.value.find((operation) => operation.code === 'EDIT');
  draft.value = {
    code: 'CUSTOM_',
    classification: 'EXTENSION',
    actionType: 'EXTENSION_UPDATE',
    title: '',
    target: 'RECORD',
    executionType: 'UPDATE_FIELDS',
    enabled: true,
    requestFields: [],
    responseFields: [],
    assignments: {},
    requestFieldOptions: cloneDataModelDto(base?.requestFieldOptions || []),
    responseFieldOptions: cloneDataModelDto(base?.responseFieldOptions || []),
  };
  requestJson.value = contractJson(undefined, []);
  responseJson.value = contractJson(undefined, []);
  requestJsonTouched.value = false;
  responseJsonTouched.value = false;
  customKey.value = '';
  assignments.value = [];
  invalidJson.value = {};
  editorOpen.value = true;
}
function addQueryOperation(){
  addCustom();
  if(!draft.value||!props.editable)return;
  draft.value.target='OBJECT';
  draft.value.executionType='QUERY_DATASET';
  draft.value.actionType='EXTENSION_QUERY';
  draft.value.queryPlan=undefined;
}
function changeTarget(target: unknown) {
  if (target !== 'OBJECT' && target !== 'RECORD') return;
  if (!draft.value || editingIndex.value >= 0) return;
  draft.value.target = target;
  draft.value.executionType =
    target === 'OBJECT' ? 'CREATE_RECORD' : 'UPDATE_FIELDS';
  draft.value.actionType =
    target === 'OBJECT' ? 'EXTENSION_CREATE' : 'EXTENSION_UPDATE';
  const base = operations.value.find(
    (operation) => operation.code === (target === 'OBJECT' ? 'CREATE' : 'EDIT'),
  );
  draft.value.requestFieldOptions = cloneDataModelDto(
    base?.requestFieldOptions || [],
  );
  draft.value.responseFieldOptions = cloneDataModelDto(
    base?.responseFieldOptions || [],
  );
  draft.value.requestFields = [];
  draft.value.responseFields = [];
  assignments.value = [];
}
function changeQueryOperator(index: number, operator: string) {
  const input = draft.value?.queryInputs?.[index];
  if (!input) return;
  const candidate = queryCandidates.value.find(
    (item) => item.field === input.field && item.operator === operator,
  );
  if (!candidate) return;
  draft.value!.queryInputs![index] = withQueryMappingCandidate(
    input,
    cloneDataModelDto(candidate),
  );
}
function addQuery() {
  if (!draft.value) return;
  const candidate = queryCandidates.value.find(
    (input) =>
      !draft.value?.queryInputs?.some((selected) => selected.key === input.key),
  );
  if (!candidate) {
    message.info('没有更多可用的条件，请先在字段管理中开启允许查询。');
    return;
  }
  (draft.value.queryInputs ||= []).push(cloneDataModelDto(candidate));
}
function queryFields() {
  return [
    ...new Map(
      queryCandidates.value.map((input) => [
        input.field,
        {
          value: input.field,
          label:
            props.model.fields.find((field) => field.name === input.field)
              ?.title ||
            props.model.systemFields?.find(
              (field) =>
                field.source === 'RECORD_SYSTEM' && field.name === input.field,
            )?.title ||
            input.title,
        },
      ]),
    ).values(),
  ];
}
function queryOperators(field: string) {
  return [
    ...new Set(
      queryCandidates.value
        .filter((input) => input.field === field)
        .map((input) => input.operator),
    ),
  ].map((operator) => ({
    value: operator,
    label: queryOperatorLabels[operator],
  }));
}
function changeQueryField(index: number, field: string) {
  const candidate = queryCandidates.value.find(
    (input) => input.field === field,
  );
  const selected = draft.value?.queryInputs?.[index];
  if (candidate && selected)
    draft.value!.queryInputs![index] = withQueryMappingCandidate(
      selected,
      cloneDataModelDto(candidate),
    );
}
function addAssignment() {
  const candidate = assignmentCandidates.value.find(
    (field) =>
      !assignments.value.some((assignment) => assignment.field === field.name),
  );
  if (candidate)
    assignments.value.push({
      field: candidate.name,
      value:
        candidate.defaultValue ?? (candidate.type === 'BOOLEAN' ? false : ''),
    });
}
function changeAssignment(index: number, name: string) {
  const current = assignments.value[index];
  const field = assignmentField(name);
  if (current && field) {
    delete invalidJson.value[current.field];
    current.field = name;
    current.value =
      field.defaultValue ?? (field.type === 'BOOLEAN' ? false : '');
  }
}
function setChoice(index: number, token: unknown) {
  const row = assignments.value[index];
  if (row)
    row.value = assignmentField(row.field)?.options?.find(
      (option) => optionToken(option.value) === token,
    )?.value;
}

// 管理界面只保存声明配置，稳定动作身份、系统字段及所有类型校验仍由服务端强制。
function apply() {
  if (!draft.value || !props.editable) return;
  const operation = cloneDataModelDto(draft.value);
  // JSON 契约为最终提交来源；未手改 JSON 时同步现有字段选择和查询配置。
  const requestDefinition = parseContract(
    requestJsonTouched.value
      ? requestJson.value
      : contractJson(
          operation.requestDefinition,
          operation.requestFields,
          operation.queryInputs,
        ),
    '请求定义',
  );
  const responseDefinition = parseContract(
    responseJsonTouched.value
      ? responseJson.value
      : contractJson(operation.responseDefinition, operation.responseFields),
    '响应定义',
  );
  if (!requestDefinition || !responseDefinition) return;
  operation.requestDefinition = requestDefinition;
  operation.responseDefinition = responseDefinition;
  operation.requestFields = requestDefinition.fields as string[];
  operation.responseFields = responseDefinition.fields as string[];
  if (Array.isArray(requestDefinition.queryInputs)) {
    operation.queryInputs =
      requestDefinition.queryInputs as DataModelOperationDefinition['queryInputs'];
  }
  operation.classification = isCustom(operation) ? 'EXTENSION' : 'STANDARD';
  operation.actionType = actionType(operation);
  if (!operation.title.trim()) {
    message.error('请填写操作名称');
    return;
  }
  if (editingIndex.value < 0) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(customKey.value)) {
      message.error(
        '自定义动作标识须以小写字母开头，仅含小写字母、数字和下划线',
      );
      return;
    }
    operation.code = `CUSTOM_${customKey.value}`;
    if (operations.value.some((item) => item.code === operation.code)) {
      message.error('动作标识重复');
      return;
    }
  }
  if (operation.code === 'QUERY') {
    if (
      hiddenRows.value.some(
        (row) =>
          !row.variable ||
          !variableOptions(row.field).some(
            (option) => option.value === row.variable,
          ),
      )
    ) {
      message.error('请检查隐藏条件的字段和取值');
      return;
    }
    operation.hiddenConditions = Object.fromEntries(
      hiddenRows.value.map((row) => [row.field, row.variable!]),
    );
    const ordinary = (operation.queryInputs || []).filter(
      (input) => !Object.hasOwn(operation.hiddenConditions!, input.field),
    );
    const mappingError = validateQueryInputMapping(operation.queryInputs || []);
    if (mappingError) {
      message.error(mappingError);
      return;
    }
    if (conditionEnabled.value && ordinary.length) {
      try {
        operation.conditionTree = buildConditionDefinition(
          conditionDraft.value,
          ordinary,
        );
        operation.requestDefinition.conditionTree = operation.conditionTree;
      } catch (error) {
        message.error(error instanceof Error ? error.message : '查询条件无效');
        return;
      }
    } else {
      operation.conditionTree = undefined;
      delete operation.requestDefinition.conditionTree;
    }
  }
  if (operation.executionType==='QUERY_DATASET'){
    const error=queryEditor.value?.validate();
    if(!queryEditor.value||!operation.queryPlan||error){message.warning(error||'请先完成查询配置');return}
  } else if (isCustom(operation)) {
    if (assignments.value.length === 0) {
      message.error('请至少选择一项要自动填写的内容');
      return;
    }
    if (Object.values(invalidJson.value).some(Boolean)) {
      message.error('请修正固定赋值的 JSON');
      return;
    }
    const names = assignments.value.map((assignment) => assignment.field);
    if (new Set(names).size !== names.length) {
      message.error('同一项内容只能设置一次');
      return;
    }
    try {
      operation.assignments = Object.fromEntries(
        assignments.value.map((assignment) => {
          const parameter = assignmentField(assignment.field);
          const field = props.model.fields.find(
            (field) => field.name === assignment.field,
          );
          if (!parameter || !field) throw new Error('固定赋值字段无效');
          return [
            assignment.field,
            serializeRecordValue(field, assignment.value),
          ];
        }),
      );
    } catch {
      message.error('请检查自动填写的内容是否正确');
      return;
    }
    operation.requestFields =
      operation.target === 'RECORD'
        ? []
        : operation.requestFields.filter((name) => !names.includes(name));
    operation.requestDefinition = {
      ...operation.requestDefinition,
      fields: operation.requestFields,
    };
  }
  if (editingIndex.value < 0) operations.value.push(operation);
  else operations.value[editingIndex.value] = operation;
  editorOpen.value = false;
}
async function save(submit = false) {
  if (saving.value || !props.editable || !Number.isInteger(props.model.version)) return;
  const { key, version } = props.model;
  saving.value = true;
  try {
    const definitions = operations.value.map(
      ({
        requestFieldOptions: _request,
        responseFieldOptions: _response,
        queryInputOptions: _query,
        ...operation
      }) => operation,
    );
    if (submit) {
      await props.submit?.(props.model, (note) =>
        dataModelService.saveOperations(key, Number(version), definitions, note),
      );
      return;
    }
    const model = await dataModelService.saveOperations(key, Number(version), definitions);
    emit('saved', model);
    message.success('操作设置已保存到草稿');
  } catch (error) {
    recordFailure(error, '操作设置保存失败，请刷新后重试');
    notifyApiErrorOnce(error);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Alert
    class="mb-3"
    type="info"
    show-icon
    message="设置每项操作可以填写和查看的内容。草稿须经审核并上线后才能生效。"
  />
  <div v-if="editable" class="mb-3 flex gap-2">
    <Button @click="addCustom">新增操作</Button>
    <Button :disabled="!model.syncedVersion" @click="addQueryOperation">新增查询接口</Button>
    <Button :loading="saving" @click="save()">保存草稿</Button>
    <Button v-if="submit" type="primary" :disabled="saving" @click="save(true)">保存并提审</Button>
  </div>
  <Button type="link" @click="showIntegration = !showIntegration">{{
    showIntegration ? '隐藏对接信息' : '显示对接信息'
  }}</Button>
  <Table
    :columns="
      showIntegration
        ? columns
        : columns.filter(
            (column) =>
              column.dataIndex !== 'code' &&
              !['httpMethod', 'requestPath'].includes(column.key || ''),
          )
    "
    :data-source="operations"
    row-key="code"
    :pagination="false"
  >
    <template #bodyCell="{ column, record, index }">
      <template v-if="column.key === 'kind'">
        <Tag
          :color="
            isCustom(record as DataModelOperationDefinition) ? 'purple' : 'blue'
          "
        >
          {{ kindLabel(record as DataModelOperationDefinition) }}
        </Tag>
      </template>
      <template v-else-if="column.key === 'target'">
        {{ record.target === 'OBJECT' ? '整个列表' : '单条记录' }}
      </template>
      <template v-else-if="column.key === 'actionType'">
        {{
          actionTypeLabels[actionType(record as DataModelOperationDefinition)]
        }}
      </template>
      <template v-else-if="column.key === 'httpMethod'">
        {{ httpMethod(record as DataModelOperationDefinition) }}
      </template>
      <template v-else-if="column.key === 'requestPath'">
        {{ requestPath(record as DataModelOperationDefinition) }}
      </template>
      <template v-else-if="column.key === 'enabled'">
        {{ record.enabled ? '启用' : '停用' }}
      </template>
      <template v-else-if="column.key === 'actions' && editable">
        <Button type="link" @click="edit(index)">配置</Button>
        <Popconfirm
          v-if="isCustom(record as DataModelOperationDefinition)"
          title="新版本上线后，此操作将被删除，原编号不能再使用。确定继续吗？"
          @confirm="operations.splice(index, 1)"
        >
          <Button type="link" danger>删除</Button>
        </Popconfirm>
      </template>
    </template>
  </Table>
  <Modal
    v-model:open="editorOpen"
    :title="draft?.executionType==='QUERY_DATASET'?'独立查询接口':editingIndex < 0 ? '新增操作' : '设置操作'"
    :width="designModalWidth(draft?.executionType==='QUERY_DATASET'?'82rem':'62.5rem')"
    @ok="apply"
  >
    <Form
      v-if="draft"
      id="data-model-operation-edit"
      name="dataModelOperationEdit"
      data-form-id="data-model-operation-edit"
      data-form-name="新增或配置数据模型接口"
      layout="vertical"
      class="grid grid-cols-1 gap-x-4 md:grid-cols-2"
    >
      <Form.Item label="操作名称" required>
        <Input v-model:value="draft.title" />
      </Form.Item>
      <Form.Item
        v-if="isCustom(draft) || editingIndex < 0"
        label="操作编号"
        required
      >
        <Input
          v-model:value="customKey"
          :disabled="editingIndex >= 0"
          addon-before="CUSTOM_"
        />
      </Form.Item>
      <Form.Item v-if="draft.executionType==='QUERY_DATASET'" label="执行方式">只读查询 · 按接口授权</Form.Item>
      <Form.Item v-else-if="isCustom(draft) || editingIndex < 0" label="执行方式">
        <Select
          v-bind="selectViewport.select"
          :value="draft.target"
          :disabled="editingIndex >= 0 || !!draft.standardAction"
          :options="[
            { value: 'RECORD', label: '修改选中的记录' },
            { value: 'OBJECT', label: '按预设内容新增记录' },
          ]"
          @update:value="changeTarget"
        />
      </Form.Item>
      <Form.Item label="是否启用">
        <Switch v-model:checked="draft.enabled" />
      </Form.Item>
      <ModelQueryEditor v-if="draft.executionType==='QUERY_DATASET' && editorOpen" ref="queryEditor" v-model="draft.queryPlan" :model-key="model.key" class="col-span-full"/>
      <template v-else>
      <Form.Item label="确认提示">
        <Input v-model:value="draft.confirmText" />
      </Form.Item>
      <Form.Item
        v-if="
          draft.code !== 'QUERY' &&
          (!isCustom(draft) || draft.target === 'OBJECT')
        "
        label="可以填写的内容"
      >
        <Select
          v-bind="selectViewport.select"
          v-model:value="draft.requestFields"
          mode="multiple"
          :options="
            fieldOptions(requestCandidates).filter(
              (field) =>
                !assignments.some(
                  (assignment) => assignment.field === field.value,
                ),
            )
          "
        />
      </Form.Item>
      <QueryOutput v-if="draft.code==='QUERY'" :operation="draft" :fields="responseCandidates" />
      <Form.Item v-else label="可以查看的内容">
        <Select
          v-bind="selectViewport.select"
          v-model:value="draft.responseFields"
          mode="multiple"
          :options="fieldOptions(responseCandidates)"
        />
      </Form.Item>
      <!-- 请求与响应使用 JSON 对象持久化；现有字段选择仍作为便捷编辑入口。 -->
      <details :key="editingIndex" class="col-span-full">
        <summary class="cursor-pointer">高级设置（系统对接）</summary>
        <p class="my-2">
          一般只需选择字段。手动编辑以下内容后，将优先使用手动设置。
        </p>
        <Form.Item label="HTTP 方法">
          <Input
            :value="
              isCustom(draft) ? draft.httpMethod || '' : httpMethod(draft)
            "
            :disabled="!isCustom(draft)"
            placeholder="由服务端校验并生成"
            @update:value="draft.httpMethod = String($event).toUpperCase()"
          />
        </Form.Item>
        <Form.Item label="请求路径">
          <Input
            :value="
              isCustom(draft) ? draft.requestPath || '' : requestPath(draft)
            "
            :disabled="!isCustom(draft)"
            placeholder="由服务端校验并生成"
            @update:value="draft.requestPath = String($event)"
          />
        </Form.Item>
        <Form.Item class="col-span-full" label="请求定义 JSON">
          <Input.TextArea
            :value="
              requestJsonTouched
                ? requestJson
                : contractJson(
                    draft.requestDefinition,
                    draft.requestFields,
                    draft.queryInputs,
                  )
            "
            :rows="5"
            @update:value="
              requestJson = String($event);
              requestJsonTouched = true;
            "
          />
        </Form.Item>
        <Form.Item class="col-span-full" label="响应定义 JSON">
          <Input.TextArea
            :value="
              responseJsonTouched
                ? responseJson
                : contractJson(draft.responseDefinition, draft.responseFields)
            "
            :rows="4"
            @update:value="
              responseJson = String($event);
              responseJsonTouched = true;
            "
          />
        </Form.Item>
      </details>
      <template v-if="draft.code === 'QUERY'">
        <section class="col-span-full my-3">
          <strong>隐藏条件</strong>
          <Button
            type="link"
            :disabled="hiddenRows.length >= Math.min(20, hiddenOptions.length)"
            @click="addHidden"
            >添加隐藏条件</Button
          >
          <p>
            由系统按登录人自动筛选。查询页不显示这些字段，所有隐藏条件都必须满足。
          </p>
          <div
            v-for="(row, i) in hiddenRows"
            :key="i"
            class="my-2 flex flex-wrap items-center gap-2"
          >
            <Select
              v-bind="selectViewport.select"
              class="w-48"
              aria-label="隐藏字段"
              :value="row.field"
              :options="
                hiddenOptions.filter(
                  (o) =>
                    !hiddenRows.some(
                      (other) => other !== row && other.field === o.value,
                    ),
                )
              "
              @change="
                (value) => {
                  row.field = String(value);
                  row.variable = variableOptions(row.field)[0]
                    ?.value as DataModelContextVariable;
                }
              "
            />
            <Select
              v-bind="selectViewport.select"
              class="w-60"
              aria-label="自动筛选范围"
              v-model:value="row.variable"
              :options="variableOptions(row.field)"
            />
            <Button type="link" danger @click="hiddenRows.splice(i, 1)"
              >移除</Button
            >
          </div>
          <p
            v-if="hiddenRows.some((row) => row.variable === 'authorizedOrgIds')"
          >
            有全部组织权限时，不额外限制此字段。其余用户只看到有权访问的组织对应的记录。
          </p>
        </section>
        <div
          class="col-span-full mb-2 flex flex-wrap items-center justify-between gap-2"
        >
          <strong>查询条件</strong>
          <span class="text-xs">已选 {{ visibleInputs.length }} 项，组合查询最多 20 项</span>
          <!-- 不改变隐藏条件和已有组合规则，仅在新建组合前提供显式精简入口。 -->
          <Button v-if="!conditionEnabled && !hasCombination && visibleInputs.some(item=>item.source==='RECORD_SYSTEM')"
            @click="removeSystemInputs">移除普通系统查询项</Button>
          <Button type="link" @click="showQueryCodes = !showQueryCodes">{{
            showQueryCodes ? '隐藏内部名称' : '显示内部名称'
          }}</Button>
          <Button @click="addQuery">添加条件</Button>
        </div>
        <Table
          class="col-span-full"
          :columns="
            showQueryCodes
              ? queryColumns
              : queryColumns.filter(
                  (item) => !['key', 'column'].includes(item.key),
                )
          "
          :data-source="visibleInputs"
          :row-key="draftRowKey"
          :pagination="false"
          :scroll="{ x: showQueryCodes ? 1000 : 680 }"
        >
          <template #bodyCell="{ column, record, index }">
            <Input
              v-if="column.key === 'key'"
              v-model:value="record.key"
              placeholder="如 minimumAmount"
            />
            <Select
              v-bind="selectViewport.select"
              v-else-if="column.key === 'field'"
              :value="record.field"
              :options="queryFields()"
              class="w-40"
              @update:value="
                (value) => changeQueryField(queryIndex(index), value as string)
              "
            />
            <span v-else-if="column.key === 'column'" class="font-mono">
              {{ derivedQueryColumn(record.field) }}
            </span>
            <Input
              v-else-if="column.key === 'title'"
              v-model:value="record.title"
            />
            <Select
              v-bind="selectViewport.select"
              v-else-if="column.key === 'operator'"
              :value="record.operator"
              :options="queryOperators(record.field)"
              class="w-32"
              @update:value="
                (value) =>
                  changeQueryOperator(queryIndex(index), value as string)
              "
            />
            <Switch
              v-else-if="column.key === 'visible'"
              v-model:checked="record.defaultVisible"
            />
            <Button
              v-else-if="column.key === 'actions'"
              type="link"
              danger
              @click="draft.queryInputs?.splice(queryIndex(index), 1)"
            >
              移除
            </Button>
          </template>
        </Table>
        <div v-if="visibleInputs.length" class="col-span-full mt-4">
          <div class="flex flex-wrap gap-2" role="group" aria-label="查询方式">
            <Button
              :type="conditionEnabled ? 'default' : 'primary'"
              :aria-pressed="!conditionEnabled"
              @click="chooseQueryMode(false)"
              >简单查询</Button
            >
            <Button
              :type="conditionEnabled ? 'primary' : 'default'"
              :aria-pressed="conditionEnabled"
              @click="chooseQueryMode(true)"
              >组合查询</Button
            >
          </div>
          <p class="my-2" v-if="conditionEnabled">
            可按组设置条件。例如，金额超过 1000 元，并且状态为待审核或已通过。
          </p>
          <p class="my-2" v-else>
            同时符合已填写的条件。例如，选了部门和日期，就只显示该部门在这段时间内的记录。
          </p>
          <Alert
            v-if="!conditionEnabled && hasCombination"
            type="warning"
            show-icon
            message="保存为简单查询会移除原组合规则，独立设置的隐藏条件仍生效。"
          />
          <StandardQueryEditor v-model="conditionDraft" :inputs="visibleInputs" :combined="conditionEnabled" />
        </div>
      </template>
      <template v-if="isCustom(draft) || editingIndex < 0">
        <div
          class="col-span-full mb-2 flex flex-wrap items-center justify-between gap-2"
        >
          <strong>自动填写的内容</strong>
          <Button @click="addAssignment">添加填写项</Button>
        </div>
        <Table
          class="col-span-full"
          :columns="assignmentColumns"
          :data-source="assignments"
          :row-key="draftRowKey"
          :pagination="false"
        >
          <template #bodyCell="{ column, record, index }">
            <Select
              v-bind="selectViewport.select"
              v-if="column.key === 'field'"
              :value="record.field"
              :options="fieldOptions(assignmentCandidates)"
              class="w-48"
              @update:value="
                (value) => changeAssignment(index, value as string)
              "
            />
            <template v-else-if="column.key === 'value'">
              <Select
                v-bind="selectViewport.select"
                v-if="assignmentField(record.field)?.options?.length"
                :value="optionToken(record.value)"
                :options="
                  assignmentField(record.field)?.options?.map((option) => ({
                    label: option.label,
                    value: optionToken(option.value),
                  }))
                "
                class="w-full"
                @update:value="(value) => setChoice(index, value)"
              />
              <Switch
                v-else-if="assignmentField(record.field)?.type === 'BOOLEAN'"
                v-model:checked="record.value"
              />
              <InputNumber
                v-else-if="assignmentField(record.field)?.type === 'INTEGER'"
                v-model:value="record.value"
                :precision="0"
              />
              <JsonEditorField
                v-else-if="assignmentField(record.field)?.type === 'JSON'"
                v-model="record.value"
                @validity="invalidJson[record.field] = !$event"
              />
              <input
                v-else-if="
                  ['DATE', 'TIME', 'DATETIME'].includes(
                    assignmentField(record.field)?.type || '',
                  )
                "
                v-model="record.value"
                :type="
                  assignmentField(record.field)?.type === 'DATE'
                    ? 'date'
                    : assignmentField(record.field)?.type === 'TIME'
                      ? 'time'
                      : 'datetime-local'
                "
                step="0.001"
                class="w-full rounded border px-2 py-1"
              />
              <Input
                v-else
                v-model:value="record.value"
                placeholder="输入固定值"
              />
            </template>
            <Button
              v-else-if="column.key === 'actions'"
              type="link"
              danger
              @click="
                delete invalidJson[record.field];
                assignments.splice(index, 1);
              "
            >
              移除
            </Button>
          </template>
        </Table>
      </template>
      </template>
    </Form>
  </Modal>
</template>
