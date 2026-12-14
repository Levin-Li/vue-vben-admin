<script setup lang="ts">
import type { WorkflowDesignerOptions } from './types';
import type { ApprovalStep } from './workflow-quick-approval';
import type {
  WorkflowBusinessObjectField,
  WorkflowStateValue,
} from './workflow-state-graph';
import type { WorkflowTaskGraph } from './workflow-task-graph';

import { computed, ref, watch } from 'vue';

import { UserOrgSelector } from '@levin/admin-framework';
import {
  Alert,
  Button,
  Checkbox,
  Form,
  InputNumber,
  Select,
  Space,
} from 'ant-design-vue';

import { describeApprovalStep, describeWorkflow } from './workflow-description';
import {
  buildApprovalPlan,
  quickApprovalSettings,
} from './workflow-quick-approval';

const props = defineProps<{
  candidates?: WorkflowDesignerOptions['users'];
  defaults?: WorkflowBusinessObjectField['approvalDefaults'];
  disabled: boolean;
  fields: {
    conditionAllowed?: boolean;
    key: string;
    title?: string;
    type?: string;
  }[];
  graph: WorkflowTaskGraph;
  groups?: WorkflowDesignerOptions['groups'];
  guided?: boolean;
}>();
const emit = defineEmits<{
  generated: [graph: WorkflowTaskGraph];
  pending: [value: boolean];
}>();
// 宿主已按当前身份加载候选。独立使用且没有传入目录时保留公共组织选择器。
const people = computed(() =>
  (props.candidates ?? []).map((user) => ({ id: user.id, name: user.label })),
);
const loadRoot = async () => [{ id: 'workflow_reviewers', name: '可选审批人' }];
const loadPeople = async () => people.value;
const searchPeople = async ({ keyword }: { keyword: string }) =>
  people.value.filter((user) =>
    user.name.toLocaleLowerCase().includes(keyword.trim().toLocaleLowerCase()),
  );
const resolvePeople = async (ids: string[]) =>
  people.value
    .filter((user) => ids.includes(user.id))
    .map((user) => ({ ...user, kind: 'user' as const }));
const initial = quickApprovalSettings(props.graph)!;
const linked = ref(initial.linked);
const initialSteps: ApprovalStep[] =
  initial.steps.length > 0 ? initial.steps : [{ kind: 'person', ids: [] }];
