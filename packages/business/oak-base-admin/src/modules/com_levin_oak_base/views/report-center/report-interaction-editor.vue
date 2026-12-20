<script setup lang="ts">
import type {
  ReportComponent,
  ReportPageDesign,
  ReportSourceCatalog,
  ReportInteraction,
} from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { Button } from 'ant-design-vue';
import { addParameter } from './report-design';
import {
  groupingFields,
  interactionError,
  localKeys,
  targets,
} from './report-interactions';
import { ensureFieldIds } from './report-projection';
const props = defineProps<{
  design: ReportPageDesign;
  component: ReportComponent;
  catalog: ReportSourceCatalog;
  disabled?: boolean;
}>();
const fields = computed(() =>
  groupingFields(props.design, props.component, props.catalog),
);
const selected = (a: ReportInteraction) =>
  fields.value.find((f) => f.id === a.fieldId);
function add(mode: ReportInteraction['mode']) {
  const source = props.design.datasets.find(
    (d) => d.id === props.component.dataset,
  );
  if (!source || props.disabled) return;
  ensureFieldIds(props.design, source);
  const target = targets(props.design, props.component, mode)[0]?.id ?? '';
  const field = fields.value[0];
  (props.component.interactions ??= []).push({
    fieldId: field?.id ?? '',
    mode,
    target,
    key: localKeys(props.design, target, field?.type)[0]?.key ?? '',
  });
}
// 独立的同源目标可增加同名条件，保留已有固定条件和用户筛选。
function candidate(action: ReportInteraction) {
  const source = selected(action)?.field;
  const target = props.design.components.find((c) => c.id === action.target);
  const ds = props.design.datasets.find((d) => d.id === target?.dataset);
  if (
    !target ||
    !source ||
    source.grain ||
    source.grainParameter ||
    source.formulaType ||
    source.branches ||
    source.coalesce ||
    source.reduce ||
    !ds ||
    ds.sharedDatasetId ||
    ds.root !== source.source ||
    props.design.parameters.length >= 32 ||
    ds.filters.length >= 64 ||
    ds.filterMatch === 'ANY' ||
    props.design.components.filter((c) => c.dataset === ds.id).length !== 1 ||
    !ds.fields.some(
      (f) =>
        f.source === source.source &&
        f.name === source.name &&
        f.aggregation === 'NONE',
    )
  )
    return;
  return { ds, target, source };
}
function create(action: ReportInteraction) {
  const value = candidate(action),
    field = selected(action);
  if (!value || !field || props.disabled) return;
  const { target, source, ds } = value;
  const param = addParameter(props.design);
  param.owner = target.id;
  param.title = field.label.slice(0, 128);
  param.type = field.type;
  param.required = action.mode === 'DRILL';
  let i = 1;
  while (
    ds.filters.some((f) => f.parameter === 'click' + i) ||
    'click' + i in target.bindings
  )
    i++;
  const key = 'click' + i;
  ds.parameterBindings ??= {};
  ds.filters.push({
    name: source.name,
    source: source.source,
    operator: 'EQ',
    parameter: key,
  });
  target.bindings[key] = param.key;
  action.key = param.key;
}
</script>
<template>
  <details class="actions" :open="Boolean(component.interactions?.length)">
    <summary>点击分组 · 钻取与联动</summary>
    <p>
      钻取打开明细表，联动更新其他图表。请选择对应的等值筛选，确保目标的固定条件和共享筛选与统计口径一致。
    </p>
    <div v-for="(a, i) of component.interactions" :key="i" class="binding">
      <strong>{{ a.mode === 'DRILL' ? '查看明细' : '联动筛选' }}</strong>
      <select
        v-model="a.fieldId"
        aria-label="点击分组"
        :disabled="disabled"
        @change="a.key = ''"
      >
        <option value="" disabled>选择分组字段</option>
        <option v-for="f in fields" :key="f.id" :value="f.id">
          {{ f.label }}
        </option>
      </select>
      <span>→</span>
      <select
        v-model="a.target"
        aria-label="目标图表"
        :disabled="disabled"
        @change="a.key = ''"
      >
        <option value="" disabled>请先添加目标图表</option>
        <option
          v-for="t in targets(design, component, a.mode)"
          :key="t.id"
          :value="t.id"
        >
          {{ t.title }}
        </option>
      </select>
      <select v-model="a.key" aria-label="目标筛选条件" :disabled="disabled">
        <option value="" disabled>选择私有等值条件</option>
        <option
          v-for="p in localKeys(design, a.target, selected(a)?.type)"
          :key="p.key"
          :value="p.key"
        >
          {{ p.title || p.key }}
        </option>
      </select>
      <Button
        v-if="!a.key && candidate(a)"
        size="small"
        :disabled="disabled"
        @click="create(a)"
        >创建同字段条件{{ a.mode === 'DRILL' ? '（必填）' : '' }}</Button
      >
      <Button
        size="small"
        :disabled="disabled"
        @click="component.interactions?.splice(i, 1)"
        >移除联动</Button
      >
    </div>
    <p
      v-if="component.interactions?.length"
      role="status"
      class="text-destructive"
    >
      {{ interactionError(design, component, catalog) }}
    </p>
    <p v-if="component.interactions?.length">
      可在明细表继续设置钻取，运行时可逐级返回。移除联动会保留目标筛选。可在目标图表的“图表筛选”中调整或移除。
    </p>
    <Button
      size="small"
      :disabled="disabled || (component.interactions?.length ?? 0) >= 32"
      @click="add('DRILL')"
      >添加明细钻取</Button
    >
    <Button
      size="small"
      :disabled="disabled || (component.interactions?.length ?? 0) >= 32"
      @click="add('LINK')"
      >添加图表联动</Button
    >
  </details>
</template>
<style scoped>
.actions {
  padding-block: 0.625rem;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
p,
.binding {
  margin: 0.5rem 0;
}
.binding {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
select {
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.3125rem;
  padding: 0.3125rem;
  max-width: 13.125rem;
}
</style>
