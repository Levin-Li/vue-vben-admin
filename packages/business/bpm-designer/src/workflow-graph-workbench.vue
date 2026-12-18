<script setup lang="ts">
import type {
  WorkflowDefinitionVersion,
  WorkflowDesignerOptions,
} from './types';
import type { WorkflowStateGraph } from './workflow-state-graph';
import type { WorkflowTaskGraph } from './workflow-task-graph';

import { computed, nextTick, onBeforeUnmount, ref, toRaw, watch } from 'vue';

import { UserOrgSelector } from '@levin/admin-framework';
import {
  Alert,
  Button,
  Collapse,
  CollapsePanel,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Space,
  Switch,
} from 'ant-design-vue';

import { definitionFingerprint } from './definition-model';
import { describeWorkflow } from './workflow-description';
import { WorkflowDesignerService } from './workflow-designer-service';
import WorkflowGraphDesigner from './workflow-graph-designer.vue';
import { quickApprovalSettings } from './workflow-quick-approval';
import WorkflowQuickApproval from './workflow-quick-approval.vue';
import WorkflowSimulationForm from './workflow-simulation-form.vue';
import { validateStateGraph } from './workflow-state-graph';
import WorkflowTaskDesigner from './workflow-task-designer.vue';
import { validateTaskGraph } from './workflow-task-graph';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

type EditableGraph = WorkflowStateGraph | WorkflowTaskGraph;

const props = withDefaults(
  defineProps<{
    definition: EditableGraph;
    options?: WorkflowDesignerOptions;
    permissions?: {
      deleteSimulation?: boolean;
      publish?: boolean;
      save?: boolean;
      simulate?: boolean;
      viewSimulation?: boolean;
    };
    service?: WorkflowDesignerService;
    version: WorkflowDefinitionVersion;
  }>(),
  { options: () => ({}), permissions: () => ({}), service: undefined },
);
const emit = defineEmits<{
  pending: [value: boolean];
  refreshed: [value: WorkflowDefinitionVersion];
  'update:definition': [value: EditableGraph];
}>();
// 模拟办理人仅从设计器提供的候选中选择。
const simulationUserRootId = '__workflow_simulation_users__';
const loadSimulationUserRoot = async () => [
  { id: simulationUserRootId, name: '可选办理人' },
];

const loadSimulationUsers = async () =>
  (props.options.users || []).map((user) => ({
    id: user.id,
    name: user.label,
  }));
const resolveSimulationUsers = async (ids: string[]) =>
  (props.options.users || [])
    .filter((user) => ids.includes(user.id))
    .map((user) => ({
      id: user.id,
      name: user.label,
      kind: 'user' as const,
    }));
function allowedSimulationUser(value: unknown): string | undefined {
  return typeof value === 'string' &&
    props.options.users?.some((user) => user.id === value)
    ? value
    : undefined;
}