const steps = ref(
  initialSteps.map((step) => ({ ...step, ids: [...step.ids] })),
);
const methods = [
  { label: '指定一人', value: 'person' },
  { label: '直属上级', value: 'manager' },
  { label: '部门负责人', value: 'departmentHead' },
  { label: '指定人员（允许代办）', value: 'staffCover' },
  { label: '按角色选人', value: 'role' },
  { label: '按部门选人', value: 'org' },
  { label: '会签 · 全部同意', value: 'all' },
  { label: '或签 · 一人办理', value: 'any' },
];
// 公共选择器在单人模式返回一个标识，多人模式返回列表，清空时两种都须移除旧值。
function selectedIds(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  return typeof value === 'string' && value ? [value] : [];
}
function groupOptions(kind: ApprovalStep['kind']) {
  return (props.groups ?? [])
    .filter(
      (item) =>
        item.kind === kind && (item.value || item.id).startsWith(`${kind}:`),
    )
    .map((item) => ({ value: item.value || item.id, label: item.label }));
}
function move(index: number, delta: number) {
  const target = index + delta;
  if (props.disabled || target < 0 || target >= steps.value.length) return;
  const step = steps.value.splice(index, 1)[0];
  if (step) steps.value.splice(target, 0, step);
}
function choose(step: ApprovalStep, kind: ApprovalStep['kind']) {
  if (props.disabled || kind === step.kind) return;
  if (!(['all', 'any'].includes(kind) && ['all', 'any'].includes(step.kind)))
    step.ids = [];
  step.kind = kind;
  if (kind === 'manager' || kind === 'departmentHead') step.level = 1;
  else delete step.level;
}
function hierarchyOptions(kind: ApprovalStep['kind']) {
  return Array.from({ length: 10 }, (_, i) => {
    if (kind === 'manager')
      return {
        value: i + 1,
        label: i === 0 ? '申请人的直属上级' : `申请人的第${i + 1}级上级`,
      };
    return {
      value: i + 1,
      label: i === 0 ? '申请人所在部门负责人' : `向上${i}级的部门负责人`,
    };
  });
}
function appendSuperior(index: number) {
  const step = steps.value[index];
  if (
    props.disabled ||
    !step ||
    steps.value.length >= 10 ||
    (step.level ?? 1) >= 10
  )
    return;
  steps.value.splice(index + 1, 0, {
    kind: step.kind,
    ids: [],
    level: (step.level ?? 1) + 1,
  });
}
// 只使用业务显式声明且仍属于当前状态目录的值。保留数字 0，拒绝字符串代替数字。
const defaults = initial.steps.length === 0 ? props.defaults : undefined;
function suggested(value?: WorkflowStateValue) {
  return props.graph.businessBinding.stateMapping.some(
    (item) => item.value === value,
  )
    ? value
    : undefined;
}
const submitted = ref(initial.submitted ?? suggested(defaults?.submitted));
const approved = ref<undefined | WorkflowStateValue>(
  initial.approved ?? suggested(defaults?.approved),
);
const rejected = ref<undefined | WorkflowStateValue>(
  initial.rejected ?? suggested(defaults?.rejected),
);
const readableFields = ref(
  defaults?.readableFields
    ? props.fields
        .filter((field) => defaults.readableFields?.includes(field.key))
        .map((field) => field.key)
    : [...initial.readableFields],
);
const fieldOptions = computed(() =>
  props.fields.map((field) => ({
    value: field.key,
    label: field.title || field.key,
  })),
);
// 方案只在空白时提供，已配置步骤不会被一键替换。
const presets: { kinds: ApprovalStep['kind'][]; label: string }[] = [
  { label: '直属上级审批', kinds: ['manager'] },
  { label: '上级 → 部门负责人', kinds: ['manager', 'departmentHead'] },
  { label: '多人会签', kinds: ['all'] },
  { label: '任选一人办理', kinds: ['any'] },
];
function usePreset(kinds: ApprovalStep['kind'][]) {
  steps.value = kinds.map((kind) => ({
    kind,
    ids: [],
    ...(['departmentHead', 'manager'].includes(kind) ? { level: 1 } : {}),
  }));
}
const numericFields = computed(() =>
  props.fields
    .filter(
      (f) =>
        f.conditionAllowed === true &&
        (f.type === 'integer' || f.type === 'decimal') &&
        f.key !== props.graph.businessBinding.stateField,
    )
    .map((f) => ({ label: f.title || f.key, value: f.key, type: f.type })),
);
const limitField = ref(initial.threshold?.field);
const minimum = ref(initial.threshold?.minimum);
const selectedField = computed(() =>
  numericFields.value.find((f) => f.value === limitField.value),
);
const sample = ref<number>();
const refusal = ref(0);
const sampleValid = computed(
  () =>
    typeof sample.value === 'number' &&
    Number.isFinite(sample.value) &&
    (selectedField.value?.type !== 'integer' ||
      Number.isSafeInteger(sample.value)),
);
const skipsLast = computed(
  () =>
    !!limitField.value &&
    sampleValid.value &&
    Number(sample.value) < (minimum.value ?? 0),
);
const route = computed(() =>
  skipsLast.value ? steps.value.slice(0, -1) : steps.value,
);
watch(
  () => route.value.length,
  () => {
    if (refusal.value > route.value.length) refusal.value = 0;
  },
);
const outcomes = computed(() => [
  { label: '全部同意', value: 0 },
  ...route.value.map((_, i) => ({
    label: `第${i + 1}步驳回`,
    value: i + 1,
  })),
]);
const resultLabel = computed(
  () =>
    props.graph.businessBinding.stateMapping.find(
      (item) =>
        item.value === (refusal.value ? rejected.value : approved.value),
    )?.label,
);
const error = ref('');
const directory = computed(() => ({
  users: props.candidates,
  groups: props.groups,
  fields: props.fields.map((f) => ({
    key: f.key,
    label: f.title || '业务信息',
  })),
}));
const current = computed(() => ({
  limitField: limitField.value,
  minimum: limitField.value ? minimum.value : undefined,
  steps: steps.value,
  approved: approved.value,
  rejected: rejected.value,
  submitted: submitted.value,
  readableFields: readableFields.value,
  linked: linked.value,
}));
const original = JSON.stringify({
  limitField: initial.threshold?.field,
  minimum: initial.threshold?.minimum,
  steps: initialSteps,
  approved: initial.approved,
  rejected: initial.rejected,
  submitted: initial.submitted,
  readableFields: initial.readableFields,
  linked: initial.linked,
});
watch(
  () => JSON.stringify(current.value),
  (value) => {
    error.value = '';
    emit('pending', value !== original);
  },
  { flush: 'sync' },
);

