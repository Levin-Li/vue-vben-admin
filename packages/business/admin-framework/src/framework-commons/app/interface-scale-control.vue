<script setup lang="ts">
import type {
  InterfaceScale,
  InterfaceScaleMode,
  InterfaceScalePreference,
} from './interface-scale';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { message, Popover, Select, Slider } from 'ant-design-vue';

import {
  availableInterfaceScales,
  interfaceScaleStorageKey,
  readInterfaceScalePreference,
  resolveInterfaceScale,
  saveInterfaceScalePreference,
} from './interface-scale';

const props = defineProps<{ userId?: unknown }>();
const preference = ref<InterfaceScalePreference>({ mode: 'auto', custom: '1' });
const autoScale = ref(1);
const currentScale = ref(1);
const userKey = computed(() => interfaceScaleStorageKey(props.userId));
const sliderOpen = ref(false);
const sliderIndex = ref(0);
let sliderPointer = false;
const scaleValues = computed(() => {
  const values = availableInterfaceScales(autoScale.value);
  const selected = preference.value.custom;
  if (Number(selected) <= autoScale.value && !values.includes(selected)) {
    values.push(selected);
    values.sort((a, b) => Number(a) - Number(b));
  }
  return values;
});
const sliderPercent = computed(() =>
  Math.round(Number(scaleValues.value[sliderIndex.value] || '1') * 100),
);
function syncSlider() {
  const effective = Math.min(Number(preference.value.custom), autoScale.value);
  const index = scaleValues.value.findIndex(
    (value) => Number(value) >= effective,
  );
  sliderIndex.value = index === -1 ? scaleValues.value.length - 1 : index;
}
function onModeSelect(mode: InterfaceScaleMode) {
  if (mode === 'custom') {
    sliderPointer = false;
    syncSlider();
    // Wait for the Select dropdown to close before opening its adjacent popover.
    window.requestAnimationFrame(() => {
      sliderOpen.value = true;
    });
  } else {
    sliderOpen.value = false;
  }
}
function startSliderPointer(event: Event) {
  sliderPointer =
    event.target instanceof Element && !!event.target.closest('.ant-slider');
}
function previewScale(value: number | number[]) {
  if (typeof value === 'number') sliderIndex.value = value;
}
function commitScale(value: number | number[]) {
  if (typeof value !== 'number' || !sliderPointer) return;
  sliderIndex.value = value;
  const custom = scaleValues.value[value];
  if (custom) chooseScale(custom);
  if (sliderPointer) sliderOpen.value = false;
  sliderPointer = false;
}
function onSliderKey(event: KeyboardEvent) {
  let next = sliderIndex.value;
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowLeft': {
      next--;
      break;
    }
    case 'ArrowRight':
    case 'ArrowUp': {
      next++;
      break;
    }
    case 'End': {
      next = scaleValues.value.length - 1;
      break;
    }
    case 'Escape': {
      sliderOpen.value = false;
      event.stopPropagation();
      return;
    }
    case 'Home': {
      next = 0;
      break;
    }
    default: {
      return;
    }
  }
  event.preventDefault();
  event.stopPropagation();
  sliderPointer = false;
  sliderIndex.value = Math.max(0, Math.min(next, scaleValues.value.length - 1));
  const custom = scaleValues.value[sliderIndex.value];
  if (custom) chooseScale(custom);
}
watch(autoScale, () => {
  if (sliderOpen.value) syncSlider();
});
const modeOptions = computed(() =>
  (['auto', 'off', 'custom'] as const).map((mode) => {
    const selected = preference.value.mode === mode;
    let value = 1;
    if (mode === 'auto') value = autoScale.value;
    else if (mode === 'custom')
      value = Math.min(Number(preference.value.custom), autoScale.value);
    const percent = selected ? currentScale.value : value;
    let suffix = '';
    if (selected) suffix = `（当前 ${Math.round(percent * 100)}%）`;
    else if (mode !== 'off') suffix = `（${Math.round(percent * 100)}%）`;
    return {
      value: mode,
      label: `${{ auto: '自动', off: '不缩放', custom: '自定义' }[mode]}${suffix}`,
    };
  }),
);
let pendingFrame: number | undefined;
let resizeTimer: ReturnType<typeof setTimeout> | undefined;
let lastScale: number | undefined;
let lastLogicalWidth: number | undefined;
let lastLogicalHeight: number | undefined;
function updateScale() {
  pendingFrame = undefined;
  if (typeof window === 'undefined') return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const nextAuto = resolveInterfaceScale('auto', width, height);
  if (autoScale.value !== nextAuto) autoScale.value = nextAuto;
  let requested: InterfaceScale = 'auto';
  if (preference.value.mode === 'off') requested = '1';
  if (preference.value.mode === 'custom') requested = preference.value.custom;
  const scale = resolveInterfaceScale(requested, width, height);
  if (currentScale.value !== scale) currentScale.value = scale;
  const root = document.documentElement;
  if (scale !== lastScale) {
    lastScale = scale;
    root.style.setProperty('zoom', String(scale));
    root.style.setProperty('--admin-interface-scale', String(scale));
    root.toggleAttribute('data-admin-interface-scale', scale !== 1);
    window.dispatchEvent(new Event('admin-interface-scale-change'));
  }
  if (scale !== 1) {
    const logicalWidth = Math.round((width / scale) * 100) / 100;
    const logicalHeight = Math.round((height / scale) * 100) / 100;
    if (logicalWidth !== lastLogicalWidth) {
      lastLogicalWidth = logicalWidth;
      root.style.setProperty(
        '--admin-interface-viewport-width',
        `${logicalWidth}px`,
      );
    }
    if (logicalHeight !== lastLogicalHeight) {
      lastLogicalHeight = logicalHeight;
      root.style.setProperty(
        '--admin-interface-viewport-height',
        `${logicalHeight}px`,
      );
    }
  }
}
function scheduleUpdate() {
  if (typeof window === 'undefined' || pendingFrame !== undefined) return;
  pendingFrame = window.requestAnimationFrame(updateScale);
}
function onResize() {
  if (preference.value.mode !== 'auto') {
    scheduleUpdate();
    return;
  }
  if (resizeTimer !== undefined) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    resizeTimer = undefined;
    scheduleUpdate();
  }, 120);
}
function savePreference() {
  let saved = false;
  try {
    saved = saveInterfaceScalePreference(
      window.localStorage,
      userKey.value,
      preference.value,
    );
  } catch {
    /* storage may be unavailable */
  }
  if (!saved) message.warning('无法保存界面大小，刷新后可能恢复默认');
  scheduleUpdate();
}
function chooseMode(mode: InterfaceScaleMode) {
  preference.value = { ...preference.value, mode };
  savePreference();
}
function chooseScale(custom: InterfaceScale) {
  preference.value = { mode: 'custom', custom };
  savePreference();
}
watch(
  userKey,
  (key) => {
    try {
      preference.value = readInterfaceScalePreference(window.localStorage, key);
    } catch {
      preference.value = { mode: 'auto', custom: '1' };
    }
    scheduleUpdate();
  },
  { immediate: true },
);
onMounted(() => window.addEventListener('resize', onResize));
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
  if (resizeTimer !== undefined) clearTimeout(resizeTimer);
  if (pendingFrame !== undefined) window.cancelAnimationFrame(pendingFrame);
  document.documentElement.style.removeProperty('zoom');
  document.documentElement.style.removeProperty('--admin-interface-scale');
  document.documentElement.style.removeProperty(
    '--admin-interface-viewport-width',
  );
  document.documentElement.style.removeProperty(
    '--admin-interface-viewport-height',
  );
  delete document.documentElement.dataset.adminInterfaceScale;
});
</script>