const service = computed(() => props.service ?? new WorkflowDesignerService());
const busy = ref(false);
const actionError = ref('');
const actionMessage = ref('');
const valid = ref(false);
const errors = ref<string[]>([]);
const dirty = computed(
  () =>
    definitionFingerprint(props.definition) !==
    definitionFingerprint(props.version.lowflowDefinition),
);
const editable = computed(
  () =>
    ['Draft', 'Testing'].includes(props.version.lifecycle) &&
    props.permissions.save !== false,
);
// 同一份草稿共享保存和检查，未应用的简易设置不得复用已有发布证明。
const quickForm = ref<{ build: () => WorkflowTaskGraph }>();
const diagram = ref(false);
const guided = ref(true);
const pending = ref(false);
watch(pending, (value) => emit('pending', value), { flush: 'sync' });
const resetKey = ref(0);
function discardQuickChanges() {
  pending.value = false;
  resetKey.value++;
}
const settings = computed(() =>
  props.definition.schemaVersion === 5
    ? quickApprovalSettings(props.definition)
    : undefined,
);
const guidedOnly = computed(
  () =>
    !!settings.value?.threshold ||
    settings.value?.steps.some(
      (step) =>
        step.criteria?.length ||
        step.commentRequired ||
        step.batchApproval ||
        step.repeat ||
        step.returnTo,
    ),
);
const quickKey = computed(() =>
  editable.value && props.definition.schemaVersion === 5 && settings.value
    ? props.version.id + definitionFingerprint(props.definition)
    : '',
);
const simple = computed(() => !!quickKey.value && !diagram.value);
const definitionValid = computed(() =>
  simple.value && props.definition.schemaVersion === 5
    ? validateTaskGraph(props.definition).length === 0
    : valid.value,
);
watch(quickKey, () => {
  pending.value = false;
});
watch(
  () => props.version.id,
  () => {
    diagram.value = false;
    guided.value = true;
  },
);
const canSimulate = computed(
  () =>
    editable.value &&
    !pending.value &&
    definitionValid.value &&
    simulationFormErrors.value.length === 0 &&
    !dirty.value &&
    props.permissions.simulate !== false &&
    (props.definition.simulationPolicy?.cases.length ?? 0) > 0,
);
// 再次检查期间或版本不一致时，不能继续用上一次的检查结果发布。
const proofStale = ref(false);
const canPublish = computed(
  () =>
    !proofStale.value &&
    props.permissions.publish !== false &&
    props.version.lifecycle === 'Testing' &&
    props.version.simulationReport?.successful &&
    !dirty.value &&
    !pending.value &&
    definitionValid.value,
);
const cases = computed(() => props.definition.simulationPolicy?.cases ?? []);
const simulationFields = computed(() =>
  Object.entries(props.definition.variables ?? {}).map(([key, variable]) => ({
    key,
    type: variable.type,
    state:
      props.definition.schemaVersion === 5 &&
      variable.source ===
        `business.${props.definition.businessBinding.stateField}`,
    title:
      props.options.stateBusinessObjects
        ?.find(
          (item) =>
            item.entityKey ===
            props.definition.businessBinding.businessEntityKey,
        )
        ?.fields.find((field) => variable.source === `business.${field.key}`)
        ?.title ?? key,
  })),
);
const eventOptions = computed(() =>
  (props.definition.schemaVersion === 4 ? props.definition.events : [])
    .filter((event) => !['task', 'timer'].includes(event.trigger))
    .map((event) => ({ label: event.title, value: event.id })),
);
const nodeOptions = computed(() =>
  props.definition.nodes.map((node) => ({ label: node.name, value: node.id })),
);
// 每个人工步骤明确其办理节点；表单字段来自该节点许可及绑定目录。
const approvalNodeOptions = computed(() =>
  props.definition.nodes
    .filter(
      (node) =>
        ('approval' in node && node.approval) ||
        ('type' in node && node.type === 'userTask'),
    )
    .map((node) => ({ label: node.name, value: node.id })),
);
const businessFields = computed(
  () =>
    props.options.stateBusinessObjects?.find(
      (item) =>
        item.entityKey === props.definition.businessBinding.businessEntityKey,
    )?.fields ?? [],
);
function stepNode(nodeId?: string) {
  return props.definition.nodes.find((node) => node.id === nodeId);
}
function stepForm(nodeId?: string, action?: string) {
  const node = stepNode(nodeId);
  if (!node) return undefined;
  return action && 'actionForms' in node
    ? node.actionForms?.[action]
    : undefined;
}
function stepRequired(nodeId?: string, action?: string) {
  return [
    ...new Set([
      ...(stepForm(nodeId, action)?.requiredFields ?? []),
      ...(stepNode(nodeId)?.requiredFields ?? []),
    ]),
  ];
}
function stepFields(nodeId?: string, action?: string) {
  const editable =
    stepForm(nodeId, action)?.editableFields ??
    stepNode(nodeId)?.editableFields ??
    [];
  return businessFields.value.filter((field) => editable.includes(field.key));
}
const simulationFormErrors = computed(() =>
  cases.value.flatMap((sample, index) =>
    sample.steps.flatMap((step, stepIndex) => {
      if (!step.action) return [];
      const node = stepNode(step.nodeId);
      if (
        !node ||
        !(
          ('approval' in node && node.approval) ||
          ('type' in node && node.type === 'userTask')
        )
      ) {
        if (!step.nodeId && Object.keys(step.formData ?? {}).length === 0)
          return [];
        return [`用例 ${index + 1} 第 ${stepIndex + 1} 步请选择办理状态。`];
      }
      return stepRequired(step.nodeId, step.action)
        .filter((key) => {
          const value = step.formData?.[key];
          return (
            value === undefined ||
            value === null ||
            (typeof value === 'string' && value.trim() === '') ||
            (Array.isArray(value) && value.length === 0)
          );
        })
        .map(
          (key) =>
            `用例 ${index + 1} 第 ${stepIndex + 1} 步请填写${businessFields.value.find((field) => field.key === key)?.title ?? key}。`,
        );
    }),
  ),
);
function setStepNode(index: number, stepIndex: number, nodeId: unknown) {
  changeCases((graph) => {
    const step = graph.simulationPolicy?.cases[index]?.steps[stepIndex];
    if (step) {
      step.nodeId = typeof nodeId === 'string' && nodeId ? nodeId : undefined;
      step.formData = {};
    }
  });
}
function setStepForm(
  index: number,
  stepIndex: number,
  formData: Record<string, unknown>,
) {
  changeCases((graph) => {
    const step = graph.simulationPolicy?.cases[index]?.steps[stepIndex];
    if (step) step.formData = formData;
  });
}
function changeCases(update: (graph: EditableGraph) => void) {
  if (!editable.value || busy.value) return;
  // Vue 代理不能直接 structuredClone，协议只包含 JSON 值。
  // eslint-disable-next-line unicorn/prefer-structured-clone
  const graph: EditableGraph = JSON.parse(JSON.stringify(props.definition));
  graph.simulationPolicy ??= { cases: [] };
  update(graph);
  emit('update:definition', graph);
}
function addCase() {
  changeCases((graph) =>
    graph.simulationPolicy!.cases.push({
      name: `用例 ${cases.value.length + 1}`,
      variables: {},
      steps: [],
    }),
  );
}
// 同一原状态的发起值与办理值在场景开始时相同，后续由自动处理步骤更新办理值。
function changeStateSample(
  index: number,
  key: 'expectState' | 'initialState',
  value: unknown,
) {
  changeCases((graph) => {
    const sample = graph.simulationPolicy?.cases[index];
    if (!sample) return;
    if (typeof value === 'string' || typeof value === 'number')
      sample[key] = value;
    else delete sample[key];
    if (key === 'initialState') {
      for (const field of simulationFields.value) {
        if (!field.state) continue;
        if (sample.initialState === undefined)
          delete sample.variables[field.key];
        else sample.variables[field.key] = sample.initialState;
      }
    }
  });
}
function variableValue(index: number, key: string, value: unknown) {
  changeCases((graph) => {
    graph.simulationPolicy!.cases[index]!.variables[key] = value;
  });
}
function selectStep(index: number, stepIndex: number, value: unknown) {
  changeCases((graph) => {
    const steps = graph.simulationPolicy?.cases[index]?.steps;
    if (!steps) return;
    switch (value) {
      case 'advance': {
        steps[stepIndex] = { advanceMinutes: 1 };
        break;
      }
      case 'approve':
      case 'reject': {
        steps[stepIndex] = {
          action: value,
          formData: {},
        };
        break;
      }
      case 'event': {
        steps[stepIndex] = { event: eventOptions.value[0]?.value ?? '' };
        break;
      }
    }
  });
}
// 切换版本、退出设计时废弃未完成的操作，不能将旧回包应用到新草稿。
let generation = 0;
function resetOperation() {
  generation++;
  proofStale.value = false;
  busy.value = false;
  actionError.value = '';
  actionMessage.value = '';
}
watch(() => props.version.id, resetOperation, { flush: 'sync' });
onBeforeUnmount(resetOperation);

