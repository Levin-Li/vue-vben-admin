<script setup lang="ts">
import type { PrintOptions } from './print-types';
const props = defineProps<{
  options: PrintOptions;
  labels: Record<string, string>;
  graph: boolean;
  designer?: boolean;
}>();
function move(i: number, step: number) {
  const cols = props.options.columns;
  cols.splice(i + step, 0, ...cols.splice(i, 1));
}
</script>
<template>
  <div class="controls">
    <label
      ><input type="checkbox" v-model="options.breakBefore" /> 组件前分页</label
    >
    <select v-if="graph" v-model="options.mode" aria-label="图表打印方式">
      <option value="CHART">仅图形</option>
      <option value="DATA">仅数据</option>
      <option value="BOTH">图形与数据</option>
    </select>
    <p>列宽单位为像素。勾选重复列可在横向分栏时保留识别信息。</p>
    <div v-for="(col, i) in options.columns" :key="col.id" class="col">
      <span>{{ labels[col.id] }}</span>
      <label v-if="designer"
        ><input type="checkbox" v-model="col.blocked" /> 禁印</label
      >
      <label v-else
        ><input
          type="checkbox"
          :disabled="col.blocked"
          :checked="!col.blocked && !col.hidden"
          @change="col.hidden = !($event.target as HTMLInputElement).checked"
        />{{ col.blocked ? '禁印' : '打印' }}</label
      >
      <label
        ><input type="checkbox" v-model="col.repeat" :disabled="col.blocked" />
        重复</label
      >
      <input
        v-model.number="col.width"
        :disabled="col.blocked"
        type="number"
        min="36"
        max="480"
        :aria-label="'列宽 ' + labels[col.id]"
      />
      <button
        type="button"
        title="前移"
        :disabled="i === 0"
        @click="move(i, -1)"
      >
        ↑
      </button>
      <button
        type="button"
        title="后移"
        :disabled="i === options.columns.length - 1"
        @click="move(i, 1)"
      >
        ↓
      </button>
    </div>
  </div>
</template>
<style scoped>
.controls {
  padding: 0.5rem 0;
}
.col {
  display: flex;
  gap: 0.375rem;
  align-items: center;
  margin: 0.375rem 0;
  font-size: 0.75rem;
}
.col span {
  flex: 1;
  overflow-wrap: anywhere;
}
input[type='number'],
select {
  padding: 0.1875rem;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.3125rem;
}
input[type='number'] {
  width: 3.4375rem;
}
button:disabled {
  opacity: 0.3;
}
p {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
  margin: 0.375rem 0;
}
</style>
