<script setup lang="ts">
import { viewportToLayout } from '@vben-core/foundation/shared/utils';

import 'go-captcha-vue/dist/style.css';

import {
  Click as GoCaptchaClick,
  Slide as GoCaptchaSlide,
} from 'go-captcha-vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Spin } from 'ant-design-vue';

import {
  encodeBehaviorCaptchaResult,
  isObstacleAvoidancePayload,
  resolveBehaviorCaptchaInstruction,
  resolveBehaviorCaptchaViewport,
  restoreBehaviorCaptchaPoint,
  type BehaviorCaptchaChallenge,
  type BehaviorCaptchaPathPayload,
  type BehaviorCaptchaPoint,
} from './behavior-captcha';

defineOptions({ name: 'BehaviorCaptcha' });

const props = defineProps<{
  challenge: BehaviorCaptchaChallenge | null;
  loading?: boolean;
}>();

const emit = defineEmits<{
  complete: [verifyCode: string];
  refresh: [];
}>();

type ClickDot = { index: number; key: number; x: number; y: number };
type TrackOperation = { t: number; type: string; x: number; y: number };

const pathStage = ref<HTMLElement>();
const captchaContainer = ref<HTMLElement>();
const pathShell = ref<HTMLElement>();
const startedAt = ref<number>();
const operations = ref<TrackOperation[]>([]);
const submitted = ref(false);
const dragging = ref(false);
const activePointerId = ref<number | null>(null);
const availableCaptchaWidth = ref(0);
let captchaResizeObserver: ResizeObserver | undefined;

const data = computed(() => {
  const payload = props.challenge?.payload || {};
  return {
    image: String(payload.image || ''),
    thumb: String(payload.thumb || ''),
  };
});

const isSlide = computed(() => props.challenge?.mode === 'SLIDE');
const instruction = computed(() =>
  resolveBehaviorCaptchaInstruction(props.challenge),
);
const pathPayload = computed<BehaviorCaptchaPathPayload | null>(() => {
  if (
    props.challenge?.mode === 'OBSTACLE_AVOIDANCE' &&
    isObstacleAvoidancePayload(props.challenge.payload)
  ) {
    return props.challenge.payload;
  }
  return null;
});
const isPath = computed(() => Boolean(pathPayload.value));
const sourceViewport = computed(() =>
  resolveBehaviorCaptchaViewport(props.challenge?.payload),
);
const renderedViewport = computed(() =>
  resolveBehaviorCaptchaViewport(
    props.challenge?.payload,
    availableCaptchaWidth.value,
  ),
);

const slideData = computed(() => {
  const payload = props.challenge?.payload || {};
  const scale = renderedViewport.value.scale;
  return {
    image: String(payload.image || ''),
    thumb: String(payload.thumb || ''),
    thumbHeight: (Number(payload.thumbHeight) || 72) * scale,
    thumbWidth: (Number(payload.thumbWidth) || 72) * scale,
    thumbX: (Number(payload.thumbX) || 0) * scale,
    thumbY: (Number(payload.thumbY) || 0) * scale,
  };
});

const config = computed(() => {
  const viewport = renderedViewport.value;
  return {
    buttonText: '确认',
    height: viewport.height,
    horizontalPadding: 0,
    showTheme: true,
    thumbHeight: 40,
    thumbWidth: 150,
    title: instruction.value,
    verticalPadding: 10,
    width: viewport.width,
  };
});

const pathViewBox = computed(() => {
  const payload = pathPayload.value;
  return payload ? `0 0 ${payload.width} ${payload.height}` : '0 0 0 0';
});

const pathPoints = computed(() =>
  operations.value
    .filter(
      (operation) =>
        Number.isFinite(operation.x) && Number.isFinite(operation.y),
    )
    .map((operation) => ({
      x: Math.round(operation.x),
      y: Math.round(operation.y),
    })),
);

const pathPolylinePoints = computed(() =>
  pathPoints.value.map((point) => `${point.x},${point.y}`).join(' '),
);

const currentBallPoint = computed<BehaviorCaptchaPoint | null>(() => {
  const payload = pathPayload.value;
  return pathPoints.value.at(-1) || payload?.start || null;
});

