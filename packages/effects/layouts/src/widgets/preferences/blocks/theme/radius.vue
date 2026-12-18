<script setup lang="ts">
import { ToggleGroup, ToggleGroupItem } from '@vben-core/ui/shadcn';

import PixelReference from '../pixel-reference.vue';

defineOptions({
  name: 'PreferenceColorMode',
});

const modelValue = defineModel<string | undefined>('modelValue', {
  default: '0.5',
});

const items = [
  { label: '0', value: '0' },
  { label: '0.25', value: '0.25' },
  { label: '0.5', value: '0.5' },
  { label: '0.75', value: '0.75' },
  { label: '1', value: '1' },
];
</script>

<template>
  <div class="pref-length-row flex items-center gap-1">
    <ToggleGroup
      v-model="modelValue"
      class="min-w-0 flex-1 gap-1"
      size="sm"
      type="single"
      variant="outline"
    >
      <template v-for="item in items" :key="item.value">
        <ToggleGroupItem
          :value="item.value"
          class="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground h-7 min-w-0 flex-1 rounded-sm"
        >
          {{ item.label }}
        </ToggleGroupItem>
      </template>
    </ToggleGroup>
    <span class="text-muted-foreground text-xs">rem</span>
    <PixelReference v-if="modelValue" :rem="Number(modelValue)" />
  </div>
</template>
