<script lang="ts" setup>
import type { StyleValue } from 'vue';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';

import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';
import { DESIGN_ROOT_SIZE, interfaceZoom } from '@vben-core/foundation/shared/utils';

import { Tooltip } from 'ant-design-vue';

interface FloatingPanelPosition {
  x: number;
  y: number;
}

interface Props {
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  defaultPlacement?:
    | 'bottom-center'
    | 'bottom-left'
    | 'bottom-right'
    | 'center'
    | 'top-center'
    | 'top-left'
    | 'top-right';
  disabled?: boolean;
  edgePadding?: number;
  initialPosition?: FloatingPanelPosition;
  name?: string;
  panelClass?: string;
  persist?: boolean;
  /** 仅记住尺寸，重新打开时回到默认位置。 */
  sizeOnly?: boolean;
  /** 默认位置跟随指定内容区，拖动后仍可使用整个窗口。 */
  placementAnchor?: string;
  placementGap?: number;
  placementIndex?: number;
  /** 启用边角缩放，尺寸以 rem 表示。 */
  resizeMinimum?: { height: number; width: number };
  storageKey?: string;
  top?: number;
  zIndex?: number | string;
}

const props = withDefaults(defineProps<Props>(), {
  collapsible: true,
  defaultCollapsed: false,
  defaultPlacement: 'top-center',
  disabled: false,
  edgePadding: 12,
  initialPosition: undefined,
  name: '',
  placementAnchor: '',
  resizeMinimum: undefined,
  storageKey: '',
  panelClass: '',
  placementGap: 16,
  placementIndex: 0,
  persist: true,
  top: 16,
  zIndex: 1000,
});

const emit = defineEmits<{
  move: [position: FloatingPanelPosition];
}>();

const panelRef = ref<HTMLElement | null>(null);
const isDragging = ref(false);
const isCollapsed = ref(props.defaultCollapsed);
const isHandleTooltipOpen = ref(false);
const hasUserPosition = ref(false);
const position = reactive<FloatingPanelPosition>({
  x: 0,
  y: 0,
});

let dragState: null | {
  moved: boolean;
  startLeft: number;
  startTop: number;
  startX: number;
  startY: number;
} = null;
let dragWindow: null | Window = null;
let removeWindowResizeListener: (() => void) | null = null;

// 边距是设计尺寸。指针、测量和已保存的 x/y 保持逻辑像素。
const rootSize = useEffectiveRootFontSize();
const designScale = computed(() => rootSize.value / DESIGN_ROOT_SIZE);
const edge = computed(() => props.edgePadding * designScale.value);
const gap = computed(() => props.placementGap * designScale.value);
const topInset = computed(() => props.top * designScale.value);
let preferredPosition: FloatingPanelPosition | null = null;

const panelStyle = computed<StyleValue>(() => ({
  borderRadius: 'var(--radius)',
  borderStyle: 'solid',
  borderWidth: '1px',
  boxShadow: 'var(--shadow-sm)',
  display: 'inline-flex',
  left: `${position.x}px`,
  minHeight: isCollapsed.value ? '0' : undefined,
  minWidth: isCollapsed.value ? '0' : undefined,
  // 靠边时固定定位的自动宽度会随 left 缩窄，拖动时保持内容的自然宽度。
  maxWidth: `calc(var(--admin-interface-viewport-width, 100vw) - ${2 * edge.value}px)`,
  position: 'fixed',
  top: `${position.y}px`,
  zIndex: props.zIndex,
}));

const handleName = computed(() => props.name || '浮动面板');

const handleActionLabel = computed(() => {
  if (props.disabled) {
    return '拖动已禁用';
  }
  if (!props.collapsible) return '按住可拖动';
  return isCollapsed.value
    ? '点击可展开，按住可拖动'
    : '点击可收缩，按住可拖动';
});

const handleLabel = computed(
  () => `${handleName.value}：${handleActionLabel.value}`,
);