function build() {
  if (
    readableFields.value.some(
      (key) => !props.fields.some((field) => field.key === key),
    )
  )
    throw new Error('部分内容已不可用，请重新选择。');
  const type = selectedField.value?.type;
  if (limitField.value && type !== 'integer' && type !== 'decimal')
    throw new Error('加审条件已不可用，请重新选择。');
  return buildApprovalPlan(initial.source, {
    threshold:
      limitField.value && (type === 'integer' || type === 'decimal')
        ? { field: limitField.value, type, minimum: minimum.value ?? 0 }
        : undefined,
    ...current.value,
    mode: linked.value ? 'linked' : 'update',
    submitted: linked.value ? undefined : submitted.value,
  });
}
// 即使结果尚未选定，也能先核对人员和顺序。预览不修改已保存的版本。
const draft = computed(() => {
  try {
    return build();
  } catch (error_) {
    return error_ instanceof Error ? error_.message : '请核对审批安排。';
  }
});
const issue = computed(() =>
  typeof draft.value === 'string' ? draft.value : '',
);
const preview = computed(() => {
  if (typeof draft.value !== 'string')
    return describeWorkflow(draft.value, directory.value);
  return steps.value.map(
    (step, i) =>
      `第${i + 1}步，${describeApprovalStep(step, directory.value)}。`,
  );
});
defineExpose({ build });
function generate() {
  if (props.disabled) return;
  try {
    const graph = build();
    emit('pending', false);
    emit('generated', graph);
  } catch (error_) {
    error.value = error_ instanceof Error ? error_.message : '请核对审批设置。';
  }
}
</script>

