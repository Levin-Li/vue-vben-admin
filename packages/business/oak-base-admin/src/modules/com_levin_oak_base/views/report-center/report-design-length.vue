<script setup lang="ts">
import { InputNumber } from 'ant-design-vue';

import ReportPixels from './report-pixels.vue';

defineOptions({ inheritAttrs: false });
const props = withDefaults(
  defineProps<{ disabled?: boolean; max?: number; value: number }>(),
  { max: 64 },
);
const emit = defineEmits<{ change: [value: number] }>();
// 服务端保存整数设计单位，只有编辑时才量化，不随当前屏幕改变配置。
function change(rem: unknown) {
  if (
    props.disabled ||
    typeof rem !== 'number' ||
    !Number.isFinite(rem) ||
    rem < 0 ||
    rem > props.max / 16
  )
    return;
  emit('change', Math.round(rem * 16));
}
</script>

<template>
  <span class="report-design-length">
    <InputNumber
      v-bind="$attrs"
      :value="value / 16"
      :disabled="disabled"
      :min="0"
      :max="max / 16"
      :step="0.0625"
      :formatter="
        (_v, info) => (info.userTyping ? info.input : String(value / 16))
      "
      @change="change"
    />
    <small>rem</small>
    <ReportPixels :rem="value / 16" />
  </span>
</template>

<style scoped>
.report-design-length {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem;
  min-width: 0;
}
.report-design-length :deep(.ant-input-number) {
  width: 6.75rem;
}
</style>
