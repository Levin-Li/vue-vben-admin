<script setup lang="ts">
import { computed, ref } from 'vue';
import { message } from 'ant-design-vue';
import type {
  ReportDataset,
  ReportPageDesign,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import { stats } from './report-join-rules';
import { ensureFieldIds } from './report-projection';
import {
  metricOps,
  metricCandidate,
  refreshMetrics,
  metricError,
  type MetricLink,
} from './report-metrics';
const props = defineProps<{
  dataset: ReportDataset;
  design: ReportPageDesign;
  catalog: ReportSourceCatalog;
  disabled?: boolean;
}>();
const left = ref(''),
  right = ref(''),
  title = ref(''),
  op = ref<MetricLink['op']>('SUB');
const links = computed(
  () =>
    props.design.metricLinks?.filter((l) => l.dataset === props.dataset.id) ??
    [],
);
const options = computed(() =>
  props.dataset.fields.flatMap((f, index) => {
    const source = props.catalog.sources
      .find((s) => s.id === f.source)
      ?.fields.find((v) => v.id === f.name);
    if (
      !source ||
      !metricCandidate(f, props.dataset.root) ||
      f.aggregation === 'NONE' ||
      (f.formula && !links.value.some((l) => l.target === f.fieldId)) ||
      (!['COUNT', 'UNIQUE', 'CALC'].includes(f.aggregation) &&
        !['INTEGER', 'DECIMAL'].includes(source.type))
    )
      return [];
    return [
      {
        id: f.fieldId,
        label:
          index + 1 + ' · ' + (f.title || source.title) + ' ' + stats[f.aggregation],
      },
    ];
  }),
);
const label = (id: string) =>
  options.value.find((o) => o.id === id)?.label ?? '字段已移除';
function refresh() {
  try {
    refreshMetrics(props.design);
  } catch (e) {
    message.warning((e as Error).message);
  }
}
// 解除关联后保留原表达式，避免悄悄删除其他组件所用的列。
function detach(link: MetricLink) {
  if (props.disabled) return;
  props.design.metricLinks = props.design.metricLinks?.filter(
    (l) => l !== link,
  );
}
function add() {
  if (
    props.disabled ||
    !title.value.trim() ||
    !left.value ||
    !right.value ||
    props.dataset.fields.length >= 64
  )
    return;
  const field = props.dataset.fields.find((f) => f.fieldId === left.value);
  if (!field) return;
  let n = 1;
  while (props.dataset.fields.some((f) => f.fieldId === 'derived' + n)) n++;
  const target = 'derived' + n;
  const link = {
    dataset: props.dataset.id,
    target,
    left: left.value,
    right: right.value,
    op: op.value,
  };
  const batch = props.design.metricLinks ?? [];
  props.dataset.fields.push({
    source: field.source,
    name: field.name,
    title: title.value.trim(),
    aggregation: 'CALC',
    fieldId: target,
  });
  props.design.metricLinks = [...batch, link];
  try {
    refreshMetrics(props.design);
    title.value = '';
  } catch (e) {
    props.dataset.fields.pop();
    props.design.metricLinks = batch;
    message.warning((e as Error).message);
  }
}
</script>
<template>
  <details
    v-if="links.length || options.length"
    class="w-full rounded border p-2"
    @toggle="
      (e) => {
        if (!disabled && (e.target as HTMLDetailsElement).open)
          ensureFieldIds(design, dataset);
      }
    "
  >
    <summary>用已有指标计算比例、差额或人均值</summary>
    <fieldset :disabled="disabled" class="grid gap-2">
      <small
        >先汇总再计算。比率按百分数保留两位，分母为零时留空。依赖列变动后请重新核对。</small
      >
      <div v-for="link in links" :key="link.target">
        {{ label(link.target) }} = {{ label(link.left) }}
        {{ metricOps[link.op] }} {{ label(link.right) }}
        <button type="button" @click="detach(link)">解除关联并保留公式</button>
      </div>
      <div class="flex flex-wrap gap-2">
        <input
          v-model="title"
          maxlength="128"
          placeholder="指标名称"
          aria-label="派生指标名称"
        />
        <select v-model="left" aria-label="第一个指标">
          <option value="">{{ op==='RATE'?'选其中一部分':op==='DIV'?'选总额':'第一个指标' }}</option>
          <option v-for="item in options" :key="item.id" :value="item.id">
            {{ item.label }}
          </option>
        </select>
        <select v-model="op" aria-label="指标运算">
          <option v-for="(text, key) in metricOps" :key="key" :value="key">
            {{ text }}
          </option>
        </select>
        <select v-model="right" aria-label="第二个指标">
          <option value="">{{ op==='RATE'?'选全部':op==='DIV'?'选人数或笔数':'第二个指标' }}</option>
          <option v-for="item in options" :key="item.id" :value="item.id">
            {{ item.label }}
          </option>
        </select>
        <button
          type="button"
          :disabled="
            !left || !right || !title.trim() || dataset.fields.length >= 64
          "
          @click="add"
        >
          添加计算指标
        </button>
        <button v-if="links.length" type="button" @click="refresh">
          刷新计算
        </button>
      </div>
      <span v-if="links.length && metricError(design)" role="alert">{{
        metricError(design)
      }}</span>
    </fieldset>
  </details>
</template>
<style scoped>
select,
input {
  max-width: 100%;
  border: 1px solid hsl(var(--border));
  background: hsl(var(--background));
  color: inherit;
  padding: 0.375rem;
  border-radius: 0.375rem;
}
button {
  color: hsl(var(--primary));
}
</style>
