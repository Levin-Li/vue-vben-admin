<script setup lang="ts">
import { onMounted, ref } from 'vue';

import { $t } from '@vben/runtime/locales';

import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';
import {
  DESIGN_ROOT_SIZE,
  normalizeRemGrowth,
  normalizeRemMax,
  toFixedPx,
} from '@vben-core/foundation/shared/utils';

import { useMutationObserver, useWindowSize } from '@vueuse/core';

import PixelReference from '../pixel-reference.vue';

const percent = defineModel<number>('percent', { required: true });
const maxPx = defineModel<number>('maxPx', { required: true });
const rootSize = useEffectiveRootFontSize();
const { width, height } = useWindowSize();
const root = ref<HTMLElement>();
const active = ref(false);
function readMode() {
  active.value = !!root.value?.hasAttribute('data-admin-rem-adaptive');
}
onMounted(() => {
  root.value = document.documentElement;
  readMode();
});
useMutationObserver(root, readMode, {
  attributes: true,
  attributeFilter: ['data-admin-rem-adaptive'],
});

// 预览会改变抽屉宽度。一次拖动只使用按下时的视口坐标。
const drag = ref<{ id: number; rect: DOMRect }>();
function startDrag(event: PointerEvent) {
  if (!active.value || !event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  const slider = event.currentTarget as HTMLInputElement;
  slider.focus({ preventScroll: true });
  slider.setPointerCapture(event.pointerId);
  drag.value = { id: event.pointerId, rect: slider.getBoundingClientRect() };
  moveDrag(event);
}
function moveDrag(event: PointerEvent) {
  if (drag.value?.id !== event.pointerId) return;
  const { left, width } = drag.value.rect;
  percent.value = normalizeRemGrowth(((event.clientX - left) / width) * 100);
}
function endDrag(event: PointerEvent) {
  if (drag.value?.id === event.pointerId) drag.value = undefined;
}

function updateNumber(event: Event, limit = false) {
  const input = event.target as HTMLInputElement;
  if (limit) {
    maxPx.value = normalizeRemMax(input.valueAsNumber * DESIGN_ROOT_SIZE);
    if (event.type === 'change')
      input.value = String(maxPx.value / DESIGN_ROOT_SIZE || '');
  } else if (input.value || event.type === 'change') {
    percent.value = normalizeRemGrowth(input.valueAsNumber);
    input.value = String(percent.value);
  }
}
</script>

<template>
  <section class="grid min-w-0 gap-3 py-3">
    <h3 class="font-semibold">{{ $t('preferences.theme.remGrowth') }}</h3>
    <div class="flex items-center gap-2">
      <input
        v-model.number="percent"
        type="range"
        min="0"
        max="100"
        step="1"
        class="accent-primary min-w-0 flex-1 cursor-pointer touch-none"
        :class="{ 'opacity-0': drag }"
        @pointerdown="startDrag"
        @pointermove="moveDrag"
        @lostpointercapture="endDrag"
        :aria-label="$t('preferences.theme.remGrowth')"
      />
      <input
        type="number"
        min="0"
        max="100"
        step="1"
        :aria-label="$t('preferences.theme.remGrowth')"
        :value="percent"
        class="border-border bg-background h-9 w-20 rounded border px-2 tabular-nums"
        @input="updateNumber($event)"
        @change="updateNumber($event)"
      />
      <span>%</span>
    </div>
    <Teleport to="body">
      <input
        v-if="drag"
        type="range"
        aria-hidden="true"
        tabindex="-1"
        :value="percent"
        class="accent-primary pointer-events-none fixed z-[2147483647] m-0"
        :style="{
          left: toFixedPx(drag.rect.left),
          top: toFixedPx(drag.rect.top),
          width: toFixedPx(drag.rect.width),
          height: toFixedPx(drag.rect.height),
        }"
      />
    </Teleport>
    <label class="pref-length-row flex items-center gap-2">
      <span class="flex-1">{{ $t('preferences.theme.remMax') }}</span>
      <input
        type="number"
        min="0"
        step="any"
        :aria-label="$t('preferences.theme.remMax')"
        :placeholder="$t('preferences.theme.remUnlimited')"
        :value="maxPx / DESIGN_ROOT_SIZE || ''"
        class="border-border bg-background h-9 w-28 rounded border px-2 tabular-nums"
        @input="updateNumber($event, true)"
        @change="updateNumber($event, true)"
      />
      <span>rem</span>
      <PixelReference v-if="maxPx" :fixed-px="maxPx" />
    </label>
    <div class="flex flex-wrap justify-between gap-1 text-sm tabular-nums">
      <span>{{ width }} × {{ height }}</span>
      <span>
        {{ $t('preferences.theme.remEffective') }}
        {{ Number(rootSize.toFixed(2)) }}px
      </span>
    </div>
    <p class="text-muted-foreground text-xs">
      {{
        active
          ? $t('preferences.theme.remHelp')
          : $t('preferences.theme.remPaused')
      }}
    </p>
  </section>
</template>
