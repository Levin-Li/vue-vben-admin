<script setup lang="ts">
import type {
  ReportLayoutNode,
  ReportSpacing,
} from '../../api/report-definition-management-service';

import { toDesignRem } from '@levin/admin-framework/framework-commons/shared/design-scale';

import {
  layoutAlignment,
  layoutHasChart,
} from '../report-center/report-layout';
import { layoutPadding } from '../report-center/report-spacing';
import { reportBackground } from './report-background';

defineOptions({ name: 'ReportLayoutBranch' });
const props = defineProps<{
  bounded?: boolean;
  fillIds: ReadonlySet<string>;
  layoutDefaults?: ReportSpacing;
  node: ReportLayoutNode;
}>();
defineSlots<{
  chart(props: { bounded: boolean; componentId: string }): unknown;
}>();
// 仅把确定的高度传递给需要填满的子树。纵向先扣除自动和指定高度的兄弟，再按权重分配。
function wantsSpace(node: ReportLayoutNode): boolean {
  return node.type === 'CHART'
    ? props.fillIds.has(node.componentId)
    : !node.height && node.children.some((child) => wantsSpace(child));
}
</script>
<template>
  <div
    v-if="node.type === 'CHART'"
    class="report-layout-leaf"
    :class="{ 'uses-space': bounded }"
    :style="{ flex: `${node.weight || 1} 1 0` }"
  >
    <slot
      name="chart"
      :component-id="node.componentId"
      :bounded="!!bounded"
    ></slot>
  </div>
  <div
    v-else
    class="report-layout-group"
    :class="[
      node.type === 'HORIZONTAL' ? 'is-horizontal' : 'is-vertical',
      {
        'bounded-group': bounded || node.height,
        'uses-space': bounded,
        'has-main-alignment':
          node.type === 'HORIZONTAL'
            ? node.horizontalAlign
            : node.verticalAlign,
      },
    ]"
    :style="{
      ...layoutAlignment(node),
      ...reportBackground(node.background),
      gap: toDesignRem(node.gap ?? 12),
      flex:
        !bounded && (node.width || node.height)
          ? '0 0 auto'
          : `${node.weight || 1} 1 0`,
      width: node.width ? toDesignRem(node.width) : undefined,
      height: node.height ? toDesignRem(node.height) : undefined,
      overflow: node.height || node.width ? 'auto' : undefined,
      borderRadius: toDesignRem(node.radius ?? layoutDefaults?.radius ?? 0),
      padding: layoutPadding(node, layoutDefaults),
    }"
  >
    <div v-if="node.title && !layoutHasChart(node)" class="report-layout-title">
      {{ node.title }}
    </div>
    <ReportLayoutBranch
      v-for="(child, index) in node.children"
      :key="child.type === 'CHART' ? child.componentId : child.id || index"
      :node="child"
      :fill-ids="fillIds"
      :bounded="!!(node.height || bounded) && wantsSpace(child)"
      :layout-defaults="layoutDefaults"
    >
      <template #chart="slotProps">
        <slot name="chart" v-bind="slotProps"></slot>
      </template>
    </ReportLayoutBranch>
  </div>
</template>
<style scoped>
.report-layout-group {
  display: flex;
  gap: 0.75rem;
  min-width: 0;
}
.report-layout-group.has-main-alignment > .report-layout-leaf:not(.uses-space),
.report-layout-group.has-main-alignment
  > .report-layout-group:not(.uses-space) {
  flex: 0 0 auto !important;
}
.is-horizontal {
  flex-direction: row;
}
.is-vertical {
  flex-direction: column;
}
.report-layout-leaf {
  min-width: 0;
}
/* 父级无确定高度时，纵向布局按内容增长，不能按 100% 自引用。 */
.is-vertical > :not(.uses-space) {
  flex: 0 0 auto !important;
}
.bounded-group {
  overflow: auto;
}
/* 没有剩余空间时也必须能滚动到图表，不能让它压缩成零高度。 */
.bounded-group > .uses-space {
  min-height: 7.5rem;
}
.is-horizontal > .uses-space {
  align-self: stretch;
}

@media (max-width: 700px) {
  .is-horizontal {
    flex-direction: column;
  }
  .is-horizontal > :not(.uses-space) {
    flex: 0 0 auto !important;
  }
}
</style>
