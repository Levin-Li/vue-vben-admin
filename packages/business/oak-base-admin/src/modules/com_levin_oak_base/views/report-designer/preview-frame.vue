<script setup lang="ts">
import type { ReportPublicationVersion } from '../../api/report-definition-management-service';

import { Modal } from 'ant-design-vue';
import { formatVersionLabel } from '../design-versions';

defineProps<{ open: boolean; selectedHistory?: ReportPublicationVersion }>();
defineEmits<{ close: [] }>();
</script>

<template>
  <section v-if="selectedHistory" aria-label="只读历史版本">
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <strong
        >只读 ·
        {{
          formatVersionLabel(
            selectedHistory.revision,
            selectedHistory.recordedAt,
          )
        }}</strong
      >
      <span v-if="selectedHistory.online">当前线上</span>
      <span v-if="selectedHistory.changeDescription"
        >变更说明　{{ selectedHistory.changeDescription }}</span
      >
      <span v-if="selectedHistory.reviewDescription"
        >审核描述　{{ selectedHistory.reviewDescription }}</span
      >
    </div>
    <slot />
  </section>
  <Modal
    v-else
    :open="open"
    :footer="null"
    width="75rem"
    destroy-on-close
    @cancel="$emit('close')"
  >
    <template #title><slot name="title" /></template>
    <slot />
  </Modal>
</template>
