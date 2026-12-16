<script setup lang="ts">
import type {
  ReportPageDesign,
  ReportDataset,
  ReportComponent,
  PivotAxes,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { Checkbox, Input, InputNumber } from 'ant-design-vue';
import { ensureFieldIds, projectionError } from './report-projection';
import ReportPivotAxes from './report-pivot-axes.vue';
const props = defineProps<{
  design: ReportPageDesign;
  dataset: ReportDataset;
  catalog: ReportSourceCatalog;
  component: ReportComponent;
  options: { id: string; label: string; dimension: boolean }[];
  disabled?: boolean;
}>();
const config = computed(() => props.component.pivot);
const flags = {
  rowSubtotals: '行小计',
  columnSubtotals: '列小计',
  rowTotal: '总计行',
  columnTotal: '总计列',
  interactive: '允许查看者临时调整行列和指标',
};
const labels = {
  subtotalLabel: '小计名称',
  totalLabel: '总计名称',
  emptyText: '空值显示',
};
function update(axes: PivotAxes) {
  Object.assign(config.value!, axes);
  props.component.selectedFields = [
    ...axes.rowIds,
    ...axes.columnIds,
    ...axes.metricIds,
  ];
}
function toggle(enabled: boolean) {
  if (!enabled) {
    delete props.component.pivot;
    return;
  }
  ensureFieldIds(props.design, props.dataset);
  const dims = props.options.filter((o) => o.dimension).map((o) => o.id);
  const metrics = props.options
    .filter(
      (o) =>
        !o.dimension &&
        (!props.component.selectedFields?.length ||
          props.component.selectedFields.includes(o.id)),
    )
    .map((o) => o.id);
  const axes = {
    rowIds: dims.slice(0, Math.ceil(dims.length / 2)),
    columnIds: dims.slice(Math.ceil(dims.length / 2)),
    metricIds: metrics.slice(0, 8),
  };
  props.component.pivot = {
    ...axes,
    interactive: false,
    rowTotal: true,
    columnTotal: true,
    rowSubtotals: true,
    columnSubtotals: true,
    position: 'END',
    subtotalLabel: '小计',
    totalLabel: '总计',
    emptyText: '—',
    rowSort: 'ASC',
    columnSort: 'ASC',
  };
  update(axes);
}
</script>
<template>
  <Checkbox
    :disabled="disabled"
    :checked="!!config"
    @change="toggle($event.target.checked)"
    >交叉表</Checkbox
  >
  <template v-if="config">
    <p>
      把分组字段拖至行或列，汇总字段作为指标。行列各最多三级，临时调整最多四个维度。
    </p>
    <ReportPivotAxes
      :axes="config"
      :options="options"
      :disabled="disabled"
      @change="update"
    />
    <div class="settings">
      <Checkbox
        v-for="(name, key) in flags"
        :key="key"
        v-model:checked="config[key]"
        :disabled="disabled"
        >{{ name }}</Checkbox
      >
      <label
        >合计位置<select v-model="config.position" :disabled="disabled">
          <option value="START">前置</option>
          <option value="END">后置</option>
        </select></label
      >
      <label v-for="key in ['rowSort', 'columnSort'] as const" :key="key"
        >{{ key === 'rowSort' ? '行排序' : '列排序'
        }}<select v-model="config[key]" :disabled="disabled">
          <option value="ASC">升序</option>
          <option value="DESC">降序</option>
        </select></label
      >
      <label v-for="(name, key) in labels" :key="key"
        >{{ name
        }}<Input
          v-model:value="config[key]"
          :maxlength="32"
          :disabled="disabled"
      /></label>
      <label
        >小数位<InputNumber
          :value="config.digits"
          :disabled="disabled"
          :min="0"
          :max="12"
          :precision="0"
          placeholder="沿用指标"
          @change="
            (value) =>
              config &&
              (config.digits = value == null ? undefined : Number(value))
          "
      /></label>
    </div>
    <p role="status" class="text-destructive">
      {{ projectionError(component, dataset, catalog) }}
    </p>
  </template>
</template>
<style scoped>
.settings {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}
.settings label {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  white-space: nowrap;
}
.settings input {
  width: 6.5625rem;
}
.settings select {
  background: hsl(var(--background));
}
</style>
