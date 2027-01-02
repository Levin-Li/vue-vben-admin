<script setup lang="ts">
import type { ReportComponent, ReportDataset, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { computed, ref } from 'vue';
import { Button, Checkbox, Input, Select, Tooltip } from 'ant-design-vue';
import ReportSheetEditor from './report-sheet-editor.vue';
import ReportPivotEditor from './report-pivot-editor.vue';
import { defaultProjection, ensureFieldIds, filterCatalogOption, projectionOptions } from './report-projection';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();
const props = defineProps<{ mode?:'display'|'interaction'; design: ReportPageDesign; component: ReportComponent; dataset?: ReportDataset; catalog: ReportSourceCatalog; disabled?: boolean }>();
const options = computed(() => props.dataset ? projectionOptions(props.dataset, props.catalog) : []);
const selected = computed(() => props.component.selectedFields || (props.dataset ? defaultProjection(props.component, props.dataset, props.catalog) : []));
const search = ref('');
const layers = computed(() => options.value
  .filter(item => selected.value.includes(item.id) && !props.component.treeFields?.includes(item.id))
  .map(item => ({ label: item.label, value: item.id })));
function addLayer(value: unknown) {
  const { dataset, component, design, disabled } = props;
  if (!dataset || disabled || (component.treeFields?.length ?? 0) >= 6 ||
      !layers.value.some(item => item.value === value)) return;
  ensureFieldIds(design, dataset);
  component.treeFields = [...(component.treeFields ?? []), String(value)];
}

const visibleOptions = computed(() => options.value.filter((item) => filterCatalogOption(search.value, { label: item.label, value: item.id })));
function clearFields() {
  props.component.selectedFields = [];
  if (selection.value) {
    selection.value.defaultDimensions = [];
    selection.value.defaultMetrics = [];
    selection.value.dimensionCandidates = [];
    selection.value.metricCandidates = [];
  }
}
const dimension = computed(() => selected.value[0]);
const invalid = computed(() => [...selected.value, ...(selection.value?.dimensionCandidates ?? []), ...(selection.value?.metricCandidates ?? [])].some((id) => id && !options.value.some((item) => item.id === id)));
const selection = computed(() => props.component.chartSelection);
const dimensionOptions = computed(() => options.value.filter((item) => item.dimension).map((item) => ({ label: item.label, value: item.id })));
const metricOptions = computed(() => options.value.filter((item) => item.metric).map((item) => ({ label: item.label, value: item.id })));
const shownDimensions = computed(() => selection.value?.defaultDimensions.filter((id) => dimensionOptions.value.some((item) => item.value === id)) ?? []);
const shownMetrics = computed(() => selection.value?.defaultMetrics.filter((id) => metricOptions.value.some((item) => item.value === id)) ?? []);
function setInteractive(enabled: boolean) {
  if (!enabled) {
    const config = props.component.chartSelection;
    if (config) props.component.selectedFields = [...config.defaultDimensions.slice(0, 1), ...config.defaultMetrics];
    delete props.component.chartSelection;
    return;
  }
  const dimensions = selected.value.filter((id) => options.value.some((field) => field.id === id && field.dimension)).slice(0, 1);
  const metrics = selected.value.filter((id) => !dimensions.includes(id) && options.value.some((field) => field.id === id && field.metric));
  props.component.chartSelection = { allowMetricSelection:false, multiDimension: false, dimensionCandidates: dimensionOptions.value.map((item) => item.value), metricCandidates: metricOptions.value.map((item) => item.value), defaultDimensions: dimensions, defaultMetrics: props.component.type === 'PIE' ? metrics.slice(0, 1) : metrics };
  syncDefaults();
}
function syncDefaults() {
  if (!selection.value) return;
  props.component.selectedFields = [...selection.value.defaultDimensions, ...selection.value.defaultMetrics];
}
function setCandidates(kind: 'dimension' | 'metric', values: string[]) {
  const config = selection.value; if (!config) return;
  if (kind === 'dimension') { config.dimensionCandidates = values; config.defaultDimensions = config.defaultDimensions.filter((id) => values.includes(id)); }
  else { config.metricCandidates = values; config.defaultMetrics = config.defaultMetrics.filter((id) => values.includes(id)); }
  syncDefaults();
}
function setDimensions(values: string[]) {
  const config = selection.value; if (!config) return;
  config.defaultDimensions = config.multiDimension ? values : values.slice(-1);
  config.defaultMetrics = config.defaultMetrics.filter((id) => !config.defaultDimensions.includes(id));
  syncDefaults();
}
function setMetrics(values: string[]) {
  const config = selection.value; if (!config) return;
  const valid = values.filter((id) => !config.defaultDimensions.includes(id));
  config.defaultMetrics = props.component.type === 'PIE' ? valid.slice(-1) : valid;
  syncDefaults();
}
function updateDimension(id: string) {
  const metrics = selected.value.slice(1).filter((item) => item !== id && options.value.some((field) => field.id === item && field.numeric));
  props.component.selectedFields = [id, ...metrics];
}
function toggle(id: string, checked: boolean) {
  const values = props.component.type === 'TABLE' ? selected.value : selected.value.slice(1);
  const next = checked ? [...values.filter((item) => item !== id), id] : values.filter((item) => item !== id);
  // 分类尚未选择时保留空位，允许先勾选指标而不把指标误作分类。
  props.component.selectedFields = props.component.type === 'TABLE' ? next : [dimension.value || '', ...next];
}
function chooseMetric(id: string) { props.component.selectedFields = [id]; }
defineExpose({ ensure: () => { if (props.dataset) ensureFieldIds(props.design, props.dataset); } });
</script>
<template>
  <div v-if="dataset" class="projection-editor">
    <fieldset v-if="component.type==='TABLE'&&!component.pivot&&!component.sheet&&!component.combine" class="flex flex-wrap gap-2" :disabled="disabled">
      <label>分组维度
        <Tooltip title="数据库统计维度决定如何汇总数据。这里仅调整表格的分组顺序，不改变汇总结果。">
          <button type="button" class="group-help" aria-label="分组维度说明">?</button>
        </Tooltip>
        <Select v-bind="selectViewport.select" class="projection-select" aria-label="选择分组维度"
          :disabled="disabled || !layers.length || (component.treeFields?.length ?? 0) >= 6"
          :value="undefined" :options="layers" show-search :filter-option="filterCatalogOption"
          :placeholder="component.treeFields?.length ? '添加分组维度' : '选择分组维度（可选）'"
          @change="addLayer" />
      </label>
      <div v-if="component.treeFields?.length" class="projection-options">
        <Button v-for="(id,i) in component.treeFields" :key="id" size="small" :disabled="disabled"
          :aria-label="'移除第' + (i+1) + '级分组'"
          @click="component.treeFields!.splice(i,1);if(!component.treeFields?.length)delete component.treeFields">
          第 {{i+1}} 级 · {{options.find(f=>f.id===id)?.label||'字段已失效'}} ×
        </Button>
      </div>
    </fieldset>
    <ReportSheetEditor v-if="!component.treeFields&&component.type==='TABLE'&&!component.pivot" :component="component" :fields="options.filter(f=>selected.includes(f.id))" :disabled="disabled" @prepare="ensureFieldIds(design,dataset)" />
    <ReportPivotEditor v-if="!component.treeFields&&component.type === 'TABLE'&&!component.sheet" v-bind="props" :dataset="dataset" :options="options" />
    <template v-if="!component.pivot">
    <div v-if="mode!=='interaction'" class="projection-options">
      <strong>{{ component.type === 'TABLE' ? '表格显示列' : component.type === 'METRIC' ? '卡片指标' : '图表分组与指标' }}</strong>
      <Button v-if="component.type === 'TABLE'" size="small" aria-label="全选展示字段" :disabled="disabled || !options.length" @click="component.selectedFields = options.map((item) => item.id)">全选</Button>
      <Button size="small" aria-label="清空已选字段" :disabled="disabled" @click="clearFields">{{ component.type === 'TABLE' ? '取消全选' : '清空' }}</Button>
    </div>
    <Input v-if="mode!=='interaction' && component.type !== 'METRIC' && !selection && (options.length > 8 || !!search)" v-model:value="search" allow-clear aria-label="搜索图表字段" :placeholder="component.type === 'TABLE' ? '查找列名或拼音' : '查找字段名称或拼音'"  />
    <p v-if="invalid" class="projection-warning">报表字段已变化，请重新选择。</p>
    <template v-if="component.type === 'LINE' || component.type === 'BAR' || component.type === 'PIE'">
      <Checkbox v-if="mode!=='display'" :checked="!!selection" :disabled="disabled" @change="(event) => setInteractive(event.target.checked)">允许查看者切换分组字段</Checkbox>
      <template v-if="selection && mode!=='display'">
        <span v-if="dataset.limit && dataset.fields.some((field) => field.sort)" class="projection-note">排行排序字段必须包含在默认选择中，查看时不能移除。</span>
        <Checkbox v-if="component.type !== 'PIE'" :checked="selection.multiDimension" :disabled="disabled" @change="(event) => { if (selection) { selection.multiDimension = event.target.checked; if (!selection.multiDimension) setDimensions(selection.defaultDimensions.slice(0, 1)); } }">允许叠加分组字段</Checkbox>
        <label>可选分组字段 <Select v-bind="selectViewport.select" show-search :filter-option="filterCatalogOption" mode="multiple" :value="selection.dimensionCandidates.filter((id) => dimensionOptions.some((item) => item.value === id))" :options="dimensionOptions" :disabled="disabled" class="projection-select" aria-label="可选分组字段" @change="(value) => setCandidates('dimension', value as string[])" /></label>
        <label>默认分组字段 <Select v-bind="selectViewport.select" show-search :filter-option="filterCatalogOption" :mode="selection.multiDimension ? 'multiple' : undefined" :value="selection.multiDimension ? shownDimensions : shownDimensions[0]" :options="dimensionOptions.filter((item) => selection!.dimensionCandidates.includes(item.value))" :disabled="disabled" class="projection-select" aria-label="默认分组字段" @change="(value) => setDimensions(Array.isArray(value) ? value.map(String) : [String(value)])" /></label>
        <Checkbox :checked="selection.allowMetricSelection!==false" :disabled="disabled" @change="event=>{if(selection)selection.allowMetricSelection=event.target.checked}">允许查看者切换指标</Checkbox>
        <label v-if="selection.allowMetricSelection!==false">可选指标 <Select v-bind="selectViewport.select" show-search :filter-option="filterCatalogOption" mode="multiple" :value="selection.metricCandidates.filter((id) => metricOptions.some((item) => item.value === id))" :options="metricOptions" :disabled="disabled" class="projection-select" aria-label="可选指标" @change="(value) => setCandidates('metric', value as string[])" /></label>
        <label>默认指标 <Select v-bind="selectViewport.select" show-search :filter-option="filterCatalogOption" :mode="component.type === 'PIE' ? undefined : 'multiple'" :value="component.type === 'PIE' ? shownMetrics[0] : shownMetrics" :options="metricOptions.filter((item) => selection!.metricCandidates.includes(item.value) && !selection!.defaultDimensions.includes(item.value))" :disabled="disabled" class="projection-select" aria-label="默认指标" @change="(value) => setMetrics(Array.isArray(value) ? value.map(String) : [String(value)])" /></label>
      </template>
      <p v-else-if="selection" class="projection-note">可在交互设置中调整默认分组和指标。</p>
      <template v-else-if="mode!=='interaction'">
      <label>分组字段 <Select v-bind="selectViewport.select" show-search :filter-option="filterCatalogOption" :value="options.some((item) => item.id === dimension && item.dimension) ? dimension : undefined" :disabled="disabled" aria-label="分组字段" class="projection-select" placeholder="选择分组字段" :options="options.filter((item) => item.dimension).map((item) => ({ label: item.label, value: item.id }))" @change="(value) => updateDimension(String(value))" /></label>
      <div>启用指标</div>
      <div class="projection-options"><Checkbox v-for="field in visibleOptions.filter((item) => item.numeric && item.id !== dimension)" :key="field.id" :checked="selected.slice(1).includes(field.id)" :disabled="disabled" @change="(event) => toggle(field.id, event.target.checked)">{{ field.label }}</Checkbox></div>
      <span class="projection-note">{{ component.type === 'PIE' ? '饼图只需勾选一个指标。' : '多个指标可同时展示，并通过图例选择。' }}</span>
      </template>
    </template>
    <label v-else-if="component.type === 'METRIC'">统计指标 <Select v-bind="selectViewport.select" show-search :filter-option="filterCatalogOption" :value="options.some((item) => item.id === selected[0] && item.numeric) ? selected[0] : undefined" :disabled="disabled" aria-label="统计指标" class="projection-select" placeholder="选择数值指标" :options="options.filter((item) => item.numeric).map((item) => ({ label: item.label, value: item.id }))" @change="(value) => chooseMetric(String(value))" /></label>
    <template v-else><small class="text-muted-foreground">勾选要显示的列。隐藏列不会改变统计结果。</small><div class="projection-options"><Checkbox v-for="field in visibleOptions" :key="field.id" :checked="selected.includes(field.id)" :disabled="disabled" @change="(event) => toggle(field.id, event.target.checked)">{{ field.label }}</Checkbox></div></template>
    </template>
  </div>
</template>
<style scoped>
.group-help { border: 1px solid currentColor; border-radius: 50%; width: 1rem; height: 1rem; font-size: .75rem; line-height: 1; color: hsl(var(--muted-foreground)); cursor: help; }
.group-help:hover, .group-help:focus-visible { color: hsl(var(--primary)); }
.projection-editor { display: flex; flex-direction: column; gap: 0.5rem; }
.projection-editor label { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem; }
.projection-select { width: min(15rem, 100%); min-width: 0; }
.projection-options { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.projection-note { color: #8190a5; font-size: 0.75rem; }
.projection-warning { color: #c96d24; }
</style>
