<script setup lang="ts">
import {reportSourceLabel} from './report-source-label';
import ReportDesignLength from './report-design-length.vue';
import { toDesignRem } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { layoutPadding } from '../report-center/report-spacing';
import type { ReportComponent, ReportDataset, ReportLayoutNode, ReportParameter, ReportSourceCatalog, ReportSpacing } from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { Button, Input, message, Popconfirm, Popover, Radio, Select, Tooltip } from 'ant-design-vue';
import { backgroundImage, reportBackground } from '../report-view/report-background';
import { IconifyIcon } from '@vben/runtime/icons';
import ReportDimensions from './report-dimensions.vue';
import { flowStyle, cellStyle, groupHeight, type Group } from './report-responsive';
import ReportDesignPreviewCard from './report-design-preview-card.vue';
import { layoutAlignment, layoutHasChart } from './report-layout';

import {useColumnRule} from '../report-center/report-container';
import '../report-center/report-container.css';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();
defineOptions({ name: 'ReportDesignBranch' });
const props = defineProps<{ node: ReportLayoutNode; parent?: Group; components: ReportComponent[]; datasets: ReportDataset[]; parameters: ReportParameter[]; catalog: ReportSourceCatalog; catalogForDataset?: (dataset?: ReportDataset) => ReportSourceCatalog; disabled?: boolean; root?: boolean; layoutDefaults?: ReportSpacing; chartDefaults?: ReportSpacing }>();
const emit = defineEmits<{ editStyle: [string]; editDataset: [string]; remove: [ReportLayoutNode]; addChart: [string]; addContainer: [string, 'HORIZONTAL' | 'VERTICAL']; direction: [string, 'HORIZONTAL' | 'VERTICAL']; padding: [string, 'top' | 'right' | 'bottom' | 'left', number]; radius: [string, number]; chartSpacing: [string, 'top' | 'right' | 'bottom' | 'left' | 'radius', number]; imagePending: [boolean]; prepare: [string, 'HORIZONTAL' | 'VERTICAL'] }>();
// 布局背景仅接受受限位图，异步读取期间通知上层避免保存未完成的图片。
function chooseLayoutImage(event: Event) {
  if (props.node.type === 'CHART' || props.disabled) return;
  const node = props.node;
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0]; input.value = '';
  if (!file) return;
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size < 1 || file.size > 256 * 1024) { message.warning('请选择不超过 256 KiB 的 PNG 或 JPEG 图片'); return; }
  emit('imagePending', true);
  const reader = new FileReader();
  reader.onerror = () => { message.warning('图片读取失败'); emit('imagePending', false); };
  reader.onload = () => {
    const value = reader.result;
    if (typeof value !== 'string' || !backgroundImage(value)) { message.warning('图片格式不受支持'); emit('imagePending', false); return; }
    const image = new Image();
    image.onerror = () => { message.warning('图片无法解析'); emit('imagePending', false); };
    image.onload = () => {
      if (!props.disabled && image.naturalWidth <= 2048 && image.naturalHeight <= 2048 && image.naturalWidth > 0 && image.naturalHeight > 0) node.background = { mode: 'IMAGE', image: value, imageFit: 'COVER' };
      else if (!props.disabled) message.warning('图片宽高均不能超过 2048 像素');
      emit('imagePending', false);
    };
    image.src = value;
  };
  reader.readAsDataURL(file);
}
function setLayoutBackground(mode: string) {
  if (props.node.type === 'CHART' || props.disabled) return;
  if (mode === 'NONE') delete props.node.background;
  else if (mode === 'GRADIENT') props.node.background = { mode: 'GRADIENT', gradient: { from: '#e8f2ff', to: '#f1eaff', direction: 'DIAGONAL' } };
  else props.node.background = { mode: 'IMAGE' };
}
const chart = computed(() => {
  const id = props.node.type === 'CHART' ? props.node.componentId : undefined;
  return id ? props.components.find((item) => item.id === id) : undefined;
});
const chartDataset = computed(() => props.datasets.find((item) => item.id === chart.value?.dataset));
const chartCatalog = computed(() => props.catalogForDataset?.(chartDataset.value) || props.catalog);
const datasetLabel = computed(() => {
  if (chart.value?.type === 'DECORATION') return '装饰性图表';
  const index = props.datasets.findIndex((item) => item.id === chart.value?.dataset);
  if (index < 0) return '未选择报表数据';
  const dataset = props.datasets[index]!;
  const source = reportSourceLabel(chartCatalog.value.sources.find((item) => item.id === dataset.root)) || dataset.root;
  return dataset.title?.trim() ? `报表数据 ${index + 1} · ${dataset.title.trim()}（${source}）` : `报表数据 ${index + 1} · ${source}`;
});
const {bindContainer,rule}=useColumnRule(()=>props.node);
</script>
<template>
  <div v-if="node.type === 'CHART'" class="design-chart" :style="cellStyle(node,parent)" :data-report-component="node.componentId">
    <ReportDesignPreviewCard v-if="chart" live :component="chart" :dataset="chartDataset" :local-parameters="parameters.filter((item) => item.owner === chart!.id)" :catalog="chartCatalog" :spacing-defaults="chartDefaults" />
    <Tooltip :title="datasetLabel" :trigger="['hover','focus']"><span class="design-dataset-label" >{{ datasetLabel }}</span></Tooltip>
    <div class="design-chart-actions">
      <Tooltip title="设置图表样式">
        <Button size="small" :disabled="disabled" :aria-label="`设置${chart?.title || '图表'}样式`" @click="emit('editStyle', node.componentId)"><IconifyIcon icon="lucide:paintbrush" aria-hidden="true"/></Button>
      </Tooltip>
      <Tooltip v-if="chart?.type !== 'DECORATION'" title="关联数据集">
        <Button size="small" :disabled="disabled" :aria-label="`关联${chart?.title || '图表'}的数据集`" @click="emit('editDataset', node.componentId)"><IconifyIcon icon="lucide:database" aria-hidden="true"/></Button>
      </Tooltip>
      <Popconfirm title="删除这张图表？报表数据会保留。" @confirm="emit('remove', node)"><Tooltip title="删除图表"><Button danger size="small" :disabled="disabled" :aria-label="`删除${chart?.title || '图表'}`"><IconifyIcon icon="lucide:trash-2" aria-hidden="true"/></Button></Tooltip></Popconfirm>
    </div>
  </div>
  <div v-else class="design-group" :class="[node.type === 'HORIZONTAL' ? 'is-horizontal' : 'is-vertical', { 'is-root': root }]" :style="{ ...reportBackground(node.background), ...cellStyle(node,parent), borderRadius: toDesignRem(node.radius ?? layoutDefaults?.radius ?? 9) }" :data-layout-group="node.id">
    <div class="design-group-toolbar">
      <span class="layout-direction"><Radio.Group size="small" :value="node.type" :disabled="disabled" :aria-label="`${root ? '布局' : '子布局'}方向`" button-style="solid" @change="(event) => node.type !== 'CHART' && emit('direction', node.id, event.target.value)"><Radio.Button value="HORIZONTAL">横向布局</Radio.Button><Radio.Button value="VERTICAL">纵向布局</Radio.Button></Radio.Group>
        <Popover trigger="click" placement="bottomLeft">
          <template #content><div class="layout-settings-scroll"><ReportDimensions :node="node" :disabled="disabled"/><div class="layout-style-settings"><label>标题 <Input :value="node.title" :maxlength="128" :disabled="disabled" aria-label="布局标题" placeholder="可选" @update:value="(value) => { if (node.type !== 'CHART') { if (value.trim()) node.title = value; else delete node.title; } }" /></label><label>背景 <Select v-bind="selectViewport.select" :value="node.background?.mode || 'NONE'" :disabled="disabled" aria-label="布局背景" :options="[{ label: '透明', value: 'NONE' }, { label: '渐变色', value: 'GRADIENT' }, { label: '图片填充', value: 'IMAGE' }]" @change="(value) => setLayoutBackground(String(value))" /></label><template v-if="node.background?.gradient"><label>起始色 <input v-model="node.background.gradient.from" type="color" :disabled="disabled" aria-label="布局渐变起始色" /></label><label>结束色 <input v-model="node.background.gradient.to" type="color" :disabled="disabled" aria-label="布局渐变结束色" /></label><label>方向 <Select v-bind="selectViewport.select" v-model:value="node.background.gradient.direction" :disabled="disabled" aria-label="布局渐变方向" :options="[{ label: '从左到右', value: 'HORIZONTAL' }, { label: '从上到下', value: 'VERTICAL' }, { label: '斜向', value: 'DIAGONAL' }]" /></label></template><template v-if="node.background?.mode === 'IMAGE'"><label>图片 <input type="file" accept="image/png,image/jpeg" :disabled="disabled" aria-label="布局背景图片" @change="chooseLayoutImage" /></label><label v-if="node.background.image">填充 <Select v-bind="selectViewport.select" v-model:value="node.background.imageFit" :disabled="disabled" aria-label="布局背景填充方式" :options="[{ label: '铺满', value: 'COVER' }, { label: '完整显示', value: 'CONTAIN' }, { label: '拉伸', value: 'STRETCH' }, { label: '平铺', value: 'TILE' }]" /></label></template><label>水平对齐 <Select v-bind="selectViewport.select" :value="node.horizontalAlign || 'AUTO'" :disabled="disabled" aria-label="布局水平对齐" :options="[{label:'默认',value:'AUTO'}, {label:'靠左',value:'START'}, {label:'居中',value:'CENTER'}, {label:'靠右',value:'END'}]" @change="(value) => { if (node.type !== 'CHART') { if (value === 'AUTO') delete node.horizontalAlign; else node.horizontalAlign = value as 'START' | 'CENTER' | 'END'; } }" /></label><label>垂直对齐 <Select v-bind="selectViewport.select" :value="node.verticalAlign || 'AUTO'" :disabled="disabled" aria-label="布局垂直对齐" :options="[{label:'默认',value:'AUTO'}, {label:'靠上',value:'START'}, {label:'居中',value:'CENTER'}, {label:'靠下',value:'END'}]" @change="(value) => { if (node.type !== 'CHART') { if (value === 'AUTO') delete node.verticalAlign; else node.verticalAlign = value as 'START' | 'CENTER' | 'END'; } }" /></label></div><div class="layout-padding-settings"><label v-for="side in [{ key: 'top', label: '上' }, { key: 'right', label: '右' }, { key: 'bottom', label: '下' }, { key: 'left', label: '左' }]" :key="side.key">{{ side.label }} <ReportDesignLength :value="node.padding?.[side.key as 'top' | 'right' | 'bottom' | 'left'] ?? layoutDefaults?.padding?.[side.key as 'top' | 'right' | 'bottom' | 'left'] ?? 0" :disabled="disabled" :aria-label="`布局${side.label}内边距`" @change="(value) => node.type !== 'CHART' && typeof value === 'number' && emit('padding', node.id, side.key as 'top' | 'right' | 'bottom' | 'left', value)" /></label><label>圆角 <ReportDesignLength :value="node.radius ?? layoutDefaults?.radius ?? 0" :disabled="disabled" aria-label="布局圆角" @change="(value) => node.type !== 'CHART' && typeof value === 'number' && emit('radius', node.id, value)" /></label></div></div></template>
          <Tooltip title="布局样式设置：调整当前容器的排列方式、尺寸、背景和内边距"><Button size="small" :disabled="disabled" aria-label="设置布局样式" @click="emit('prepare', node.id, node.type)"><IconifyIcon icon="lucide:panels-top-left" aria-hidden="true" /> 设置布局样式</Button></Tooltip>
        </Popover>
      </span>
      <div>
        <Button size="small" :disabled="disabled || node.children.length >= 12" @click="emit('addChart', node.id)">＋ 图表</Button>
        <Button size="small" :disabled="disabled || node.children.length >= 12" @click="emit('addContainer', node.id, 'HORIZONTAL')">＋ 布局</Button>
        <Popconfirm title="删除该容器及其中的图表？报表数据会保留。" @confirm="emit('remove', node)"><Button size="small" danger type="link" :disabled="disabled">删除</Button></Popconfirm>
      </div>
    </div>
    <div class="design-group-children" :ref="bindContainer" :data-columns="rule" :class="[node.type === 'HORIZONTAL' ? 'is-horizontal' : 'is-vertical', { 'weighted-flow': node.type==='HORIZONTAL' && (!node.layoutMode||node.layoutMode==='WEIGHT'), 'has-main-alignment': node.type === 'HORIZONTAL' ? node.horizontalAlign : node.verticalAlign }]" :style="{ ...layoutAlignment(node), '--report-columns':rule, ...flowStyle(node), ...groupHeight(node,false), boxSizing: 'border-box',  padding: layoutPadding(node, layoutDefaults) }">
      <div v-if="node.title && !layoutHasChart(node)" class="layout-title">{{ node.title }}</div>
      <ReportDesignBranch v-for="(child, index) in node.children" :key="child.type === 'CHART' ? child.componentId : child.id || index" :node="child" :parent="node" :components="components" :datasets="datasets" :parameters="parameters" :catalog="catalog" :catalog-for-dataset="catalogForDataset" :disabled="disabled" :layout-defaults="layoutDefaults" :chart-defaults="chartDefaults" @edit-style="(id) => emit('editStyle', id)" @edit-dataset="(id) => emit('editDataset', id)" @remove="(value) => emit('remove', value)" @add-chart="(id) => emit('addChart', id)" @add-container="(id, type) => emit('addContainer', id, type)" @direction="(id, direction) => emit('direction', id, direction)" @padding="(id, side, value) => emit('padding', id, side, value)" @radius="(id, value) => emit('radius', id, value)" @chart-spacing="(id, side, value) => emit('chartSpacing', id, side, value)" @image-pending="(value) => emit('imagePending', value)" @prepare="(id, type) => emit('prepare', id, type)" />
      <div v-if="!node.children.length && !node.title" class="design-empty">在这里添加图表或容器</div>
    </div>
  </div>