<template>
  <section
    class="quick-approval"
    :aria-label="guided ? '业务审批设计' : '简易审批'"
    :class="{ guided }"
  >
    <section
      v-if="
        guided &&
        initial.steps.length === 0 &&
        steps.length === 1 &&
        steps[0]?.kind === 'person' &&
        steps[0].ids.length === 0
      "
      class="plans"
    >
      <strong>常用审批方案</strong>
      <Space wrap>
        <Button
          v-for="preset in presets"
          :key="preset.label"
          :disabled="disabled"
          @click="usePreset(preset.kinds)"
        >
          {{ preset.label }}
        </Button>
      </Space>
    </section>
    <strong>谁来审批</strong>
    <p v-if="!guided">
      按下面的顺序逐步审批，任一步驳回即结束。需要按金额选择下一步或让多个部门同时办理，请使用复杂流程设计。
    </p>
    <div v-if="!guided">
      <Checkbox v-model:checked="linked" :disabled="disabled">
        只记录审批结果，不更新业务状态
      </Checkbox>
    </div>
    <Form
      data-form-id="workflow-quick-approval"
      data-form-name="简易审批"
      layout="vertical"
      name="workflow-quick-approval"
      class="quick-fields"
    >
      <div class="review-steps">
        <div v-for="(step, index) in steps" :key="index" class="review-step">
          <strong>第{{ index + 1 }}步</strong>
          <Select
            :aria-label="`第${index + 1}步审批方式`"
            :value="step.kind"
            :options="methods"
            :disabled="disabled"
            @update:value="choose(step, $event as ApprovalStep['kind'])"
          />
          <Select
            v-if="step.kind === 'manager' || step.kind === 'departmentHead'"
            v-model:value="step.level"
            :options="hierarchyOptions(step.kind)"
            :disabled="disabled"
            :aria-label="`第${index + 1}步查找范围`"
          />
          <Select
            v-else-if="step.kind === 'org' || step.kind === 'role'"
            :key="step.kind"
            show-search
            option-filter-prop="label"
            :disabled="disabled"
            :value="step.ids[0]"
            :options="groupOptions(step.kind)"
            :placeholder="step.kind === 'org' ? '选择部门' : '选择角色'"
            @update:value="
              step.ids = typeof $event === 'string' ? [$event] : []
            "
          />
          <UserOrgSelector
            v-else
            :key="JSON.stringify([step.kind, candidates])"
            :org-load-api="candidates ? loadRoot : undefined"
            :user-load-api="candidates ? loadPeople : undefined"
            :user-search-api="candidates ? searchPeople : undefined"
            :resolve-records="candidates ? resolvePeople : undefined"
            :model-value="
              ['person', 'staffCover'].includes(step.kind)
                ? step.ids[0]
                : step.ids
            "
            :selectable-types="['user']"
            value-mode="id"
            :max-select-count="
              ['person', 'staffCover'].includes(step.kind) ? 1 : 10
            "
            multiple
            :disabled="disabled"
            :placeholder="
              ['person', 'staffCover'].includes(step.kind)
                ? '选择审批人'
                : '选择 2 至 10 位审批人'
            "
            @update:model-value="step.ids = selectedIds($event)"
          />
          <div class="step-actions">
            <Button
              size="small"
              :disabled="disabled || index === 0"
              @click="move(index, -1)"
            >
              上移
            </Button>
            <Button
              size="small"
              :disabled="disabled || index === steps.length - 1"
              @click="move(index, 1)"
            >
              下移
            </Button>
            <Button
              size="small"
              :disabled="disabled || steps.length === 1"
              @click="steps.splice(index, 1)"
            >
              移除
            </Button>
          </div>
          <small
            v-if="step.kind === 'manager' || step.kind === 'departmentHead'"
          >
            <Button
              size="small"
              :disabled="
                disabled || steps.length >= 10 || (step.level ?? 1) >= 10
              "
              @click="appendSuperior(index)"
            >
              再加上一级
            </Button>
            <template v-if="!guided">
              从申请人开始查找。每步只由选定层级的一人审批，逐级审批请依次添加。找不到负责人时不会跳过。请假代办或离职交接生效时，由有权办理的接手人审批。
            </template>
          </small>
          <small v-else-if="step.kind === 'staffCover'">
            请假期间由代办人办理。离职后需要先指定接手人。
          </small>
          <small v-if="step.kind === 'org' || step.kind === 'role'">
            由符合条件的一人办理，提交后按实际人员名单确定。
          </small>
        </div>
        <Button
          :disabled="disabled || steps.length >= 10"
          @click="steps.push({ kind: 'person', ids: [] })"
        >
          添加审批步骤
        </Button>
      </div>
      <section v-if="guided" class="quick-readable">
        <strong>什么时候需要最后一步审批</strong>
        <p v-if="steps.length < 2 && !limitField">
          第一步必须审批。添加步骤后可按单据数值决定是否加审。
        </p>
        <p v-else-if="numericFields.length === 0 && !limitField">
          每笔都审批。当前单据没有可用于判断的数字字段。
        </p>
        <Space v-else wrap>
          <Select
            v-model:value="limitField"
            :options="numericFields"
            allow-clear
            placeholder="每笔都审批"
            aria-label="加审依据"
            :disabled="disabled"
            style="min-width: 160px"
          />
          <template v-if="limitField">
            达到
            <InputNumber
              v-model:value="minimum"
              aria-label="加审门槛"
              :min="1"
              :disabled="disabled"
            />
            时加审
          </template>
        </Space>
      </section>
      <div v-if="guided" class="quick-readable">
        <strong>审批结果</strong>
        <Checkbox v-model:checked="linked" :disabled="disabled">
          只记录审批结果，不更新业务状态
        </Checkbox>
      </div>
      <Form.Item v-if="!linked" label="送审后">
        <Select
          v-model:value="submitted"
          allow-clear
          :disabled="disabled"
          :options="graph.businessBinding.stateMapping"
          placeholder="保持当前业务状态"
        />
      </Form.Item>
      <Form.Item v-if="!linked" label="全部通过后" required>
        <Select
          v-model:value="approved"
          :disabled="disabled"
          :options="graph.businessBinding.stateMapping"
          placeholder="选择业务状态"
        />
      </Form.Item>
      <Form.Item v-if="!linked" label="驳回后" required>
        <Select
          v-model:value="rejected"
          :disabled="disabled"
          :options="graph.businessBinding.stateMapping"
          placeholder="选择业务状态"
        />
      </Form.Item>
      <Form.Item
        v-if="fields.length > 0 || readableFields.length > 0"
        label="审批人可以查看哪些内容"
        class="quick-readable"
      >
        <Select
          v-model:value="readableFields"
          mode="multiple"
          :disabled="disabled"
          :options="fieldOptions"
          option-filter-prop="label"
          placeholder="选择各级审批人需要查看的业务信息（只读）"
        />
      </Form.Item>
      <section aria-label="审批内容预览" class="quick-readable">
        <strong>审批内容预览</strong>
        <p v-if="readableFields.length > 0">
          {{
            readableFields
              .map(
                (key) =>
                  props.fields.find((field) => field.key === key)?.title ||
                  '未命名内容',
              )
              .join('、')
          }}
        </p>
        <p v-else>暂未选择业务内容，审批人可能只能看到单据编号等基本信息。</p>
        <small>各级审批人只能查看自己有权查看的内容。</small>
      </section>
      <section v-if="guided" class="plan-summary" aria-label="审批路线预览">
        <strong>审批路线预览</strong>
        <p v-if="issue">{{ issue }}</p>
        <template v-else>
          <Space wrap>
            <template v-if="limitField">
              示例单据 · {{ selectedField?.label }}
              <InputNumber
                v-model:value="sample"
                aria-label="示例数值"
                placeholder="输入数值"
              />
            </template>
            <Select
              v-model:value="refusal"
              :options="outcomes"
              aria-label="示例审批意见"
              style="min-width: 150px"
            />
          </Space>
          <p v-if="limitField && !sampleValid">
            请输入有效的示例数值，整数栏不接受小数。
          </p>
          <template v-else>
            <p v-if="graph.nodes.some((n) => n.startCondition)">
              以下路线以满足发起条件为前提。
            </p>
            <ol>
              <li
                v-for="(step, i) in route.slice(0, refusal || undefined)"
                :key="i"
              >
                {{ describeApprovalStep(step, directory) }} ·
                {{ refusal === i + 1 ? '驳回' : '同意' }}
              </li>
            </ol>
            <p v-if="limitField && (!refusal || refusal === steps.length)">
              {{ selectedField?.label }} {{ sample }}
              {{ skipsLast ? '低于' : '达到' }} {{ minimum }}，{{
                skipsLast ? '无需最后一步加审' : '需要最后一步加审'
              }}。
            </p>
            <p v-else-if="refusal">驳回后结束，不再办理后续步骤。</p>
            <strong>
              预计{{ refusal ? '驳回' : '通过' }} ·
              {{ linked ? '原单状态不变' : `原单状态变为“${resultLabel}”` }}
            </strong>
            <p>
              示例不核验实际人员。找不到审批人或仅有申请人本人时，请联系人事或后台管理员核对安排。同一人负责不同步骤时仍需逐步办理。
            </p>
          </template>
        </template>
      </section>
      <details class="plan-summary" :open="!guided">
        <summary>完整流程说明</summary>
        <p v-for="(line, i) in preview" :key="i">{{ line }}</p>
      </details>
      <Button
        :disabled="
          disabled ||
          (!linked && (approved === undefined || rejected === undefined))
        "
        @click="generate"
      >
        生成后继续设计
      </Button>
    </Form>
    <Alert v-if="error" type="warning" :message="error" show-icon />
  </section>