const pathStageStyle = computed(() => {
  const payload = pathPayload.value;
  if (!payload) {
    return {};
  }
  return {
    '--captcha-stage-height': `${renderedViewport.value.height}px`,
    '--captcha-stage-width': `${renderedViewport.value.width}px`,
    backgroundImage: payload.image ? `url("${payload.image}")` : undefined,
    height: `${renderedViewport.value.height}px`,
    width: `${renderedViewport.value.width}px`,
  } as Record<string, string | undefined>;
});

const ballStyle = computed(() => {
  const payload = pathPayload.value;
  const point = currentBallPoint.value;
  if (!payload || !point) {
    return {};
  }
  const scale = renderedViewport.value.scale;
  const diameter = payload.ballRadius * 2 * scale;
  return {
    height: `${diameter}px`,
    left: `${point.x * scale}px`,
    top: `${point.y * scale}px`,
    width: `${diameter}px`,
  };
});

function markerStyle(
  point: BehaviorCaptchaPoint,
  radius: number,
  labelOffset = radius + 14,
) {
  const scale = renderedViewport.value.scale;
  const diameter = radius * 2 * scale;
  return {
    '--marker-label-offset': `${labelOffset * scale}px`,
    height: `${diameter}px`,
    left: `${point.x * scale}px`,
    top: `${point.y * scale}px`,
    width: `${diameter}px`,
  } as Record<string, string>;
}

const startMarkerStyle = computed(() => {
  const payload = pathPayload.value;
  return payload ? markerStyle(payload.start, payload.ballRadius + 6) : {};
});

function begin() {
  startedAt.value ||= Date.now();
  return startedAt.value;
}

function updateAvailableCaptchaWidth() {
  const shell = pathShell.value;
  const container = shell ?? captchaContainer.value;
  if (!container) return;
  // 路径面板自带边框和内边距。clientWidth 已排除边框。
  const width =
    container.clientWidth ||
    viewportToLayout(container.getBoundingClientRect().width);
  const style = shell && getComputedStyle(shell);
  const inset = style
    ? (parseFloat(style.paddingLeft) || 0) +
      (parseFloat(style.paddingRight) || 0)
    : 2;
  availableCaptchaWidth.value = Math.max(0, width - inset);
}

function restoreDisplayPoint(point: BehaviorCaptchaPoint) {
  return restoreBehaviorCaptchaPoint(
    point,
    sourceViewport.value,
    renderedViewport.value,
  );
}

function clearPathListeners() {
  window.removeEventListener('pointermove', onPathPointerMove as EventListener);
  window.removeEventListener('pointerup', onPathPointerUp as EventListener);
  window.removeEventListener(
    'pointercancel',
    onPathPointerCancel as EventListener,
  );
}

function resetState() {
  clearPathListeners();
  activePointerId.value = null;
  dragging.value = false;
  startedAt.value = undefined;
  operations.value = [];
  submitted.value = false;
}

function submitAnswer(answer: unknown) {
  if (!props.challenge || submitted.value) {
    return false;
  }
  submitted.value = true;
  const start = begin();
  emit(
    'complete',
    encodeBehaviorCaptchaResult(props.challenge, answer, operations.value, {
      startTime: start,
    }),
  );
  return true;
}

function submitPoints(points: Array<{ x: number; y: number }>) {
  return points.length ? submitAnswer({ points }) : false;
}

function onClick(x: number, y: number) {
  if (props.loading || !props.challenge || submitted.value) {
    return;
  }
  const start = begin();
  const point = restoreDisplayPoint({ x, y });
  operations.value.push({
    t: Date.now() - start,
    type: 'click',
    ...point,
  });
  const requiredClicks = Number(props.challenge.payload?.requiredClicks) || 4;
  if (operations.value.length === requiredClicks) {
    submitPoints(operations.value.map(({ x, y }) => ({ x, y })));
  }
}

function onConfirm(dots: ClickDot[], reset: () => void) {
  if (props.loading || !props.challenge || !dots.length) {
    reset();
    return false;
  }
  const answerPoints = dots.map((dot) => restoreDisplayPoint(dot));
  if (operations.value.length !== answerPoints.length) {
    operations.value = answerPoints.map((point, index) => ({
      ...point,
      t: index * 200,
      type: 'click',
    }));
  }
  return submitPoints(answerPoints);
}

function onSlideMove(x: number, y: number) {
  if (props.loading || !props.challenge || submitted.value) {
    return;
  }
  const start = begin();
  const point = restoreDisplayPoint({ x, y });
  operations.value.push({
    t: Date.now() - start,
    type: 'click',
    ...point,
  });
}

