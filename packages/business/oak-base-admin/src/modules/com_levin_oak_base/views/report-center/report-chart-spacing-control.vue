<script setup lang="ts">
import type { ReportSpacing } from '../../api/report-definition-management-service';
import { Button, InputNumber, Popover, Tooltip } from 'ant-design-vue';
import { IconifyIcon } from '@vben/runtime/icons';

// 兼容仅覆盖部分方向的历史样式，保存格式仍由完整报表定义校验。
type SpacingInput = Pick<ReportSpacing, 'radius'> & { padding?: Partial<NonNullable<ReportSpacing['padding']>> };
const props = defineProps<{ value?: SpacingInput; defaults?: SpacingInput; disabled?: boolean }>();
const emit = defineEmits<{ change: ['top' | 'right' | 'bottom' | 'left' | 'radius', number] }>();
const sides = [{ key: 'top', label: '上' }, { key: 'right', label: '右' }, { key: 'bottom', label: '下' }, { key: 'left', label: '左' }] as const;
function current(side: typeof sides[number]['key']) {
  return props.value?.padding?.[side] ?? props.defaults?.padding?.[side] ?? (side === 'top' ? 20 : 24);
}
function change(side: typeof sides[number]['key'] | 'radius', value: unknown) {
  if (!props.disabled && typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 64) emit('change', side, value);
}
</script>

<template>
  <Popover trigger="click" placement="bottomRight">
    <template #content><div class="spacing-settings"><label v-for="side in sides" :key="side.key">{{ side.label }} <InputNumber :value="current(side.key)" :min="0" :max="64" :precision="0" :disabled="disabled" :aria-label="`图表${side.label}内边距`" @change="(number) => change(side.key, number)" /></label><label>圆角 <InputNumber :value="value?.radius ?? defaults?.radius ?? 12" :min="0" :max="64" :precision="0" :disabled="disabled" aria-label="图表圆角" @change="(number) => change('radius', number)" /></label></div></template>
    <Tooltip title="内边距设置"><Button size="small" type="text" :disabled="disabled" aria-label="图表内边距设置"><IconifyIcon icon="lucide:panels-top-left" aria-hidden="true" /></Button></Tooltip>
  </Popover>
</template>
<style scoped>
.spacing-settings { display: grid; grid-template-columns: repeat(2, auto); gap: 0.5rem; }
.spacing-settings label { display: flex; align-items: center; gap: 0.25rem; }
.spacing-settings :deep(.ant-input-number) { width: 5rem; }
</style>
