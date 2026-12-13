<script setup lang="ts">
import type { WorkflowDesignerOptions } from './types';
import type { WorkflowStateValue } from './workflow-state-graph';
import type { WorkflowTaskGraph } from './workflow-task-graph';

import { computed, ref, watch } from 'vue';

import { UserOrgSelector } from '@levin/admin-framework';
import { Alert, Button, Checkbox, Form, Select } from 'ant-design-vue';

import {
  buildQuickApproval,
  quickApprovalSettings,
} from './workflow-quick-approval';

const props = defineProps<{
  candidates?: WorkflowDesignerOptions['users'];
  disabled: boolean;
  fields: { key: string; title?: string }[];
  graph: WorkflowTaskGraph;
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
const users = ref([...initial.users]);
const submitted = ref(initial.submitted);
const approved = ref<undefined | WorkflowStateValue>(initial.approved);
const rejected = ref<undefined | WorkflowStateValue>(initial.rejected);
const readableFields = ref([...initial.readableFields]);
const fieldOptions = computed(() =>
  props.fields.map((field) => ({
    value: field.key,
    label: field.title || field.key,
  })),
);
watch([submitted, users, approved, rejected, linked, readableFields], () => {
  error.value = '';
  emit(
    'pending',
    JSON.stringify([
      submitted.value,
      users.value,
      approved.value,
      rejected.value,
      linked.value,
      readableFields.value,
    ]) !==
      JSON.stringify([
        initial.submitted,
        initial.users,
        initial.approved,
        initial.rejected,
        initial.linked,
        initial.readableFields,
      ]),
  );
});
const error = ref('');

// 只在明确点击后生成，未选择时不猜测通过和驳回各自对应的业务值。
function generate() {
  if (
    props.disabled ||
    (!linked.value &&
      (approved.value === undefined || rejected.value === undefined))
  )
    return;
  try {
    if (
      readableFields.value.some(
        (key) => !props.fields.some((field) => field.key === key),
      )
    )
      throw new Error('部分可见字段已不可用，请重新选择。');
    const graph = buildQuickApproval(
      initial.source,
      users.value,
      approved.value,
      rejected.value,
      linked.value ? 'linked' : 'update',
      readableFields.value,
      linked.value ? undefined : submitted.value,
    );
    emit('pending', false);
    emit('generated', graph);
  } catch (error_) {
    error.value = error_ instanceof Error ? error_.message : '请核对审批设置。';
  }
}
</script>

<template>
  <section class="quick-approval" aria-label="简易审批">
    <strong>逐级审批</strong>
    <p>
      按选择顺序逐级审批，任一级驳回即结束。会签或并行请切换到复杂流程设计。
    </p>
    <div>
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
      <Form.Item label="审批人（按顺序）" required>
        <UserOrgSelector
          :key="JSON.stringify(candidates)"
          :org-load-api="candidates ? loadRoot : undefined"
          :user-load-api="candidates ? loadPeople : undefined"
          :user-search-api="candidates ? searchPeople : undefined"
          :resolve-records="candidates ? resolvePeople : undefined"
          :model-value="users"
          :selectable-types="['user']"
          value-mode="id"
          :max-select-count="10"
          multiple
          :disabled="disabled"
          placeholder="选择 1 至 10 位审批人"
          @update:model-value="
            users = Array.isArray($event) ? $event.map(String) : []
          "
        />
      </Form.Item>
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
        label="审批人可见字段"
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
      <Button
        type="primary"
        :disabled="
          disabled ||
          users.length === 0 ||
          (!linked && (approved === undefined || rejected === undefined))
        "
        @click="generate"
      >
        生成审批和检查用例
      </Button>
    </Form>
    <Alert v-if="error" type="warning" :message="error" show-icon />
  </section>
</template>
<style scoped>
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
  grid-template-columns: minmax(240px, 2fr) repeat(3, minmax(140px, 1fr));
  gap: 12px;
  align-items: end;
  margin-top: 12px;
}
.quick-readable {
  grid-column: 1 / -1;
}
.quick-fields :deep(.ant-form-item) {
  margin-bottom: 0;
}
@media (max-width: 960px) {
  .quick-fields {
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  }
}
</style>