const dragCursor = computed(() => (isDragging.value ? 'grabbing' : 'grab'));
const dragHandleStyle = computed<StyleValue>(() => ({
  alignItems: 'center',
  background: 'hsl(var(--background))',
  borderColor: 'hsl(var(--border))',
  borderRadius: '50%',
  borderStyle: 'solid',
  borderWidth: '1px',
  boxShadow: 'var(--shadow-sm)',
  color: 'hsl(var(--muted-foreground))',
  cursor: props.disabled ? 'default' : dragCursor.value,
  display: 'inline-flex',
  height: '1.375rem',
  justifyContent: 'center',
  left: props.resizeMinimum && !isCollapsed.value ? '0.75rem' : '-0.625rem',
  padding: '0',
  position: 'absolute',
  top: props.resizeMinimum && !isCollapsed.value ? '1rem' : '-0.625rem',
  touchAction: 'none',
  userSelect: 'none',
  width: '1.375rem',
}));

function getPanelWindow() {
  return panelRef.value?.ownerDocument?.defaultView || window;
}

// 尺寸独立存储，视口临时缩小时只限制显示，不覆盖偏好。
const sizeKey =
  props.persist && props.storageKey && props.resizeMinimum
    ? `${props.storageKey}:size`
    : '';
function applySize(width: number, height: number) {
  const style = panelRef.value?.style;
  if (!style || !props.resizeMinimum) return;
  style.setProperty(
    '--floating-width',
    `${Math.max(props.resizeMinimum.width, width)}rem`,
  );
  style.setProperty(
    '--floating-height',
    `${Math.max(props.resizeMinimum.height, height)}rem`,
  );
}

function restoreSize() {
  if (!sizeKey) return;
  try {
    const stored = JSON.parse(localStorage.getItem(sizeKey) || 'null');
    if (Number.isFinite(stored?.width) && Number.isFinite(stored?.height))
      applySize(stored.width, stored.height);
  } catch {
    // 存储不可用时使用组件默认尺寸。
  }
}

function resetSize() {
  panelRef.value?.style.removeProperty('--floating-width');
  panelRef.value?.style.removeProperty('--floating-height');
  try {
    if (sizeKey) localStorage.removeItem(sizeKey);
  } catch {
    // 仍允许在本页复位。
  }
  setPosition({ ...position }, true);
}

let resizing: null | {
  edge: string;
  height: number;
  id: number;
  left: number;
  rem: number;
  top: number;
  width: number;
  x: number;
  y: number;
  zoom: number;
} = null;

function startResize(event: PointerEvent, edge: string) {
  const panel = panelRef.value;
  if (!panel || resizing || dragState || event.button !== 0 || !event.isPrimary)
    return;
  const view = getPanelWindow();
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  resizing = {
    id: event.pointerId,
    edge,
    x: event.clientX,
    y: event.clientY,
    left: position.x,
    top: position.y,
    width: panel.offsetWidth,
    height: panel.offsetHeight,
    zoom: interfaceZoom(view),
    rem:
      Number.parseFloat(
        view.getComputedStyle(panel.ownerDocument.documentElement).fontSize,
      ) || 16,
  };
}

// 固定相对边，只将视觉位移换算一次，避免左边和上边拖动时窗口漂移。
function resize(event: PointerEvent) {
  const start = resizing;
  const minimum = props.resizeMinimum;
  if (!start || start.id !== event.pointerId || !minimum) return;
  const view = getPanelWindow();
  const west = start.edge.includes('w');
  const north = start.edge.includes('n');
  const dx = (event.clientX - start.x) / start.zoom;
  const dy = (event.clientY - start.y) / start.zoom;
  const maxWidth =
    (west
      ? start.left + start.width
      : view.innerWidth / start.zoom - start.left) - edge.value;
  const maxHeight =
    (north
      ? start.top + start.height
      : view.innerHeight / start.zoom - start.top) - edge.value;
  const horizontal = start.edge.includes('e') || west;
  const vertical = start.edge.includes('s') || north;
  const width = Math.min(
    maxWidth,
    Math.max(
      minimum.width * start.rem,
      start.width + (horizontal ? dx : 0) * (west ? -1 : 1),
    ),
  );
  const height = Math.min(
    maxHeight,
    Math.max(
      minimum.height * start.rem,
      start.height + (vertical ? dy : 0) * (north ? -1 : 1),
    ),
  );
  hasUserPosition.value = true;
  applySize(width / start.rem, height / start.rem);
  if (west) position.x = start.left + start.width - width;
  if (north) position.y = start.top + start.height - height;
}

