<script setup lang="ts">
import { computed, ref } from 'vue';
import { TinyColor } from '@vben-core/foundation/shared/color';
import { Button, Modal, Slider } from 'ant-design-vue';
import ColorPanel from './color-panel.vue';

defineOptions({ inheritAttrs: false });

// 通用单色选择只维护草稿，不访问偏好、报表或其它业务存储。
const props = withDefaults(
  defineProps<{
    modelValue?: string;
    /** 传入实际主题色时才允许选择跟随系统。 */
    systemColor?: string;
    label?: string;
    disabled?: boolean;
    transparency?: number;
    zIndex?: number;
    showPreview?: boolean;
    hideTransparency?: boolean;
  }>(),
  {
    modelValue: '#ffffff',
    label: '选择单色',
    disabled: false,
    transparency: 0,
    zIndex: 1200,
    showPreview: true,
  },
);
const emit = defineEmits<{
  'update:modelValue': [value: string];
  'update:transparency': [value: number];
  confirm: [value: string, transparency: number];
}>();
// 色块也呈现透明度，未显示预览时不写入另一种默认色。
const swatchImage = computed(() => {
  if (!props.showPreview) return undefined;
  const parsed = new TinyColor(
    props.modelValue === 'SYSTEM' ? props.systemColor : props.modelValue,
  );
  if (!parsed.isValid) return undefined;
  const color = parsed
    .setAlpha(1 - Math.min(100, Math.max(0, props.transparency)) / 100)
    .toRgbString();
  return `linear-gradient(${color}, ${color}), repeating-conic-gradient(#e5e7eb 0% 25%, white 0% 50%)`;
});
const isOpen = ref(false);
const draft = ref('#ffffff');
const draftTransparency = ref(0);

// 确认一次返回颜色与透明度；取消和关闭都丢弃本次草稿。
function open() {
  if (props.disabled) return;
  draft.value = props.modelValue;
  draftTransparency.value = props.transparency;
  isOpen.value = true;
}
function confirm() {
  emit('update:modelValue', draft.value);
  emit('update:transparency', draftTransparency.value);
  emit('confirm', draft.value, draftTransparency.value);
  isOpen.value = false;
}
defineExpose({ open });
</script>

<template>
  <span
    v-bind="$attrs"
    :aria-label="label"
    class="single-trigger-shell"
    :class="{ 'has-prefix': !!$slots.prefix }"
  >
    <slot name="prefix" />
    <Button
      size="small"
      :type="$slots.prefix ? 'text' : 'default'"
      :disabled="disabled"
      :aria-label="label"
      class="single-color-trigger"
      @click="open"
    >
      <slot>单色</slot
      ><span
        class="color-swatch"
        :style="{
          backgroundImage: swatchImage,
          backgroundSize: 'auto, .5rem .5rem',
        }"
      ></span>
    </Button>
  </span>
  <Modal
    v-model:open="isOpen"
    wrap-class-name="vben-single-color-picker-wrap"
    :title="label"
    width="min(32rem,calc(var(--admin-interface-viewport-width,100vw) - 2rem))"
    :z-index="zIndex"
    :destroy-on-close="true"
    :style="{
      top: 'calc(var(--admin-interface-viewport-height,100vh) * 0.06)',
    }"
  >
    <ColorPanel v-model="draft" :system-color="systemColor" />
    <label v-if="!hideTransparency" class="single-transparency"
      ><span>透明度</span
      ><Slider
        v-model:value="draftTransparency"
        :min="0"
        :max="100"
        :step="1"
        :tooltip-open="false"
        aria-label-for-handle="单色透明度"
      /><output>{{ draftTransparency }}%</output></label
    >
    <template #footer
      ><Button @click="isOpen = false">取消</Button
      ><Button type="primary" @click="confirm">确定</Button></template
    >
  </Modal>
</template>

<style scoped>
/* 色块与透明度保留紧凑尺寸，弹窗跟随框架的有效视口。 */
.single-trigger-shell {
  display: inline-flex;
  align-items: center;
}
.has-prefix .single-color-trigger {
  border: 0;
  box-shadow: none;
}
.single-color-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
}
.color-swatch {
  width: 1.5rem;
  height: 1rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.25rem;
}
.single-transparency {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 1rem;
  font-size: 0.875rem;
}
.single-transparency > :deep(.ant-slider) {
  flex: 1;
  min-width: 0;
  margin-inline: 0.25rem;
}
.single-transparency output {
  min-width: 2.5rem;
  text-align: right;
}
</style>

<style>
/* AntD 浮层采用框架的逻辑视口，避免根 zoom 后仍按物理 vw 居中而越界。 */
.vben-single-color-picker-wrap,
.vben-gradient-picker-wrap {
  width: var(--admin-interface-viewport-width, 100vw);
  height: var(--admin-interface-viewport-height, 100vh);
  right: auto;
  bottom: auto;
}
</style>
