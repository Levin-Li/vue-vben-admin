<script setup lang="ts">
import { computed, inject } from 'vue';

import ReportRuntimeCard from '../report-view/report-runtime-card.vue';
import { canvasKey } from './saved-canvas';

const props = defineProps<{ id: string; title: string; bounded?: boolean }>();
const canvas = inject(canvasKey)!;
const runtime = computed(() => canvas.value.runtime);
const card = computed(() => canvas.value.page?.components.find(item => item.id === props.id && !item.queryOnly));
const state = computed(() => runtime.value?.state.components[props.id]);

// 只读取服务器返回的可见字段。缺少数据时禁止用画布的虚构样例补位。
const notice = computed(() => {
  if (!runtime.value) return canvas.value.label;
  if (!card.value || card.value.outputRestricted || state.value?.restricted) return '无权查看此图表';
  if (runtime.value.state.missingRequired || state.value?.missingRequired)
    return (state.value?.hint || '缺少必填筛选条件') + '，请在预览中填写';
  if (state.value?.versionMismatch) return '报表版本已变化，请重新打开';
  if (state.value?.error) return state.value.hint || '查询失败，请检查数据集';
  if (state.value?.loading) return '正在查询…';
  if (!state.value?.result?.rows.length && !state.value?.result?.pivot) return '暂无数据';
  return '';
});
</script>

<template>
  <div v-if="notice" class="design-preview-card rounded-lg border bg-card p-4" role="status">
    <div class="flex flex-wrap items-center gap-2" :class="{ 'dataset-header': $slots['after-title'] }">
      <strong>{{ title }}</strong>
      <slot name="after-title" />
    </div>
    <p class="mt-3 text-muted-foreground">{{ notice }}</p>
  </div>
  <ReportRuntimeCard v-else-if="runtime && card && canvas.page" class="design-preview-card"
    design-preview :component="card" :component-state="state" :layout="canvas.page.layout"
    :spacing-defaults="canvas.page.styleDefaults?.chart" :bounded="bounded"
    :selection="runtime.state.selections[id]" :sorting="runtime.state.sorting[id]"
    :local-values="runtime.state.localParameters[id] || {}" :missing-required="false" :export-enabled="false"
    @sort-change="runtime.changeSort" @turn="runtime.turn">
    <template v-if="$slots['after-title']" #after-title><slot name="after-title" /></template>
  </ReportRuntimeCard>
</template>
