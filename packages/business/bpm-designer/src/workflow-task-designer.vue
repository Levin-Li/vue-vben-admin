<script setup lang="ts">
import type {
  WorkflowDesignerOptions,
  WorkflowNode,
  WorkflowOperand,
  WorkflowVariable,
} from './types';
import type {
  WorkflowTaskEdge,
  WorkflowTaskGraph,
  WorkflowTaskNode,
  WorkflowTaskStep,
} from './workflow-task-graph';

import { computed, nextTick, ref, shallowRef, watch } from 'vue';

import { UserOrgSelector } from '@levin/admin-framework';
import { filterCrudLocalSelectOption } from '@levin/admin-framework/framework-commons/shared/crud-local-search';
import {
  Alert,
  Button,
  Checkbox,
  Collapse,
  CollapsePanel,
  Form,
  Input,
  InputNumber,
  Select,
} from 'ant-design-vue';

import { definitionFingerprint } from './definition-model';
import WorkflowConditionEditor from './workflow-condition-editor.vue';
import WorkflowGraphCanvas from './workflow-graph-canvas.vue';
import WorkflowNotificationEditor from './workflow-notification-editor.vue';
import WorkflowSimulationForm from './workflow-simulation-form.vue';
import {
  buildStateVariables,
  renameStateCondition,
} from './workflow-state-variables';
import {
  addParallelBranch,
  addTaskResultBranches,
  cloneTaskGraph,
  connectTaskNodes,
  eligibleTaskReturnTargets,
  insertTaskStep,
  isParallelBranchEdge,
  layoutTaskGraph,
  removeTaskNode,
  taskNodeSummary,
  taskParallelGroup,
  validateTaskGraph,
} from './workflow-task-graph';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const props = withDefaults(
  defineProps<{
    modelValue: WorkflowTaskGraph;
    options?: WorkflowDesignerOptions;
    readonly?: boolean;
  }>(),
  { options: () => ({}), readonly: false },
);
const emit = defineEmits<{
  'update:modelValue': [value: WorkflowTaskGraph];
  validate: [valid: boolean, messages: string[]];
}>();
const selectedNodeId = ref('start');
const selectedEdgeId = ref('');
const insertEdgeId = ref('');
const error = ref('');
const showErrors = ref(false);
const node = computed(() =>
  props.modelValue.nodes.find((item) => item.id === selectedNodeId.value),
);
const edge = computed(() =>
  props.modelValue.edges.find((item) => item.id === selectedEdgeId.value),
);
const returnOptions = computed(() =>
  eligibleTaskReturnTargets(props.modelValue, selectedNodeId.value).map(
    (item) => ({ value: item.id, label: item.name }),
  ),
);
const outgoing = computed(() =>
  props.modelValue.edges.filter((item) => item.source === node.value?.id),
);
const business = computed(() =>
  props.options.stateBusinessObjects?.find(
    (item) =>
      item.entityKey === props.modelValue.businessBinding.businessEntityKey,
  ),
);
const fields = computed(() => business.value?.fields ?? []);
const fieldOptions = computed(() =>
  fields.value.map((field) => ({ label: field.title, value: field.key })),
);
const editableOptions = computed(() =>
  fields.value
    .filter(
      (field) =>
        field.editable === true &&
        field.key !== props.modelValue.businessBinding.stateField,
    )
    .map((field) => ({ label: field.title, value: field.key })),
);
const variablePlan = computed(() =>
  buildStateVariables(
    fields.value.filter((field) => field.conditionAllowed === true),
    props.modelValue.variables,
  ),
);
const variables = computed<Record<string, WorkflowVariable>>(() => ({
  ...variablePlan.value.variables,
  ...Object.fromEntries(
    props.modelValue.nodes
      .filter((item) => item.type === 'userTask')
      .map((item) => [
        `taskResult_${item.id}`,
        {
          source: `taskResult_${item.id}`,
          readAt: 'node' as const,
          type: 'string' as const,
        },
      ]),
  ),
}));
const variableLabels = computed(() =>
  Object.fromEntries(
    Object.entries(variables.value).map(([key, variable]) => [
      key,
      key.startsWith('taskResult_')
        ? `${props.modelValue.nodes.find((item) => `taskResult_${item.id}` === key)?.name ?? key} · 审批结果`
        : (fields.value.find(
            (field) => `business.${field.key}` === variable.source,
          )?.title ?? key),
    ]),
  ),
);
const variableOptions = computed(() =>
  Object.fromEntries(
    Object.entries(variables.value).map(([key, variable]) => [
      key,
      key.startsWith('taskResult_')
        ? [
            { label: '通过', value: 'Approved' },
            { label: '驳回', value: 'Rejected' },
          ]
        : (fields.value.find(
            (field) => `business.${field.key}` === variable.source,
          )?.options ?? []),
    ]),
  ),
);
const errors = computed(() => {
  const messages = validateTaskGraph(props.modelValue);
  for (const current of props.modelValue.nodes) {
    if (
      current.operation === 'updateBoundFields' &&
      Object.keys(current.fieldValues ?? {}).some(
        (key) => !writeOptions.value.some((item) => item.value === key),
      )
    )
      messages.push(
        `${current.name}：存在无权编辑或已移除的回写字段，请重新选择。`,
      );
  }
  return messages;
});
const highlighted = computed(() =>
  taskParallelGroup(props.modelValue, selectedNodeId.value),
);
// 缺省坐标只用于展示；打开只读版本不能触发保存或改变草稿指纹。
const displayGraph = computed(() => {
  if (
    props.modelValue.nodes.every(
      (item) => item.x !== undefined && item.y !== undefined,
    )
  )
    return props.modelValue;
  const graph = layoutTaskGraph(cloneTaskGraph(props.modelValue));
  graph.nodes = graph.nodes.map((item) => {
    const original = props.modelValue.nodes.find((node) => node.id === item.id);
    return { ...item, x: original?.x ?? item.x, y: original?.y ?? item.y };
  });
  return graph;
});
const stateFieldTitle = computed(
  () =>
    fields.value.find(
      (field) => field.key === props.modelValue.businessBinding.stateField,
    )?.title ?? props.modelValue.businessBinding.stateField,
);
function nodeSummary(item: WorkflowTaskNode) {
  const summary = taskNodeSummary(item, props.modelValue);
  if (item.type !== 'serviceTask' || item.operation === 'updateBoundFields')
    return summary;
  return `${stateFieldTitle.value}${summary.slice(props.modelValue.businessBinding.stateField.length)}`;
}
const canvasNodes = computed(() =>
  displayGraph.value.nodes.map((item) => {
    let type:
      | 'endEvent'
      | 'startEvent'
      | Exclude<WorkflowTaskNode['type'], 'end' | 'start'>;
    if (item.type === 'start') type = 'startEvent';
    else if (item.type === 'end') type = 'endEvent';
    else type = item.type;
    return {
      ...item,
      type,
      stateLabel:
        item.type === 'start' && item.startCondition
          ? `启动条件：${conditionSummary(item.startCondition)}`
          : nodeSummary(item),
    };
  }),
);
const canvasEdges = computed(() =>
  props.modelValue.edges.map((item) => {
    let label = item.name || '继续';
    if (item.default) label = `${item.name || '其他情况'} · 默认`;
    else if (item.condition)
      label = `${item.name || '符合条件'} · ${conditionSummary(item.condition)}`;
    return { ...item, label };
  }),
);
const notificationNode = computed<undefined | WorkflowNode>(() =>
  node.value
    ? {
        id: node.value.id,
        name: node.value.name,
        type: 'start',
        notifications: node.value.notifications?.filter(
          (item) =>
            item.event === 'NodeEntered' || item.event === 'NodeCompleted',
        ),
      }
    : undefined,
);
const taskNotificationNode = computed<undefined | WorkflowNode>(() =>
  node.value?.type === 'userTask'
    ? {
        id: node.value.id,
        name: node.value.name,
        type: 'userTask',
        notifications: node.value.notifications?.filter((item) =>
          item.event.startsWith('Task'),
        ),
      }
    : undefined,
);
const stepOptions: { hint: string; kind: WorkflowTaskStep; title: string }[] = [
  { kind: 'userTask', title: '人工办理', hint: '填写资料、审批、会签' },
  {
    kind: 'serviceTask',
    title: '自动处理',
    hint: '更新业务状态或回写原单字段',
  },
  {
    kind: 'condition',
    title: '按条件选择下一步',
    hint: '条件须互斥，未命中时走默认路线',
  },
  { kind: 'parallel', title: '同时办理', hint: '各路同时开始，全部完成后继续' },
];
const approvalOptions = [
  { value: 'NONE', label: '单人办理：一人领取并完成' },
  { value: 'ALL', label: '会签：所有人通过' },
  { value: 'ANY', label: '或签：以最先办理的意见为准' },
  { value: 'SEQUENTIAL', label: '顺签：按人员顺序办理' },
];
function conditionSummary(value: WorkflowTaskEdge['condition']): string {
  if (!value) return '无附加条件';
  if (value.all)
    return value.all.map((item) => conditionSummary(item)).join(' 且 ');
  if (value.any)
    return value.any.map((item) => conditionSummary(item)).join(' 或 ');
  if (value.not) return `不满足（${conditionSummary(value.not)}）`;
  const labels: Record<string, string> = {
    eq: '＝',
    ne: '≠',
    gt: '＞',
    gte: '≥',
    lt: '＜',
    lte: '≤',
    in: '属于',
  };
  for (const [key, label] of Object.entries(labels)) {
    const operands = (value as Record<string, unknown>)[key] as
      | undefined
      | WorkflowOperand[];
    if (!Array.isArray(operands)) continue;
    const variable = operands[0]?.variable ?? '';
    const options = variableOptions.value[variable] ?? [];
    return operands
      .map((operand) => {
        if (operand.variable)
          return variableLabels.value[operand.variable] ?? operand.variable;
        const option = options.find(
          (item) => typeof item === 'object' && item.value === operand.literal,
        );
        return typeof option === 'object'
          ? option.label
          : String(operand.literal ?? '空');
      })
      .join(` ${label} `);
  }
  if (value.exists)
    return `${variableLabels.value[value.exists.variable ?? ''] ?? '字段'}存在`;
  if (value.isNull)
    return `${variableLabels.value[value.isNull.variable ?? ''] ?? '字段'}为空`;
  return '已配置业务条件';
}
// 选择只改变侧栏，不污染父层草稿或发布版本。
function selectNode(id: string) {
  selectedNodeId.value = id;
  selectedEdgeId.value = '';
  insertEdgeId.value = '';
}
function selectEdge(id: string) {
  selectedEdgeId.value = id;
  selectedNodeId.value = '';
  insertEdgeId.value = '';
}
// 每次拖动只保留一个起点。外部载入另一份正文时清除历史，防止跨版本覆盖。
const canvas = ref<InstanceType<typeof WorkflowGraphCanvas>>();
const past = shallowRef<WorkflowTaskGraph[]>([]);
const future = shallowRef<WorkflowTaskGraph[]>([]);
let emitted = '';
let drag: 'idle' | 'moving' | 'ready' = 'idle';
function beginGesture() {
  drag = 'ready';
}
function endGesture() {
  drag = 'idle';
}
function publish(value: WorkflowTaskGraph) {
  emitted = definitionFingerprint(value);
  emit('update:modelValue', value);
}
watch(
  () => definitionFingerprint(props.modelValue),
  (fingerprint) => {
    if (fingerprint !== emitted) {
      past.value = [];
      future.value = [];
    }
    emitted = '';
  },
);
function restore(redo: boolean) {
  if (props.readonly) return;
  const from = redo ? future : past;
  const to = redo ? past : future;
  const target = from.value.at(-1);
  if (!target) return;
  from.value = from.value.slice(0, -1);
  to.value = [...to.value, cloneTaskGraph(props.modelValue)];
  error.value = '';
  publish(target);
  if (!target.nodes.some((item) => item.id === selectedNodeId.value))
    selectNode('start');
}
function hotkey(event: KeyboardEvent) {
  if (
    props.readonly ||
    !(event.metaKey || event.ctrlKey) ||
    event.key.toLowerCase() !== 'z' ||
    (event.target as HTMLElement).closest(
      'input,textarea,[contenteditable=true]',
    )
  )
    return;
  event.preventDefault();
  restore(event.shiftKey);
}
function locate(id: unknown) {
  if (typeof id !== 'string') return;
  selectNode(id);
  void canvas.value?.focusNode?.(id);
}
function errorTarget(message: string) {
  const matches = props.modelValue.nodes.filter((n) =>
    message.startsWith(`${n.name}：`),
  );
  return matches.length === 1 ? matches[0]?.id : undefined;
}
async function arrange(vertical: boolean) {
  if (props.readonly) return;
  edit((g) => layoutTaskGraph(g, vertical ? 'vertical' : 'horizontal'));
  await nextTick();
  await canvas.value?.fitCanvas?.();
}
function commit(value: WorkflowTaskGraph) {
  if (
    props.readonly ||
    definitionFingerprint(value) === definitionFingerprint(props.modelValue)
  )
    return;
  error.value = '';
  if (drag !== 'moving')
    past.value = [...past.value.slice(-39), cloneTaskGraph(props.modelValue)];
  if (drag === 'ready') drag = 'moving';
  future.value = [];
  publish(value);
}
function edit(update: (value: WorkflowTaskGraph) => void) {
  if (props.readonly) return;
  const value = cloneTaskGraph(props.modelValue);
  update(value);
  commit(value);
}
function attempt(action: () => void) {
  if (props.readonly) return;
  try {
    action();
  } catch (error_) {
    error.value =
      error_ instanceof Error ? error_.message : '操作未完成，请检查连接。';
  }
}
function patchNode(patch: Partial<WorkflowTaskNode>) {
  edit((graph) => {
    const current = graph.nodes.find((item) => item.id === node.value?.id);
    if (!current) return;
    Object.assign(current, patch);
    if (patch.editableFields)
      current.readableFields = [
        ...new Set([
          ...(current.readableFields ?? []),
          ...patch.editableFields,
        ]),
      ];
    if (patch.requiredFields) {
      for (const form of Object.values(current.actionForms ?? {})) {
        if (form.editableFields)
          form.editableFields = [
            ...new Set([...form.editableFields, ...patch.requiredFields]),
          ];
      }
    }
    if (patch.readableFields)
      current.editableFields = current.editableFields?.filter((field) =>
        patch.readableFields!.includes(field),
      );
    if (patch.readableFields || patch.editableFields) {
      current.requiredFields = current.requiredFields?.filter((field) =>
        current.editableFields?.includes(field),
      );
      for (const form of Object.values(current.actionForms ?? {})) {
        if (form.editableFields)
          form.editableFields = form.editableFields.filter((field) =>
            current.editableFields?.includes(field),
          );
        if (form.requiredFields)
          form.requiredFields = form.requiredFields.filter((field) =>
            (form.editableFields ?? current.editableFields)?.includes(field),
          );
      }
    }
    if (patch.actions && !patch.actions.includes('return'))
      delete current.returnTargets;
    if (patch.actions && current.actionForms)
      current.actionForms = Object.fromEntries(
        Object.entries(current.actionForms).filter(([action]) =>
          patch.actions!.includes(action),
        ),
      );
  });
}
function patchEdge(patch: Partial<WorkflowTaskEdge>) {
  edit((graph) => {
    const current = graph.edges.find((item) => item.id === edge.value?.id);
    if (current) Object.assign(current, patch);
  });
}
function chooseInsertion(id: string) {
  selectNode(id);
  if (outgoing.value.length === 1) insertEdgeId.value = outgoing.value[0]!.id;
  else error.value = '请点击需要插入步骤的流转路线，再选择添加步骤。';
}
function insert(kind: WorkflowTaskStep) {
  attempt(() => {
    const before = new Set(props.modelValue.nodes.map((item) => item.id));
    const graph = insertTaskStep(props.modelValue, insertEdgeId.value, kind);
    commit(graph);
    selectedNodeId.value =
      graph.nodes.find((item) => !before.has(item.id))?.id ?? '';
    selectedEdgeId.value = '';
    insertEdgeId.value = '';
  });
}
function connect(source: string, target: string) {
  attempt(() => {
    const graph = connectTaskNodes(props.modelValue, source, target);
    commit(graph);
    selectEdge(graph.edges.at(-1)!.id);
  });
}
function moveRoute(id: string, direction: number) {
  edit((graph) => {
    const current = graph.edges.findIndex((item) => item.id === id);
    const route = graph.edges[current];
    if (!route) return;
    const siblings = graph.edges
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => item.source === route.source && !item.default);
    const position = siblings.findIndex(({ item }) => item.id === id);
    const other = siblings[position + direction];
    if (!other) return;
    graph.edges[current] = other.item;
    graph.edges[other.index] = route;
  });
}
function setDefault(checked: boolean) {
  edit((graph) => {
    const current = graph.edges.find((item) => item.id === edge.value?.id);
    if (!current) return;
    if (checked)
      graph.edges
        .filter((item) => item.source === current.source)
        .forEach((item) => {
          item.default = item.id === current.id;
        });
    else current.default = false;
    if (checked) delete current.condition;
  });
}
function condition(value: WorkflowTaskEdge['condition']) {
  edit((graph) => {
    graph.variables = variablePlan.value.variables;
    const current = graph.edges.find((item) => item.id === edge.value?.id);
    if (current) current.condition = value;
  });
}
function ids(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}
function normalizedUserId(value: string) {
  return value.startsWith('user:') ? value.slice(5) : value;
}
function userLabel(value: string) {
  return (
    props.options.users?.find(
      (user) =>
        normalizedUserId(user.value || user.id) === normalizedUserId(value),
    )?.label ?? value
  );
}
function selectedRecords(values: string[] = []) {
  return values.flatMap((id) => {
    const label = userLabel(id);
    return label === id
      ? []
      : [{ id: normalizedUserId(id), name: label, kind: 'user' as const }];
  });
}
function updateNotifications(
  value: NonNullable<WorkflowTaskNode['notifications']>,
  tasks = false,
) {
  const retained =
    node.value?.notifications?.filter((item) =>
      tasks ? !item.event.startsWith('Task') : item.event.startsWith('Task'),
    ) ?? [];
  patchNode({ notifications: [...retained, ...value] });
}
function patchCopy(
  index: number,
  patch: Partial<NonNullable<WorkflowTaskNode['copies']>[number]>,
) {
  patchNode({
    copies: node.value?.copies?.map((copy, current) =>
      current === index ? { ...copy, ...patch } : copy,
    ),
  });
}
// 共同必填始终保留，动作级设置只缩小可填写范围并追加必填。
const previewAction = ref('');
const inspectedAction = computed(() =>
  node.value?.actions?.includes(previewAction.value)
    ? previewAction.value
    : (node.value?.actions?.[0] ?? ''),
);
const previewRows = computed(() => {
  const current = node.value;
  const action = current?.actionForms?.[inspectedAction.value];
  const editable = action?.editableFields ?? current?.editableFields ?? [];
  const required = new Set([
    ...(action?.requiredFields ?? []),
    ...(current?.requiredFields ?? []),
  ]);
  const editableMode = (key: string) => (required.has(key) ? '必填' : '选填');
  return (current?.readableFields ?? []).map((key) => ({
    key,
    label: fields.value.find((f) => f.key === key)?.title ?? '字段已不可见',
    mode: editable.includes(key) ? editableMode(key) : '只读',
  }));
});
function copyForm(source: string, target: string) {
  const current = node.value;
  if (
    !current ||
    !current.actions?.includes(source) ||
    !current.actions.includes(target) ||
    source === target
  )
    return;
  const from = current.actionForms?.[source];
  patchNode({
    actionForms: {
      ...current.actionForms,
      [target]: {
        editableFields: [
          ...(from?.editableFields ?? current.editableFields ?? []),
        ],
        requiredFields: [...(from?.requiredFields ?? [])],
      },
    },
  });
}
function setActionFields(action: string, value: unknown) {
  const current = node.value;
  if (!current) return;
  const editable = [
    ...new Set([...(current.requiredFields ?? []), ...ids(value)]),
  ];
  const required =
    current.actionForms?.[action]?.requiredFields?.filter((key) =>
      editable.includes(key),
    ) ?? [];
  patchNode({
    actionForms: {
      ...current.actionForms,
      [action]: { editableFields: editable, requiredFields: required },
    },
  });
}
const writeOptions = computed(() =>
  editableOptions.value.filter((item) => {
    const field = fields.value.find((f) => f.key === item.value);
    return (
      field &&
      field.type !== 'stringSet' &&
      /^[a-z]\w{0,127}$/i.test(field.key) &&
      !['constructor', 'prototype'].includes(field.key)
    );
  }),
);
const writeKeys = computed(() => Object.keys(node.value?.fieldValues ?? {}));
const writeFields = computed(() =>
  fields.value.filter(
    (f) =>
      writeKeys.value.includes(f.key) &&
      writeOptions.value.some((item) => item.value === f.key),
  ),
);
watch(errors, (messages) => emit('validate', messages.length === 0, messages), {
  immediate: true,
});

