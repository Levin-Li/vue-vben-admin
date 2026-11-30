<script setup lang="ts">
import type { ReportComponent, ReportDataset, ReportLayoutNode, ReportParameter, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { Button, Popconfirm } from 'ant-design-vue';
import ReportDesignPreviewCard from './report-design-preview-card.vue';

defineOptions({ name: 'ReportDesignBranch' });
const props = defineProps<{ node: ReportLayoutNode; components: ReportComponent[]; datasets: ReportDataset[]; parameters: ReportParameter[]; catalog: ReportSourceCatalog; disabled?: boolean; root?: boolean }>();
const emit = defineEmits<{ edit: [string]; remove: [ReportLayoutNode]; addChart: [string]; addContainer: [string] }>();
const chart = computed(() => {
  const id = props.node.type === 'CHART' ? props.node.componentId : undefined;
  return id ? props.components.find((item) => item.id === id) : undefined;
});
const datasetLabel = computed(() => {
  const index = props.datasets.findIndex((item) => item.id === chart.value?.dataset);
  if (index < 0) return '未选择数据集';
  const dataset = props.datasets[index]!;
  const source = props.catalog.sources.find((item) => item.id === dataset.root)?.title || dataset.root;
  return dataset.title?.trim() ? `数据集 ${index + 1} · ${dataset.title.trim()}（${source}）` : `数据集 ${index + 1} · ${source}`;
});
</script>
<template>
  <div v-if="node.type === 'CHART'" class="design-chart" :style="{ flex: `${node.weight || 1} 1 0` }" :data-report-component="node.componentId">
    <ReportDesignPreviewCard v-if="chart" :component="chart" :dataset="datasets.find((item) => item.id === chart!.dataset)" :local-parameters="parameters.filter((item) => item.owner === chart!.id)" :catalog="catalog" />
    <span class="design-dataset-label" :title="datasetLabel">{{ datasetLabel }}</span>
    <div class="design-chart-actions">
      <Button size="small" :disabled="disabled" :aria-label="`编辑${chart?.title || '图表'}`" @click="emit('edit', node.componentId)">编辑</Button>
      <Popconfirm title="删除这张图表？数据集会保留。" @confirm="emit('remove', node)"><Button danger size="small" :disabled="disabled" :aria-label="`删除${chart?.title || '图表'}`">删除</Button></Popconfirm>
    </div>
  </div>
  <div v-else class="design-group" :class="[node.type === 'HORIZONTAL' ? 'is-horizontal' : 'is-vertical', { 'is-root': root }]" :style="{ flex: `${node.weight || 1} 1 0` }" :data-layout-group="node.id">
    <div class="design-group-toolbar">
      <span>{{ root ? '一行' : node.type === 'HORIZONTAL' ? '横向容器' : '纵向容器' }}</span>
      <div>
        <Button size="small" :disabled="disabled || node.children.length >= 12" @click="emit('addChart', node.id)">＋ 图表</Button>
        <Button size="small" :disabled="disabled || node.children.length >= 12" @click="emit('addContainer', node.id)">＋ 容器</Button>
        <Popconfirm title="删除该容器及其中的图表？数据集会保留。" @confirm="emit('remove', node)"><Button size="small" danger type="link" :disabled="disabled">删除</Button></Popconfirm>
      </div>
    </div>
    <div class="design-group-children" :class="node.type === 'HORIZONTAL' ? 'is-horizontal' : 'is-vertical'">
      <ReportDesignBranch v-for="(child, index) in node.children" :key="child.type === 'CHART' ? child.componentId : child.id || index" :node="child" :components="components" :datasets="datasets" :parameters="parameters" :catalog="catalog" :disabled="disabled" @edit="(id) => emit('edit', id)" @remove="(value) => emit('remove', value)" @add-chart="(id) => emit('addChart', id)" @add-container="(id) => emit('addContainer', id)" />
      <div v-if="!node.children.length" class="design-empty">在这里添加图表或容器</div>
    </div>
  </div>
</template>
<style scoped>
.design-group { min-width: 0; padding: 8px; border: 1px dashed #d5ddef; border-radius: 9px; background: rgb(249 250 255 / 70%); }
.design-group-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; color: #77849a; font-size: 12px; }
.design-group-toolbar > div { display: flex; flex-wrap: wrap; gap: 4px; }
.design-group-children { display: flex; gap: 12px; min-width: 0; }
.design-group-children.is-horizontal { flex-direction: row; }
.design-group-children.is-vertical { flex-direction: column; }
.design-chart { position: relative; min-width: 0; }
.design-chart :deep(.design-preview-card) { min-height: 180px; }
.design-chart-actions { position: absolute; top: 10px; right: 10px; display: flex; gap: 4px; opacity: 0; }
.design-dataset-label { position: absolute; left: 12px; bottom: 5px; max-width: calc(100% - 24px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #8190a5; font-size: 11px; opacity: 0; pointer-events: none; }
.design-chart:hover .design-chart-actions, .design-chart:focus-within .design-chart-actions { opacity: 1; }
.design-chart:hover .design-dataset-label, .design-chart:focus-within .design-dataset-label { opacity: 1; }
.design-empty { padding: 24px; color: #8d9aac; font-size: 13px; }
@media (hover: none) { .design-chart-actions { opacity: 1; } }
@media (max-width: 700px) { .design-group-children.is-horizontal { flex-direction: column; } }
</style>
