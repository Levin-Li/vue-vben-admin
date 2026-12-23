<script setup lang="ts">
import type {
  InterfaceScale,
  InterfaceScalePreference,
} from './interface-scale';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { message, Popover, Select, Slider } from 'ant-design-vue';

import {
  availableInterfaceScales,
  customScaleLimit,
  interfaceScaleStorageKey,
  readInterfaceScalePreference,
  resolveInterfaceScale,
  saveInterfaceScalePreference,
} from './interface-scale';
import { useSelectViewport } from '../shared/select-viewport';

const selectViewport = useSelectViewport();

const props = defineProps<{
  menuTarget?: HTMLElement | null;
  userId?: unknown;
}>();
// 菜单关闭后继续处理窗口变化，只卸载交互控件。
const popupContainer = computed(() => {
  const target = props.menuTarget;
  return target ? () => target : undefined;
});
const preference = ref<InterfaceScalePreference>({ mode: 'off', custom: '1' });
const autoScale = ref(1);
const customLimit = ref(1);
const currentScale = ref(1);
const userKey = computed(() => interfaceScaleStorageKey(props.userId));
const sliderOpen = ref(false);
const sliderIndex = ref(0);
watch(
  () => props.menuTarget,
  () => {
    sliderOpen.value = false;
    draftPercent.value = undefined;
  },
);
let sliderPointer = false;
const scaleValues = computed(() => {
  const values = availableInterfaceScales(customLimit.value);
  const selected = preference.value.custom;
  if (Number(selected) <= customLimit.value && !values.includes(selected)) {
    values.push(selected);
    values.sort((a, b) => Number(a) - Number(b));
  }
  return values;
});
const sliderPercent = computed(() =>
  Math.round(Number(scaleValues.value[sliderIndex.value] || '1') * 100),
);
function syncSlider() {
  const effective = Math.min(
    Number(preference.value.custom),
    customLimit.value,
  );
  const index = scaleValues.value.findIndex(
    (value) => Number(value) >= effective,
  );
  sliderIndex.value = index === -1 ? scaleValues.value.length - 1 : index;
}
function onControlKey(event: KeyboardEvent) {
  // 收起选项后，下一次 Escape 交给头像菜单。
  if (
    event.key === 'Escape' &&
    (event.target as HTMLElement).getAttribute('aria-expanded') !== 'true'
  )
    return;
  event.stopPropagation();
}
function onModeSelect(mode: unknown) {
  draftPercent.value = undefined;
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
// 弹层定位时可能重渲染，保留正在输入的值，提交时再应用倍率。
const draftPercent = ref<string>();
function commitPercent(event: Event) {
  if (draftPercent.value === undefined) return;
  draftPercent.value = undefined;
  const input = event.target as HTMLInputElement;
  if (!Number.isFinite(input.valueAsNumber)) {
    input.value = String(sliderPercent.value);
    return;
  }
  const percent = Math.min(
    Math.round(customLimit.value * 100),
    Math.max(100, Math.round(input.valueAsNumber)),
  );
  input.value = String(percent);
  chooseScale(String(percent / 100) as InterfaceScale);
  syncSlider();
}
function onSliderKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement && event.key !== 'Escape')
    return;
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
      draftPercent.value = undefined;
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
watch(customLimit, () => {
  if (sliderOpen.value) syncSlider();
});
const modeOptions = computed(() =>
  (['off', 'auto', 'custom'] as const).map((mode) => {
    const selected = preference.value.mode === mode;
    let value = 1;
    if (mode === 'auto') value = autoScale.value;
    else if (mode === 'custom')
      value = Math.min(Number(preference.value.custom), customLimit.value);
    const percent = selected ? currentScale.value : value;
    const suffix = mode === 'off' ? '' : `（${Math.round(percent * 100)}%）`;
    return {
      value: mode,
      label: `${{ auto: '界面自动缩放', off: '界面不缩放', custom: '界面自定义缩放' }[mode]}${suffix}`,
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
  customLimit.value = customScaleLimit(width, height);
  const nextAuto = resolveInterfaceScale('auto', width, height);
  if (autoScale.value !== nextAuto) autoScale.value = nextAuto;
  let requested: InterfaceScale = 'auto';
  if (preference.value.mode === 'off') requested = '1';
  if (preference.value.mode === 'custom') requested = preference.value.custom;
  const scale = resolveInterfaceScale(requested, width, height);
  if (currentScale.value !== scale) currentScale.value = scale;
  const root = document.documentElement;
  if (root.dataset.adminScaleChoice !== requested)
    root.dataset.adminScaleChoice = requested;
  // 即使生效倍率都是 100%，自定义和自动也不能叠加根字号增长。
  const adaptive = preference.value.mode === 'off';
  const modeChanged = root.hasAttribute('data-admin-rem-adaptive') !== adaptive;
  if (modeChanged) root.toggleAttribute('data-admin-rem-adaptive', adaptive);
  const changed = scale !== lastScale;
  if (changed) {
    lastScale = scale;
    root.style.setProperty('zoom', String(scale));
    root.style.setProperty('--admin-interface-scale', String(scale));
    root.toggleAttribute('data-admin-interface-scale', scale !== 1);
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
  } else if (lastLogicalWidth !== undefined) {
    root.style.removeProperty('--admin-interface-viewport-width');
    root.style.removeProperty('--admin-interface-viewport-height');
    lastLogicalHeight = lastLogicalWidth = undefined;
  }
  if (changed || modeChanged)
    window.dispatchEvent(new Event('admin-interface-scale-change'));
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
  if (!saved) message.warning('无法保存界面缩放，刷新后可能恢复默认');
  scheduleUpdate();
}
function chooseMode(mode: unknown) {
  if (mode !== 'auto' && mode !== 'custom' && mode !== 'off') return;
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
      preference.value = { mode: 'off', custom: '1' };
    }
    scheduleUpdate();
  },
  { immediate: true },
);
onMounted(() => window.addEventListener('resize', onResize));
onBeforeUnmount(() => {
  delete document.documentElement.dataset.adminScaleChoice;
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
  document.documentElement.removeAttribute('data-admin-rem-adaptive');
  delete document.documentElement.dataset.adminInterfaceScale;
});
</script>

<template>
  <Teleport
    v-if="menuTarget !== null"
    :disabled="!menuTarget"
    :to="menuTarget || 'body'"
  >
    <span
      class="flex items-center gap-1"
      aria-label="界面缩放"
      @keydown="onControlKey"
    >
      <Popover
        :get-popup-container="popupContainer"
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
            <label class="flex items-center gap-2 text-sm">
              输入比例
              <input
                class="bg-background min-w-0 flex-1 rounded border px-2 py-1"
                type="number"
                min="100"
                :max="Math.round(customLimit * 100)"
                :value="draftPercent ?? sliderPercent"
                aria-label="自定义百分比"
                @input="
                  draftPercent = ($event.target as HTMLInputElement).value
                "
                @blur="commitPercent"
                @keydown.enter.prevent="
                  ($event.target as HTMLInputElement).blur()
                "
              />
              %
            </label>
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
          v-bind="selectViewport.select"
          :get-popup-container="popupContainer"
          :value="preference.mode"
          aria-label="界面缩放模式"
          class="interface-scale-select"
          :class="{ 'interface-scale-percent': preference.mode !== 'off' }"
          :dropdown-match-select-width="false"
          :virtual="false"
          :style="{ width: menuTarget ? '100%' : '10.625rem' }"
          :options="modeOptions"
          @change="chooseMode"
          @select="onModeSelect"
        />
      </Popover>
    </span>
  </Teleport>
</template>

<style>
.interface-scale-slider {
  width: 13.75rem;
  max-width: calc(100vw - 4rem);
}
.interface-scale-slider-heading {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
}
.interface-scale-select.ant-select-single .ant-select-selector {
  padding-inline: 0.375rem;
}
.interface-scale-select.ant-select-single.ant-select-show-arrow
  .ant-select-selection-item {
  padding-inline-end: 0.875rem;
}
.interface-scale-select.interface-scale-percent .ant-select-selection-item {
  font-size: 0.75rem !important;
  letter-spacing: -0.025em;
}
.interface-scale-select.ant-select .ant-select-arrow {
  inset-inline-end: 0.25rem;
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
  max-width: max(0px, calc(var(--admin-interface-viewport-width) - 2rem));
}
html[data-admin-interface-scale]
  .ant-picker-dropdown
  .ant-picker-panel-container {
  max-height: max(0px, calc(var(--admin-interface-viewport-height) - 6rem));
  overflow: auto !important;
}
/* CSS 缩放不会改变 vw/vh；仅对统一弹窗容器补偿视口，不修改业务组件。 */
html:is([data-admin-interface-scale], [data-admin-rem-adaptive]) .ant-modal {
  max-width: calc(var(--admin-interface-viewport-width, 100vw) - 2rem);
  top: min(6.25rem, calc(var(--admin-interface-viewport-height, 100vh) * 0.04));
}
html:is([data-admin-interface-scale], [data-admin-rem-adaptive])
  .ant-modal-content {
  display: flex;
  flex-direction: column;
  max-height: calc(var(--admin-interface-viewport-height, 100vh) - 3rem);
}
html:is([data-admin-interface-scale], [data-admin-rem-adaptive])
  .ant-modal-body {
  min-height: 0;
  max-height: max(
    4rem,
    calc(var(--admin-interface-viewport-height, 100vh) - 10rem)
  ) !important;
  overflow-y: auto !important;
}
/* Drawer 的内联 vw 和固定高度也需以缩放后的可用空间为上限。 */
html[data-admin-interface-scale] .ant-drawer-content-wrapper {
  max-width: var(--admin-interface-viewport-width);
  max-height: var(--admin-interface-viewport-height);
}
</style>