// 路线直接显示业务中文条件，避免只有技术标记而无法读图。

function changeWriteKeys(value: unknown) {
  const entries = ids(value).filter((key) =>
    writeOptions.value.some((item) => item.value === key),
  );
  patchNode({
    fieldValues: Object.fromEntries(
      entries.map((key) => [key, node.value?.fieldValues?.[key] ?? null]),
    ),
  });
}
function changeOperation(value: unknown) {
  if (value !== 'updateBoundState' && value !== 'updateBoundFields') return;
  edit((graph) => {
    const current = graph.nodes.find(
      (item) => item.id === selectedNodeId.value,
    );
    if (!current || current.operation === value) return;
    current.operation = value;
    delete current.targetState;
    delete current.fieldValues;
    if (value === 'updateBoundFields') current.fieldValues = {};
  });
}
function actionLabel(action: string) {
  return (
    (
      {
        approve: '通过 / 提交',
        reject: '驳回',
        return: '退回修改',
        transfer: '转办',
        delegate: '委派',
        'add-sign': '加签',
      } as Record<string, string>
    )[action] ?? action
  );
}
function startCondition(value: WorkflowTaskNode['startCondition']) {
  edit((graph) => {
    const current = graph.nodes.find(
      (item) => item.id === node.value?.id && item.type === 'start',
    );
    if (!current) return;
    current.startCondition = value;
    graph.variables = variablePlan.value.variables;
  });
}
function actionRequired(action: string, value: unknown) {
  patchNode({
    actionForms: {
      ...node.value?.actionForms,
      [action]: {
        ...node.value?.actionForms?.[action],
        requiredFields: ids(value),
      },
    },
  });
}
function moveUser(index: number, direction: number) {
  const users = [...(node.value?.candidateUsers ?? [])];
  const value = users[index];
  if (
    value === undefined ||
    index + direction < 0 ||
    index + direction >= users.length
  )
    return;
  users.splice(index, 1);
  users.splice(index + direction, 0, value);
  patchNode({ candidateUsers: users });
}
function deleteNode() {
  attempt(() => {
    commit(removeTaskNode(props.modelValue, selectedNodeId.value));
    selectNode('start');
  });
}
</script>

