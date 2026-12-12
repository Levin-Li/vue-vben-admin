<script setup lang="ts">
import type {
  InterfaceScale,
  InterfaceScaleMode,
  InterfaceScalePreference,
} from './interface-scale';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { message, Select } from 'ant-design-vue';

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
const scaleOptions = computed(() => {
  const values = availableInterfaceScales(autoScale.value);
  const selected = preference.value.custom;
  if (!values.includes(selected)) {
    values.push(selected);
    values.sort((a, b) => Number(a) - Number(b));
  }
  return values.map((value) => {
    const percent = Math.round(Number(value) * 100);
    const limited = Number(value) > autoScale.value;
    return {
      value,
      disabled: limited,
      label:
        limited && value === selected
          ? `${percent}%（当前 ${Math.round(currentScale.value * 100)}%）`
          : `${percent}%`,
    };
  });
});
const modeOptions = computed(() =>
  (['auto', 'off', 'custom'] as const).map((mode) => ({
    value: mode,
    label: `${{ auto: '自动', off: '不缩放', custom: '自定义' }[mode]}${preference.value.mode === mode ? `（当前 ${Math.round(currentScale.value * 100)}%）` : ''}`,
  })),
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
    <Select
      :value="preference.mode"
      aria-label="界面大小模式"
      :virtual="false"
      style="width: 200px"
      :options="modeOptions"
      @change="chooseMode"
    />
    <Select
      v-if="preference.mode === 'custom'"
      :value="preference.custom"
      aria-label="自定义比例"
      :virtual="false"
      style="width: 170px"
      :options="scaleOptions"
      @change="chooseScale"
    />
  </span>
</template>

<style>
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
