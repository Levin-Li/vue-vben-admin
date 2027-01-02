<script setup lang="ts">
import type { ReportComponent, ReportDataset, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { Button, Checkbox } from 'ant-design-vue';
import { defaultProjection, adaptChartFields, filterCatalogOption, projectionError, projectionOptions, setDisplayFields } from './report-projection';

const props = defineProps<{
  component: ReportComponent;
  dataset: ReportDataset;
  catalog: ReportSourceCatalog;
  disabled?: boolean;
  search: string;
}>();
const fields = computed(() => projectionOptions(props.dataset, props.catalog));
const detail = computed(() => props.dataset.fields.every(field => field.aggregation === 'NONE'));
const legacyFields = computed(() => props.component.selectedFields ?? defaultProjection(props.component, props.dataset, props.catalog));
const dimensions = computed(() => props.component.chartSelection?.defaultDimensions ??
  legacyFields.value.slice(0,1).filter(Boolean));
const metrics = computed(() => props.component.chartSelection?.defaultMetrics ??
  legacyFields.value.slice(1));
const issue = computed(() => projectionError(props.component, props.dataset, props.catalog));
const sections = computed(() => [
  { dimension: true, title: detail.value ? '分类字段' : '分组字段', ids: dimensions.value,
    options: fields.value.filter(f => f.dimension && (!f.metric || dimensions.value.includes(f.id))) },
  { dimension: false, title: detail.value ? '数值指标' : '统计指标', ids: metrics.value,
    options: fields.value.filter(f => f.metric && !dimensions.value.includes(f.id)) },
]);
function apply(dims: string[], values: string[]) {
  if (!props.disabled) setDisplayFields(props.component, dims, values);
}
function update(group: boolean, ids: string[]) {
  if (group) apply(ids, metrics.value.filter(id => !ids.includes(id)));
  else apply(dimensions.value, ids);
}
function toggle(group: boolean, ids: string[], id: string, checked: boolean) {
  update(group, checked ? [...ids,id] : ids.filter(value => value !== id));
}
function move(group: boolean, ids: string[], index: number) {
  const next = [...ids];
  next.splice(index - 1, 0, ...next.splice(index, 1));
  update(group, next);
}
function switchRole(id: string, isDimension: boolean) {
  if (isDimension) apply(dimensions.value.filter(item => item !== id), [...metrics.value, id]);
  else apply([...dimensions.value, id], metrics.value.filter(item => item !== id));
}
function ordered(section: (typeof sections.value)[number]) {
  const rank = (id: string) => section.ids.includes(id) ? section.ids.indexOf(id) : section.ids.length;
  return [...section.options].sort((a,b) => rank(a.id) - rank(b.id));
}
function reset() {
  if (props.disabled || fields.value.length !== props.dataset.fields.length) return;
  delete props.component.chartSelection;
  adaptChartFields(props.component,props.dataset,props.catalog);
}
</script>

<template>
  <div class="display-fields">
    <div class="display-row">
      <span>{{ detail ? '直接展示原值，不重新统计' : '按数据集的分组和统计方式展示' }}</span>
      <Button type="link" :disabled="disabled || fields.length !== dataset.fields.length" @click="reset">自动匹配</Button>
    </div>
    <div v-for="section in sections" :key="section.title" role="group" :aria-label="section.title">
      <div class="display-row">
        <strong>{{ section.title }}</strong>
        <Button type="link" :disabled="disabled || !section.options.length" @click="update(section.dimension, section.options.map(item => item.id))">全选</Button>
        <Button type="link" :disabled="disabled || !section.ids.length" @click="update(section.dimension, [])">清空</Button>
      </div>
      <div class="display-row">
        <template v-for="field in ordered(section)" :key="field.id">
          <span v-if="filterCatalogOption(search,{label:field.label,value:field.id})" class="field-choice">
            <Checkbox :disabled="disabled" :checked="section.ids.includes(field.id)"
              @change="event => toggle(section.dimension, section.ids, field.id, event.target.checked)">{{ field.label }}</Checkbox>
            <small v-if="section.dimension && section.ids.length > 1 && section.ids.includes(field.id)">
              {{ section.ids[0] === field.id ? '横轴' : '分系列' }}
            </small>
            <Button v-if="section.ids.indexOf(field.id) > 0" type="link" :disabled="disabled"
              :aria-label="'前移' + field.label" @click="move(section.dimension, section.ids, section.ids.indexOf(field.id))">前移</Button>
            <Button v-if="detail && field.metric" type="link" :disabled="disabled"
              :aria-label="field.label + (section.dimension ? '改为数值' : '改为分类')"
              @click="switchRole(field.id, section.dimension)">{{ section.dimension ? '改为数值' : '改为分类' }}</Button>
          </span>
        </template>
      </div>
    </div>
    <p v-if="issue" role="status" class="text-warning">{{ issue }}</p>
  </div>
</template>

<style scoped>
.display-fields { display:grid; gap:0.5rem; min-width:0; }
.display-row,.field-choice { display:flex; flex-wrap:wrap; align-items:center; gap:0.5rem; overflow-wrap:anywhere; }
.field-choice { gap:0.125rem; }
.display-fields :deep(.ant-btn-link) { padding-inline:0.25rem; }
.field-choice small { font-size:0.75rem; background:hsl(var(--muted)); padding:0.125rem 0.375rem; border-radius:0.25rem; color:hsl(var(--muted-foreground)); }
</style>
