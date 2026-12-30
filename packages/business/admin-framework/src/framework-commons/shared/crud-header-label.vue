<script setup lang="ts">
import { Tooltip } from 'ant-design-vue';
import { ref } from 'vue';

const props = defineProps<{ label: string; text: string }>();
const open = ref(false);

function inspect(event: MouseEvent) {
  // 每次悬停实测，列宽、缩放或固定列变化后不复用旧结果。
  const el = event.currentTarget as HTMLElement;
  open.value = props.label !== props.text || el.scrollWidth > el.clientWidth;
}
</script>

<template>
  <Tooltip :open="open" :title="label">
    <span class="vben-crud-table-header-title" :aria-label="label"
      @mouseenter="inspect" @mouseleave="open = false">
      {{ text }}
    </span>
  </Tooltip>
</template>
