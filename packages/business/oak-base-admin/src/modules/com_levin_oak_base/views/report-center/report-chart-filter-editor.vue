<script setup lang="ts">
import type { ReportComponent, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import type { DatasetParameterChoice } from './report-filter-bindings';
import { computed } from 'vue';
import { Checkbox, Input, Select, Switch } from 'ant-design-vue';
import { addParameter } from './report-design';
import { datasetParameterChoices } from './report-filter-bindings';
import { isReportTextContext, reportTextContextOptions } from './report-context-options';
const props = defineProps<{ design: ReportPageDesign; component: ReportComponent; catalog: ReportSourceCatalog; disabled?: boolean }>();
const dataset = computed(() => props.design.datasets.find((item) => item.id === props.component.dataset));
const choices = computed(() => dataset.value ? datasetParameterChoices(dataset.value, props.catalog) : []);
const parameter = (choice: DatasetParameterChoice) => props.design.parameters.find((item) => item.key === props.component.bindings[choice.localKey]);
const isLocal = (choice: DatasetParameterChoice) => parameter(choice)?.owner === props.component.id;
const isPage = (choice: DatasetParameterChoice) => Boolean(dataset.value?.parameterBindings?.[choice.localKey] || (parameter(choice) && !parameter(choice)?.owner));
const defaultOptions = (type: string) => type === 'TEXT'
  ? [{ label: '无默认值', value: '' }, ...reportTextContextOptions, { label: '当前组织 ID', value: 'CURRENT_ORG_ID' }]
  : type === 'ORGANIZATION' ? [{ label: '无默认值', value: '' }, { label: '当前组织', value: 'CURRENT_ORG_ID' }] : [];
function setDefault(choice: DatasetParameterChoice, value: string) {
  const item = parameter(choice);
  if (!item) return;
  if (!value) delete item.defaultContext;
  else if (isReportTextContext(value) || value === 'CURRENT_ORG_ID') item.defaultContext = value;
}
function toggle(choice: DatasetParameterChoice, checked: boolean) {
  if (props.disabled || isPage(choice)) return;
  if (dataset.value && !dataset.value.parameterBindings) dataset.value.parameterBindings = {};
  if (!checked) {
    const old = parameter(choice); delete props.component.bindings[choice.localKey];
    if (old?.owner === props.component.id) props.design.parameters = props.design.parameters.filter((item) => item.key !== old.key);
    return;
  }
  const item = addParameter(props.design); item.owner = props.component.id; item.type = choice.type;
  item.required = choice.type === 'TIME_GRAIN'; item.title = choice.label.split(' / ').at(-1) || '筛选条件';
  props.component.bindings[choice.localKey] = item.key;
}
</script>
<template>
  <div class="chart-filter-editor">
    <strong>图表筛选</strong>
    <p v-if="!choices.length" class="filter-note">数据集没有可筛选参数</p>
    <div v-for="choice in choices" :key="choice.localKey" class="chart-filter-row">
      <Checkbox :checked="isLocal(choice)" :disabled="disabled || isPage(choice)" @change="(event) => toggle(choice, event.target.checked)">{{ choice.label }}</Checkbox>
      <span v-if="isPage(choice)" class="filter-note">已由页面筛选控制</span>
      <template v-else-if="isLocal(choice) && parameter(choice)">
        <Input :value="parameter(choice)?.title" :disabled="disabled" :maxlength="128" aria-label="图表筛选名称" class="filter-title" @update:value="(value) => { const item = parameter(choice); if (item) item.title = String(value); }" />
        <label><Switch :checked="parameter(choice)?.required" :disabled="disabled || choice.type === 'TIME_GRAIN'" size="small" @change="(value) => { const item = parameter(choice); if (item) item.required = value === true; }" /> 必填</label>
        <Select v-if="defaultOptions(choice.type).length" :value="parameter(choice)?.defaultContext || ''" :disabled="disabled" size="small" aria-label="图表筛选默认值" :options="defaultOptions(choice.type)" style="min-width: 118px" @change="(value) => setDefault(choice, String(value))" />
      </template>
    </div>
  </div>
</template>
<style scoped>
.chart-filter-editor { display: flex; flex-direction: column; gap: 8px; }
.chart-filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.filter-title { max-width: 180px; }
.filter-note { color: #8190a5; font-size: 12px; }
</style>
