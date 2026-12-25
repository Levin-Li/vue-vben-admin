<script setup lang="ts">
import { $t } from '@vben/runtime/locales';

import { DESIGN_ROOT_SIZE } from '@vben-core/foundation/shared/utils';
import {
  NumberField,
  NumberFieldContent,
  NumberFieldDecrement,
  NumberFieldIncrement,
  NumberFieldInput,
} from '@vben-core/ui/shadcn';

import PixelReference from '../pixel-reference.vue';

withDefaults(defineProps<{ disabled?: boolean }>(), { disabled: false });

const marginTop = defineModel<number>('marginTop');
const marginRight = defineModel<number>('marginRight');
const marginBottom = defineModel<number>('marginBottom');
const marginLeft = defineModel<number>('marginLeft');
const radiusTopLeft = defineModel<number>('radiusTopLeft');
const radiusTopRight = defineModel<number>('radiusTopRight');
const radiusBottomRight = defineModel<number>('radiusBottomRight');
const radiusBottomLeft = defineModel<number>('radiusBottomLeft');
const borderTopWidth = defineModel<number>('borderTopWidth');
const borderRightWidth = defineModel<number>('borderRightWidth');
const borderBottomWidth = defineModel<number>('borderBottomWidth');
const borderLeftWidth = defineModel<number>('borderLeftWidth');

const marginFields = [
  { label: $t('preferences.shell.top'), model: marginTop },
  { label: $t('preferences.shell.right'), model: marginRight },
  { label: $t('preferences.shell.bottom'), model: marginBottom },
  { label: $t('preferences.shell.left'), model: marginLeft },
];

const borderFields = [
  { label: $t('preferences.shell.top'), model: borderTopWidth },
  { label: $t('preferences.shell.right'), model: borderRightWidth },
  { label: $t('preferences.shell.bottom'), model: borderBottomWidth },
  { label: $t('preferences.shell.left'), model: borderLeftWidth },
];

const radiusFields = [
  { label: $t('preferences.shell.topLeft'), model: radiusTopLeft },
  { label: $t('preferences.shell.topRight'), model: radiusTopRight },
  { label: $t('preferences.shell.bottomRight'), model: radiusBottomRight },
  { label: $t('preferences.shell.bottomLeft'), model: radiusBottomLeft },
];

const groups = [
  { name: 'margin', fields: marginFields, divisor: DESIGN_ROOT_SIZE, max: 80 },
  { name: 'radius', fields: radiusFields, divisor: DESIGN_ROOT_SIZE, max: 80 },
  { name: 'border', fields: borderFields, divisor: 1, max: 20 },
];
</script>

<template>
  <div v-for="group in groups" :key="group.name" class="my-3 px-2">
    <div class="text-muted-foreground mb-1 flex items-center gap-1 text-sm">
      <span>{{ $t(`preferences.shell.${group.name}`) }}</span>
      <small>{{ group.name === 'border' ? 'px' : 'rem' }}</small>
    </div>
    <!-- 边框四个方向集中一排，其余间距和圆角保留原分组。 -->
    <div
      class="grid gap-2"
      :class="group.name === 'border' ? 'grid-cols-4' : 'grid-cols-2'"
      :data-shell-style-group="group.name"
    >
      <label
        v-for="field in group.fields"
        :key="field.label"
        class="pref-length-cell min-w-0 space-y-1"
      >
        <span
          class="text-muted-foreground flex items-center justify-center gap-1 text-xs"
        >
          {{ field.label }}
          <PixelReference
            v-if="group.name !== 'border' && field.model.value !== undefined"
            :rem="field.model.value / group.divisor"
          />
        </span>
        <NumberField
          :model-value="
            field.model.value === undefined
              ? undefined
              : field.model.value / group.divisor
          "
          :disabled="disabled"
          :max="group.max / group.divisor"
          :min="0"
          :step="1 / group.divisor"
          :format-options="{ maximumFractionDigits: 4, useGrouping: false }"
          @update:model-value="
            (value) => {
              if (Number.isFinite(value))
                field.model.value = value * group.divisor;
            }
          "
        >
          <NumberFieldContent>
            <NumberFieldDecrement class="px-1" />
            <NumberFieldInput
              class="h-8 min-w-0 px-5 text-center tabular-nums"
            />
            <NumberFieldIncrement class="px-1" />
          </NumberFieldContent>
        </NumberField>
      </label>
    </div>
  </div>
</template>