function finishResize(event: PointerEvent) {
  if (resizing?.id !== event.pointerId) return;
  resizing = null;
  const style = panelRef.value?.style;
  if (!style || !style.getPropertyValue('--floating-width')) return;
  setPosition({ ...position }, true);
  if (!sizeKey) return;
  try {
    localStorage.setItem(
      sizeKey,
      JSON.stringify({
        width: Number.parseFloat(style.getPropertyValue('--floating-width')),
        height: Number.parseFloat(style.getPropertyValue('--floating-height')),
      }),
    );
  } catch {
    // 禁用存储时仍保留当前显示尺寸。
  }
}

function getStoredPosition() {
  if (props.sizeOnly || !props.persist || !props.storageKey || typeof window === 'undefined') {
    return null;
  }

  try {
    const parsed = JSON.parse(localStorage.getItem(props.storageKey) || '');
    if (
      parsed &&
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number'
    ) {
      return parsed as FloatingPanelPosition;
    }
  } catch {
    return null;
  }

  return null;
}

function getMeasuredPanelSize() {
  const panel = panelRef.value;
  return {
    height: panel?.offsetHeight || 0,
    width: panel?.offsetWidth || 0,
  };
}

function savePosition(nextPosition: FloatingPanelPosition) {
  if (props.sizeOnly || !props.persist || !props.storageKey || typeof window === 'undefined') {
    return;
  }

  // 禁用浏览器存储时，仍允许在当前页面移动。
  try {
    localStorage.setItem(props.storageKey, JSON.stringify(nextPosition));
  } catch {}
}

function clampPosition(
  nextPosition: FloatingPanelPosition,
  fallbackPanelHeight?: number,
) {
  const panelWindow = getPanelWindow();
  const boundaryWidth = panelWindow.innerWidth / interfaceZoom(panelWindow);
  const boundaryHeight = panelWindow.innerHeight / interfaceZoom(panelWindow);
  const panelSize = getMeasuredPanelSize();
  const panelWidth = panelSize.width;
  const panelHeight = fallbackPanelHeight ?? panelSize.height;
  const maxX = Math.max(
    edge.value,
    boundaryWidth - panelWidth - edge.value,
  );
  const maxY = Math.max(
    edge.value,
    boundaryHeight - panelHeight - edge.value,
  );

  return {
    x: Math.min(Math.max(edge.value, nextPosition.x), maxX),
    y: Math.min(Math.max(edge.value, nextPosition.y), maxY),
  };
}

function anchorElement() {
  return props.placementAnchor
    ? panelRef.value?.ownerDocument.querySelector(props.placementAnchor)
    : null;
}

function getDefaultPosition() {
  const panelWindow = getPanelWindow();
  const boundaryWidth = panelWindow.innerWidth / interfaceZoom(panelWindow);
  const boundaryHeight = panelWindow.innerHeight / interfaceZoom(panelWindow);
  const panelSize = getMeasuredPanelSize();
  const panelWidth = panelSize.width;
  const panelHeight = panelSize.height;
  const stackOffset = props.placementIndex * gap.value;
  // 锚点来自视口坐标，只在计算默认位置时换算为布局坐标。
  const anchor = anchorElement()?.getBoundingClientRect();
  const zoom = interfaceZoom(panelWindow);
  let x = (boundaryWidth - panelWidth) / 2 + stackOffset;
  if (props.defaultPlacement.endsWith('left')) {
    x = (anchor?.left ?? 0) / zoom + (anchor ? 2 : 1) * edge.value;
  } else if (props.defaultPlacement.endsWith('right')) {
    x = boundaryWidth - panelWidth - edge.value;
  }
  let y = topInset.value + stackOffset;
  if (props.defaultPlacement === 'center') {
    y = (boundaryHeight - panelHeight) / 2 + stackOffset;
  } else if (props.defaultPlacement.startsWith('bottom')) {
    y =
      (anchor?.height ? anchor.bottom / zoom : boundaryHeight) -
      panelHeight -
      edge.value -
      stackOffset;
  }

  return clampPosition(
    {
      x,
      y,
    },
    panelHeight,
  );
}

