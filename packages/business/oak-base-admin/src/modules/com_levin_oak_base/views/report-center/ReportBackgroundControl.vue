<script setup lang="ts">
import type { GradientPreset } from '@vben/common-ui/color-picker';
import type { ReportGradient, ReportPageDesign } from '../../api/report-definition-management-service';
import { computed, ref } from 'vue';
import { useChartTheme } from '../report-view/visuals/theme';
import { Checkbox, Tag } from 'ant-design-vue';
import { GradientPicker } from '@vben/common-ui/color-picker';

// 各层共用同一份背景编辑协议，不读写偏好设置。旧图片仅回显，不提供图片入口。
type Background = ReportPageDesign['background'];
const props = defineProps<{
  label: string;
  value?: Background;
  disabled?: boolean;
  inheritable?: boolean;
  defaultTransparent?: boolean;
  inheritedValue?: Background;
  legacyTone?: boolean;
}>();
const emit = defineEmits<{ change: [value: Background | undefined] }>();
const systemColor = useChartTheme(() => undefined);
const transparent = '#00000000';
const mode = computed(() => {
  const value = props.value;
  if (value?.image && value.mode !== 'GRADIENT') return 'LEGACY';
  if (value?.gradient && value.mode !== 'IMAGE') return 'GRADIENT';
  if (value?.color) return 'SOLID';
  if (props.legacyTone) return 'LEGACY';
  return 'DEFAULT';
});

// 单色选择器分开传递纯色和透明度；保存时合并为报表使用的十六进制颜色。
function splitColor(value: string) {
  if (value === 'SYSTEM' || value.startsWith('SYSTEM:')) return { color: 'SYSTEM', transparency: Number(value.split(':')[1] ?? 0) };
  const alpha = value.length === 9 ? Number.parseInt(value.slice(7), 16) : 255;
  return { color: value.slice(0, 7), transparency: alpha === 0 ? 100 : Math.min(99, Math.round((255 - alpha) * 100 / 255)) };
}
function confirmColor(color: string, transparency: number) {
  if (!props.disabled && color === 'SYSTEM' && Number.isFinite(transparency)) {
    const percent = transparency >= 100 ? 100 : Math.min(99, Math.max(0, Math.round(transparency)));
    emit('change', { color: percent ? 'SYSTEM:' + percent : 'SYSTEM' });
    return;
  }
  if (props.disabled || !/^#[\da-f]{6}$/i.test(color) || !Number.isFinite(transparency)) return;
  const alpha = transparency >= 100 ? 0 : Math.max(1, Math.round(255 * (100 - Math.max(0, transparency)) / 100));
  emit('change', { color: alpha === 0 ? transparent : color + (alpha === 255 ? '' : alpha.toString(16).padStart(2,'0')) });
}

// 旧渐变保留方向和端点，打开选择器时才适配为多色模型；取消不会写回。
const presets = ref<GradientPreset[]>([]);
const gradient = computed<GradientPreset>(() => {
  const resolved = props.value ?? props.inheritedValue;
  const current = resolved?.gradient;
  const base = current ? [current.from, current.to] : [resolved?.color ?? (props.defaultTransparent || props.inheritable ? transparent : '#ffffff')];
  const colors = current?.colors ?? base.map(color => ({ ...splitColor(color), weight: 1 }));
  return {
    name: props.label,
    angle: current?.angle ?? (current?.direction === 'HORIZONTAL' ? 90 : current?.direction === 'VERTICAL' ? 180 : 135),
    transparency: current?.transparency ?? colors[0]?.transparency ?? 0,
    colors: colors.map(item => current ? { ...item } : { color: item.color, weight: 1 }),
  };
});
function confirmGradient(result: { value?: GradientPreset; presets: GradientPreset[] }) {
  if (props.disabled) return;
  presets.value = result.presets;
  const value = result.value;
  if (!value?.colors.length) return;
  // 单色统一折算整体和色块的不透明度，消除叠加时的舍入误差。
  if (value.colors.length === 1) {
    const entry = value.colors[0]!;
    const transparency = 100 - (100 - (entry.transparency ?? 0)) * (100 - value.transparency) / 100;
    confirmColor(entry.color, transparency);
    return;
  }
  const { angle, transparency } = value;
  const colors = value.colors.map(({ color, weight, transparency }) => ({ color, weight, transparency: transparency ?? 0 }));
  const next: ReportGradient = {
    from: colors[0]!.color, to: colors.at(-1)!.color,
    direction: angle === 90 ? 'HORIZONTAL' : angle === 180 ? 'VERTICAL' : 'DIAGONAL',
    colors, angle, transparency,
  };
  emit('change', { gradient: next });
}

// 勾选即采用预览值，取消勾选仅移除这一层的覆盖。透明单色仍是显式覆盖。
const custom = computed(() => mode.value === 'SOLID' || mode.value === 'GRADIENT');
function toggle(checked: boolean) {
  if (props.disabled) return;
  if (!checked) emit('change', undefined);
  else confirmGradient({ value: gradient.value, presets: presets.value });
}
</script>

<template>
  <!-- 复选框控制是否覆盖默认背景，一个公共选色窗口编辑单色与渐变。 -->
  <div class="background-row">
    <span class="background-label">{{ label }}
      <Tag v-if="mode === 'DEFAULT'" color="green">{{ inheritable ? '跟随默认' : '默认' }}</Tag>
      <Tag v-else-if="mode === 'LEGACY'">原有背景</Tag>
      <Tag v-else-if="gradient.transparency === 100 || gradient.colors.every(stop => stop.transparency === 100)">透明</Tag>
    </span>
    <div class="mode-options" role="group" :aria-label="label + '模式'">
      <GradientPicker :label="'设置' + label" class="mode-choice" :data-selected="custom"
        :allow-single="true" :system-color="systemColor" :disabled="disabled" :z-index="12000" :model-value="gradient"
        :presets="presets" @confirm="confirmGradient">
        <template #prefix>
          <Checkbox :checked="custom" :disabled="disabled" :aria-label="label + '自定义颜色'"
            @change="event => toggle(event.target.checked === true)" />
        </template>颜色
      </GradientPicker>
    </div>
  </div>
</template>

<style scoped>
/* 取色入口固定宽度，标题和状态在窄容器中允许折行。 */
.background-row, .background-label {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
  gap: .375rem;
}
.background-row { justify-content: flex-start; min-height: 2rem; }
.background-label { font-size: .8125rem; white-space: nowrap; }
.background-label :deep(.ant-tag) { margin: 0; padding-inline: .2rem; font-size: .675rem; line-height: 1.1rem; }
.mode-options { display: grid; width: 4.75rem; }
.background-row :deep(.mode-choice) {
  display: inline-flex;
  align-items: center;
  gap: .125rem;
  padding-inline: .125rem;
  border: 1px solid hsl(var(--border));
  border-radius: .25rem;
  min-width: 0;
}
.background-row :deep(.mode-choice[data-selected='true']) {
  color: #16866b;
  border-color: #16866b;
  background: rgb(22 134 107 / 6%);
}
.background-row :deep(.ant-checkbox-checked .ant-checkbox-inner) { border-color: #16866b; background-color: #16866b; }
.background-row :deep(.mode-choice .ant-btn) { flex: 1; min-width: 0; font-size: .75rem; padding-inline: .125rem; gap: .25rem; }
.background-row :deep(.mode-choice .trigger-swatch) { width: 1.25rem; height: .875rem; flex: none; }
</style>
