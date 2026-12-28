<script setup lang="ts">
import type {
  ReportDataset,
  ReportPageDesign,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import { computed, ref } from 'vue';
import { describeReport } from './report-join-rules';
import { ensureFieldIds } from './report-projection';
const props = defineProps<{
  design: ReportPageDesign;
  dataset: ReportDataset;
  catalog: ReportSourceCatalog;
  disabled?: boolean;
}>();
const id = ref('');
// 仅复制同一主对象、无关联和无运行参数的规则。身份、租户、组织条件留在原处。
const options = computed(() =>
  props.design.datasets.filter(
    (d) =>
      d.id !== props.dataset.id &&
      d.root === props.dataset.root &&
      d.dataSourceId === props.dataset.dataSourceId &&
      !d.relations.length &&
      !d.aggregationMode,
  ),
);
const selected = computed(() => options.value.find((d) => d.id === id.value));
const filters = computed(
  () => selected.value?.filters.filter((f) => !f.context) ?? [],
);
const reusable = computed(
  () =>
    selected.value?.fields.filter(
      (f) =>
        f.aggregation !== 'NONE' &&
        !f.analysis &&
        !f.via &&
        !f.reduce &&
        !f.grainParameter,
    ) ?? [],
);
const canCopy = computed(
  () =>
    filters.value.length > 0 &&
    !filters.value.some((f) => f.parameter || f.boundary) &&
    !props.dataset.filters.some((f) => !f.context),
);
function copyConditions() {
  if (!canCopy.value || props.disabled || !selected.value) return;
  props.dataset.filters.push(...JSON.parse(JSON.stringify(filters.value)));
  props.dataset.filterMatch = selected.value.filterMatch ?? 'ALL';
}
function copyMetric(i: number) {
  const field = reusable.value[i];
  if (!field || props.disabled || props.dataset.fields.length >= 64) return;
  const clone = JSON.parse(JSON.stringify(field));
  delete clone.fieldId;
  delete clone.sort;
  delete clone.sortPriority;
  delete clone.nulls;
  props.dataset.fields.push(clone);
  ensureFieldIds(props.design, props.dataset);
}
</script>
<template>
  <details
    v-if="
      options.length && !dataset.sharedDatasetId && !dataset.aggregationMode
    "
    class="my-2 rounded border p-3"
  >
    <summary>复用已有指标和条件</summary>
    <fieldset class="mt-2 grid gap-2" :disabled="disabled">
      <label
        >来自
        <select
          v-model="id"
          class="bg-background rounded border p-1"
          aria-label="复用来源"
        >
          <option value="">选择同一业务对象的数据</option>
          <option v-for="item in options" :key="item.id" :value="item.id">
            {{ item.title || item.id }} ·
            {{
              item.sharedDatasetVersion
                ? '共享版本 ' + item.sharedDatasetVersion
                : '本报表'
            }}
          </option>
        </select></label
      >
      <small
        >可先在报表中引用已发布数据集。复制后独立编辑，指标使用当前数据范围，不自动带入原筛选条件。</small
      >
      <template v-if="selected">
        <p>{{ describeReport(selected, catalog) }}</p>
        <button
          type="button"
          class="text-primary text-left"
          v-if="canCopy"
          @click="copyConditions"
        >
          复制全部固定及动态条件
        </button>
        <small v-else
          >仅当本页尚无业务筛选、来源有条件且不依赖输入参数时可复制条件。</small
        >
        <button
          type="button"
          class="text-primary text-left"
          :disabled="dataset.fields.length >= 64"
          v-for="(field, i) in reusable"
          :key="i"
          @click="copyMetric(i)"
        >
          ＋ 复制指标 ·
          {{
            field.title ||
            catalog.sources
              .find((s) => s.id === field.source)
              ?.fields.find((f) => f.id === field.name)?.title ||
            field.name
          }}
        </button>
      </template>
    </fieldset>
  </details>
</template>