function setPosition(nextPosition: FloatingPanelPosition, persist = false) {
  const clamped = clampPosition(nextPosition);
  position.x = clamped.x;
  position.y = clamped.y;
  emit('move', clamped);

  if (persist) {
    preferredPosition = clamped;
    savePosition(clamped);
  }
}

function initPosition() {
  const storedPosition = getStoredPosition();
  const nextPosition =
    storedPosition || props.initialPosition || getDefaultPosition();

  preferredPosition = storedPosition || props.initialPosition || null;
  hasUserPosition.value = Boolean(preferredPosition);
  setPosition(nextPosition);
}

function handlePointerMove(event: PointerEvent) {
  if (!dragState) {
    return;
  }

  const deltaX = event.clientX - dragState.startX;
  const deltaY = event.clientY - dragState.startY;
  if (!dragState.moved && Math.abs(deltaX) < 3 && Math.abs(deltaY) < 3) {
    return;
  }

  isDragging.value = true;
  dragState.moved = true;
  setPosition(
    {
      x: dragState.startLeft + deltaX / interfaceZoom(getPanelWindow()),
      y: dragState.startTop + deltaY / interfaceZoom(getPanelWindow()),
    },
    false,
  );
  event.preventDefault();
}

function stopDrag() {
  const targetWindow = dragWindow || window;
  targetWindow.removeEventListener('pointermove', handlePointerMove);
  targetWindow.removeEventListener('pointerup', handlePointerUp);
  targetWindow.removeEventListener('pointercancel', handlePointerUp);
  dragWindow = null;
}

function handlePointerUp() {
  const shouldToggleCollapsed = props.collapsible && !dragState?.moved;
  dragState = null;
  hasUserPosition.value = true;
  isDragging.value = false;
  stopDrag();
  preferredPosition = { ...position };
  savePosition(preferredPosition);
  // 收起或展开会改变外框，等待实际尺寸更新后再限位。
  if (shouldToggleCollapsed) void nextTick(() => setPosition(preferredPosition || { ...position }));

  if (shouldToggleCollapsed) {
    isCollapsed.value = !isCollapsed.value;
  }
}

function handlePointerDown(event: PointerEvent) {
  if (resizing || props.disabled || event.button !== 0) {
    return;
  }

  isHandleTooltipOpen.value = false;
  dragState = {
    moved: false,
    startLeft: position.x,
    startTop: position.y,
    startX: event.clientX,
    startY: event.clientY,
  };

  dragWindow = getPanelWindow();
  dragWindow.addEventListener('pointermove', handlePointerMove);
  dragWindow.addEventListener('pointerup', handlePointerUp);
  dragWindow.addEventListener('pointercancel', handlePointerUp);
  event.preventDefault();
}

function handleTooltipOpenChange(open: boolean) {
  isHandleTooltipOpen.value = dragState || isDragging.value ? false : open;
}

function resetPosition() {
  hasUserPosition.value = false;
  setPosition(getDefaultPosition(), true);
}

onMounted(async () => {
  await nextTick();
  restoreSize();
  initPosition();
  const panelWindow = getPanelWindow();

  const handleWindowResize = () => {
    if (dragState || resizing) return;
    if (hasUserPosition.value) {
      setPosition(preferredPosition || { ...position });
      return;
    }

    setPosition(getDefaultPosition());
  };

  // 根字号、收展状态和异步内容也可能改变面板的尺寸。
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(handleWindowResize);
  if (panelRef.value) observer?.observe(panelRef.value);
  const anchor = anchorElement();
  if (anchor) observer?.observe(anchor);
  const stopSizing = watch([rootSize, edge, gap, topInset], handleWindowResize, {flush:'post'});
  panelWindow.addEventListener('resize', handleWindowResize);
  panelWindow.addEventListener(
    'admin-interface-scale-change',
    handleWindowResize,
  );
  removeWindowResizeListener = () => {
    stopSizing();
    observer?.disconnect();
    panelWindow.removeEventListener('resize', handleWindowResize);
    panelWindow.removeEventListener(
      'admin-interface-scale-change',
      handleWindowResize,
    );
  };
});

