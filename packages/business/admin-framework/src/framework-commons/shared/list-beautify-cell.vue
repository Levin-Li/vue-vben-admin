<script setup lang="ts">
import type { ListBeautifyCellConfig } from './list-beautify';

import { computed } from 'vue';

import { getCrudBooleanDisplayText } from './crud-boolean-display';
import {
  getListBeautifyPreset,
  getListBeautifyColumnType,
  getListNameInitial,
  isListBeautifyScalar,
  isListBeautifyEmptyValue,
  resolveListBeautifyMode,
} from './list-beautify';
import { getEnumValueDescription } from './enum-option-presentation';
import './list-beautify.css';

const props = defineProps<ListBeautifyCellConfig>();
const limit = computed(() => props.maxItems ?? 3);
const lineClamp = computed(() => {
  const lines = props.maxLines;
  return typeof lines === 'number' && Number.isFinite(lines) && lines > 0
    ? Math.max(1, Math.trunc(lines))
    : undefined;
});

const mode = computed(() => resolveListBeautifyMode(props));
const columnType = computed(
  () => props.columnType ?? getListBeautifyColumnType(props.field, props.options),
);
function text(value: unknown): string {
  if (isListBeautifyEmptyValue(value)) return '-';
  if (props.formatValue) return props.formatValue(value);
  const booleanLabel =
    columnType.value === 'boolean'
      ? getCrudBooleanDisplayText(
          props.field ?? { key: '', label: props.title, valueType: 'boolean' },
          value,
        )
      : undefined;
  const options = props.options ?? props.field?.options;
  return (
    booleanLabel ??
    String(options?.find((item) => item.value === value)?.label ?? value)
  );
}
const items = computed(() => {
  if (props.loading || !props.title.trim() || mode.value === 'none') return [];
  const values = Array.isArray(props.value) ? props.value : [props.value];
  return values
    .filter(
      (value) =>
        isListBeautifyScalar(value) &&
        !isListBeautifyEmptyValue(text(value)) &&
        (columnType.value !== 'boolean' || typeof value === 'boolean'),
    )
    .map((value) => {
      const normalized =
        mode.value === 'name' && typeof value === 'string'
          ? value.trim()
          : value;
      return {
        key: JSON.stringify([typeof normalized, normalized]),
        label: text(value),
        description: getEnumValueDescription(props.options ?? props.field?.options, value),
        initial: getListNameInitial(String(normalized)),
        preset: getListBeautifyPreset(
          props.title,
          {
            value: normalized as boolean | number | string,
            label: text(value),
          },
          columnType.value,
        ),
      };
    });
});
</script>

<template>
  <span v-if="isListBeautifyEmptyValue(value)">-</span>
  <span
    v-else-if="items.length"
    class="list-beautify-items"
    :data-beautify-mode="mode"
  >
    <span
      v-for="(item, index) in items.slice(0, limit)"
      :key="`${item.key}:${index}`"
      class="list-beautify"
      :class="{
        'list-beautify-name': mode === 'name',
        'list-beautify-tag': mode === 'tag',
        'list-beautify-filled': item.preset.filled,
      }"
      :data-enum-description="item.description"
      :tabindex="item.description ? 0 : undefined"
      :data-beautify-color="item.preset.colorIndex"
      :data-beautify-preset="item.preset.index"
      :data-beautify-tone="item.preset.tone"
      :data-beautify-boolean="
        item.preset.booleanValue === undefined
          ? undefined
          : String(item.preset.booleanValue)
      "
    >
      <span
        v-if="mode === 'name'"
        class="list-beautify-initial"
        aria-hidden="true"
        >{{ item.initial }}</span
      >
      <span
        v-else-if="item.preset.dotted"
        class="list-beautify-dot"
        aria-hidden="true"
      ></span>
      <span
        class="list-beautify-label"
        :class="{ 'list-beautify-label-clamped': lineClamp }"
        :style="lineClamp ? { '--list-beautify-lines': String(lineClamp) } : undefined"
        ><slot>{{ item.label }}</slot></span
      >
    </span>
    <span v-if="items.length > limit" class="list-beautify-overflow" :aria-label="`另有${items.length - limit}项`">+{{ items.length - limit }}</span>
  </span>
  <slot v-else>{{
    Array.isArray(value) ? value.map(text).join(', ') || '-' : text(value)
  }}</slot>
</template>
