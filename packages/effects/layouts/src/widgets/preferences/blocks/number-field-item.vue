<script setup lang="ts">
import type { SelectOption } from '@vben/runtime/types';

import { computed, useSlots } from 'vue';

import { CircleHelp } from '@vben/runtime/icons';

import { DESIGN_ROOT_SIZE } from '@vben-core/foundation/shared/utils';
import {
  NumberField,
  NumberFieldContent,
  NumberFieldDecrement,
  NumberFieldIncrement,
  NumberFieldInput,
  VbenTooltip,
} from '@vben-core/ui/shadcn';

import PixelReference from './pixel-reference.vue';

defineOptions({
  name: 'PreferenceSelectItem',
});

const props = withDefaults(
  defineProps<{
    disabled?: boolean;
    items?: SelectOption[];
    max?: number;
    min?: number;
    placeholder?: string;
    rem?: boolean;
    step?: number;
    tip?: string;
  }>(),
  {
    disabled: false,
    max: undefined,
    min: undefined,
    step: 1,
    placeholder: '',
    tip: '',
    items: () => [],
  },
);

const inputValue = defineModel<number>();

const divisor = computed(() => (props.rem ? DESIGN_ROOT_SIZE : 1));
const displayed = computed({
  get: () =>
    inputValue.value === undefined
      ? undefined
      : inputValue.value / divisor.value,
  set: (value) => {
    if (value !== undefined && Number.isFinite(value))
      inputValue.value = value * divisor.value;
  },
});
const slots = useSlots();
</script>

<template>
  <div
    :class="{
      'hover:bg-accent': !slots.tip,
      'pointer-events-none': disabled && !rem,
      'opacity-50': disabled,
      'pref-length-row': rem,
    }"
    class="my-1 flex w-full items-center justify-between rounded-md px-2 py-1"
  >
    <span class="flex items-center text-sm">
      <slot></slot>

      <VbenTooltip v-if="slots.tip || tip" side="bottom">
        <template #trigger>
          <CircleHelp class="ml-1 size-3 cursor-help" />
        </template>
        <slot name="tip">
          <template v-if="tip">
            <p v-for="(line, index) in tip.split('\n')" :key="index">
              {{ line }}
            </p>
          </template>
        </slot>
      </VbenTooltip>
    </span>

    <div class="flex shrink-0 items-center gap-1">
      <NumberField
        v-model="displayed"
        :min="min === undefined ? undefined : min / divisor"
        :max="max === undefined ? undefined : max / divisor"
        :step="rem ? 1 / divisor : step"
        :format-options="
          rem ? { maximumFractionDigits: 4, useGrouping: false } : undefined
        "
        v-bind="$attrs"
        :disabled="disabled"
        class="preference-number-field w-[10.3125rem]"
      >
        <NumberFieldContent>
          <NumberFieldDecrement />
          <NumberFieldInput />
          <NumberFieldIncrement />
        </NumberFieldContent>
      </NumberField>
      <span v-if="rem" class="text-muted-foreground text-xs">rem</span>
      <PixelReference v-if="rem" :rem="displayed" />
    </div>
  </div>
</template>

<style scoped>
@container pref-row (min-width: 22.001rem) {
  .pref-pixel-value {
    min-width: 4.5rem;
    text-align: right;
  }
}
@container pref-row (max-width: 18rem) {
  .preference-number-field {
    width: 8rem;
  }
}
</style>
