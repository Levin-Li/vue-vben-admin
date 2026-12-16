<script setup lang="ts">
import { computed, ref } from 'vue';
import { Popover } from 'ant-design-vue';

interface DimensionOption { id: string; title: string }
const props = defineProps<{ options: DimensionOption[]; selected: string[]; multiple: boolean; controlId: string }>();
const emit = defineEmits<{ change: [string[]] }>();
const open = ref(false);
const useMore = computed(() => props.options.length >= 3);
const selectedOptions = computed(() => props.options.filter((item) => props.selected.includes(item.id)));
function choose(id: string) {
  if (!props.options.some((item) => item.id === id)) return;
  const next = props.multiple
    ? props.selected.includes(id) ? props.selected.filter((item) => item !== id) : [...props.selected, id]
    : [id];
  if (next.length === props.selected.length && next.every((value, index) => value === props.selected[index])) return;
  emit('change', next);
  if (!props.multiple) open.value = false;
}
</script>

<template>
  <div class="dimension-selector" role="group" :aria-label="multiple ? '选择维度（可多选）' : '选择维度（单选）'">
    <template v-if="!useMore">
      <button v-for="option in options" :key="option.id" type="button" class="dimension-choice"
        :class="{ selected: selected.includes(option.id) }" :aria-pressed="selected.includes(option.id)"
        @click="choose(option.id)">{{ option.title }}</button>
    </template>
    <template v-else>
      <span class="selected-label">已选维度</span>
      <button v-for="option in selectedOptions" :key="option.id" type="button" class="dimension-choice selected"
        :aria-label="`${option.title}，已选`" aria-pressed="true" @click="choose(option.id)">{{ option.title }}<span v-if="multiple" aria-hidden="true"> ×</span></button>
      <Popover v-model:open="open" :trigger="['hover', 'focus', 'click']" placement="bottomLeft">
        <template #content>
          <div :id="controlId" class="dimension-overflow" role="group" aria-label="更多维度选项" @keydown.esc.stop="open = false">
            <div class="dimension-grid">
              <button v-for="option in options" :key="option.id" type="button" class="dimension-choice"
                :class="{ selected: selected.includes(option.id) }" :aria-pressed="selected.includes(option.id)"
                @click="choose(option.id)">{{ option.title }}</button>
            </div>
          </div>
        </template>
        <button type="button" class="dimension-more" aria-label="更多维度" :aria-expanded="open" :aria-controls="controlId"
          @keydown.esc.stop="open = false">更多</button>
      </Popover>
    </template>
  </div>
</template>

<style scoped>
.dimension-selector { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; min-width: 0; }
.selected-label { color: hsl(var(--muted-foreground)); }
.dimension-choice, .dimension-more { border: 1px solid hsl(var(--border)); border-radius: 0.25rem; padding: 0.1875rem 0.5rem; background: hsl(var(--background)); color: hsl(var(--foreground)); cursor: pointer; }
.dimension-choice.selected { border-color: hsl(var(--primary)); background: hsl(var(--primary)); color: hsl(var(--primary-foreground)); }
.dimension-choice:focus-visible, .dimension-more:focus-visible { outline: 2px solid hsl(var(--primary)); outline-offset: 0.125rem; }
.dimension-overflow { width: min(20rem, 75vw); max-height: 15rem; overflow-y: auto; }
.dimension-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.25rem; }
.dimension-grid .dimension-choice { text-align: left; overflow-wrap: anywhere; }
</style>