function applyVersion(value: WorkflowDefinitionVersion) {
  const graph = value.lowflowDefinition;
  if (
    value.id !== props.version.id ||
    !graph ||
    (graph.schemaVersion !== 4 && graph.schemaVersion !== 5) ||
    graph.schemaVersion !== props.definition.schemaVersion
  )
    throw new Error('返回的流程版本与当前设计不一致，请重新打开流程。');
  const messages =
    graph.schemaVersion === 5
      ? validateTaskGraph(graph, true)
      : validateStateGraph(graph, true);
  if (messages.length > 0) throw new Error(messages.join('；'));
  emit('refreshed', value);
  emit('update:definition', structuredClone(toRaw(graph)));
}

// 首次试跑时，服务端会把校验后的业务绑定摘要写入版本。仅比较时补齐这一项，
// 不删改回包，不忽略已有摘要变化或审批步骤、状态和业务字段的差异。
function matchesSimulation(
  graph: WorkflowTaskGraph,
  tested: WorkflowDefinitionVersion,
) {
  const actual = tested.lowflowDefinition;
  if (actual?.schemaVersion !== 5 || !actual.businessBinding) return false;
  const binding = actual.businessBinding;
  const added =
    !Object.hasOwn(graph.businessBinding, 'contractDigest') &&
    'contractDigest' in binding &&
    typeof binding.contractDigest === 'string' &&
    /^[a-f0-9]{64}$/i.test(binding.contractDigest);
  const expected = added
    ? {
        ...graph,
        businessBinding: {
          ...graph.businessBinding,
          contractDigest: binding.contractDigest,
        },
      }
    : graph;
  return definitionFingerprint(actual) === definitionFingerprint(expected);
}

