<script setup lang="ts">
import type { ScrollAreaScrollbarProps } from 'reka-ui';

import { computed } from 'vue';

import { cn } from '@vben-core/foundation/shared/utils';

import { ScrollAreaScrollbar, ScrollAreaThumb } from 'reka-ui';

const props = withDefaults(
  defineProps<ScrollAreaScrollbarProps & { class?: any }>(),
  {
    orientation: 'vertical',
  },
);

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props;

  return delegated;
});
</script>

<template>
  <ScrollAreaScrollbar
    v-bind="delegatedProps"
    :class="
      cn(
        'flex touch-none select-none transition-colors',
        orientation === 'vertical' &&
          'h-full w-[var(--admin-scroll-size)] px-[var(--admin-scroll-inset)]',
        orientation === 'horizontal' &&
          'h-[var(--admin-scroll-size)] flex-col py-[var(--admin-scroll-inset)]',
        props.class,
      )
    "
  >
    <ScrollAreaThumb class="relative flex-1 rounded-full bg-[var(--admin-scroll-thumb)] hover:bg-[var(--admin-scroll-hover)]" />
  </ScrollAreaScrollbar>
</template>
