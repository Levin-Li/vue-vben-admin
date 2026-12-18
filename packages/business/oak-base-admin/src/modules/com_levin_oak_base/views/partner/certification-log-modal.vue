<script lang="ts" setup>
import type { buildPartnerCertificationLog } from './certification-log';

import { Empty, Modal, Timeline, TimelineItem } from 'ant-design-vue';

defineProps<{
  items: ReturnType<typeof buildPartnerCertificationLog>;
  open: boolean;
}>();
const emit = defineEmits<{ 'update:open': [value: boolean] }>();
</script>

<template>
  <Modal
    width="32.5rem"
    :open="open"
    title="流程日志"
    :footer="null"
    centered
    wrap-class-name="certification-log-modal"
    @update:open="emit('update:open', $event)"
  >
    <Timeline v-if="items.length > 0" class="pt-4">
      <TimelineItem v-for="item in items" :key="item.key">
        <div>{{ item.occurTime }}</div>
        <div>{{ item.operator }}</div>
        <div>{{ item.transition }}</div>
        <div v-if="item.remark">{{ item.remark }}</div>
      </TimelineItem>
    </Timeline>
    <Empty v-else description="暂无流程日志" />
  </Modal>
</template>

<style>
.certification-log-modal .ant-modal-content {
  display: flex;
  flex-direction: column;
  max-height: 70vh;
  max-height: 70dvh;
}

.certification-log-modal .ant-modal-body {
  min-height: 0;
  overflow-y: auto;
}
</style>