function onSlideConfirm(point: { x: number; y: number }, reset: () => void) {
  if (props.loading || !props.challenge || submitted.value) {
    reset();
    return false;
  }
  const restoredPoint = restoreDisplayPoint(point);
  if (!operations.value.length) {
    onSlideMove(point.x, point.y);
  }
  return submitAnswer(restoredPoint);
}

function clampPathPoint(
  point: BehaviorCaptchaPoint,
  payload: BehaviorCaptchaPathPayload,
) {
  const padding = payload.ballRadius;
  return {
    x: Math.max(
      padding,
      Math.min(payload.width - padding, Math.round(point.x)),
    ),
    y: Math.max(
      padding,
      Math.min(payload.height - padding, Math.round(point.y)),
    ),
  };
}

function resolvePathPoint(event: MouseEvent | PointerEvent) {
  const payload = pathPayload.value;
  const rect = pathStage.value?.getBoundingClientRect();
  if (!payload || !rect) {
    return null;
  }
  const scaleX = payload.width / Math.max(rect.width, 1);
  const scaleY = payload.height / Math.max(rect.height, 1);
  return clampPathPoint(
    {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    },
    payload,
  );
}

function appendPathOperation(
  type: string,
  point: BehaviorCaptchaPoint,
  force = false,
) {
  const start = begin();
  const last = operations.value.at(-1);
  if (!force && last) {
    const distance = Math.hypot(point.x - last.x, point.y - last.y);
    if (type === last.type && distance < 2) {
      return;
    }
  }
  operations.value.push({
    t: Date.now() - start,
    type,
    x: point.x,
    y: point.y,
  });
}

function isActivePointer(event: MouseEvent | PointerEvent) {
  return (
    activePointerId.value == null ||
    !('pointerId' in event) ||
    event.pointerId === activePointerId.value
  );
}

function addPathListeners() {
  window.addEventListener('pointermove', onPathPointerMove as EventListener);
  window.addEventListener('pointerup', onPathPointerUp as EventListener);
  window.addEventListener(
    'pointercancel',
    onPathPointerCancel as EventListener,
  );
}

function startPathDrag(event: PointerEvent) {
  const payload = pathPayload.value;
  if (!payload || props.loading || !props.challenge || submitted.value) {
    return;
  }
  event.preventDefault();
  clearPathListeners();
  activePointerId.value = event.pointerId;
  dragging.value = true;
  startedAt.value = undefined;
  operations.value = [];
  appendPathOperation('down', payload.start, true);
  addPathListeners();
}

function onPathPointerMove(event: PointerEvent) {
  if (!dragging.value || !isActivePointer(event)) {
    return;
  }
  const point = resolvePathPoint(event);
  if (!point) {
    return;
  }
  appendPathOperation('move', point);
}

function submitPathTrack() {
  const payload = pathPayload.value;
  if (!payload) {
    return false;
  }
  const points = pathPoints.value;
  if (!points.length) {
    return false;
  }
  return submitAnswer({
    path: points,
    start: payload.start,
  });
}

function finishPathDrag(event: PointerEvent, type: 'cancel' | 'up') {
  const payload = pathPayload.value;
  if (!payload || !dragging.value || !isActivePointer(event)) {
    return;
  }
  const point = resolvePathPoint(event) || payload.start;
  appendPathOperation(type, point, true);
  clearPathListeners();
  activePointerId.value = null;
  dragging.value = false;
  if (type === 'up') {
    submitPathTrack();
    return;
  }
  startedAt.value = undefined;
  operations.value = [];
}

function onPathPointerUp(event: PointerEvent) {
  finishPathDrag(event, 'up');
}

function onPathPointerCancel(event: PointerEvent) {
  finishPathDrag(event, 'cancel');
}

const events = computed(() => ({
  click: onClick,
  confirm: onConfirm,
  refresh: () => emit('refresh'),
}));

const slideEvents = computed(() => ({
  confirm: onSlideConfirm,
  move: onSlideMove,
  refresh: () => emit('refresh'),
}));

watch(
  pathShell,
  (shell, old) => {
    if (old) captchaResizeObserver?.unobserve(old);
    if (shell) captchaResizeObserver?.observe(shell);
    updateAvailableCaptchaWidth();
  },
  { flush: 'post' },
);

