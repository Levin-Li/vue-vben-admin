<script setup lang="ts">
import { computed } from 'vue';

import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';

const props = withDefaults(defineProps<{ fixedPx?: number; rem?: number }>(), {
  rem: undefined,
  fixedPx: undefined,
});
const root = useEffectiveRootFontSize();
const pixels = computed(() => {
  const value =
    props.fixedPx ??
    (props.rem === undefined ? undefined : props.rem * root.value);
  return value !== undefined && Number.isFinite(value)
    ? Number(value.toFixed(2))
    : undefined;
});
</script>

<template>
  <span
    v-if="pixels !== undefined"
    class="pref-pixel-value text-muted-foreground shrink-0 whitespace-nowrap text-xs tabular-nums"
  >
    {{ `≈${pixels}px` }}
  </span>
</template>

<style lang="scss">
/* 以设置行和四向输入各自的可用宽度为准，浮动提示不挤压数字输入。 */
@mixin pixel-reference($name, $limit) {
  .pref-length-#{$name} {
    position: relative;
    container: pref-#{$name} / inline-size;
  }
  @container pref-#{$name} (max-width: #{$limit}) {
    .pref-length-#{$name} .pref-pixel-value {
      position: absolute;
      z-index: 2;
      inset-inline-end: 0;
      bottom: 100%;
      display: none;
      padding: 0.125rem 0.375rem;
      color: hsl(var(--background));
      background: hsl(var(--foreground));
      border-radius: 0.25rem;
      pointer-events: none;
    }
    .pref-length-#{$name}:is(:hover, :focus-within) .pref-pixel-value {
      display: inline;
    }
  }
}
@include pixel-reference(row, 22rem);
@include pixel-reference(cell, 8rem);
</style>
