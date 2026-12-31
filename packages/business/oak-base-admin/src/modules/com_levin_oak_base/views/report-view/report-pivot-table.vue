<script setup lang="ts">
import { Tooltip } from 'ant-design-vue';
import {css,type FormatRule} from '../report-center/report-formats';
import type { PivotAxes } from '../../api/report-definition-management-service';
import type { ReportNumberFormat } from './report-number-format';
import type { PivotData } from './report-pivot';
import { computed, ref, watch } from 'vue';
import ReportPivotAxes from '../report-center/report-pivot-axes.vue';
import { defaultAxes, pivotGrid } from './report-pivot';
const props = defineProps<{
  data: PivotData;
  rules?:FormatRule[];
  outputIds?:string[]|null;
  restored?:PivotAxes;
  actionIndexes?:number[];
  actionLabel?:string;
  titles: string[];
  formats?: ReportNumberFormat[];
}>();
const emit = defineEmits<{printPage:[{start:number;size:number;closed:string[]}]; pick:[unknown[]]; change: [PivotAxes] }>();
const defaults = () => defaultAxes(props.data, props.titles);
const axes = ref(defaults());
const closed = ref(new Set<string>());
const size = ref(20),
  page = ref(0);
watch(()=>[page.value,size.value,...closed.value],()=>emit('printPage',{start:page.value*size.value,size:size.value,closed:[...closed.value]}),{immediate:true});
const options = computed(() =>
  props.titles.map((label, i) => ({
    id: String(i),
    label,
    dimension: i < props.data.rowCount + props.data.columnCount,
  })),
);
function update(next: PivotAxes) {
  axes.value = next;
  closed.value.clear();
  page.value = 0;
  emit('change', next);
}
watch(
  () => props.data,
  () => {
    const saved=props.restored;
    if(saved && props.data.interactive) {
      const dims=props.data.rowCount+props.data.columnCount;
      if([...saved.rowIds,...saved.columnIds].some(id=>Number(id)>=dims)||saved.metricIds.some(id=>Number(id)<dims)){
        axes.value={rowIds:[],columnIds:[],metricIds:[]};
        return;
      }
      update(saved);
    } else update(defaults());
  },
  { immediate: true },
);
const result = computed(() => {
  try {
    const grid = pivotGrid(
      props.data,
      props.titles,
      props.formats,
      axes.value,
      closed.value,props.rules,props.outputIds,
    );
    const spans = new Map<string, { rows: number; cols: number }>();
    for (const merge of grid.merges) {
      for (let i = 0; i < merge.rows; i++)
        for (let j = 0; j < merge.cols; j++)
          spans.set([merge.r + i, merge.c + j].join(), { rows: 0, cols: 0 });
      spans.set([merge.r, merge.c].join(), merge);
    }
    const headers = grid.headers.map((row, r) =>
      row
        .map((text, c) => {
          const path =
            grid.colPaths[
              Math.floor(
                (c - axes.value.rowIds.length) / axes.value.metricIds.length,
              )
            ];
          const toggle =
            props.data.columnSubtotals &&
            path &&
            path.length > r &&
            r < axes.value.columnIds.length - 1
              ? 'c' + JSON.stringify(path.slice(0, r + 1))
              : '';
          return {
            text,
            c,
            toggle,
            ...(spans.get([r, c].join()) ?? { rows: 1, cols: 1 }),
          };
        })
        .filter((cell) => cell.rows),
    );
    return { grid, headers };
  } catch (error) {
    return { error: (error as Error).message };
  }
});
function toggle(id: string) {
  if (closed.value.has(id)) closed.value.delete(id);
  else closed.value.add(id);
  page.value = 0;
}
const visible = computed(() =>
  result.value.grid?.body
    .slice(page.value * size.value, (page.value + 1) * size.value)
    .map((cells, i) => {
      const path = result.value.grid!.rowPaths[page.value * size.value + i]!;
      return { cells, path, subtotal: path.length < axes.value.rowIds.length };
    }),
);
function columnTotal(c: number) {
  const index = Math.floor(
    (c - axes.value.rowIds.length) / axes.value.metricIds.length,
  );
  return (
    (result.value.grid?.colPaths[index]?.length ?? Infinity) <
    axes.value.columnIds.length
  );
}
</script>
<template>
  <details v-if="data.interactive">
    <summary>临时调整行列和指标</summary>
    <ReportPivotAxes :axes="axes" :options="options" viewer @change="update" />
    <button type="button" @click="update(defaults())">恢复设计布局</button>
  </details>
  <p v-if="result.error" role="alert">{{ result.error }}</p>
  <template v-else-if="result.grid">
    <div class="pivot-scroll">
      <table>
        <thead>
          <tr v-for="(row, r) in result.headers" :key="r">
            <th
              v-for="cell in row"
              :key="cell.c"
              :rowspan="cell.rows"
              :colspan="cell.cols"
            >
              <button
                v-if="cell.toggle"
                type="button"
                :aria-expanded="!closed.has(cell.toggle)"
                @click="toggle(cell.toggle)"
              >
                {{ closed.has(cell.toggle) ? '＋' : '−' }} {{ cell.text }}
              </button>
              <template v-else>{{ cell.text }}</template>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, i) in visible"
            :key="i"
            :class="{ total: row.subtotal }"
          >
            <td
              v-for="(value, c) in row.cells"
              :key="c"
              :style="css(result.grid.paints[page*size+i]?.[c])"
              :class="{
                total: columnTotal(c),
                dimension: c < axes.rowIds.length,
              }"
            >
              {{result.grid.paints[page*size+i]?.[c]?.icon}}
              <button
                v-if="
                  data.rowSubtotals &&
                  row.subtotal &&
                  row.path.length &&
                  c === row.path.length - 1
                "
                type="button"
                :aria-expanded="!closed.has('r' + JSON.stringify(row.path))"
                @click="toggle('r' + JSON.stringify(row.path))"
              >
                {{ closed.has('r' + JSON.stringify(row.path)) ? '＋' : '−' }}
                {{ value }}
              </button>
              <Tooltip v-else-if="result.grid.point(page*size+i,c,actionIndexes??[])" :title="actionLabel" :trigger="['hover','focus']"><button  type="button" class="underline" :aria-label="actionLabel"
                @click="emit('pick',result.grid.point(page*size+i,c,actionIndexes??[])!)">{{ value }}</button></Tooltip>
              <template v-else>{{ value }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="flex flex-wrap justify-end gap-3 py-2">
      <button
        v-if="closed.size"
        type="button"
        @click="
          closed.clear();
          page = 0;
        "
      >
        全部展开
      </button>
      <span>共 {{ result.grid.body.length }} 行 · 第 {{ page + 1 }} 页</span>
      <select
        v-model.number="size"
        aria-label="交叉表每页行数"
        @change="page = 0"
      >
        <option v-for="n in [10, 20, 50]" :key="n" :value="n">
          {{ n }} 行
        </option>
      </select>
      <button type="button" :disabled="!page" @click="page--">上一页</button>
      <button
        type="button"
        :disabled="(page + 1) * size >= result.grid.body.length"
        @click="page++"
      >
        下一页
      </button>
    </div>
  </template>
</template>
<style scoped>
.pivot-scroll {
  overflow: auto;
  max-height: 55vh;
}
table {
  width: 100%;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
td,
th {
  padding: 0.375rem 0.3125rem;
  border: 1px solid hsl(var(--border));
}
td {
  text-align: right;
}
.dimension {
  text-align: left;
}
thead {
  position: sticky;
  top: 0;
}
th,
.total {
  background: hsl(var(--muted));
  font-weight: 600;
}
button,
summary {
  color: hsl(var(--primary));
  cursor: pointer;
}
button:disabled {
  opacity: 0.4;
}
select {
  background: hsl(var(--background));
}
</style>
