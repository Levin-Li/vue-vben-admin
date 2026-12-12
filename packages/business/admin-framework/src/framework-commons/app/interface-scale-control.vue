<script setup lang="ts">
import type { InterfaceScale } from './interface-scale';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { message, Select } from 'ant-design-vue';

import {
  interfaceScaleStorageKey,
  readInterfaceScale,
  resolveInterfaceScale,
  saveInterfaceScale,
} from './interface-scale';

const props = defineProps<{ userId?: unknown }>();
const choice = ref<InterfaceScale>('auto');
const autoScale = ref(1);
const userKey = computed(() => interfaceScaleStorageKey(props.userId));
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
  const scale = resolveInterfaceScale(choice.value, width, height);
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
  if (choice.value !== 'auto') {
    scheduleUpdate();
    return;
  }
  if (resizeTimer !== undefined) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    resizeTimer = undefined;
    scheduleUpdate();
  }, 120);
}
function chooseScale(value: InterfaceScale) {
  choice.value = value;
  let saved = false;
  try {
    saved = saveInterfaceScale(window.localStorage, userKey.value, value);
  } catch {
    /* storage may be unavailable */
  }
  if (!saved) message.warning('无法保存界面大小，刷新后可能恢复默认');
  scheduleUpdate();
}
watch(
  userKey,
  (key) => {
    try {
      choice.value = readInterfaceScale(window.localStorage, key);
    } catch {
      choice.value = 'auto';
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
      :value="choice"
      aria-label="界面大小"
      style="width: 200px"
      :options="[
        { label: `自动 ${Math.round(autoScale * 100)}%`, value: 'auto' },
        { label: '不自动缩放（100%）', value: '1' },
        { label: '110%', value: '1.1' },
        { label: '120%', value: '1.2' },
        { label: '125%', value: '1.25' },
        { label: '150%', value: '1.5' },
      ]"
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
