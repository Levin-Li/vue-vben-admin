<script setup lang="ts">
import type { CSSProperties } from 'vue';

import type {
  ReportComponent,
  ReportLayoutNode,
  ReportSpacing,
} from '../../api/report-definition-management-service';

import { computed } from 'vue';

import ReportLayoutBranch from './report-layout-branch.vue';

type Item = Pick<ReportComponent, 'heightMode' | 'heightPercent' | 'id' | 'position'>;
const props = defineProps<{
  components: Item[];
  layout: 'CANVAS' | 'GRID';
  layoutDefaults?: ReportSpacing;
  layoutRows?: ReportLayoutNode[];
}>();
defineSlots<{
  default(props: {
    bounded: boolean;
    componentId: string;
    position?: CSSProperties;
  }): unknown;
}>();
const percentages = computed(() => new Map(props.components
  .filter(item => item.heightMode === 'PERCENT' && item.heightPercent)
  .map(item => [item.id, item.heightPercent!])));
const fillIds = computed(
  () =>
    new Set(
      props.components
        .filter((item) => item.heightMode === 'FILL' || item.heightMode === 'PERCENT')
        .map((item) => item.id),
    ),
);
const height = computed(() =>
  Math.max(
    240,
    ...props.components.map(
      (component) => component.position.y + component.position.height,
    ),
  ),
);
function position(component: Item) {
  const { x, y, width, height: h } = component.position;
  return props.layout === 'GRID'
    ? {
        gridColumn: `${x + 1} / span ${width}`,
        gridRow: `${y + 1} / span ${h}`,
        // 窄屏会变为纵向排列，保持与桌面网格一致的从上到下、从左到右顺序。
        order: y * 12 + x,
      }
    : {
        position: 'absolute' as const,
        left: `${x}px`,
        top: `${y}px`,
        width: `${width}px`,
        height: `${h}px`,
      };
}

// 旧坐标只有在行间没有重叠且全部自适应时才可安全按内容收缩。
const legacyAutoRows = computed(() => {
  if (
    props.layout !== 'GRID' ||
    props.layoutRows?.length ||
    props.components.some((item) => item.heightMode === 'REM')
  )
    return undefined;
  const grouped = new Map<number, Item[]>();
  for (const component of props.components) {
    const row = grouped.get(component.position.y) || [];
    row.push(component);
    grouped.set(component.position.y, row);
  }
  const rows = [...grouped.entries()].toSorted(([a], [b]) => a - b);
  if (
    rows.some(
      ([y, row], index) =>
        index + 1 < rows.length &&
        row.some((item) => y + item.position.height > rows[index + 1]![0]),
    )
  )
    return undefined;
  if (
    rows.some(([, row]) => {
      const sorted = row.toSorted((a, b) => a.position.x - b.position.x);
      return sorted.some(
        (item, index) =>
          index + 1 < sorted.length &&
          item.position.x + item.position.width > sorted[index + 1]!.position.x,
      );
    })
  )
    return undefined;
  return rows.map(([y, row]) => ({
    y,
    components: row.toSorted((a, b) => a.position.x - b.position.x),
  }));
});
</script>
<template>
  <div v-if="layoutRows?.length" class="report-layout-tree">
    <ReportLayoutBranch
      v-for="row in layoutRows"
      :key="row.type === 'CHART' ? row.componentId : row.id"
      :node="row"
      :layout-defaults="layoutDefaults"
      :fill-ids="fillIds" :percentages="percentages"
    >
      <template #chart="params"><slot v-bind="params"></slot></template>
    </ReportLayoutBranch>
  </div>
  <div v-else-if="legacyAutoRows" class="report-legacy-rows">
    <div v-for="row in legacyAutoRows" :key="row.y" :data-grid-y="row.y" :data-grid-span="Math.max(...row.components.map(c=>c.position.height))" class="report-legacy-row">
      <template v-for="item in row.components" :key="item.id">
        <slot
          :component-id="item.id"
          :bounded="false"
          :position="{
            gridColumn: `${item.position.x + 1} / span ${item.position.width}`,
          }"
        ></slot>
      </template>
    </div>
  </div>
  <div
    v-else
    class="report-layout"
    :class="layout === 'GRID' ? 'report-grid' : 'report-canvas'"
    :style="layout === 'CANVAS' ? { minHeight: `${height}px` } : undefined"
  >
    <template v-for="item in components" :key="item.id">
      <slot
        :component-id="item.id"
        :bounded="false"
        :position="position(item)"
      ></slot>
    </template>
  </div>
</template>
<style scoped>
.report-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-auto-rows: minmax(2.5rem, auto);
  gap: 0.75rem;
}
/* 桌面按坐标跨行定位时不拉伸自适应卡片；窄屏纵向排列时恢复铺满行宽。 */
.report-grid > :deep(.report-card-auto),
.report-grid > :deep(.report-preview-cell) {
  align-self: start;
}
.report-canvas {
  position: relative;
  overflow: auto;
}
.report-layout-tree {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.report-legacy-rows {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.report-legacy-row {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  align-items: start;
  gap: 0.75rem;
}
.report-grid, .report-legacy-rows {
  container-type: inline-size;
}
@container (max-width: 43.75rem) {
  .report-grid > :deep(.report-card), .report-grid > :deep(.report-preview-cell) {
    grid-column: 1 / -1 !important;
    grid-row: auto !important;
  }
  .report-legacy-row {
    display: flex;
    flex-direction: column;
    align-items: stretch;
  }
}
@media (max-width: 43.75rem) {
  .report-grid {
    display: flex;
    flex-direction: column;
  }
  .report-grid > :deep(.report-card-auto),
  .report-grid > :deep(.report-preview-cell) {
    align-self: stretch;
  }
  .report-legacy-row {
    display: flex;
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