<template>
  <div class="task-designer" @keydown="hotkey">
    <!-- 常用结构一键生成，当前对象决定侧栏配置。 -->
    <div class="task-toolbar">
      <div>
        <div class="task-section-title">流程图</div>
        <p class="task-hint">
          点击步骤或路线配置；从连接点拖线可连接已有步骤。
        </p>
      </div>
      <div class="task-toolbar-actions">
        <Select
          v-bind="selectViewport.select"
          show-search
          aria-label="查找步骤"
          placeholder="查找步骤或编号"
          :value="undefined"
          :filter-option="filterCrudLocalSelectOption"
          :options="
            modelValue.nodes.map((n) => ({
              label: `${n.name} · ${n.id}`,
              value: n.id,
            }))
          "
          class="node-search"
          @select="locate"
        />
        <Button
          :disabled="readonly || past.length === 0"
          aria-label="撤销"
          @click="restore(false)"
        >
          撤销
        </Button>
        <Button
          :disabled="readonly || future.length === 0"
          aria-label="重做"
          @click="restore(true)"
        >
          重做
        </Button>
        <Button :disabled="readonly" @click="arrange(false)">
          横向整理布局
        </Button>
        <Button :disabled="readonly" @click="arrange(true)">纵向布局</Button>
        <Button @click="showErrors = !showErrors">
          检查流程<span v-if="errors.length > 0">（{{ errors.length }}）</span>
        </Button>
      </div>
    </div>
    <Alert
      v-if="error"
      type="warning"
      show-icon
      :message="error"
      closable
      @close="error = ''"
    />
    <Alert
      v-if="showErrors"
      :type="errors.length > 0 ? 'warning' : 'success'"
      :message="
        errors.length > 0
          ? '以下配置需要完善，草稿仍可保存'
          : '图形配置检查通过'
      "
      show-icon
    >
      <template v-if="errors.length > 0" #description>
        <ul class="task-errors">
          <li v-for="(message, i) in errors" :key="i">
            {{ message }}
            <Button
              v-if="errorTarget(message)"
              type="link"
              size="small"
              @click="locate(errorTarget(message))"
            >
              定位
            </Button>
          </li>
        </ul>
      </template>
    </Alert>
    <div class="task-body">
      <div class="task-canvas">
        <WorkflowGraphCanvas
          ref="canvas"
          navigation
          @move-start="beginGesture"
          @move-end="endGesture"
          :nodes="canvasNodes"
          :edges="canvasEdges"
          :read-only="readonly"
          allow-selection
          :selected-node-id="selectedNodeId"
          :selected-edge-id="selectedEdgeId"
          :highlight-node-ids="highlighted"
          @node-click="selectNode"
          @edge-click="selectEdge"
          @add-from="chooseInsertion"
          @connect="connect"
          @move-node="
            (id, x, y) =>
              edit((graph) => {
                const current = graph.nodes.find((item) => item.id === id);
                if (current) Object.assign(current, { x, y });
              })
          "
        />
      </div>
      <aside class="task-sidebar">
        <section v-if="insertEdgeId" class="task-insert" aria-label="添加步骤">
          <h3>＋添加下一步</h3>
          <Button
            v-for="step in stepOptions"
            :key="step.kind"
            class="task-step-button"
            :disabled="
              readonly ||
              (step.kind === 'serviceTask' &&
                isParallelBranchEdge(modelValue, insertEdgeId))
            "
            @click="insert(step.kind)"
          >
            <div class="task-section-title">{{ step.title }}</div>
            <div class="task-hint">{{ step.hint }}</div>
          </Button>
          <p
            v-if="isParallelBranchEdge(modelValue, insertEdgeId)"
            class="task-hint"
          >
            请等各方全部办完后再更新单据状态。
          </p>
          <Button type="link" @click="insertEdgeId = ''">返回配置</Button>
        </section>
        <Form v-else-if="node" layout="vertical">
          <h3>
            {{
              node.type === 'userTask'
                ? '人工办理'
                : node.type === 'serviceTask'
                  ? '自动处理'
                  : node.name
            }}
          </h3>
          <Form.Item label="名称">
            <Input
              :value="node.name"
              :disabled="readonly"
              @update:value="patchNode({ name: $event })"
            />
          </Form.Item>
          <p class="task-explanation">
            {{ nodeSummary(node) }}
          </p>
          <section v-if="node.type === 'start'" class="task-settings">
            <h4>启动条件</h4>
            <p class="task-hint">
              可选；发起时按业务字段判断，只有满足条件才能启动。当前尚未发生审批，不能用任务审批结果作为启动条件。
            </p>
            <WorkflowConditionEditor
              :model-value="
                renameStateCondition(
                  node.startCondition,
                  variablePlan.renamedAliases,
                )
              "
              :variables="variablePlan.variables"
              :variable-labels="variableLabels"
              :variable-options="variableOptions"
              :readonly="readonly"
              @update:model-value="startCondition"
            />
          </section>
          <template v-if="node.type === 'userTask'">
            <p v-if="node.approverResolver" class="task-hint">
              此步按组织或交接安排确定审批人。请在简易审批中调整人选，或重新添加办理步骤。
            </p>
            <template v-else>
              <Form.Item label="办理人">
                <UserOrgSelector
                  :model-value="node.candidateUsers ?? []"
                  :selected-records="selectedRecords(node.candidateUsers)"
                  :selectable-types="['user']"
                  multiple
                  :disabled="readonly"
                  placeholder="选择办理人"
                  @update:model-value="
                    patchNode({ candidateUsers: ids($event) })
                  "
                />
              </Form.Item>
              <Form.Item label="可办理的角色或部门">
                <Select
                  v-bind="selectViewport.select"
                  mode="multiple"
                  :value="node.candidateGroups"
                  :disabled="readonly"
                  :options="
                    options.groups?.map((group) => ({
                      label: group.label,
                      value: group.value || group.id,
                    }))
                  "
                  placeholder="选择角色或部门"
                  @update:value="patchNode({ candidateGroups: ids($event) })"
                />
              </Form.Item>
              <Form.Item label="审批方式">
                <Select
                  v-bind="selectViewport.select"
                  :value="node.multiApprovalMode"
                  :disabled="readonly"
                  :options="approvalOptions"
                  @update:value="
                    patchNode({
                      multiApprovalMode:
                        $event as WorkflowTaskNode['multiApprovalMode'],
                    })
                  "
                />
              </Form.Item>
              <p v-if="node.multiApprovalMode === 'ALL'" class="task-hint">
                每人分别收到待办，全部通过才完成此任务；一人驳回产生驳回结果。后续路线可按审批结果分路。
              </p>
              <p v-if="node.multiApprovalMode === 'ANY'" class="task-hint">
                以最先办理的意见为准。同意或驳回都会关闭其余人的待办。
              </p>
              <div
                v-if="node.multiApprovalMode === 'SEQUENTIAL'"
                class="task-sequence"
              >
                <div v-for="(user, index) in node.candidateUsers" :key="user">
                  <div class="task-sequence-name">
                    {{ index + 1 }}. {{ userLabel(user) }}
                  </div>
                  <Button
                    size="small"
                    :disabled="readonly || index === 0"
                    @click="moveUser(index, -1)"
                  >
                    上移
                  </Button>
                  <Button
                    size="small"
                    :disabled="
                      readonly ||
                      index === (node.candidateUsers?.length ?? 0) - 1
                    "
                    @click="moveUser(index, 1)"
                  >
                    下移
                  </Button>
                </div>
              </div>
              <Checkbox
                :checked="node.allowSelfApproval"
                :disabled="readonly"
                @change="
                  patchNode({ allowSelfApproval: $event.target.checked })
                "
              >
                允许申请人办理此步骤
              </Checkbox>
            </template>
            <div v-if="node.actions?.includes('reject')" class="task-settings">
              <p class="task-hint">
                驳回必须配置结果分路，避免继续走通过路线。可以先生成通过 /
                驳回两路，再调整目标。
              </p>
              <Button
                :disabled="readonly"
                @click="
                  attempt(() =>
                    commit(addTaskResultBranches(modelValue, node!.id)),
                  )
                "
              >
                分别设置通过和驳回后的安排
              </Button>
            </div>
            <Collapse class="task-settings">
              <CollapsePanel key="form" header="办理表单与操作">
                <Checkbox
                  :checked="node.commentRequired"
                  :disabled="readonly"
                  @update:checked="patchNode({ commentRequired: $event })"
                >
                  审批意见必填
                </Checkbox>
                <Checkbox
                  :checked="node.batchApproval"
                  :disabled="readonly"
                  @update:checked="patchNode({ batchApproval: $event })"
                >
                  低风险单人只读步骤允许批量同意
                </Checkbox>
                <Form.Item label="可查看字段">
                  <Select
                    v-bind="selectViewport.select"
                    mode="multiple"
                    :value="node.readableFields"
                    :options="fieldOptions"
                    :disabled="readonly"
                    @update:value="patchNode({ readableFields: ids($event) })"
                  />
                </Form.Item>
                <Form.Item label="可填写字段">
                  <Select
                    v-bind="selectViewport.select"
                    mode="multiple"
                    :value="node.editableFields"
                    :options="editableOptions"
                    :disabled="readonly"
                    @update:value="patchNode({ editableFields: ids($event) })"
                  />
                </Form.Item>
                <Form.Item label="所有操作共同必填">
                  <Select
                    v-bind="selectViewport.select"
                    mode="multiple"
                    :value="node.requiredFields ?? []"
                    :options="
                      editableOptions.filter((f) =>
                        node?.editableFields?.includes(f.value),
                      )
                    "
                    :disabled="readonly"
                    placeholder="例如每次都要填写的核对说明"
                    @update:value="patchNode({ requiredFields: ids($event) })"
                  />
                </Form.Item>
                <Form.Item label="办理操作">
                  <Select
                    v-bind="selectViewport.select"
                    mode="multiple"
                    :value="node.actions"
                    :disabled="readonly || !!node.approverResolver"
                    :options="[
                      { value: 'approve', label: '通过 / 提交' },
                      { value: 'reject', label: '驳回（产生审批结果）' },
                      { value: 'return', label: '退回修改（回到前面办理）' },
                    ]"
                    @update:value="patchNode({ actions: ids($event) })"
                  />
                </Form.Item>
                <template v-if="node.actions?.includes('return')">
                  <Form.Item label="允许退回到">
                    <Select
                      v-bind="selectViewport.select"
                      mode="multiple"
                      :value="node.returnTargets ?? []"
                      :options="returnOptions"
                      :disabled="readonly"
                      placeholder="选择必经的前置办理步骤"
                      @update:value="patchNode({ returnTargets: ids($event) })"
                    />
                  </Form.Item>
                  <p class="task-hint">
                    退回会重新产生所选前置步骤的待办，填写完成后按原路线继续。只允许单人任务退回到必经的前置单人任务，不能跨并行范围；退回本身不修改业务状态。驳回是另一个操作，只产生驳回结果并按路线继续。
                  </p>
                  <p v-if="returnOptions.length === 0" class="task-hint">
                    当前没有可退回目标：请确认前面有必经单人办理步骤，且两者之间没有并行分支或汇合。
                  </p>
                </template>
                <div
                  v-for="action in node.actions"
                  :key="action"
                  class="action-config"
                >
                  <Select
                    v-bind="selectViewport.select"
                    v-if="!readonly && (node.actions?.length ?? 0) > 1"
                    :value="undefined"
                    :aria-label="`${actionLabel(action)}复制规则`"
                    placeholder="从其他操作复制填写规则"
                    :options="
                      node.actions
                        ?.filter((code) => code !== action)
                        .map((code) => ({
                          label: actionLabel(code),
                          value: code,
                        }))
                    "
                    @select="
                      (value: unknown) => copyForm(String(value), action)
                    "
                  />
                  <Form.Item :label="`${actionLabel(action)}时填写`">
                    <Select
                      v-bind="selectViewport.select"
                      mode="multiple"
                      :value="
                        node.actionForms?.[action]?.editableFields ??
                        node.editableFields
                      "
                      :options="
                        editableOptions.filter((field) =>
                          node?.editableFields?.includes(field.value),
                        )
                      "
                      :disabled="readonly"
                      @update:value="setActionFields(action, $event)"
                    />
                  </Form.Item>
                  <Form.Item :label="`${actionLabel(action)}时必填`">
                    <Select
                      v-bind="selectViewport.select"
                      mode="multiple"
                      :value="node.actionForms?.[action]?.requiredFields"
                      :options="
                        editableOptions.filter((field) =>
                          (
                            node?.actionForms?.[action]?.editableFields ??
                            node?.editableFields
                          )?.includes(field.value),
                        )
                      "
                      :disabled="readonly"
                      @update:value="actionRequired(action, $event)"
                    />
                  </Form.Item>
                </div>
                <section
                  class="action-preview"
                  aria-label="表单预览"
                  v-if="inspectedAction"
                >
                  <strong>表单预览</strong>
                  <Select
                    v-bind="selectViewport.select"
                    :value="inspectedAction"
                    @change="(v) => (previewAction = String(v))"
                    aria-label="预览办理操作"
                    :options="
                      node.actions?.map((code) => ({
                        value: code,
                        label: actionLabel(code),
                      }))
                    "
                  />
                  <div v-for="row in previewRows" :key="row.key">
                    <span>{{ row.label }}</span>
                    <strong :class="{ mandatory: row.mode === '必填' }">{{
                      row.mode
                    }}</strong>
                  </div>
                  <p v-if="previewRows.length === 0">尚未选择可查看字段。</p>
                  <small>实际办理时还会按当前人员的原单权限收窄。</small>
                </section>
                <p class="task-hint">
                  保存只保留填写内容，不完成任务。通过与驳回分别校验所选必填项。
                </p>
              </CollapsePanel>
            </Collapse>
          </template>
          <template v-if="node.type === 'serviceTask'">
            <Form.Item label="自动处理方式">
              <Select
                v-bind="selectViewport.select"
                :disabled="readonly"
                :value="node.operation"
                :options="[
                  { label: '更新业务状态', value: 'updateBoundState' },
                  { label: '回写原单字段', value: 'updateBoundFields' },
                ]"
                @change="changeOperation"
              />
            </Form.Item>
            <Form.Item label="允许的原状态">
              <Select
                v-bind="selectViewport.select"
                mode="multiple"
                placeholder="不限原状态"
                :disabled="readonly"
                :value="node.fromStates ?? []"
                :options="modelValue.businessBinding.stateMapping"
                @update:value="
                  (v) =>
                    patchNode({
                      fromStates:
                        Array.isArray(v) && v.length > 0
                          ? (v as (number | string)[])
                          : undefined,
                    })
                "
              />
            </Form.Item>
            <p v-if="node.fromStates?.length" class="task-hint">
              办理时如不符合上述状态，流程会停止本次提交并保留原待办。试跑时请核对原状态。
            </p>
            <template v-if="node.operation === 'updateBoundFields'">
              <Form.Item label="回写原单字段">
                <Select
                  v-bind="selectViewport.select"
                  mode="multiple"
                  aria-label="回写原单字段"
                  :value="writeKeys"
                  :disabled="readonly"
                  :options="writeOptions"
                  placeholder="选择可编辑的普通字段"
                  @update:value="changeWriteKeys"
                />
              </Form.Item>
              <WorkflowSimulationForm
                purpose="回写"
                :fields="writeFields"
                :model-value="node.fieldValues"
                :readonly="readonly"
                :required-fields="writeKeys"
                @update:model-value="
                  (fieldValues) => patchNode({ fieldValues })
                "
              />
              <p class="task-hint">
                固定值会覆盖原单当前值。执行人须有原单编辑权限。若还需更新状态，请串接另一个自动处理步骤。
              </p>
            </template>
            <template v-else>
              <Form.Item :label="`将 ${stateFieldTitle} 更新为`">
                <Select
                  v-bind="selectViewport.select"
                  :value="node.targetState"
                  :disabled="readonly"
                  :options="modelValue.businessBinding.stateMapping"
                  @update:value="
                    patchNode({ targetState: $event as number | string })
                  "
                />
              </Form.Item>
              <p class="task-hint">
                执行到这一步才修改业务状态；其他任务不会隐含改变状态。
              </p>
            </template>
          </template>
          <template v-if="node.type === 'exclusiveGateway'">
            <p class="task-hint">
              {{
                outgoing.length > 1
                  ? '只能命中一条路线。多条同时满足会阻止办理，均不满足时走其他情况。点击下方路线设置条件。'
                  : '选中的一路到达后直接继续，不等待其他路线。'
              }}
            </p>
          </template>
          <template v-if="node.type === 'parallelGateway'">
            <p class="task-hint">
              {{
                node.joinId
                  ? '所有分支同时开始，各自可包含多个办理步骤。'
                  : '等上面各项都办完后，再继续下一步。'
              }}
            </p>
            <Button
              v-if="node.joinId"
              :disabled="readonly"
              @click="
                attempt(() => commit(addParallelBranch(modelValue, node!.id)))
              "
            >
              ＋增加一路
            </Button>
          </template>
          <Form.Item v-if="node.type === 'end'" label="结束结果">
            <Select
              v-bind="selectViewport.select"
              :value="node.outcome"
              :disabled="readonly"
              :options="[
                { value: 'Approved', label: '通过' },
                { value: 'Rejected', label: '驳回' },
                { value: 'Withdrawn', label: '撤回' },
                { value: 'Terminated', label: '终止' },
              ]"
              @update:value="
                patchNode({ outcome: $event as WorkflowTaskNode['outcome'] })
              "
            />
          </Form.Item>
          <Collapse
            v-if="
              ['start', 'end', 'userTask', 'serviceTask'].includes(node.type)
            "
            class="task-settings"
          >
            <CollapsePanel key="copies" header="进入 / 完成抄送">
              <section
                v-for="(copy, index) in node.copies"
                :key="index"
                class="task-settings"
              >
                <Form.Item label="抄送时机">
                  <Select
                    v-bind="selectViewport.select"
                    :value="copy.event"
                    :disabled="readonly"
                    :options="[
                      { value: 'NodeEntered', label: '进入此步骤时' },
                      { value: 'NodeCompleted', label: '完成此步骤时' },
                    ]"
                    @update:value="
                      patchCopy(index, {
                        event: $event as 'NodeEntered' | 'NodeCompleted',
                      })
                    "
                  />
                </Form.Item>
                <Form.Item label="抄送用户">
                  <UserOrgSelector
                    :model-value="copy.candidateUsers"
                    :selected-records="selectedRecords(copy.candidateUsers)"
                    :selectable-types="['user']"
                    multiple
                    :disabled="readonly"
                    @update:model-value="
                      patchCopy(index, { candidateUsers: ids($event) })
                    "
                  />
                </Form.Item>
                <Form.Item label="抄送角色">
                  <Select
                    v-bind="selectViewport.select"
                    mode="multiple"
                    :value="copy.candidateGroups"
                    :disabled="readonly"
                    :options="
                      options.groups?.map((group) => ({
                        label: group.label,
                        value: group.value || group.id,
                      }))
                    "
                    @update:value="
                      patchCopy(index, { candidateGroups: ids($event) })
                    "
                  />
                </Form.Item>
                <Button
                  danger
                  type="link"
                  :disabled="readonly"
                  @click="
                    patchNode({
                      copies: node?.copies?.filter(
                        (_, current) => current !== index,
                      ),
                    })
                  "
                >
                  删除抄送
                </Button>
              </section>
              <Button
                :disabled="readonly"
                @click="
                  patchNode({
                    copies: [
                      ...(node?.copies ?? []),
                      {
                        event: 'NodeEntered',
                        candidateUsers: [],
                        candidateGroups: [],
                      },
                    ],
                  })
                "
              >
                ＋添加抄送
              </Button>
            </CollapsePanel>
          </Collapse>
          <Collapse
            v-if="
              notificationNode &&
              ['start', 'end', 'userTask', 'serviceTask'].includes(node.type)
            "
            class="task-settings"
          >
            <CollapsePanel key="notifications" header="进入 / 完成通知">
              <WorkflowNotificationEditor
                :node="notificationNode"
                :process-name="modelValue.name"
                :readonly="readonly"
                @change="updateNotifications($event)"
              />
            </CollapsePanel>
          </Collapse>
          <Collapse v-if="taskNotificationNode" class="task-settings">
            <CollapsePanel key="task-notifications" header="待办通知与提醒">
              <Form.Item label="到期前提醒（分钟）">
                <InputNumber
                  :value="node.reminderMinutes"
                  :min="1"
                  :max="525600"
                  :disabled="readonly"
                  @update:value="
                    patchNode({
                      reminderMinutes:
                        $event == null ? undefined : Number($event),
                    })
                  "
                />
              </Form.Item>
              <Form.Item label="办理时限（分钟）">
                <InputNumber
                  :value="node.deadlineMinutes"
                  :min="1"
                  :max="525600"
                  :disabled="readonly"
                  @update:value="
                    patchNode({
                      deadlineMinutes:
                        $event == null ? undefined : Number($event),
                    })
                  "
                />
              </Form.Item>
              <Form.Item
                v-if="
                  !node.approverResolver &&
                  node.deadlineMinutes &&
                  node.multiApprovalMode === 'NONE' &&
                  !node.batchApproval
                "
                label="到期后追加办理人"
              >
                <UserOrgSelector
                  :model-value="node.deadlineEscalationUsers ?? []"
                  :selected-records="
                    selectedRecords(node.deadlineEscalationUsers)
                  "
                  :selectable-types="['user']"
                  multiple
                  :disabled="readonly"
                  placeholder="选择有权接手的人员"
                  @update:model-value="
                    patchNode({
                      deadlineAdditionalReview: ids($event).length > 0,
                      deadlineEscalationUsers: ids($event),
                    })
                  "
                />
                <p>
                  保留原候选人，新增人员仍须有单据权限。到期检查完成后生效。
                </p>
              </Form.Item>
              <WorkflowNotificationEditor
                :node="taskNotificationNode"
                :process-name="modelValue.name"
                :readonly="readonly"
                @change="updateNotifications($event, true)"
              />
            </CollapsePanel>
          </Collapse>
          <div v-if="outgoing.length > 0" class="task-routes">
            <h4>下一步路线</h4>
            <div
              v-for="(route, index) in outgoing"
              :key="route.id"
              class="task-route-row"
            >
              <Button block @click="selectEdge(route.id)">
                {{ route.default ? '其他情况' : route.name || '继续' }} →
                {{
                  modelValue.nodes.find((item) => item.id === route.target)
                    ?.name
                }}
              </Button>
              <template
                v-if="
                  node.type === 'exclusiveGateway' &&
                  outgoing.length > 1 &&
                  !route.default
                "
              >
                <Button
                  size="small"
                  :disabled="readonly || index === 0"
                  @click="moveRoute(route.id, -1)"
                >
                  上移
                </Button>
                <Button
                  size="small"
                  :disabled="
                    readonly ||
                    index >= outgoing.filter((item) => !item.default).length - 1
                  "
                  @click="moveRoute(route.id, 1)"
                >
                  下移
                </Button>
              </template>
            </div>
          </div>
          <Button
            v-if="node.type !== 'end'"
            type="primary"
            block
            :disabled="readonly"
            @click="chooseInsertion(node.id)"
          >
            ＋添加下一步
          </Button>
          <Button
            v-if="['userTask', 'serviceTask'].includes(node.type)"
            danger
            type="link"
            :disabled="readonly"
            @click="deleteNode"
          >
            删除此步骤并接回后续
          </Button>
        </Form>
        <Form v-else-if="edge" layout="vertical">
          <h3>流转路线</h3>
          <p class="task-hint">
            {{
              modelValue.nodes.find((item) => item.id === edge!.source)?.name
            }}
            →
            {{
              modelValue.nodes.find((item) => item.id === edge!.target)?.name
            }}
          </p>
          <Form.Item label="路线名称">
            <Input
              :value="edge.name"
              :disabled="readonly"
              placeholder="例如：审批通过、金额超过一万元"
              @update:value="patchEdge({ name: $event })"
            />
          </Form.Item>
          <template
            v-if="
              modelValue.nodes.find((item) => item.id === edge!.source)
                ?.type === 'exclusiveGateway'
            "
          >
            <Checkbox
              :checked="edge.default"
              :disabled="readonly"
              @change="setDefault(!!$event.target.checked)"
            >
              其他情况（默认路线）
            </Checkbox>
          </template>
          <div v-if="!edge.default" class="task-settings">
            <h4>进入条件</h4>
            <WorkflowConditionEditor
              :model-value="
                renameStateCondition(
                  edge.condition,
                  variablePlan.renamedAliases,
                )
              "
              :variables="variables"
              :variable-labels="variableLabels"
              :variable-options="variableOptions"
              :readonly="readonly"
              @update:model-value="condition"
            />
          </div>
          <p class="task-hint">
            路线负责选择下一步；需要修改业务状态时，请插入自动处理步骤。
          </p>
          <Button
            type="primary"
            block
            :disabled="readonly"
            @click="insertEdgeId = edge.id"
          >
            ＋在此路线添加步骤
          </Button>
          <Button
            danger
            type="link"
            :disabled="readonly"
            @click="
              edit((graph) => {
                graph.edges = graph.edges.filter(
                  (item) => item.id !== edge!.id,
                );
              });
              selectedEdgeId = '';
            "
          >
            删除路线
          </Button>
        </Form>
        <div v-else class="task-hint">点击图中的步骤或路线查看配置。</div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