function saveSimple(check: boolean) {
  if (
    !simple.value ||
    !editable.value ||
    busy.value ||
    (check && props.permissions.simulate === false)
  )
    return;
  const id = props.version.id;
  const token = generation;
  return run(
    async () => {
      const graph = quickForm.value?.build();
      if (!graph) throw new Error('请先设置审批人。');
      const errors = validateTaskGraph(graph);
      if (errors.length > 0) throw new Error(errors.join('；'));
      const fingerprint = definitionFingerprint(graph);
      if (
        !check ||
        fingerprint !== definitionFingerprint(props.version.lowflowDefinition)
      ) {
        const saved = await service.value.saveDraft(
          id,
          graph,
          props.version.optimisticLock,
        );
        if (!check || token !== generation) return saved;
        // 先同步修订号。检查失败后可复用已保存的版本，不覆盖其他人的修改。
        applyVersion(saved);
        await nextTick();
        if (token !== generation) return saved;
        if (
          !canSimulate.value ||
          !simple.value ||
          definitionFingerprint(props.definition) !== fingerprint
        )
          throw new Error('草稿已保存，请核对版本及检查权限后重试。');
      }
      if (props.permissions.simulate === false)
        throw new Error('当前没有试跑权限。');
      proofStale.value = true;
      const tested = await service.value.startSimulation(id);
      if (!matchesSimulation(graph, tested))
        throw new Error('流程已被修改，请重新打开后核对审批安排。');
      return tested;
    },
    check ? '已完成检查，请核对结果。' : '草稿已保存。',
  );
}

function continueInDiagram(graph: WorkflowTaskGraph) {
  emit('update:definition', graph);
  diagram.value = true;
}

async function run(
  action: () => Promise<WorkflowDefinitionVersion>,
  message: string,
) {
  if (busy.value) return;
  const token = generation;
  busy.value = true;
  actionError.value = '';
  actionMessage.value = '';
  try {
    const value = await action();
    if (token !== generation) return;
    applyVersion(value);
    // 当前回包通过版本和内容核验后，失败报告同样需要展示给设计者。
    if (value.simulationReport) proofStale.value = false;
    actionMessage.value = message;
  } catch (error) {
    if (token !== generation) return;
    // 请求层可能抛出结构化业务错误；只展示已脱敏的消息，不展开响应正文。
    if (error instanceof Error) actionError.value = error.message;
    else if (typeof error === 'string') actionError.value = error;
    else if (
      error &&
      typeof error === 'object' &&
      'msg' in error &&
      typeof error.msg === 'string'
    )
      actionError.value = error.msg;
    else actionError.value = '操作失败，请重试。';
  } finally {
    if (token === generation) busy.value = false;
  }
}
</script>