<template>
  <span class="flex items-center gap-1" aria-label="界面大小">
    <span class="interface-scale-label">界面大小</span>
    <Popover
      :open="sliderOpen"
      trigger="click"
      placement="bottomRight"
      @open-change="!$event && (sliderOpen = false)"
    >
      <template #content>
        <div
          class="interface-scale-slider"
          @mousedown.capture="startSliderPointer"
          @touchstart.capture="startSliderPointer"
          @keydown.capture="onSliderKey"
        >
          <div class="interface-scale-slider-heading">
            <span>自定义比例</span>
            <span>{{ sliderPercent }}%</span>
          </div>
          <Slider
            :value="sliderIndex"
            :min="0"
            :max="Math.max(0, scaleValues.length - 1)"
            :disabled="scaleValues.length <= 1"
            :tooltip-open="false"
            aria-label-for-handle="自定义比例"
            @change="previewScale"
            @after-change="commitScale"
          />
          <div class="interface-scale-slider-heading">
            <span>100%</span>
            <span>{{ Math.round(Number(scaleValues.at(-1)) * 100) }}%</span>
          </div>
        </div>
      </template>
      <Select
        :value="preference.mode"
        aria-label="界面大小模式"
        :virtual="false"
        style="width: 200px"
        :options="modeOptions"
        @change="chooseMode"
        @select="onModeSelect"
      />
    </Popover>
  </span>
