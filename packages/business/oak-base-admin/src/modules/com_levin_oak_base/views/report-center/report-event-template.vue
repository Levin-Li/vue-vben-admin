<script setup lang="ts">
import type {
  ReportDataset,
  ReportDatasetField,
  ReportPageDesign,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import { computed, ref } from 'vue';
import { ensureFieldIds } from './report-projection';
const props = defineProps<{
  design: ReportPageDesign;
  dataset: ReportDataset;
  catalog: ReportSourceCatalog;
  disabled?: boolean;
}>();
const kind = ref('lost'),
  person = ref(''),
  event = ref(''),
  time = ref(''),
  days = ref(90),
  recent = ref(30),
  times = ref(5);
const fields = computed(
  () =>
    props.catalog.sources.find((s) => s.id === props.dataset.root)?.fields ??
    [],
);
const dates = computed(() =>
  fields.value.filter((f) => ['DATE', 'DATETIME'].includes(f.type)),
);
const people = computed(() =>
  fields.value.filter((f) => ['STRING', 'INTEGER'].includes(f.type)),
);
const issue = computed(() => {
  const d = props.dataset;
  if (
    d.relations.length ||
    d.fields.length ||
    d.having?.length ||
    d.aggregationMode
  )
    return '请在没有统计列和关联的新数据中应用模板，避免改变现有口径。';
  if (
    !people.value.some((f) => f.id === person.value) ||
    !dates.value.some((f) => f.id === time.value) ||
    !people.value.some((f) => f.id === event.value) ||
    event.value === person.value
  )
    return '请选择不同的客户、业务记录标识和发生时间。';
  if (
    ![days.value, recent.value, times.value].every(
      (v) => Number.isInteger(v) && v > 0 && v <= 36500,
    ) ||
    (kind.value === 'lost' && recent.value >= days.value)
  )
    return '天数和次数请填正整数，近期天数要小于观察天数。';
  return '';
});
function apply() {
  if (props.disabled || issue.value) return;
  const d = props.dataset,
    source = d.root;
  const count = (n: number): ReportDatasetField => ({
    source,
    name: event.value,
    aggregation: 'COUNT',
    title: '最近' + n + '天发生次数',
    branches: [
      {
        match: 'ALL',
        conditions: [
          {
            source,
            name: time.value,
            operator: 'EQ',
            period: 'RECENT',
            days: n,
          },
        ],
        result: { mode: 'FIELD' },
      },
    ],
    otherwise: { mode: 'NULL' },
  });
  const group: ReportDatasetField = {
    source,
    name: person.value,
    aggregation: 'NONE',
  };
  d.fields.push(group, count(days.value));
  if (kind.value === 'lost') d.fields.push(count(recent.value));
  ensureFieldIds(props.design, d);
  d.havingMatch = 'ALL';
  d.having = [
    {
      fieldId: d.fields[1]!.fieldId!,
      operator: 'GT',
      literal: String(times.value),
    },
  ];
  if (kind.value === 'lost')
    d.having.push({
      fieldId: d.fields[2]!.fieldId!,
      operator: 'EQ',
      literal: '0',
    });
}
</script>
<template>
  <details
    v-if="
      dates.length &&
      people.length >= 2 &&
      !dataset.sharedDatasetId &&
      dataset.root !== 'dailyAccess'
    "
    class="my-2 rounded border p-3"
  >
    <summary class="cursor-pointer font-medium">从客户行为模板开始</summary>
    <fieldset
      :disabled="disabled"
      class="mt-3 flex flex-wrap items-center gap-3"
    >
      <select v-model="kind" aria-label="客户行为模板">
        <option value="lost">近期流失</option>
        <option value="active">频繁发生</option>
      </select>
      <label
        >按
        <select v-model="person" aria-label="客户标识">
          <option value="">选择客户标识</option>
          <option v-for="f in people" :key="f.id" :value="f.id">
            {{ f.title }}
          </option>
        </select>
        分组</label
      >
      <label
        >按
        <select v-model="time" aria-label="发生时间">
          <option value="">选择发生时间</option>
          <option v-for="f in dates" :key="f.id" :value="f.id">
            {{ f.title }}
          </option>
        </select>
        判断</label
      >
      <label
        >统计
        <select v-model="event" aria-label="记录标识">
          <option value="">选择记录标识</option>
          <option v-for="f in people" :key="f.id" :value="f.id">
            {{ f.title }}
          </option>
        </select></label
      >
      <label
        >最近
        <input type="number" min="1" max="36500" v-model.number="days" />
        天内</label
      >
      <label
        >超过 <input type="number" min="1" v-model.number="times" /> 次</label
      >
      <label v-if="kind === 'lost'"
        >且最近
        <input type="number" min="1" v-model.number="recent" />
        天内没有发生</label
      >
      <p class="text-muted-foreground w-full">
        时间均含今天。请确保每行代表一次事件，标识不为空。若仅统计支付成功，请在筛选中指定支付状态，避免再限制时间。
      </p>
      <button
        type="button"
        class="text-primary"
        :disabled="!!issue"
        @click="apply"
      >
        生成分组、次数和筛选条件
      </button>
      <small>{{ issue }}</small>
    </fieldset>
  </details>
</template>
<style scoped>
select,
input {
  max-width: 100%;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  padding: 0.3rem 0.5rem;
}
input {
  width: 5rem;
}
button:disabled {
  opacity: 0.5;
}
</style>
