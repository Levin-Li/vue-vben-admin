<script setup lang="ts">
import type { WorkflowStateValue } from './workflow-state-graph';
import type { WorkflowTaskGraph } from './workflow-task-graph';

import { ref, watch } from 'vue';

import { UserOrgSelector } from '@levin/admin-framework';
import { Alert, Button, Checkbox, Form, Select } from 'ant-design-vue';

import {
  buildQuickApproval,
  quickApprovalSettings,
} from './workflow-quick-approval';

const props = defineProps<{ disabled: boolean; graph: WorkflowTaskGraph }>();
const emit = defineEmits<{
  generated: [graph: WorkflowTaskGraph];
  pending: [value: boolean];
}>();
const initial = quickApprovalSettings(props.graph)!;
const linked = ref(initial.linked);
const users = ref([...initial.users]);
const approved = ref<undefined | WorkflowStateValue>(initial.approved);
const rejected = ref<undefined | WorkflowStateValue>(initial.rejected);
watch([users, approved, rejected, linked], () => {
  error.value = '';
  emit(
    'pending',
    JSON.stringify([
      users.value,
      approved.value,
      rejected.value,
      linked.value,
    ]) !==
      JSON.stringify([
        initial.users,
        initial.approved,
        initial.rejected,
        initial.linked,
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
    const graph = buildQuickApproval(
      initial.source,
      users.value,
      approved.value,
      rejected.value,
      linked.value ? 'linked' : 'update',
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
  grid-template-columns: minmax(240px, 2fr) repeat(2, minmax(140px, 1fr)) auto;
  gap: 12px;
  align-items: end;
  margin-top: 12px;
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