</template>

<style>
.interface-scale-slider {
  width: 220px;
  max-width: calc(100vw - 64px);
}
.interface-scale-slider-heading {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
@media (max-width: 640px) {
  .interface-scale-label {
    display: none;
  }
}
/* Reka 浮层的屏幕坐标由固定定位使用，先消除继承的页面缩放。 */
html[data-admin-interface-scale] [data-reka-popper-content-wrapper] {
  zoom: calc(1 / var(--admin-interface-scale));
}
html[data-admin-interface-scale] [data-reka-popper-content-wrapper] > * {
  zoom: var(--admin-interface-scale);
}
/* 浮层定位库以屏幕像素定位；抵消继承缩放后再缩放浮层视觉。 */
html[data-admin-interface-scale]
  :is(
    .ant-select-dropdown,
    .ant-picker-dropdown,
    .ant-dropdown,
    .ant-popover,
    .ant-tooltip
  ) {
  zoom: calc(1 / var(--admin-interface-scale));
  transform: scale(var(--admin-interface-scale));
  transform-origin: top left;
}
html[data-admin-interface-scale]
  :is(
    .ant-select-dropdown,
    .ant-picker-dropdown,
    .ant-dropdown,
    .ant-popover,
    .ant-tooltip
  )[class*='-placement-top'] {
  transform-origin: bottom left;
}
html[data-admin-interface-scale]
  :is(
    .ant-select-dropdown,
    .ant-picker-dropdown,
    .ant-dropdown,
    .ant-popover,
    .ant-tooltip
  )[class*='-placement-topRight'] {
  transform-origin: bottom right;
}
html[data-admin-interface-scale]
  :is(
    .ant-select-dropdown,
    .ant-picker-dropdown,
    .ant-dropdown,
    .ant-popover,
    .ant-tooltip
  )[class*='-placement-bottomRight'] {
  transform-origin: top right;
}
/* 双月范围面板在窄视口允许滚动，而不是被屏幕边缘裁断。 */
html[data-admin-interface-scale] .ant-picker-dropdown {
  max-width: max(0px, calc(var(--admin-interface-viewport-width) - 32px));
}
html[data-admin-interface-scale]
  .ant-picker-dropdown
  .ant-picker-panel-container {
  max-height: max(0px, calc(var(--admin-interface-viewport-height) - 96px));
  overflow: auto !important;
}
/* CSS 缩放不会改变 vw/vh；仅对统一弹窗容器补偿视口，不修改业务组件。 */
html[data-admin-interface-scale] .ant-modal {
  max-width: calc(var(--admin-interface-viewport-width) - 32px);
  top: min(100px, calc(var(--admin-interface-viewport-height) * 0.04));
}
html[data-admin-interface-scale] .ant-modal-content {
  display: flex;
  flex-direction: column;
  max-height: calc(var(--admin-interface-viewport-height) - 48px);
}
html[data-admin-interface-scale] .ant-modal-body {
  min-height: 0;
  max-height: calc(var(--admin-interface-viewport-height) - 160px) !important;
  overflow-y: auto !important;
}
</style>
