<script setup lang="ts">
import type { ReportLayoutNode, ReportSpacing } from '../../api/report-definition-management-service';
import { reportBackground } from './report-background';
import { layoutAlignment, layoutHasChart } from '../report-center/report-layout';
defineOptions({ name: 'ReportLayoutBranch' });
defineProps<{ node: ReportLayoutNode; layoutDefaults?: ReportSpacing }>();
defineSlots<{ chart(props: { componentId: string }): unknown }>();
</script>
<template>
  <div v-if="node.type === 'CHART'" class="report-layout-leaf" :style="{ flex: `${node.weight || 1} 1 0` }">
    <slot name="chart" :component-id="node.componentId"></slot>
  </div>
  <div v-else class="report-layout-group" :class="[node.type === 'HORIZONTAL' ? 'is-horizontal' : 'is-vertical', { 'has-main-alignment': node.type === 'HORIZONTAL' ? node.horizontalAlign : node.verticalAlign }]" :style="{ ...layoutAlignment(node), ...reportBackground(node.background), gap: `${node.gap ?? 12}px`, flex: node.width || node.height ? '0 0 auto' : `${node.weight || 1} 1 0`, width: node.width ? `${node.width}px` : undefined, height: node.height ? `${node.height}px` : undefined, overflow: node.height || node.width ? 'auto' : undefined, borderRadius: `${node.radius ?? layoutDefaults?.radius ?? 0}px`, padding: `${node.padding?.top ?? layoutDefaults?.padding?.top ?? 0}px ${node.padding?.right ?? layoutDefaults?.padding?.right ?? 0}px ${node.padding?.bottom ?? layoutDefaults?.padding?.bottom ?? 0}px ${node.padding?.left ?? layoutDefaults?.padding?.left ?? 0}px` }">
    <div v-if="node.title && !layoutHasChart(node)" class="report-layout-title">{{ node.title }}</div>
    <ReportLayoutBranch v-for="(child, index) in node.children" :key="child.type === 'CHART' ? child.componentId : child.id || index" :node="child" :layout-defaults="layoutDefaults">
      <template #chart="slotProps"><slot name="chart" v-bind="slotProps"></slot></template>
    </ReportLayoutBranch>
  </div>
</template>
<style scoped>
.report-layout-group { display: flex; gap: 0.75rem; min-width: 0; }
.report-layout-group.has-main-alignment > .report-layout-leaf, .report-layout-group.has-main-alignment > .report-layout-group { flex: 0 0 auto !important; }
.is-horizontal { flex-direction: row; }
.is-vertical { flex-direction: column; }
.report-layout-leaf { min-width: 0; }
.report-layout-leaf :deep(.report-card) { height: 100%; }
@media (max-width: 700px) { .report-layout-group.has-main-alignment > .report-layout-leaf, .report-layout-group.has-main-alignment > .report-layout-group { flex: 0 0 auto !important; }
.is-horizontal { flex-direction: column; } }
</style>