watch(() => props.challenge?.challengeId, resetState, { immediate: true });

onBeforeUnmount(() => {
  clearPathListeners();
  captchaResizeObserver?.disconnect();
  window.removeEventListener('resize', updateAvailableCaptchaWidth);
});

onMounted(() => {
  updateAvailableCaptchaWidth();
  if (typeof ResizeObserver === 'undefined') {
    window.addEventListener('resize', updateAvailableCaptchaWidth);
    return;
  }
  captchaResizeObserver = new ResizeObserver(updateAvailableCaptchaWidth);
  if (captchaContainer.value) {
    captchaResizeObserver.observe(captchaContainer.value);
    if (pathShell.value) captchaResizeObserver.observe(pathShell.value);
  }
});
</script>

<template>
  <div
    ref="captchaContainer"
    class="behavior-captcha-card flex justify-center"
    :data-test="`captcha-mode-${challenge?.mode || 'UNSUPPORTED'}`"
  >
    <div class="behavior-captcha-stage relative min-h-[7.5rem] w-full min-w-0">
      <div
        v-if="loading || !challenge"
        class="behavior-captcha-loading absolute inset-0 z-10 flex items-center justify-center"
        data-test="behavior-captcha-loading"
      >
        <Spin size="large" />
      </div>
      <div
        v-if="challenge && isPath && pathPayload"
        ref="pathShell"
        class="behavior-captcha-path-shell border-border bg-card/95 flex flex-col gap-3 rounded-2xl border p-3 shadow-sm"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p
              class="text-foreground text-right text-sm font-medium"
              data-test="behavior-captcha-instruction"
            >
              {{ instruction }}
            </p>
          </div>
          <button
            class="behavior-captcha-path-refresh border-border bg-background/90 text-muted-foreground hover:border-primary/40 hover:text-primary inline-flex h-9 w-9 items-center justify-center rounded-full border transition disabled:cursor-not-allowed disabled:opacity-50"
            data-test="behavior-captcha-path-refresh"
            type="button"
            :disabled="loading"
            @click="emit('refresh')"
          >
            <span aria-hidden="true">↻</span>
          </button>
        </div>
        <div
          ref="pathStage"
          class="behavior-captcha-path-stage border-border bg-muted/70 relative overflow-hidden rounded-2xl border"
          data-test="behavior-captcha-path-stage"
          :style="pathStageStyle"
        >
          <div
            class="behavior-captcha-path-fallback absolute inset-0"
            :class="{ 'opacity-0': pathPayload.image }"
          />
          <div class="behavior-captcha-path-overlay absolute inset-0">
            <svg
              class="pointer-events-none absolute inset-0 z-10 h-full w-full"
              data-test="behavior-captcha-path-svg"
              :viewBox="pathViewBox"
            >
              <polyline
                v-if="pathPolylinePoints"
                class="behavior-captcha-path-track"
                data-test="behavior-captcha-path-track"
                :points="pathPolylinePoints"
              />
            </svg>

            <div
              class="behavior-captcha-marker behavior-captcha-start-marker"
              data-test="behavior-captcha-path-start"
              :style="startMarkerStyle"
            >
              <span>起</span>
            </div>

            <button
              class="behavior-captcha-ball"
              data-test="behavior-captcha-path-ball"
              type="button"
              aria-label="行为验证拖动球"
              :disabled="loading || submitted"
              :style="ballStyle"
              @pointerdown="startPathDrag"
            />
          </div>
        </div>
      </div>
      <GoCaptchaClick
        v-if="
          challenge &&
          !isSlide &&
          !isPath &&
          data.image &&
          (data.thumb || challenge.mode === 'IDIOM_CLICK')
        "
        :config="config"
        :data="data"
        :events="events"
      />
      <GoCaptchaSlide
        v-if="challenge && isSlide && slideData.image && slideData.thumb"
        :config="config"
        :data="slideData"
        :events="slideEvents"
      />
    </div>
  </div>
</template>

<style scoped>
:deep(.go-captcha.gc-theme) {
  border: 0;
}

:deep(.go-captcha .gc-header > span) {
  flex: 1 1 auto;
  min-width: 0;
  padding-inline-end: 0.5rem;
  font-size: 0.875rem;
  line-height: 1.5;
  white-space: normal;
  text-align: right;
}

:deep(.go-captcha .gc-body .gc-body-inner) {
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
}

