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
      <label>分类维度 <Select :value="options.some((item) => item.id === dimension && item.dimension) ? dimension : undefined" :disabled="disabled" aria-label="分类维度" class="projection-select" placeholder="选择分类维度" :options="options.filter((item) => item.dimension).map((item) => ({ label: item.label, value: item.id }))" @change="(value) => updateDimension(String(value))" /></label>
      <div>启用指标</div>
      <div class="projection-options"><Checkbox v-for="field in options.filter((item) => item.numeric && item.id !== dimension)" :key="field.id" :checked="selected.slice(1).includes(field.id)" :disabled="disabled" @change="(event) => toggle(field.id, event.target.checked)">{{ field.label }}</Checkbox></div>
      <span class="projection-note">{{ component.type === 'PIE' ? '多个指标在展示时切换。' : '多个指标可同时展示，并通过图例选择。' }}</span>
    </template>
    <label v-else-if="component.type === 'METRIC'">统计指标 <Select :value="options.some((item) => item.id === selected[0] && item.numeric) ? selected[0] : undefined" :disabled="disabled" aria-label="统计指标" class="projection-select" placeholder="选择数值指标" :options="options.filter((item) => item.numeric).map((item) => ({ label: item.label, value: item.id }))" @change="(value) => chooseMetric(String(value))" /></label>
    <template v-else><span>展示字段</span><div class="projection-options"><Checkbox v-for="field in options" :key="field.id" :checked="selected.includes(field.id)" :disabled="disabled" @change="(event) => toggle(field.id, event.target.checked)">{{ field.label }}</Checkbox></div></template>
  </div>
</template>
<style scoped>
.projection-editor { display: flex; flex-direction: column; gap: 0.5rem; }
.projection-editor label { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem; }
.projection-select { min-width: 13.75rem; }
.projection-options { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.projection-note { color: #8190a5; font-size: 0.75rem; }
.projection-warning { color: #c96d24; }
</style>