/* 画布与上下文侧栏共享高度，窄屏自动上下排列。 */
.task-designer {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}
.task-toolbar,
.task-toolbar-actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.task-toolbar {
  justify-content: space-between;
}
.action-config {
  border-top: 1px solid hsl(var(--border));
  padding-top: 0.75rem;
  margin-top: 0.75rem;
}
.action-config > .ant-select,
.action-preview > .ant-select {
  width: 100%;
  margin-block: 0.5rem;
}
.action-preview {
  background: hsl(var(--muted) / 55%);
  padding: 0.75rem;
  border-radius: 0.5rem;
}
.action-preview > div {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  margin-block: 0.375rem;
}
.action-preview small {
  display: block;
  color: hsl(var(--muted-foreground));
}
.mandatory {
  color: hsl(var(--primary));
}
.node-search {
  width: 13.75rem;
  max-width: 100%;
}
.task-section-title {
  font-weight: 600;
}
.task-toolbar strong {
  margin-right: 0.75rem;
}
.task-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 21.25rem;
  min-height: 33.75rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.5rem;
  overflow: hidden;
}
.task-canvas {
  min-width: 0;
  overflow: auto;
  background: hsl(var(--muted) / 30%);
}
.task-sidebar {
  padding: 1.125rem;
  border-left: 1px solid hsl(var(--border));
  max-height: 72vh;
  overflow: auto;
  background: hsl(var(--background));
}
.task-sidebar h3 {
  margin: 0 0 1rem;
  font-size: 1rem;
  font-weight: 600;
}
.task-hint {
  color: hsl(var(--muted-foreground));
  font-size: 0.75rem;
  line-height: 1.7;
}
.task-explanation {
  border-radius: 0.375rem;
  padding: 0.625rem;
  background: hsl(var(--primary) / 8%);
  font-size: 0.75rem;
}
.task-step-button {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  height: auto;
  padding: 0.75rem;
  margin-bottom: 0.625rem;
  text-align: left;
  white-space: normal;
}
.task-step-button small {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
}
.task-settings {
  margin: 1rem 0;
}
.task-routes {
  margin: 1rem 0;
}
.task-route-row {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}
.task-routes button {
  margin-bottom: 0.5rem;
  text-align: left;
  height: auto;
  white-space: normal;
}
.task-sequence > div {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin-bottom: 0.5rem;
}
.task-sequence-name {
  flex: 1;
}
.task-errors {
  margin: 0;
  padding-left: 1.25rem;
  max-height: 9.375rem;
  overflow: auto;
}
@container workflow (max-width: 60.0rem) {
  .task-body {
    grid-template-columns: 1fr;
  }
  .task-sidebar {
    border-left: 0;
    border-top: 1px solid hsl(var(--border));
    max-height: none;
  }
}
.task-designer {container:workflow / inline-size;min-width:0}
</style>
