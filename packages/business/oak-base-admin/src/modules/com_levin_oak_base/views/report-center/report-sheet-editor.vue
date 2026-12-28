<script setup lang="ts">
import type { ReportComponent } from '../../api/report-definition-management-service';
import type { SheetCell } from './report-sheet';
import { sheetError, sheetKinds, sheetStyles } from './report-sheet';
import { computed } from 'vue';
const props = defineProps<{
  component: ReportComponent;
  fields: { id: string; label: string }[];
  disabled?: boolean;
}>();
const emit = defineEmits<{ prepare: [] }>();
const cells = computed(() => props.component.sheet?.flat() ?? []);
const error = computed(
  () =>
    props.component.sheet &&
    sheetError(
      props.component.sheet,
      props.fields.map((f) => f.id),
    ),
);

// 新建时提供可直接替换的表头和字段示例，移动单元格不更换标识。
function start() {
  if (props.disabled) return;
  emit('prepare');
  props.component.sheet = [
    [
      {
        id: 'heading',
        kind: 'TEXT',
        text: props.component.title,
        span: 2,
        style: 'TITLE',
      },
    ],
    [
      { id: 'label', kind: 'TEXT', text: '项目', span: 1, style: 'TEXT' },
      {
        id: 'value',
        kind: 'FIELD',
        field: props.fields[0]?.id ?? '',
        span: 1,
        style: 'VALUE',
      },
    ],
  ];
}
function append(row?: SheetCell[]) {
  let n = 1;
  while (cells.value.some((c) => c.id === 'cell' + n)) n++;
  const cell: SheetCell = {
    id: 'cell' + n,
    kind: 'TEXT',
    text: '',
    span: 1,
    style: 'TEXT',
  };
  if (row) row.push(cell);
  else props.component.sheet?.push([cell]);
}
function change(cell: SheetCell, kind: SheetCell['kind']) {
  // 同类计算切换时保留两个引用，避免抹掉人工指定的口径。
  if (
    !['TEXT', 'FIELD', 'ROW_VALUE', 'COLUMN_SUM'].includes(cell.kind) &&
    !['TEXT', 'FIELD', 'ROW_VALUE', 'COLUMN_SUM'].includes(kind)
  ) {
    cell.kind = kind;
    return;
  }
  delete cell.field;
  delete cell.row;
  delete cell.left;
  delete cell.right;
  delete cell.text;
  cell.kind = kind;
  if (kind === 'TEXT') cell.text = '';
  else if (['FIELD', 'ROW_VALUE', 'COLUMN_SUM'].includes(kind)) {
    cell.field = props.fields[0]?.id ?? '';
    if (kind === 'ROW_VALUE') cell.row = 1;
  } else {
    cell.left = '';
    cell.right = '';
  }
}
const before = (cell: SheetCell) =>
  cells.value.slice(0, cells.value.indexOf(cell));
</script>
<template>
  <fieldset class="grid gap-2 rounded border p-2" :disabled="disabled">
    <legend>自由格式表格</legend>
    <button
      v-if="!component.sheet"
      type="button"
      class="text-primary"
      @click="start"
    >
      设置自由格式
    </button>
    <template v-else>
      <small
        >每条结果重复一个区域。跨列数决定宽度，各行总宽度需相同。计算只能选择前面的单元格，最多嵌套 32 层。合计和指定区域由数据库基于完整结果计算，真实预览可核对数值。</small
      >
      <div
        v-for="(row, i) in component.sheet"
        :key="i"
        class="grid gap-2 border-b pb-2"
      >
        <div
          v-for="(cell, j) in row"
          :key="cell.id"
          class="flex flex-wrap items-center gap-2"
        >
          <strong>{{ cell.id }}</strong>
          <select
            aria-label="内容类型"
            :value="cell.kind"
            @change="
              change(
                cell,
                ($event.target as HTMLSelectElement).value as SheetCell['kind'],
              )
            "
          >
            <option v-for="(v, k) in sheetKinds" :key="k" :value="k">
              {{ v }}
            </option>
          </select>
          <input
            v-if="cell.kind === 'TEXT'"
            v-model="cell.text"
            aria-label="单元格文字"
            maxlength="128"
          />
          <select
            v-else-if="['FIELD', 'ROW_VALUE', 'COLUMN_SUM'].includes(cell.kind)"
            v-model="cell.field"
            aria-label="单元格字段"
          >
            <option v-for="field in fields" :key="field.id" :value="field.id">
              {{ field.label }}
            </option>
          </select>
          <template v-else>
            <select
              v-for="side in ['left', 'right'] as const"
              :key="side"
              v-model="cell[side]"
              :aria-label="side === 'left' ? '左值' : '右值'"
            >
              <option value="">选择单元格</option>
              <option v-for="c in before(cell)" :key="c.id" :value="c.id">
                {{ c.id }}
              </option>
            </select>
          </template>
          <label v-if="cell.kind === 'ROW_VALUE'"
            >区域序号<input
              v-model.number="cell.row"
              min="1"
              max="100000"
              type="number"
              class="w-20"
          /></label>
          <label
            >跨列
            <input
              v-model.number="cell.span"
              class="w-14"
              type="number"
              min="1"
              max="24"
          /></label>
          <select v-model="cell.style" aria-label="单元格样式">
            <option v-for="(v, k) in sheetStyles" :key="k" :value="k">
              {{ v }}
            </option>
          </select>
          <button
            type="button"
            :disabled="row.length === 1"
            @click="row.splice(j, 1)"
          >
            删格
          </button>
        </div>
        <div class="flex gap-3">
          <button
            type="button"
            class="text-primary"
            :disabled="cells.length >= 256 || row.length >= 24"
            @click="append(row)"
          >
            加一格
          </button>
          <button
            type="button"
            :disabled="i === 0"
            @click="
              component.sheet.splice(i - 1, 2, row, component.sheet[i - 1]!)
            "
          >
            上移此行
          </button>
          <button type="button" @click="component.sheet.splice(i, 1)">
            删除此行
          </button>
        </div>
      </div>
      <div class="flex gap-3">
        <button
          type="button"
          class="text-primary"
          :disabled="cells.length >= 256 || component.sheet.length >= 64"
          @click="append()"
        >
          添加一行
        </button>
        <button type="button" @click="delete component.sheet">
          切回普通表格
        </button>
      </div>
      <span v-if="error" role="alert" class="text-destructive">{{
        error
      }}</span>
    </template>
  </fieldset>
</template>
<style scoped>
input,
select {
  background: hsl(var(--background));
  color: inherit;
  max-width: 100%;
  border: 1px solid hsl(var(--border));
  border-radius: 0.25rem;
  padding: 0.25rem;
}
</style>