onBeforeUnmount(() => {
  stopDrag();
  removeWindowResizeListener?.();
});

defineExpose({
  resetPosition,
  setPosition,
});
</script>

<template>
  <div
    ref="panelRef"
    class="vben-draggable-floating-panel bg-card border-border text-foreground"
    :class="[
      panelClass,
      {
        'is-collapsed': isCollapsed,
        'is-disabled': disabled,
        'is-dragging': isDragging,
      },
    ]"
    :style="panelStyle"
  >
    <template v-if="resizeMinimum && !disabled && !isCollapsed">
      <span
        v-for="edge in ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']"
        :key="edge"
        class="floating-resize"
        :data-edge="edge"
        :style="{ cursor: `${edge}-resize` }"
        @pointerdown.prevent.stop="startResize($event, edge)"
        @pointermove="resize"
        @lostpointercapture="finishResize"
        @pointerup="finishResize"
        @pointercancel="finishResize"
        @dblclick.stop="edge === 'se' && resetSize()"
      ></span>
    </template>
    <Tooltip
      v-if="!disabled"
      :mouse-enter-delay="1.5"
      :mouse-leave-delay="0"
      :open="isHandleTooltipOpen"
      placement="right"
      @open-change="handleTooltipOpenChange"
    >
      <template #title>
        <div class="max-w-80">
          <div class="font-medium leading-5">{{ handleName }}</div>
          <div class="mt-0.5 text-xs leading-5 opacity-90">
            {{ handleActionLabel }}
          </div>
        </div>
      </template>
      <button
        :aria-label="handleLabel"
        :aria-pressed="isCollapsed"
        class="vben-draggable-floating-panel-handle"
        type="button"
        :style="dragHandleStyle"
        @pointerdown="handlePointerDown"
      >
        <IconifyIcon class="size-3.5" icon="lucide:grip" />
      </button>
    </Tooltip>
    <div v-show="!isCollapsed" class="vben-draggable-floating-panel-content">
      <slot></slot>
    </div>
  </div>
</template>

<style scoped>
.vben-draggable-floating-panel {
  position: fixed;
  display: inline-flex;
  width: max-content;
  border-width: 1px;
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
}

.vben-draggable-floating-panel.is-collapsed {
  width: 0;
  height: 0;
  padding: 0 !important;
  border-color: transparent;
  border-width: 0;
  background: transparent !important;
  box-shadow: none !important;
}

.vben-draggable-floating-panel-handle:hover {
  color: hsl(var(--foreground));
}

.vben-draggable-floating-panel.is-dragging
  .vben-draggable-floating-panel-handle {
  cursor: grabbing;
}
/* 边缘命中区避开窗口内的输入和滚动控件。 */
.floating-resize {
  position: absolute;
  z-index: 2;
  touch-action: none;
  user-select: none;
}
[data-edge='n'],
[data-edge='s'] {
  left: 0.75rem;
  right: 0.75rem;
  height: 0.5rem;
}
[data-edge='e'],
[data-edge='w'] {
  top: 0.75rem;
  bottom: 0.75rem;
  width: 0.5rem;
}
[data-edge^='n'] {
  top: -0.25rem;
}
[data-edge^='s'] {
  bottom: -0.25rem;
}
[data-edge$='w'] {
  left: -0.25rem;
}
[data-edge$='e'] {
  right: -0.25rem;
}
.floating-resize:not(
  [data-edge='n'],
  [data-edge='s'],
  [data-edge='w'],
  [data-edge='e']
) {
  width: 1.125rem;
  height: 1.125rem;
}
[data-edge='se']::after {
  content: '';
  position: absolute;
  inset: 0 0.625rem 0.625rem 0;
  border-right: 2px solid hsl(var(--muted-foreground));
  border-bottom: 2px solid hsl(var(--muted-foreground));
  border-radius: 0 0 0.25rem;
}
</style>
