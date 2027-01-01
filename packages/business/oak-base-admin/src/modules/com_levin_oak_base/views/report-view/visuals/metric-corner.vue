<script setup lang="ts">
import { computed } from 'vue';
const props = defineProps<{ seed: string; ink?: string }>();
// 用组件标识选择装饰，不读取数值、不随刷新重排；纯几何图形避免误读为趋势。
const motif = computed(
  () =>
    Array.from(props.seed).reduce(
      (hash, c) => (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0,
      7,
    ) % 3,
);
</script>
<template>
  <div class="metric-corner" :style="{ color: ink }" aria-hidden="true">
    <svg viewBox="0 0 120 86" fill="none">
      <g v-if="motif === 0" stroke="currentColor" stroke-width="2.5">
        <circle
          v-for="i in 6"
          :key="i"
          cx="104"
          cy="82"
          :r="i * 12"
          :opacity="0.23 - i * 0.026"
        />
      </g>
      <g
        v-else-if="motif === 1"
        fill="currentColor"
        transform="rotate(-24 85 61)"
      >
        <rect
          v-for="i in 4"
          :key="i"
          :x="i * 14 + 5"
          :y="i * 10 - 9"
          width="72"
          height="72"
          rx="14"
          opacity=".064"
        />
      </g>
      <g v-else fill="currentColor">
        <circle cx="109" cy="86" r="64" opacity=".07" />
        <circle cx="79" cy="81" r="42" opacity=".11" />
        <circle cx="103" cy="42" r="12" opacity=".16" />
      </g>
    </svg>
  </div>
</template>
<style scoped>
.metric-corner {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  container-type: inline-size;
  border-radius: inherit;
  z-index: -1;
}
svg {
  position: absolute;
  right: 0;
  bottom: 0;
  max-height: 75%;
  width: min(29%, 8rem);
}
@container (max-width:11rem) {
  svg {
    display: none;
  }
}
@media print {
  .metric-corner {
    display: none;
  }
}
</style>
