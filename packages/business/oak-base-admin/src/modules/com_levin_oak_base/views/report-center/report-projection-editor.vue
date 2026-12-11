<script setup lang="ts">
import type { ReportComponent, ReportDataset, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { Checkbox, Select } from 'ant-design-vue';
import { defaultProjection, ensureFieldIds, projectionOptions } from './report-projection';
const props = defineProps<{ design: ReportPageDesign; component: ReportComponent; dataset?: ReportDataset; catalog: ReportSourceCatalog; disabled?: boolean }>();
const options = computed(() => props.dataset ? projectionOptions(props.dataset, props.catalog) : []);
const selected = computed(() => props.component.selectedFields || (props.dataset ? defaultProjection(props.component, props.dataset, props.catalog) : []));
const dimension = computed(() => selected.value[0]);
const invalid = computed(() => selected.value.some((id) => id && !options.value.some((item) => item.id === id)));
const selection = computed(() => props.component.chartSelection);
const dimensionOptions = computed(() => options.value.filter((item) => item.dimension).map((item) => ({ label: item.label, value: item.id })));
const metricOptions = computed(() => options.value.filter((item) => item.metric).map((item) => ({ label: item.label, value: item.id })));
function setInteractive(enabled: boolean) {
  if (!enabled) {
    const config = props.component.chartSelection;
    if (config) props.component.selectedFields = [...config.defaultDimensions.slice(0, 1), ...config.defaultMetrics];
    delete props.component.chartSelection;
    return;
  }
  const dimensions = selected.value.filter((id) => options.value.some((field) => field.id === id && field.dimension)).slice(0, 1);
  const metrics = selected.value.filter((id) => !dimensions.includes(id) && options.value.some((field) => field.id === id && field.metric));
  props.component.chartSelection = { multiDimension: false, dimensionCandidates: dimensionOptions.value.map((item) => item.value), metricCandidates: metricOptions.value.map((item) => item.value), defaultDimensions: dimensions, defaultMetrics: props.component.type === 'PIE' ? metrics.slice(0, 1) : metrics };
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
    <strong>图表字段</strong>
    <p v-if="invalid" class="projection-warning">数据集字段已变化，请重新选择。</p>
    <template v-if="component.type === 'LINE' || component.type === 'BAR' || component.type === 'PIE'">
      <Checkbox :checked="!!selection" :disabled="disabled" @change="(event) => setInteractive(event.target.checked)">允许查看者切换维度和指标</Checkbox>
      <template v-if="selection">
        <span v-if="dataset.limit && dataset.fields.some((field) => field.sort)" class="projection-note">排行排序字段必须包含在默认选择中，查看时不能移除。</span>
        <Checkbox v-if="component.type !== 'PIE'" :checked="selection.multiDimension" :disabled="disabled" @change="(event) => { if (selection) { selection.multiDimension = event.target.checked; if (!selection.multiDimension) setDimensions(selection.defaultDimensions.slice(0, 1)); } }">允许叠加维度</Checkbox>
        <label>可选维度 <Select mode="multiple" :value="selection.dimensionCandidates" :options="dimensionOptions" :disabled="disabled" class="projection-select" aria-label="可选维度" @change="(value) => setCandidates('dimension', value as string[])" /></label>
        <label>默认维度 <Select :mode="selection.multiDimension ? 'multiple' : undefined" :value="selection.multiDimension ? selection.defaultDimensions : selection.defaultDimensions[0]" :options="dimensionOptions.filter((item) => selection!.dimensionCandidates.includes(item.value))" :disabled="disabled" class="projection-select" aria-label="默认维度" @change="(value) => setDimensions(Array.isArray(value) ? value.map(String) : [String(value)])" /></label>
        <label>可选指标 <Select mode="multiple" :value="selection.metricCandidates" :options="metricOptions" :disabled="disabled" class="projection-select" aria-label="可选指标" @change="(value) => setCandidates('metric', value as string[])" /></label>
        <label>默认指标 <Select :mode="component.type === 'PIE' ? undefined : 'multiple'" :value="component.type === 'PIE' ? selection.defaultMetrics[0] : selection.defaultMetrics" :options="metricOptions.filter((item) => selection!.metricCandidates.includes(item.value) && !selection!.defaultDimensions.includes(item.value))" :disabled="disabled" class="projection-select" aria-label="默认指标" @change="(value) => setMetrics(Array.isArray(value) ? value.map(String) : [String(value)])" /></label>
      </template>
      <template v-else>
      <label>分类维度 <Select :value="options.some((item) => item.id === dimension && item.dimension) ? dimension : undefined" :disabled="disabled" aria-label="分类维度" class="projection-select" placeholder="选择分类维度" :options="options.filter((item) => item.dimension).map((item) => ({ label: item.label, value: item.id }))" @change="(value) => updateDimension(String(value))" /></label>
      <div>启用指标</div>
      <div class="projection-options"><Checkbox v-for="field in options.filter((item) => item.numeric && item.id !== dimension)" :key="field.id" :checked="selected.slice(1).includes(field.id)" :disabled="disabled" @change="(event) => toggle(field.id, event.target.checked)">{{ field.label }}</Checkbox></div>
      <span class="projection-note">{{ component.type === 'PIE' ? '多个指标在展示时切换。' : '多个指标可同时展示，并通过图例选择。' }}</span>
      </template>
    </template>
    <label v-else-if="component.type === 'METRIC'">统计指标 <Select :value="options.some((item) => item.id === selected[0] && item.numeric) ? selected[0] : undefined" :disabled="disabled" aria-label="统计指标" class="projection-select" placeholder="选择数值指标" :options="options.filter((item) => item.numeric).map((item) => ({ label: item.label, value: item.id }))" @change="(value) => chooseMetric(String(value))" /></label>
    <template v-else><span>展示字段</span><div class="projection-options"><Checkbox v-for="field in options" :key="field.id" :checked="selected.includes(field.id)" :disabled="disabled" @change="(event) => toggle(field.id, event.target.checked)">{{ field.label }}</Checkbox></div></template>
  </div>
</template>
<style scoped>
.projection-editor { display: flex; flex-direction: column; gap: 8px; }
.projection-editor label { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.projection-select { min-width: 220px; }
.projection-options { display: flex; flex-wrap: wrap; gap: 8px; }
.projection-note { color: #8190a5; font-size: 12px; }
.projection-warning { color: #c96d24; }
</style>
