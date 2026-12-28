<script setup lang="ts">
import { computed } from 'vue';
import {
  sheetError,
  type DatabaseCells,
  sheetValues,
  type Sheet,
} from '../report-center/report-sheet';
const props = defineProps<{
  sheet: Sheet;
  partial?: boolean;
  cells?: DatabaseCells[];
  fields: string[];
  rows: unknown[][];
}>();
const error = computed(() => {
  const problem=sheetError(props.sheet,props.fields);
  if(problem)return problem;
  if(!props.rows.length)return;
  const required=props.sheet.flat().flatMap((c,i)=>c.kind==='TEXT'||c.kind==='FIELD'?[]:['s'+i]);
  if(required.length&&(!props.cells||props.cells.length!==props.rows.length||
      props.cells.some(row=>required.some(key=>typeof row?.[key]!=='string'))))return '缺少数据库计算的单元格，请重新预览或检查报表版本';
});
// 一次只绘制有界区域，避免大数据量产生过多 DOM 节点。
const capacity = computed(() =>
  Math.max(1, Math.floor(4096 / Math.max(1, props.sheet.flat().length))),
);
const areas = computed(() =>
  error.value
    ? []
    : props.rows
        .slice(0, capacity.value)
        .map((row,index) =>
          sheetValues(props.sheet, props.fields, row, props.cells?.[index]),
        ),
);
</script>
<template>
  <div v-if="error" role="alert">{{ error }}</div>
  <div v-else-if="rows.length > capacity" role="alert">
    本页区域过多，请将每页记录数调至 {{ capacity }} 条以内或缩小筛选范围。
  </div>
  <div v-else class="sheet">
    <div v-if="!areas.length">暂无数据</div>
    <table v-for="(values, n) in areas" :key="n">
      <tbody>
        <tr v-for="(row, i) in sheet" :key="i">
          <td
            v-for="(cell, j) in row"
            :key="cell.id"
            :class="cell.style"
            :colspan="cell.span"
          >
            {{ values[i]?.[j] }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
<style scoped>
.sheet {
  overflow: auto;
  max-height: 100%;
}
table {
  border-collapse: collapse;
  width: 100%;
  margin-bottom: 1rem;
}
td {
  padding: 0.45rem 0.7rem;
  border: 1px solid hsl(var(--border));
  white-space: pre-wrap;
}
.TITLE,
.TOTAL {
  background: hsl(var(--muted));
  font-weight: 600;
}
.TITLE {
  text-align: center;
}
.VALUE,
.TOTAL {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>
