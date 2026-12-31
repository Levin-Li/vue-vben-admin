<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Popover, Button, Tooltip } from 'ant-design-vue';
interface DimensionOption {
  id: string;
  title: string;
}
const props = defineProps<{
  options: DimensionOption[];
  selected: string[];
  multiple: boolean;
  controlId: string;
  required?: string[];
}>();
const emit = defineEmits<{ change: [string[]] }>();
const open = ref(false),
  draft = ref<string[]>([]);
const dragging = ref('');
const titles = computed(
  () => new Map(props.options.map((x) => [x.id, x.title])),
);
const ordered = computed(() => [
  ...draft.value,
  ...props.options.map((x) => x.id).filter((id) => !draft.value.includes(id)),
]);
watch(open, () => {
  draft.value = [...props.selected];
  dragging.value = '';
});
watch(
  () =>
    JSON.stringify([
      props.selected,
      props.options,
      props.required,
      props.multiple,
    ]),
  () => {
    open.value = false;
  },
);
function locked(id: string) {
  return (
    props.multiple &&
    draft.value.includes(id) &&
    (draft.value.length === 1 || props.required?.includes(id))
  );
}
function choose(id: string) {
  if (locked(id)) return;
  draft.value = !props.multiple
    ? [id]
    : draft.value.includes(id)
      ? draft.value.filter((x) => x !== id)
      : [...draft.value, id];
}
function move(id: string, index: number) {
  const from = draft.value.indexOf(id);
  if (from < 0 || index < 0 || index >= draft.value.length || from === index)
    return;
  draft.value.splice(from, 1);
  draft.value.splice(index, 0, id);
}
function apply() {
  if (!draft.value.length || draft.value.some((id) => !titles.value.has(id)))
    return;
  if (JSON.stringify(props.selected) !== JSON.stringify(draft.value))
    emit('change', [...draft.value]);
  open.value = false;
}
</script>
<template>
  <div v-if="options.length > 1" class="dimension-selector">
    <Popover v-model:open="open" :trigger="['click']" placement="bottomLeft">
      <template #content>
        <div
          :id="controlId"
          class="dimension-overflow"
          role="group"
          aria-label="选择分组维度"
          @keydown.esc.stop="open = false"
        >
          <header>
            <strong>分组维度</strong><span>已选 {{ draft.length }} 项</span>
          </header>
          <div class="dimension-grid">
            <div
              v-for="(id, i) in ordered"
              :key="id"
              class="dimension-row"
              @dragover.prevent
              @drop.prevent="move(dragging, i)"
            >
              <Tooltip
                v-if="multiple && draft.includes(id)"
                title="拖动或按上下键调整顺序"
                :trigger="['hover', 'focus']"
                ><button
                  class="handle"
                  type="button"
                  draggable="true"
                  :aria-label="'调整' + titles.get(id) + '顺序'"
                  @dragstart="dragging = id"
                  @dragend="dragging = ''"
                  @keydown.up.prevent="move(id, i - 1)"
                  @keydown.down.prevent="move(id, i + 1)"
                >
                  ⠿
                </button></Tooltip
              >
              <label
                ><input
                  :type="multiple ? 'checkbox' : 'radio'"
                  :checked="draft.includes(id)"
                  :disabled="locked(id)"
                  @change="choose(id)"
                />{{ titles.get(id) }}</label
              >
              <small v-if="draft.includes(id)">{{
                i === 0 ? '横轴' : '系列'
              }}</small>
            </div>
          </div>
          <footer>
            <small>至少选择一个维度</small
            ><Button size="small" @click="open = false">取消</Button
            ><Button
              size="small"
              type="primary"
              :disabled="!draft.length"
              @click="apply"
              >应用</Button
            >
          </footer>
        </div>
      </template>
      <button
        class="dimension-more"
        type="button"
        aria-label="选择分组维度"
        :aria-controls="controlId"
        :aria-expanded="open"
        @keydown.esc.stop="open = false"
      >
        <span v-for="id in selected" :key="id">{{ titles.get(id) }}</span
        ><span aria-hidden="true">⌄</span>
      </button>
    </Popover>
  </div>
</template>
<style scoped>
.dimension-selector {
  min-width: 0;
  max-width: 100%;
}
.dimension-more {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  min-height: 2rem;
  max-width: 100%;
  cursor: pointer;
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  background: hsl(var(--background));
  padding: 0.25rem 0.5rem;
}
.dimension-more > span:not(:last-child) {
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 0.08);
  border-radius: 0.25rem;
  padding: 0 0.375rem;
  overflow-wrap: anywhere;
}
.dimension-overflow {
  width: min(20rem, 74vw);
}
.dimension-grid {
  max-height: min(20rem, 44vh);
  overflow: auto;
  margin-block: 0.5rem;
}
header,
footer,
.dimension-row,
label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
header {
  justify-content: space-between;
}
.dimension-row {
  min-height: 2.25rem;
}
label {
  flex: 1;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.handle {
  cursor: grab;
  border: 0;
  background: transparent;
  padding: 0.25rem;
  color: hsl(var(--muted-foreground));
}
small,
header span {
  color: hsl(var(--muted-foreground));
  font-size: 0.75rem;
}
footer {
  border-top: 1px solid hsl(var(--border));
  padding-top: 0.625rem;
  flex-wrap: wrap;
}
footer small {
  margin-right: auto;
}
</style>