</template>
<style scoped>
.plans {
  margin-bottom: 16px;
  line-height: 2.5;
}
.guided .review-step {
  border-inline-start: 3px solid var(--ant-color-primary, Highlight);
  padding: 12px;
  background: var(
    --ant-color-fill-quaternary,
    color-mix(in srgb, currentColor 4%, transparent)
  );
}
.guided .review-steps {
  min-width: 0;
}
.guided ol {
  list-style: decimal;
  padding-inline-start: 22px;
  margin-block: 12px;
}
.guided li {
  margin-bottom: 6px;
}
.quick-approval {
  margin-block: 12px;
  padding: 14px;
  border: 1px solid var(--ant-color-border);
  border-radius: 8px;
}
.quick-approval strong {
  margin-inline-end: 12px;
}
.quick-fields {
  display: grid;
  grid-template-columns: repeat(3, minmax(140px, 1fr));
  gap: 12px;
  align-items: end;
  margin-top: 12px;
}
.review-steps,
.plan-summary,
.quick-readable {
  grid-column: 1/-1;
}
.review-step {
  display: grid;
  grid-template-columns: auto minmax(150px, 1fr) minmax(200px, 2fr) auto;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.review-step small {
  grid-column: 2/-1;
}
.step-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.plan-summary {
  background: var(
    --ant-color-fill-quaternary,
    color-mix(in srgb, currentColor 4%, transparent)
  );
  border-radius: 6px;
  padding: 12px;
}
.plan-summary p {
  margin: 4px 0 0;
  overflow-wrap: anywhere;
}
@media (max-width: 900px) {
  .review-step {
    grid-template-columns: 1fr;
  }
  .review-step small {
    grid-column: 1;
  }
}
.quick-readable {
  grid-column: 1 / -1;
}
.quick-fields :deep(.ant-form-item) {
  margin-bottom: 0;
}
@media (max-width: 960px) {
  .quick-fields {
    grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
  }
}
</style>
