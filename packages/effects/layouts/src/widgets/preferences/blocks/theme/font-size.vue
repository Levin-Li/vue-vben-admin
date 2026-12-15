<script setup lang="ts">
import { computed, watch } from 'vue';

import { CircleHelp } from '@vben/runtime/icons';

import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';
import { DESIGN_ROOT_SIZE } from '@vben-core/foundation/shared/utils';
import {
  NumberField,
  NumberFieldContent,
  NumberFieldDecrement,
  NumberFieldIncrement,
  NumberFieldInput,
  VbenTooltip,
} from '@vben-core/ui/shadcn';

defineOptions({ name: 'PreferenceFontSize' });

const props = defineProps<{
  base?: boolean;
  label: string;
  max: number;
  min: number;
  tip: string;
}>();
const modelValue = defineModel<number>({ required: true });

// 基础字号显示 CSS 实际计算结果，正文下限只显示配置值。两者均不叠加 zoom。
const rootSize = useEffectiveRootFontSize();
const pixels = computed(() =>
  Number((props.base ? rootSize.value : modelValue.value).toFixed(2)),
);

// rem 输入以设计基准换算，保持原有整数偏好，不随当前根字号或 zoom 反复换算。
const rem = computed({
  get: () => modelValue.value / DESIGN_ROOT_SIZE,
  set: (value: number) => {
    if (Number.isFinite(value)) {
      modelValue.value = Math.min(
        props.max,
        Math.max(props.min, Math.round(value * DESIGN_ROOT_SIZE)),
      );
    }
  },
});

watch(
  modelValue,
  (value) => {
    if (value < props.min) modelValue.value = props.min;
    if (value > props.max) modelValue.value = props.max;
  },
  { immediate: true },
);
</script>

<template>
  <div class="font-preference grid min-w-0 gap-2">
    <h3
      class="flex items-center gap-1 font-semibold"
      :class="base ? 'text-base' : 'text-sm'"
      :aria-label="label"
    >
      {{ label }}
      <VbenTooltip side="bottom" content-class="max-w-64">
        <template #trigger>
          <button
            type="button"
            :aria-label="tip"
            class="text-muted-foreground shrink-0 cursor-help"
          >
            <CircleHelp class="size-4" />
          </button>
        </template>
        {{ tip }}
      </VbenTooltip>
    </h3>
    <div class="flex min-w-0 items-center gap-1">
      <NumberField
        v-model="rem"
        :max="max / DESIGN_ROOT_SIZE"
        :min="min / DESIGN_ROOT_SIZE"
        :step="1 / DESIGN_ROOT_SIZE"
        :format-options="{ maximumFractionDigits: 4, useGrouping: false }"
        class="min-w-0 flex-1"
      >
        <NumberFieldContent class="min-w-0">
          <NumberFieldDecrement class="px-1 py-2" />
          <NumberFieldInput :aria-label="label" class="min-w-0 tabular-nums" />
          <NumberFieldIncrement class="px-1 py-2" />
        </NumberFieldContent>
      </NumberField>
      <span
        class="font-unit text-muted-foreground flex items-baseline gap-1 text-xs"
      >
        <span>rem</span>
        <span class="whitespace-nowrap tabular-nums">≈{{ pixels }}px</span>
      </span>
    </div>
  </div>
</template>

<style scoped>
.font-preference {
  grid-row: span 2;
  grid-template-rows: subgrid;
}
.font-unit {
  flex: 0 0 5rem;
}
@container (max-width: 22rem) {
  .font-unit {
    flex-basis: 3rem;
    flex-direction: column;
    align-items: center;
    gap: 0;
  }
}
</style>
