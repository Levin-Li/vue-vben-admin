<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  formatReportNumber,
  type ReportNumberFormat,
} from './report-number-format';
const props = defineProps<{
  levels: string[];
  ids: string[];
  rows: unknown[][];
  columns: string[];
  formats?: ReportNumberFormat[];
  partial?: boolean;
  interactive?: boolean;
}>();
const emit = defineEmits<{ pick: [row: unknown[]] }>();
const collapsed = ref(new Set<string>());
watch(
  () => [props.rows, props.levels],
  () => {
    collapsed.value = new Set();
  },
);
type Line = {
  key: string;
  depth: number;
  label?: string;
  count?: number;
  row?: unknown[];
};
// 分组只用当前授权列。原行保持不变，点击时把原始值交回既有联动入口。
const lines = computed(() => {
  const output: Line[] = [];
  const indices = props.levels.map((id) => props.ids.indexOf(id));
  if (!indices.length || indices.length > 6 || indices.includes(-1)) return;
  function visit(rows: unknown[][], depth: number, path: string) {
    const index = indices[depth];
    if (index === undefined) {
      rows.forEach((row, i) =>
        output.push({ key: path + '-' + i, depth, row }),
      );
      return;
    }
    const groups = new Map<unknown, unknown[][]>();
    for (const row of rows) {
      const key = row[index];
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }
    let i = 0;
    for (const [key, children] of groups) {
      const code = path + '.' + i++;
      output.push({
        key: code,
        depth,
        label: props.columns[index] + ' · ' + (key ?? '空值'),
        count: children.length,
      });
      if (!collapsed.value.has(code)) visit(children, depth + 1, code);
    }
  }
  visit(props.rows, 0, 'r');
  return output;
});
function toggle(key: string) {
  if (collapsed.value.has(key)) collapsed.value.delete(key);
  else collapsed.value.add(key);
}
</script>
<template>
  <div v-if="!lines" role="alert">分组字段不可用，请重新打开报表。</div>
  <div v-else class="group-grid">
    <small v-if="partial">按当前页分组，括号内为本页明细数。</small>
    <table>
      <thead>
        <tr>
          <th v-for="(name, i) of columns" :key="i">{{ name }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="line in lines" :key="line.key">
          <th
            v-if="!line.row"
            :colspan="columns.length"
            :style="{ paddingLeft: 0.5 + line.depth + 'rem' }"
          >
            <button
              type="button"
              :aria-expanded="!collapsed.has(line.key)"
              @click="toggle(line.key)"
            >
              {{ collapsed.has(line.key) ? '＋' : '−' }} {{ line.label }}（{{
                line.count
              }}）
            </button>
          </th>
          <template v-else
            ><td v-for="(v, i) of line.row" :key="i">
              <button
                type="button"
                class="text-primary"
                v-if="interactive"
                @click="emit('pick', line.row!)"
              >
                {{ formatReportNumber(v, formats?.[i]).text }}</button
              ><template v-else>{{
                formatReportNumber(v, formats?.[i]).text
              }}</template>
            </td></template
          >
        </tr>
      </tbody>
    </table>
  </div>
</template>
<style scoped>
.group-grid {
  max-height: 100%;
  overflow: auto;
}
table {
  border-collapse: collapse;
  width: 100%;
}
th,
td {
  text-align: left;
  border-bottom: 1px solid hsl(var(--border));
  padding: 0.5rem;
}
th {
  background: hsl(var(--muted));
}
thead th {
  position: sticky;
  top: 0;
}
</style>