</template>
<style scoped>
.design-group { min-width: 0; padding: 0.5rem; border: 1px dashed #d5ddef; border-radius: 0.5625rem; background: rgb(249 250 255 / 70%); }
.design-group-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.5rem; color: #77849a; font-size: 0.75rem; }
.design-group-toolbar > div { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.layout-direction {display:inline-flex;align-items:center;gap:.75rem;flex-wrap:wrap}
.layout-direction :deep(.ant-radio-group-solid .ant-radio-button-wrapper-checked:not(.ant-radio-button-wrapper-disabled)) { color: hsl(var(--primary-foreground, 0 0% 100%)); border-color: hsl(var(--primary, 245 82% 67%)); background: hsl(var(--primary, 245 82% 67%)); }
.layout-style-settings { display: grid; grid-template-columns: repeat(2, minmax(7.5rem, auto)); gap: 0.5rem; margin-bottom: 0.625rem; }
.layout-style-settings label { display: flex; align-items: center; gap: 0.375rem; }
.layout-style-settings :deep(.ant-select), .layout-style-settings :deep(.ant-input-number) { min-width: 6.875rem; }
.layout-padding-settings { display: grid; width: min(32rem, 78vw); grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem; }
.layout-padding-settings label { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; }
.design-group-children { display: flex; gap: 0.75rem; min-width: 0; }
.design-group-children.weighted-flow.has-main-alignment > :deep(.design-chart), .design-group-children.weighted-flow.has-main-alignment > :deep(.design-group) { flex: 0 0 auto !important; }
.design-group-children.is-horizontal { flex-direction: row;flex-wrap:wrap; }
.design-group-children.is-vertical { flex-direction: column; }
.design-chart { position: relative; min-width: 0; }
.design-chart :deep(.design-preview-card) { min-height: 11.25rem; }
/* 移出后短暂停留，重新悬停立即取消隐藏。 */
.design-chart-actions { transition: opacity 0s .7s; position: absolute; top: 0.625rem; right: 0.625rem; display: flex; gap: 0.25rem; opacity: 0; }
.design-dataset-label { position: absolute; left: 0.75rem; bottom: 0.3125rem; max-width: calc(100% - 1.5rem); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #8190a5; font-size: 0.6875rem; opacity: 0; pointer-events: none; }
.design-chart:hover .design-chart-actions, .design-chart:focus-within .design-chart-actions { transition-delay: 0s; opacity: 1; }
.design-chart:hover .design-dataset-label, .design-chart:focus-within .design-dataset-label { opacity: 1; }
.design-empty { padding: 1.5rem; color: #8d9aac; font-size: 0.8125rem; }
@media (hover: none) { .design-chart-actions { opacity: 1; } }
.layout-settings-scroll{max-height:calc(var(--admin-interface-viewport-height,100vh) - 5rem);max-width:calc(var(--admin-interface-viewport-width,100vw) - 3rem);overflow:auto}
@container (max-width:43.75rem) {
  .weighted-flow > :deep(.design-chart),.weighted-flow > :deep(.design-group){flex:0 0 100% !important;width:100% !important}
}
</style>
