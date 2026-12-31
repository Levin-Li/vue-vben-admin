<script setup lang="ts">
import { Tooltip } from 'ant-design-vue';
import { useId } from 'vue';

import { validFontScale } from './report-font';

const props = defineProps<{
  disabled?: boolean;
  fallback: number;
  label: string;
}>();
const scale = defineModel<number>();
const listId = useId();
const presets = [0.75, 0.875, 1, 1.125, 1.25, 1.5, 2, 3];

function update(event: Event) {
  const input = event.target as HTMLInputElement;
  if (validFontScale(input.valueAsNumber)) scale.value = input.valueAsNumber;
  if (event.type === 'change') {
    if (!input.value) scale.value = undefined;
    input.value = String(scale.value ?? props.fallback);
  }
}
</script>

<template>
  <label class="inline-flex items-center gap-2">
    {{ label }}
    <Tooltip title="相对当前根字号，范围 0.5 到 16 倍，清空恢复默认" :trigger="['hover','focus']"><input
      :aria-label="label"
      :value="scale ?? fallback"
      :disabled="disabled"
      :list="listId"
      type="number"
      step="any"
      min="0.5"
      max="16"

      class="border-border bg-background h-8 w-28 rounded border px-2 tabular-nums"
      @input="update"
      @change="update"
    /></Tooltip>
    倍
    <datalist :id="listId">
      <option v-for="value in presets" :key="value" :value="value">
        {{ value }} 倍
      </option>
    </datalist>
  </label>
</template>
