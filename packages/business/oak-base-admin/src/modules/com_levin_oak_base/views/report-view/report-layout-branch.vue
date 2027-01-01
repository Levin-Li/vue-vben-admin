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
import { computed } from 'vue';
import { cellStyle, flowStyle, groupHeight, type Group } from '../report-center/report-responsive';
import { useLayoutBackground } from '../report-view/visuals/theme-context';
import { reportBackground } from './report-background';

import {useColumnRule} from '../report-center/report-container';
import '../report-center/report-container.css';
defineOptions({ name: 'ReportLayoutBranch' });
const layoutBackground = useLayoutBackground();
const props = defineProps<{
  bounded?: boolean;
  percentages?: ReadonlyMap<string, number>;
  fillIds: ReadonlySet<string>;
  layoutDefaults?: ReportSpacing;
  node: ReportLayoutNode;
  parent?:Group;
}>();
defineSlots<{
  chart(props: { bounded: boolean; componentId: string }): unknown;
}>();
// 仅把确定的高度传递给需要填满的子树。纵向先扣除自动和指定高度的兄弟，再按权重分配。
function wantsSpace(node: ReportLayoutNode): boolean {
  return node.type === 'CHART'
    ? props.fillIds.has(node.componentId)
    : !node.height && node.heightMode !== 'REM' && (node.heightMode==='FILL'||node.heightMode==='PERCENT'||node.children.some((child) => wantsSpace(child)));
}
// 纵向百分比直接占父级高度，剩余空间才分配给填满项。
const verticalSize=computed(()=>{
  if (!props.bounded || props.parent?.type!=='VERTICAL' || props.node.type!=='CHART') return {};
  const percent=props.percentages?.get(props.node.componentId);
  return percent ? {flex:`0 0 ${percent}%`, '--report-assigned-height':'100%'}
    : {flex:`${props.node.weight || 1} 1 0`};
});
const bounds=computed(()=>props.node.type!=='CHART' && !!(props.node.height || props.node.heightMode==='REM'||props.bounded));
const {bindContainer,rule}=useColumnRule(()=>props.node);
</script>
<template>
  <div
    v-if="node.type === 'CHART'"
    class="report-layout-leaf"
    :class="{ 'uses-space': bounded }"
    :style="{...verticalSize,...cellStyle(node,parent)}"
  >
    <slot
      name="chart"
      :component-id="node.componentId"
      :bounded="!!bounded"
    ></slot>
  </div>
  <div
    v-else
    class="report-layout-group" :ref="bindContainer" :data-columns="rule"
    :class="[
      node.type === 'HORIZONTAL' ? 'is-horizontal' : 'is-vertical',
      {
        'bounded-group': bounds,
        'weighted-flow': node.type==='HORIZONTAL' && (!node.layoutMode || node.layoutMode==='WEIGHT'),
        'uses-space': bounded,
        'has-main-alignment':
          node.type === 'HORIZONTAL'
            ? node.horizontalAlign
            : node.verticalAlign,
      },
    ]"
    :style="{
      ...layoutAlignment(node),
      ...reportBackground(node.background ?? layoutBackground),
      flex:bounded && parent?.type==='VERTICAL' ? (node.heightMode==='PERCENT'?'0 0 auto':`${node.weight||1} 1 0`):undefined,
      '--report-columns':rule, ...flowStyle(node),
      ...cellStyle(node,parent),
      ...groupHeight(node,!!bounded),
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
      :fill-ids="fillIds" :percentages="percentages"
      :parent="node" :bounded="bounds && wantsSpace(child)"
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
  flex-wrap: wrap;
  gap: 0.75rem;
  min-width: 0;
}
.weighted-flow.has-main-alignment > .report-layout-leaf:not(.uses-space),
.weighted-flow.has-main-alignment
  > .report-layout-group:not(.uses-space) {
  flex: 0 0 auto !important;
}
.is-horizontal {
  flex-direction: row;
}
.is-vertical {
  flex-wrap:nowrap;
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

@container (max-width: 43.75rem) {
  .weighted-flow {flex-wrap:wrap;}
  .weighted-flow > .report-layout-leaf, .weighted-flow > .report-layout-group {
    flex: 0 0 100% !important;
    width:100% !important;
  }
}
</style>
