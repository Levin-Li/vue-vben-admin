<script setup lang="ts">
import { computed, ref } from 'vue';
import { Tooltip } from 'ant-design-vue';

// 仅依赖输出字段与顺位，不依赖报表、图表或动态模型对象。
type SortField = { sort?: 'ASC'|'DESC'; nulls?: 'FIRST'|'LAST'; sortPriority?: number };
const props = defineProps<{
  disabled?: boolean;
  options: { field: SortField; index: number; label: string }[];
}>();
const emit = defineEmits<{change: []}>();
const drag = ref<number>();
const sorted = computed(() => props.options.filter(o => o.field.sort)
  .sort((a,b) => (a.field.sortPriority ?? 65) - (b.field.sortPriority ?? 65)));
const available = computed(() => props.options.filter(o => !o.field.sort));
function priority(fields: SortField[]) {
  // 排序顺位与输出列次序分别维护。
  fields.forEach((field,i) => { field.sortPriority = i+1; });
  emit("change");
}
function addSort(event: Event) {
  const input = event.target as HTMLSelectElement;
  const option = available.value.find(o => String(o.index) === input.value);
  input.value = '';
  if (props.disabled || !option) return;
  const fields = sorted.value.map(o => o.field);
  option.field.sort = 'ASC';
  option.field.nulls = 'LAST';
  priority([...fields, option.field]);
}
function removeSort(field: SortField) {
  delete field.sort;
  delete field.nulls;
  delete field.sortPriority;
  priority(sorted.value.map(o => o.field));
}
function move(from: number | undefined, to: number) {
  if (props.disabled || from == null || from === to || to < 0 || to >= sorted.value.length) return;
  const fields = sorted.value.map(o => o.field);
  fields.splice(to,0,fields.splice(from,1)[0]!);
  priority(fields);
  drag.value = undefined;
}
</script>
<template>
    <div class="flex flex-wrap items-center gap-3">
      <strong>排序设置</strong>
      <select aria-label="添加排序字段" value="" :disabled="!available.length" @change="addSort">
        <option value="">＋ 添加排序字段</option>
        <option v-for="o in available" :key="o.index" :value="o.index">{{ o.label }}</option>
      </select>
      <small class="text-muted-foreground">从上到下依次排序，拖动调整优先级，不改变展示列顺序。</small>
    </div>
    <div v-for="(o,i) in sorted" :key="o.index" class="flex flex-wrap items-center gap-2" :draggable="!disabled"
      @dragstart.stop="drag = i" @dragend="drag = undefined" @dragover.prevent @drop.prevent.stop="move(drag,i)">
      <span class="cursor-move">⠿ 第 {{ i+1 }} 顺位</span><span class="flex-1">{{ o.label }}</span>
      <select v-model="o.field.sort" @change="emit('change')" :aria-label="'排序方向 ' + (i+1)"><option value="ASC">升序</option><option value="DESC">降序</option></select>
      <select :aria-label="'空值位置 ' + (i+1)" :value="o.field.nulls ?? ''" @change="event => { o.field.nulls = (event.target as HTMLSelectElement).value as 'FIRST' | 'LAST'; emit('change'); }">
        <option value="" disabled>沿用原规则</option><option value="FIRST">空值在前</option><option value="LAST">空值在后</option>
      </select>
      <Tooltip :title="'上移排序 ' + (i+1)" :trigger="['hover','focus']"><button type="button" :aria-label="'上移排序 ' + (i+1)" :disabled="!i" @click="move(i,i-1)">↑</button></Tooltip>
      <Tooltip :title="'下移排序 ' + (i+1)" :trigger="['hover','focus']"><button type="button" :aria-label="'下移排序 ' + (i+1)" :disabled="i+1 === sorted.length" @click="move(i,i+1)">↓</button></Tooltip>
      <button type="button" @click="removeSort(o.field)">移除排序</button>
    </div>
</template>
<style scoped>
select,input { color: inherit; background: hsl(var(--background)); border: 1px solid hsl(var(--border)); border-radius: 0.25rem; padding: 0.25rem 0.5rem; max-width: 100%; }
button { color: hsl(var(--primary)); }
button:disabled { opacity: .45; }
</style>