:deep(.go-captcha .gc-body .gc-loading) {
  align-items: center;
  height: auto;
  inset: 0;
  justify-content: center;
  margin: 0;
  width: auto;
}

:deep(
  .behavior-captcha-card[data-test='captcha-mode-CLICK'] .go-captcha .gc-header
),
:deep(
  .behavior-captcha-card[data-test='captcha-mode-IDIOM_CLICK']
    .go-captcha
    .gc-header
) {
  height: 3.5rem;
}

:deep(
  .behavior-captcha-card[data-test='captcha-mode-CLICK']
    .go-captcha
    .gc-header
    img
),
:deep(
  .behavior-captcha-card[data-test='captcha-mode-CLICK']
    .go-captcha
    .gc-header
    img
) {
  flex: 0 0 auto;
  max-height: 3.5rem;
}

:deep(.gc-button-block) {
  display: none;
}

.behavior-captcha-path-stage {
  background-color: hsl(var(--muted));
  background-position: center;
  background-repeat: no-repeat;
  background-size: cover;
  touch-action: none;
}

.behavior-captcha-path-fallback {
  background:
    radial-gradient(
      circle at 20% 20%,
      hsl(var(--primary) / 0.18),
      transparent 32%
    ),
    radial-gradient(
      circle at 82% 18%,
      hsl(var(--success) / 0.15),
      transparent 28%
    ),
    linear-gradient(135deg, hsl(var(--muted)), hsl(var(--background)));
}

.behavior-captcha-path-track {
  fill: none;
  filter: drop-shadow(0 0 0.625rem rgb(255 255 255 / 0.28));
  stroke: rgb(255 255 255 / 0.95);
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 4;
}

.behavior-captcha-obstacle {
  align-items: center;
  color: rgb(255 255 255 / 0.92);
  display: inline-flex;
  font-family:
    var(--captcha-obstacle-font, 'Noto Sans SC'), 'PingFang SC',
    'Microsoft YaHei', 'Segoe UI Symbol', sans-serif;
  font-weight: 700;
  justify-content: center;
  pointer-events: none;
  position: absolute;
  text-align: center;
  text-shadow:
    0 1px 1px rgb(0 0 0 / 0.3),
    0 0 0.75rem rgb(255 255 255 / 0.22);
  user-select: none;
  z-index: 12;
}

.behavior-captcha-marker {
  align-items: center;
  border-radius: 624.9375rem;
  display: inline-flex;
  justify-content: center;
  pointer-events: none;
  position: absolute;
  transform: translate(-50%, -50%);
  user-select: none;
  z-index: 15;
}

.behavior-captcha-marker::after {
  background: rgb(15 23 42 / 0.72);
  border-radius: 624.9375rem;
  color: rgb(255 255 255 / 0.94);
  content: attr(data-label);
  font-size: 0.75rem;
  left: 50%;
  line-height: 1;
  padding: 0.25rem 0.5rem;
  position: absolute;
  top: var(--marker-label-offset);
  transform: translateX(-50%);
  white-space: nowrap;
}

.behavior-captcha-start-marker {
  background: hsl(var(--primary) / 0.16);
  border: 2px solid hsl(var(--primary));
  box-shadow: 0 0 0 6px hsl(var(--background) / 0.14);
  color: hsl(var(--primary-foreground, var(--foreground)));
}

.behavior-captcha-start-marker::after {
  content: '起点';
}

.behavior-captcha-start-marker span {
  color: hsl(var(--primary));
  font-size: 0.875rem;
  font-weight: 700;
}

.behavior-captcha-ball {
  background: radial-gradient(
    circle at 35% 35%,
    rgb(255 255 255),
    rgb(255 255 255 / 0.88) 55%,
    rgb(226 232 240 / 0.98)
  );
  border: 2px solid rgb(255 255 255 / 0.96);
  border-radius: 624.9375rem;
  box-shadow:
    0 0.5rem 1.5rem rgb(15 23 42 / 0.25),
    0 0 0 4px rgb(255 255 255 / 0.22);
  cursor: grab;
  position: absolute;
  touch-action: none;
  transform: translate(-50%, -50%);
  z-index: 18;
}

.behavior-captcha-ball:disabled {
  cursor: not-allowed;
}

.behavior-captcha-ball:active {
  cursor: grabbing;
}
</style>
