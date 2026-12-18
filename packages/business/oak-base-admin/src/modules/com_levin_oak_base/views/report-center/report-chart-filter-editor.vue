<script setup lang="ts">
import type { ReportComponent, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import type { DatasetParameterChoice } from './report-filter-bindings';
import { computed } from 'vue';
import { Checkbox, Input, message, Select, Switch } from 'ant-design-vue';
import { addParameter } from './report-design';
import { datasetParameterChoices } from './report-filter-bindings';
import { isReportTextContext, reportTextContextOptions } from './report-context-options';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();
const props = defineProps<{ design: ReportPageDesign; component: ReportComponent; catalog: ReportSourceCatalog; disabled?: boolean }>();
const dataset = computed(() => props.design.datasets.find((item) => item.id === props.component.dataset));
const choices = computed(() => dataset.value ? datasetParameterChoices(dataset.value, props.catalog) : []);
const parameter = (choice: DatasetParameterChoice) => props.design.parameters.find((item) => item.key === props.component.bindings[choice.localKey]);
const isLocal = (choice: DatasetParameterChoice) => parameter(choice)?.owner === props.component.id;
const isPage = (choice: DatasetParameterChoice) => Boolean(dataset.value?.parameterBindings?.[choice.localKey] || (parameter(choice) && !parameter(choice)?.owner));
const defaultOptions = (type: string) => type === 'TEXT'
  ? [{ label: '无默认值', value: '' }, ...reportTextContextOptions, { label: '当前组织 ID', value: 'CURRENT_ORG_ID' }]
  : type === 'ORGANIZATION' ? [{ label: '无默认值', value: '' }, { label: '当前组织', value: 'CURRENT_ORG_ID' }] : [];
// 只有明确配对后才写入，避免两个单边参数无法保存，或把不同类型的时间拼在一起。
function endOptions(start: DatasetParameterChoice) {
  const matches = choices.value.filter((item) => item.boundary === 'END' && item.type === start.type
    && item.localKey !== start.localKey && !isPage(item) && !isLocal(item));
  return matches.map((item) => ({ value: item.localKey, label: item.label + (
    matches.some((other) => other !== item && other.label === item.label) ? ` · ${item.localKey}` : '') }));
}
function bindRange(start: DatasetParameterChoice, end: string) {
  if (props.disabled || !dataset.value || !choices.value.includes(start) || start.boundary !== 'START'
    || isPage(start) || isLocal(start) || !endOptions(start).some((item) => item.value === end)) return;
  if (props.design.parameters.length >= 32) return void message.warning('筛选条件数量已达上限');
  dataset.value.parameterBindings ??= {};
  const item = addParameter(props.design);
  item.owner = props.component.id;
  item.type = start.type;
  item.title = (start.label.split(' / ').at(-1) || '时间范围').replace(/（范围开始）$/, '范围').slice(0, 128);
  props.component.bindings[start.localKey] = item.key;
  props.component.bindings[end] = item.key;
}
const rows = computed(() => {
  const seen = new Set<string>();
  return choices.value.filter((item) => {
    const bound = parameter(item);
    if (!item.boundary || !bound || !isLocal(item)) return true;
    if (seen.has(bound.key)) return false;
    seen.add(bound.key);
    return true;
  });
});
function rangeLabel(choice: DatasetParameterChoice) {
  if (!choice.boundary || !isLocal(choice)) return choice.label;
  return choices.value.filter((item) => item.boundary && parameter(item) === parameter(choice))
    .map((item) => item.label).join(' / ');
}
function setDefault(choice: DatasetParameterChoice, value: string) {
  const item = parameter(choice);
  if (props.disabled || !item || !isLocal(choice)) return;
  if (!value) delete item.defaultContext;
  else if (isReportTextContext(value) || value === 'CURRENT_ORG_ID') item.defaultContext = value;
}
function toggle(choice: DatasetParameterChoice, checked: boolean) {
  if (props.disabled || !choices.value.includes(choice) || isPage(choice) || checked === isLocal(choice) || (checked && choice.boundary)) return;
  if (checked && props.design.parameters.length >= 32) return void message.warning('筛选条件数量已达上限');
  if (dataset.value && !dataset.value.parameterBindings) dataset.value.parameterBindings = {};
  if (!checked) {
    const old = parameter(choice);
    if (!old || old.owner !== props.component.id) return;
    for (const [key, value] of Object.entries(props.component.bindings)) {
      if (value === old.key && (choice.boundary || key === choice.localKey)) delete props.component.bindings[key];
    }
    if (!Object.values(props.component.bindings).includes(old.key))
      props.design.parameters = props.design.parameters.filter((item) => item.key !== old.key);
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
    <div v-for="choice in rows" :key="`${choice.datasetId}:${choice.localKey}:${component.bindings[choice.localKey] || (isPage(choice) ? 'page' : 'free')}`" class="chart-filter-row">
      <template v-if="choice.boundary && !isLocal(choice) && !isPage(choice)">
        <template v-if="choice.boundary === 'START'">
          <span>{{ choice.label }}<template v-if="choices.some((item) => item.localKey !== choice.localKey && item.label === choice.label)"> · {{ choice.localKey }}</template></span>
          <Select v-bind="selectViewport.select" :aria-label="`${choice.label}对应的结束字段`" class="range-end" placeholder="选择范围结束字段"
            :disabled="disabled || design.parameters.length >= 32 || !endOptions(choice).length" :options="endOptions(choice)"
            @change="(value) => bindRange(choice, String(value))" />
          <span v-if="!endOptions(choice).length" class="filter-note">请配置同类型且未绑定的范围结束字段</span>
          <span v-else-if="design.parameters.length >= 32" class="filter-note">筛选条件数量已达上限</span>
        </template>
        <span v-else class="filter-note">{{ choice.label }}，请在范围开始处配对</span>
      </template>
      <Checkbox v-else :checked="isLocal(choice)" :disabled="disabled || isPage(choice)" @change="(event) => toggle(choice, event.target.checked)">{{ rangeLabel(choice) }}</Checkbox>
      <span v-if="isPage(choice)" class="filter-note">已由页面筛选控制</span>
      <template v-else-if="isLocal(choice) && parameter(choice)">
        <Input :value="parameter(choice)?.title" :disabled="disabled" :maxlength="128" aria-label="图表筛选名称" class="filter-title" @update:value="(value) => { const item = parameter(choice); if (!disabled && item && isLocal(choice)) item.title = String(value); }" />
        <label><Switch :checked="parameter(choice)?.required" :disabled="disabled || choice.type === 'TIME_GRAIN'" size="small" @change="(value) => { const item = parameter(choice); if (!disabled && item && isLocal(choice) && choice.type !== 'TIME_GRAIN') item.required = value === true; }" /> 必填</label>
        <label v-if="choice.type === 'DATE' || choice.type === 'DATETIME'">默认时间
          <input class="bg-background rounded border p-1" :type="choice.type === 'DATE' ? 'date' : 'datetime-local'" step="1"
            :value="parameter(choice)?.defaultValue" :disabled="disabled" aria-label="图表默认时间"
            @input="(event) => { const item = parameter(choice); if (item && !disabled) { const raw = (event.target as HTMLInputElement).value; item.defaultValue = raw.length === 16 ? raw + ':00' : raw || undefined; } }" />
        </label>
        <Select v-bind="selectViewport.select" v-if="defaultOptions(choice.type).length" :value="parameter(choice)?.defaultContext || ''" :disabled="disabled" size="small" aria-label="图表筛选默认值" :options="defaultOptions(choice.type)" style="min-width: min(100%, 7.375rem)" @change="(value) => setDefault(choice, String(value))" />
      </template>
    </div>
  </div>
</template>
<style scoped>
.chart-filter-editor { display: flex; flex-direction: column; gap: 0.5rem; }
.chart-filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
.filter-title { max-width: 11.25rem; }
.filter-note { color: #8190a5; font-size: 0.75rem; }
.range-end { min-width: 13.75rem; max-width: 100%; }
</style>