<template>
  <section class="state-workbench">
    <!-- 发布与模拟使用服务端真实版本生命周期，任何编辑都撤销旧证明资格。 -->
    <Space v-if="quickKey" class="design-modes" wrap>
      <Button
        :type="simple && guided ? 'primary' : 'default'"
        :disabled="busy || pending"
        @click="
          diagram = false;
          guided = true;
        "
      >
        业务审批设计
      </Button>
      <Button
        :type="simple && !guided ? 'primary' : 'default'"
        :disabled="busy || pending || guidedOnly"
        @click="
          diagram = false;
          guided = false;
        "
      >
        简易审批
      </Button>
      <Button
        :type="simple ? 'default' : 'primary'"
        :disabled="busy || pending"
        @click="diagram = true"
      >
        复杂流程设计
      </Button>
      <Button v-if="pending" :disabled="busy" @click="discardQuickChanges">
        取消本次设置
      </Button>
      <span v-if="pending">需要调整路线时，请点击“生成后继续设计”。</span>
    </Space>
    <div class="workbench-toolbar">
      <Space wrap>
        <template v-if="simple">
          <Button
            :disabled="busy || (!dirty && !pending)"
            @click="saveSimple(false)"
          >
            保存草稿
          </Button>
          <Button
            v-if="permissions.simulate !== false"
            type="primary"
            :loading="busy"
            @click="saveSimple(true)"
          >
            保存并检查
          </Button>
        </template>
        <Button
          v-if="!simple && permissions.save !== false"
          :loading="busy"
          :disabled="!editable || !dirty || pending"
          @click="
            run(
              () =>
                service.saveDraft(
                  version.id,
                  definition,
                  version.optimisticLock,
                ),
              '草稿已保存，完成设计后试跑流程。',
            )
          "
        >
          保存草稿
        </Button>
        <Button
          v-if="!simple && permissions.simulate !== false"
          :loading="busy"
          :disabled="!canSimulate"
          type="primary"
          @click="
            run(
              () => service.startSimulation(version.id),
              '已完成试跑，请查看检查结果。',
            )
          "
        >
          试跑流程
        </Button>
        <Popconfirm
          v-if="permissions.publish !== false"
          title="确认发布这版流程？新申请将使用这版安排。"
          ok-text="确认发布"
          cancel-text="再看看"
          :disabled="!canPublish || busy"
          @confirm="
            run(
              () => service.publishAfterSimulation(version.id),
              '版本已发布。',
            )
          "
        >
          <Button type="primary" :disabled="!canPublish || busy">发布</Button>
        </Popconfirm>
      </Space>
      <span v-if="simple">{{
        permissions.simulate === false
          ? '保存后请有权限的同事检查流程。'
          : '检查会自动保存并试跑，不会正式发起审批。检查通过后再确认发布。'
      }}</span>
      <span v-else>修改设计 → 保存草稿 → 试跑流程 → 发布</span>
    </div>
    <Alert
      v-if="actionError"
      :message="actionError"
      type="error"
      show-icon
      class="mb-3"
    />
    <Alert
      v-if="actionMessage"
      :message="actionMessage"
      type="success"
      show-icon
      class="mb-3"
    />
    <Alert
      v-if="!editable"
      message="当前版本为只读。如需调整，请新建草稿版本。"
      type="info"
      show-icon
      class="mb-3"
    />
    <WorkflowQuickApproval
      v-if="simple && definition.schemaVersion === 5"
      :key="resetKey + quickKey"
      ref="quickForm"
      :guided="guided"
      :defaults="
        businessFields.find(
          (field) => field.key === definition.businessBinding.stateField,
        )?.approvalDefaults
      "
      :candidates="options.users"
      :groups="options.groups"
      :fields="businessFields"
      @pending="pending = $event"
      :graph="definition"
      :disabled="busy"
      @generated="continueInDiagram"
    />
    <p v-if="simple && !pending && cases.length > 0">
      已生成
      {{ cases.length }}
      个试跑场景，包括全部通过和每一步驳回。实际审批人仍须有权查看这张单据。
    </p>
    <details v-if="!simple && definition.schemaVersion === 5" class="mb-3">
      <summary>流程说明</summary>
      <ol>
        <li
          v-for="(line, index) in describeWorkflow(definition, options)"
          :key="index"
        >
          {{ line }}
        </li>
      </ol>
    </details>
    <WorkflowTaskDesigner
      :key="version.id"
      v-if="!simple && definition.schemaVersion === 5"
      :model-value="definition"
      :options="options"
      :readonly="!editable || busy"
      @update:model-value="emit('update:definition', $event)"
      @validate="
        (value, messages) => {
          valid = value;
          errors = messages;
        }
      "
    />
    <WorkflowGraphDesigner
      v-else-if="definition.schemaVersion === 4"
      :model-value="definition"
      :options="options"
      :readonly="!editable || busy"
      @update:model-value="emit('update:definition', $event)"
      @validate="
        (value, messages) => {
          valid = value;
          errors = messages;
        }
      "
    />
    <Collapse v-if="!simple" class="mt-4">
      <CollapsePanel key="cases" header="试跑场景：看看不同情况下怎么走">
        <p>
          为每条路线配置业务条件值和操作步骤。检查使用服务端隔离引擎，不写正式业务或发送通知。
        </p>
        <article
          v-for="(item, index) in cases"
          :key="index"
          class="simulation-case"
        >
          <Form
            layout="vertical"
            :data-form-id="`workflow-simulation-${index}`"
            data-form-name="流程模拟用例"
          >
            <Form.Item label="用例名称">
              <Input
                :value="item.name"
                :disabled="!editable || busy"
                @update:value="
                  (value) =>
                    changeCases((graph) => {
                      graph.simulationPolicy!.cases[index]!.name = value;
                    })
                "
              />
            </Form.Item>
            <div class="simulation-variables">
              <template v-if="definition.schemaVersion === 5">
                <Form.Item label="试跑原状态">
                  <Select
                    v-bind="selectViewport.select"
                    allow-clear
                    aria-label="试跑原状态"
                    :value="item.initialState"
                    :disabled="!editable || busy"
                    :options="definition.businessBinding.stateMapping"
                    placeholder="单据发起前的状态"
                    @update:value="
                      (v) => changeStateSample(index, 'initialState', v)
                    "
                  />
                </Form.Item>
                <Form.Item label="期望最终业务状态">
                  <Select
                    v-bind="selectViewport.select"
                    allow-clear
                    aria-label="期望最终业务状态"
                    :value="item.expectState"
                    :disabled="!editable || busy"
                    :options="definition.businessBinding.stateMapping"
                    placeholder="可选，结束时比对"
                    @update:value="
                      (v) => changeStateSample(index, 'expectState', v)
                    "
                  />
                </Form.Item>
              </template>
              <Form.Item
                v-for="field in simulationFields.filter(
                  (f) => !f.state || item.initialState === undefined,
                )"
                :key="field.key"
                :label="field.title"
              >
                <Switch
                  v-if="field.type === 'boolean'"
                  :checked="Boolean(item.variables[field.key])"
                  :disabled="!editable || busy"
                  @update:checked="variableValue(index, field.key, $event)"
                />
                <InputNumber
                  v-else-if="['integer', 'decimal'].includes(field.type)"
                  :value="item.variables[field.key] as number"
                  :disabled="!editable || busy"
                  @update:value="variableValue(index, field.key, $event)"
                />
                <Input
                  v-else
                  :value="item.variables[field.key] as string"
                  :disabled="!editable || busy"
                  @update:value="variableValue(index, field.key, $event)"
                />
              </Form.Item>
            </div>
            <div
              v-for="(step, stepIndex) in item.steps"
              :key="stepIndex"
              class="simulation-step"
            >
              <Select
                v-bind="selectViewport.select"
                :value="
                  step.action ||
                  (step.advanceMinutes === undefined ? 'event' : 'advance')
                "
                :disabled="!editable || busy"
                placeholder="选择操作"
                :options="[
                  ...(definition.schemaVersion === 4
                    ? [
                        { value: 'event', label: '触发事件' },
                        { value: 'advance', label: '等待定时器' },
                      ]
                    : []),
                  { value: 'approve', label: '人工同意' },
                  { value: 'reject', label: '人工拒绝' },
                ]"
                @update:value="selectStep(index, stepIndex, $event)"
              />
              <Select
                v-bind="selectViewport.select"
                v-if="!step.action && step.advanceMinutes === undefined"
                :value="step.event"
                :disabled="!editable || busy"
                placeholder="选择事件"
                :options="eventOptions"
                @update:value="
                  (value) =>
                    changeCases((graph) => {
                      graph.simulationPolicy!.cases[index]!.steps[
                        stepIndex
                      ]!.event = value == null ? undefined : String(value);
                    })
                "
              />
              <InputNumber
                v-else-if="step.advanceMinutes !== undefined"
                :value="step.advanceMinutes"
                :min="1"
                :disabled="!editable || busy"
                placeholder="等待分钟数"
                @update:value="
                  (value) =>
                    changeCases((graph) => {
                      graph.simulationPolicy!.cases[index]!.steps[
                        stepIndex
                      ]!.advanceMinutes = Number(value);
                    })
                "
              />
              <UserOrgSelector
                v-else
                :key="JSON.stringify(options.users || [])"
                :model-value="step.userId"
                :disabled="!editable || busy"
                :max-select-count="1"
                :org-load-api="loadSimulationUserRoot"
                :user-load-api="loadSimulationUsers"
                :resolve-records="resolveSimulationUsers"
                :selectable-types="['user']"
                value-mode="id"
                placeholder="办理人"
                @update:model-value="
                  (value: unknown) =>
                    changeCases((graph) => {
                      graph.simulationPolicy!.cases[index]!.steps[
                        stepIndex
                      ]!.userId = allowedSimulationUser(value);
                    })
                "
              />
              <Select
                v-bind="selectViewport.select"
                v-if="step.action"
                :value="step.nodeId"
                :disabled="!editable || busy"
                placeholder="选择办理任务"
                allow-clear
                aria-label="模拟办理任务"
                :options="approvalNodeOptions"
                @update:value="setStepNode(index, stepIndex, $event)"
              />
              <Select
                v-bind="selectViewport.select"
                :value="step.expectNodeId"
                :disabled="!editable || busy"
                allow-clear
                placeholder="期望到达步骤（可选）"
                :options="nodeOptions"
                @update:value="
                  (value) =>
                    changeCases((graph) => {
                      graph.simulationPolicy!.cases[index]!.steps[
                        stepIndex
                      ]!.expectNodeId =
                        value == null ? undefined : String(value);
                    })
                "
              />
              <Button
                :disabled="!editable || busy"
                danger
                @click="
                  changeCases((graph) => {
                    graph.simulationPolicy!.cases[index]!.steps.splice(
                      stepIndex,
                      1,
                    );
                  })
                "
              >
                移除步骤
              </Button>
              <WorkflowSimulationForm
                v-if="step.action && step.nodeId"
                :fields="stepFields(step.nodeId, step.action)"
                :model-value="step.formData"
                :required-fields="stepRequired(step.nodeId, step.action)"
                :readonly="!editable || busy"
                @update:model-value="setStepForm(index, stepIndex, $event)"
              />
            </div>
            <Space class="mt-2">
              <Button
                :disabled="!editable || busy"
                @click="
                  changeCases((graph) =>
                    graph.simulationPolicy!.cases[index]!.steps.push({
                      ...(definition.schemaVersion === 5
                        ? { action: 'approve', formData: {} }
                        : { event: eventOptions[0]?.value ?? '' }),
                    }),
                  )
                "
              >
                添加步骤
              </Button>
              <Button
                danger
                :disabled="!editable || busy"
                @click="
                  changeCases((graph) => {
                    graph.simulationPolicy!.cases.splice(index, 1);
                  })
                "
              >
                删除用例
              </Button>
            </Space>
          </Form>
        </article>
        <Alert
          v-if="simulationFormErrors.length > 0"
          class="mb-3"
          type="warning"
          :message="simulationFormErrors.join('；')"
        />
        <Button :disabled="!editable || busy" @click="addCase">
          添加试跑场景
        </Button>
      </CollapsePanel>
      <CollapsePanel
        key="checks"
        :header="`设计检查（${errors.length} 项待处理）`"
      >
        <ul>
          <li v-for="error in errors" :key="error">{{ error }}</li>
        </ul>
        <p v-if="errors.length === 0">设计检查通过，请保存草稿并试跑流程。</p>
      </CollapsePanel>
    </Collapse>
    <Alert
      v-if="version.simulationReport && !proofStale && !pending && !dirty"
      class="mt-4"
      :type="version.simulationReport.successful ? 'success' : 'warning'"
      :message="
        version.simulationReport.successful ? '模拟检查通过' : '模拟检查未通过'
      "
      :description="
        version.simulationReport.message ||
        `已检查 ${version.simulationReport.coveredBranches?.length ?? 0} 条办理路径，尚未检查 ${version.simulationReport.uncoveredBranches?.length ?? 0} 条。`
      "
      show-icon
    />
  </section>
</template>

<style scoped>
/* 主要动作始终在图前，检查用例为结构化编辑，不要求业务人员填写原始 JSON。 */
.design-modes {
  display: flex;
  padding-bottom: 1.5rem;
}
.workbench-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
.workbench-toolbar > span {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
}
.simulation-case {
  border: 1px solid hsl(var(--border));
  border-radius: 0.5rem;
  padding: 0.875rem;
  margin: 0.75rem 0;
}
.simulation-step,
.simulation-variables {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8.75rem, 1fr));
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}
</style>
