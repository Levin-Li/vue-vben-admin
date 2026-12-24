<script setup lang="ts">
import type {
  GradientTarget,
  SurfaceGradient,
} from '@vben-core/foundation/preferences';

import { computed } from 'vue';
import { TinyColor } from '@vben/runtime/utils';
import {
  gradientImage,
  preferences,
  updatePreferences,
} from '@vben-core/foundation/preferences';
import { Switch } from '@vben-core/ui/shadcn';

const props = defineProps<{
  color?: string;
  disabled: boolean;
  label: string;
  target: GradientTarget;
}>();

const value = computed<SurfaceGradient>(() => {
  const color = new TinyColor(props.color);
  const start = color.isValid ? color.toHexString() : '#ffffff';
  return {
    enabled: false,
    angle: 120,
    start,
    end: new TinyColor(start)
      .mix(preferences.theme.colorPrimary || '#5366ce', 22)
      .toHexString(),
    transparency: 0,
    ...preferences.theme.surfaceGradients?.[props.target],
  };
});

function change(patch: Partial<SurfaceGradient>) {
  updatePreferences({
    theme: {
      surfaceGradients: { [props.target]: { ...value.value, ...patch } },
    },
  });
}
</script>

<template>
  <div class="surface-setting">
    <slot />
    <div class="flex items-center gap-1 pr-2 text-xs">
      <span class="opacity-70">渐变</span>
      <Switch
        :aria-label="label + '渐变'"
        :disabled="disabled"
        :model-value="!disabled && value.enabled"
        @update:model-value="change({ enabled: $event })"
      />
    </div>
    <div
      v-if="!disabled && value.enabled"
      class="col-span-2 grid gap-2 rounded-md border p-3 text-xs"
    >
      <div class="flex items-center gap-2">
        <label
          v-for="key in ['start', 'end'] as const"
          :key="key"
          class="flex items-center gap-1"
        >
          {{ key === 'start' ? '起始色' : '结束色' }}
          <input
            type="color"
            :value="value[key]"
            class="h-6 w-8 cursor-pointer"
            @input="
              change({ [key]: ($event.target as HTMLInputElement).value })
            "
          />
        </label>
        <span
          class="h-6 flex-1 rounded border"
          :style="{ backgroundImage: gradientImage(value) }"
        ></span>
      </div>
      <label
        v-for="key in ['angle', 'transparency'] as const"
        :key="key"
        class="flex items-center gap-2"
      >
        <span class="w-10">{{ key === 'angle' ? '角度' : '透明度' }}</span>
        <input
          type="range"
          class="min-w-0 flex-1"
          min="0"
          :max="key === 'angle' ? 360 : 100"
          :value="value[key]"
          @input="
            change({ [key]: ($event.target as HTMLInputElement).valueAsNumber })
          "
        />
        <span class="w-10 text-right tabular-nums"
          >{{ value[key] }}{{ key === 'angle' ? '°' : '%' }}</span
        >
      </label>
    </div>
  </div>
</template>

<style scoped>
.surface-setting {
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
}
</style>
