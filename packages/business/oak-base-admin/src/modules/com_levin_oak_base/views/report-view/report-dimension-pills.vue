<script setup lang="ts">
import { computed, ref } from 'vue';
import { Tooltip } from 'ant-design-vue';

const props = defineProps<{
  options: { id: string; title: string }[];
  selected: string[];
  required?: string[];
  fixedOrder?: boolean;
}>();
const emit = defineEmits<{ change: [dimensions: string[]] }>();
const dragging = ref('');
const ordered = computed(() => {
  if (props.fixedOrder) return props.options;
  // 保留旧交互图表的自定义轴顺序，未选项跟随已选项。
  const rank = (id: string) => props.selected.includes(id) ? props.selected.indexOf(id) : props.selected.length;
  return [...props.options].sort((a,b) => rank(a.id) - rank(b.id));
});
function lockReason(id: string) {
  if (!props.selected.includes(id)) return '';
  if (props.required?.includes(id)) return '排行排序字段必须保留';
  return props.selected.length === 1 ? '至少保留一个统计维度' : '';
}
function toggle(id: string) {
  if (lockReason(id)) return;
  const next = props.selected.includes(id)
    ? props.selected.filter(item => item !== id)
    : [...props.selected, id];
  emit('change', props.fixedOrder ? props.options.map(item => item.id).filter(item => next.includes(item)) : next);
}
function move(id: string, to: number) {
  const from = props.selected.indexOf(id);
  if (props.fixedOrder || from < 0 || from === to || to < 0 || to >= props.selected.length) return;
  const next = [...props.selected];
  next.splice(from, 1);
  next.splice(to, 0, id);
  emit('change', next);
}
</script>

<template>
  <div class="dimension-pills" role="group" aria-label="统计维度">
    <Tooltip v-for="(item,index) in ordered" :key="item.id" :trigger="['hover','focus']"
      :title="lockReason(item.id) || item.title">
      <button
        class="dimension-pill"
        type="button"
        role="checkbox"
        :aria-checked="selected.includes(item.id)"
        :aria-disabled="!!lockReason(item.id)"
        :aria-description="lockReason(item.id) || undefined"
        :draggable="!fixedOrder && selected.includes(item.id)"
        @click="toggle(item.id)"
        @dragstart="dragging = item.id"
        @dragend="dragging = ''"
        @dragover.prevent
        @drop.prevent="move(dragging, index)"
        @keydown.up.prevent="move(item.id, index - 1)"
        @keydown.down.prevent="move(item.id, index + 1)"
      >{{ item.title }}</button>
    </Tooltip>
  </div>
</template>

<style scoped>
.dimension-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
  max-width: 100%;
}
.dimension-pill {
  max-width: 100%;
  padding: 0.3125rem 0.875rem;
  overflow-wrap: anywhere;
  border: 0;
  border-radius: 999rem;
  background: hsl(var(--muted));
  color: hsl(var(--muted-foreground));
  box-shadow: inset 0 0 0 0.0625rem hsl(var(--border));
  font-size: 0.8125rem;
  line-height: 1.45;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}
.dimension-pill[aria-checked="true"] {
  background: color-mix(in srgb, hsl(var(--primary)) 10%, hsl(var(--card)));
  color: color-mix(in srgb, hsl(var(--primary)) 80%, hsl(var(--foreground)));
  box-shadow: inset 0 0 0 0.0625rem hsl(var(--primary) / 35%);
  font-weight: 600;
}
.dark .dimension-pill[aria-checked="true"] {
  color: color-mix(in srgb, hsl(var(--primary)) 48%, hsl(var(--foreground)));
  background: color-mix(in srgb, hsl(var(--primary)) 22%, hsl(var(--card)));
  box-shadow: inset 0 0 0 0.0625rem hsl(var(--primary) / 65%);
}
.dimension-pill[aria-disabled="true"] { cursor: default; }
.dimension-pill:hover:not([aria-disabled="true"]) {
  box-shadow: inset 0 0 0 0.0625rem hsl(var(--primary) / 70%);
  color: hsl(var(--primary));
}
.dimension-pill:focus-visible { outline: 0.125rem solid hsl(var(--ring)); outline-offset: 0.125rem; }
</style>
