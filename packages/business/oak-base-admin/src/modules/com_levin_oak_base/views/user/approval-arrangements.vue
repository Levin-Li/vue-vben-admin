<script setup lang="ts">
import type { StaffView } from '../../api/workflow-staff-service';

import { onBeforeUnmount, ref, watch } from 'vue';

import { useUserStore } from '@vben/runtime/stores';

import {
  Alert,
  Button,
  Descriptions,
  DescriptionsItem,
  Spin,
} from 'ant-design-vue';

import { workflowStaffService } from '../../api/workflow-staff-service';

const props = defineProps<{ employeeId?: string }>();
const store = useUserStore();
const data = ref<StaffView>();
const error = ref(false);
const loading = ref(false);
let generation = 0;
function time(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '时间不可用'
    : date.toLocaleString('zh-CN', { hour12: false });
}
async function load() {
  const active = ++generation;
  data.value = undefined;
  error.value = false;
  loading.value = false;
  if (!store.userInfo?.id) return;
  loading.value = true;
  try {
    const view =
      props.employeeId === undefined
        ? await workflowStaffService.mine()
        : await workflowStaffService.employee(props.employeeId);
    if (active === generation) data.value = view;
  } catch {
    if (active === generation) error.value = true;
  } finally {
    if (active === generation) loading.value = false;
  }
}
watch(
  () => [props.employeeId, store.userInfo?.id, store.userInfo?.tenantId],
  load,
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(() => generation++);
</script>

<template>
  <section aria-label="审批安排">
    <div class="mb-3 flex items-center justify-between">
      <strong>{{ employeeId ? '员工审批安排' : '我的审批安排' }}</strong>
      <Button :loading="loading" @click="load">刷新</Button>
    </div>
    <Alert
      v-if="error"
      type="warning"
      show-icon
      message="暂时无法查看审批安排，请确认查看权限或稍后重试。"
    />
    <Spin v-else :spinning="loading">
      <template v-if="data">
        <Descriptions bordered size="small" :column="1">
          <DescriptionsItem label="员工">{{ data.employee }}</DescriptionsItem>
          <DescriptionsItem label="直属上级">
            {{ data.manager || '未登记' }}
          </DescriptionsItem>
          <DescriptionsItem label="所在部门负责人">
            {{ data.head || '未登记' }}
          </DescriptionsItem>
        </Descriptions>
        <h3 class="mb-2 mt-4">代办和交接</h3>
        <p v-if="data.arrangements.length === 0">暂无代办或交接安排。</p>
        <Descriptions
          v-for="(row, index) in data.arrangements"
          :key="index"
          size="small"
          bordered
          :column="1"
          class="mb-3"
        >
          <DescriptionsItem :label="row.kind">{{ row.state }}</DescriptionsItem>
          <DescriptionsItem label="接手人">{{ row.reviewer }}</DescriptionsItem>
          <DescriptionsItem label="生效时间">
            {{ time(row.start) }}{{ row.end ? ` 至 ${time(row.end)}` : ' 起' }}
          </DescriptionsItem>
        </Descriptions>
        <p class="text-muted-foreground mt-3">
          安排由单位统一维护。接手人仍须有权查看和办理对应的单据。如需调整，请联系负责人。
        </p>
      </template>
    </Spin>
  </section>
</template>
