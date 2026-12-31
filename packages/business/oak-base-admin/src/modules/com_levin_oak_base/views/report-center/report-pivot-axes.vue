<script setup lang="ts">
import { Tooltip } from 'ant-design-vue';
import type { PivotAxes } from '../../api/report-definition-management-service';
import { computed, ref } from 'vue';
const props = defineProps<{
  axes: PivotAxes;
  options: { id: string; label: string; dimension: boolean }[];
  disabled?: boolean;
  viewer?: boolean;
}>();
const emit = defineEmits<{ change: [PivotAxes] }>();
const groups = { rowIds: '行维度', columnIds: '列维度', metricIds: '统计指标' };
type Axis = keyof PivotAxes;
const drag = ref('');
const available = computed(() =>
  props.options.filter(
    (o) =>
      !Object.keys(groups).some((k) => props.axes[k as Axis].includes(o.id)),
  ),
);
function move(id: string, axis?: Axis, index?: number) {
  const option = props.options.find((o) => o.id === id);
  if (
    props.disabled ||
    (axis && (!option || option.dimension === (axis === 'metricIds')))
  )
    return;
  const without = (k: Axis) => props.axes[k].filter((value) => value !== id);
  const next = {
    rowIds: without('rowIds'),
    columnIds: without('columnIds'),
    metricIds: without('metricIds'),
  };
  if (axis) next[axis].splice(index ?? next[axis].length, 0, id);
  if (
    props.viewer &&
    (!next.rowIds.length ||
      !next.metricIds.length ||
      next.rowIds.length > 3 ||
      next.columnIds.length > 3)
  )
    return;
  emit('change', next);
}
</script>
<template>
  <div class="axes">
    <div
      v-for="(name, key) in groups"
      :key="key"
      class="zone"
      @dragover.prevent
      @drop.prevent="move(drag, key)"
    >
      <strong>{{ name }}</strong>
      <span v-if="!axes[key].length">拖到这里</span>
      <span
        v-for="(id, i) in axes[key]"
        :key="id"
        class="chip"
        :draggable="!disabled"
        @dragstart="drag = id"
        @dragend="drag = ''"
        @drop.stop.prevent="move(drag, key, i)"
      >
        {{ options.find((o) => o.id === id)?.label ?? '字段已失效' }}
        <Tooltip v-if="i" title="前移" :trigger="['hover','focus']"><button

          type="button"
          aria-label="前移"
          :disabled="disabled"
          @click="move(id, key, i - 1)"
        >
          ↑
        </button></Tooltip>
        <button
          v-if="key !== 'metricIds'"
          type="button"
          :disabled="
            disabled || (viewer && key === 'rowIds' && axes.rowIds.length === 1)
          "
          @click="move(id, key === 'rowIds' ? 'columnIds' : 'rowIds')"
        >
          {{ key === 'rowIds' ? '转列' : '转行' }}
        </button>
        <Tooltip v-if="
            viewer || key === 'metricIds' || !options.some((o) => o.id === id)
          " title="移除" :trigger="['hover','focus']"><button

          type="button"
          aria-label="移除"
          :disabled="
            disabled ||
            (viewer && key !== 'columnIds' && axes[key].length === 1)
          "
          @click="move(id)"
        >
          ×
        </button></Tooltip>
      </span>
    </div>
    <div v-if="available.length" class="zone">
      可添加
      <button
        v-for="item in available"
        :key="item.id"
        type="button"
        :disabled="disabled"
        :draggable="!disabled"
        @dragstart="drag = item.id"
        @dragend="drag = ''"
        @click="move(item.id, item.dimension ? 'rowIds' : 'metricIds')"
      >
        ＋{{ item.label }}
      </button>
    </div>
  </div>
</template>
<style scoped>
.zone,
.chip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem;
}
.zone {
  border-bottom: 1px dashed hsl(var(--border));
}
.chip {
  cursor: grab;
  background: hsl(var(--muted));
  border-radius: 0.3125rem;
}
button {
  color: hsl(var(--primary));
}
button:disabled {
  opacity: 0.45;
}
</style>
