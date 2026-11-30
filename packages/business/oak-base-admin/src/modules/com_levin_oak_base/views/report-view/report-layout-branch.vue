<script setup lang="ts">
import type { ReportLayoutNode } from '../../api/report-definition-management-service';
defineOptions({ name: 'ReportLayoutBranch' });
defineProps<{ node: ReportLayoutNode }>();
defineSlots<{ chart(props: { componentId: string }): unknown }>();
</script>
<template>
  <div v-if="node.type === 'CHART'" class="report-layout-leaf" :style="{ flex: `${node.weight || 1} 1 0` }">
    <slot name="chart" :component-id="node.componentId"></slot>
  </div>
  <div v-else class="report-layout-group" :class="node.type === 'HORIZONTAL' ? 'is-horizontal' : 'is-vertical'" :style="{ flex: `${node.weight || 1} 1 0` }">
    <ReportLayoutBranch v-for="(child, index) in node.children" :key="child.type === 'CHART' ? child.componentId : child.id || index" :node="child">
      <template #chart="slotProps"><slot name="chart" v-bind="slotProps"></slot></template>
    </ReportLayoutBranch>
  </div>
</template>
<style scoped>
.report-layout-group { display: flex; gap: 12px; min-width: 0; }
.is-horizontal { flex-direction: row; }
.is-vertical { flex-direction: column; }
.report-layout-leaf { min-width: 0; }
.report-layout-leaf :deep(.report-card) { height: 100%; }
@media (max-width: 700px) { .is-horizontal { flex-direction: column; } }
</style>
