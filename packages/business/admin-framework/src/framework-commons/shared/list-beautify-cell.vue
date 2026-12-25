<script setup lang="ts">
import type { CrudFieldConfig } from './types';
import type { SelectOption } from '../api';
import type {
  ColumnBeautifyDisplay,
  ListBeautifyColumnType,
  ListBeautifyDisplay,
} from './list-beautify';

import { computed } from 'vue';

import { getCrudBooleanDisplayText } from './crud-boolean-display';
import {
  getListBeautifyPreset,
  getListBeautifyColumnType,
  getListNameInitial,
  isListBeautifyScalar,
  resolveListBeautifyMode,
} from './list-beautify';
import './list-beautify.css';

const props = defineProps<{
  columnDisplay?: ColumnBeautifyDisplay;
  columnType?: ListBeautifyColumnType;
  field?: CrudFieldConfig;
  formatValue?: (value: unknown) => string;
  listDisplay?: ListBeautifyDisplay;
  loading?: boolean;
  options?: SelectOption[];
  title: string;
  value: unknown;
}>();

const mode = computed(() => resolveListBeautifyMode(props));
const columnType = computed(
  () => props.columnType ?? getListBeautifyColumnType(props.field),
);
function text(value: unknown): string {
  if (props.formatValue) return props.formatValue(value);
  if (value == null || value === '') return '-';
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
  <span
    v-if="items.length"
    class="list-beautify-items"
    :data-beautify-mode="mode"
  >
    <span
      v-for="(item, index) in items.slice(0, 3)"
      :key="`${item.key}:${index}`"
      class="list-beautify"
      :class="{
        'list-beautify-name': mode === 'name',
        'list-beautify-tag': mode === 'tag',
        'list-beautify-filled': item.preset.filled,
      }"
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
      <span class="list-beautify-label"
        ><slot>{{ item.label }}</slot></span
      >
    </span>
    <span v-if="items.length > 3" class="list-beautify-overflow" :aria-label="`另有${items.length - 3}项`">+{{ items.length - 3 }}</span>
  </span>
  <slot v-else>{{
    Array.isArray(value) ? value.map(text).join(', ') || '-' : text(value)
  }}</slot>
</template>
