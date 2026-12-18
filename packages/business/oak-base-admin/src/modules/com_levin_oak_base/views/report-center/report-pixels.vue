<script setup lang="ts">
import { useReportWidth } from './report-container';

defineProps<{ rem?: null | number }>();
// 预览可能在独立文档中，直接测量所属文档的 1rem。
const { container, root } = useReportWidth();
</script>

<template>
  <small
    :ref="(el) => (container = el as HTMLElement)"
    class="report-pixels text-muted-foreground"
  >
    <span v-if="rem != null && Number.isFinite(rem)">
      {{ `≈${Number((rem * root).toFixed(2))}px` }}
    </span>
  </small>
</template>

<style scoped>
.report-pixels {
  position: relative;
  white-space: nowrap;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}
</style>
