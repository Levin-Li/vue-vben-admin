<script setup lang="ts">
import type { ReportNumberFormat } from '../report-number-format';
import type { VisualStyle } from './options';

import { computed, ref, useId, watch } from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';

import { Tooltip } from 'ant-design-vue';

import { decimal, formatReportNumber } from '../report-number-format';
import { metricEase, metricReading } from './metric-reading';
import { playChartEffect, useChartSwitch } from './motion';
import { defaultDuration, roles } from './options';

const props = defineProps<{
  formats?: ReportNumberFormat[];
  rows: unknown[][];
  ruleIcon?: string;
  still?: boolean;
  visual: VisualStyle;
}>();
const v = computed(() => props.visual);
const kind = computed(() => v.value.kind || 'CARD');
const row = computed(() => (v.value.trend ? props.rows.at(-1) : props.rows[0]));
const raw = computed(() => row.value?.[0]);
const target = computed(() => Number(decimal(raw.value)));
const duration = computed(
  () => v.value.duration ?? defaultDuration(kind.value),
);
const icons = {
  money: 'lucide:banknote',
  orders: 'lucide:shopping-bag',
  users: 'lucide:users',
  trend: 'lucide:trending-up',
  target: 'lucide:target',
};
const id = `water-${useId().replaceAll(/[^a-z0-9-]/gi, '')}`;
const root = ref<HTMLElement>();
const switches = useChartSwitch();
const running = ref(false);
const progress = ref(1);
const from = ref(0);
const animated = computed(
  () => from.value * (1 - progress.value) + target.value * progress.value,
);
const ratio = computed(() => {
  const max = v.value.max ?? 100;
  const min = v.value.min ?? 0;
  return max > min
    ? Math.max(0, Math.min(1, (animated.value - min) / (max - min)))
    : 0;
});
const final = computed(() =>
  metricReading(raw.value, props.formats?.[0], v.value),
);
const places = computed(() =>
  Math.min(12, decimal(raw.value)?.split('.')[1]?.length ?? 0),
);
const body = computed(() => {
  if (progress.value === 1) return final.value.body;
  return metricReading(
    animated.value.toFixed(places.value),
    props.formats?.[0],
    v.value,
  ).body;
});
const comparison = computed(() =>
  roles(v.value)
    .slice(1)
    .map((name, i) => ({
      name: name.slice(0, 2),
      text: formatReportNumber(row.value?.[i + 1], props.formats?.[i + 1]).text,
    })),
);
const path = computed(() => {
  if (!v.value.trend || props.rows.length < 2) return '';
  const values = props.rows.map((r) => Number(decimal(r[0])));
  if (!values.every((n) => Number.isFinite(n))) return '';
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  return values
    .map(
      (n, i) =>
        `${(i ? 'L' : 'M') + ((i * 196) / (values.length - 1) + 2)} ${
          range ? 36 - (32 * (n - min)) / range : 20
        }`,
    )
    .join(' ');
});

watch(
  [
    root,
    switches,
    () => props.rows,
    target,
    () => JSON.stringify(v.value),
    () => props.still,
  ],
  ([el, tab, , to, config, still], old, cleanup) => {
    progress.value = 1;
    running.value = false;
    const switched = tab > 0 && (!old[0] || tab !== old[1]);
    const refresh =
      !!old[0] &&
      !switched &&
      config === old[4] &&
      Number.isFinite(old[3]) &&
      !old[5];
    const style = v.value;
    if (
      !el ||
      still ||
      style.enabled === false ||
      !Number.isFinite(to) ||
      (switched && style.onSwitch === false) ||
      (refresh && style.onRefresh === false) ||
      typeof requestAnimationFrame === 'undefined'
    )
      return;
    const delay = style.delay ?? 0;
    const custom = style.effect && style.effect !== 'AUTO';
    let effect: Animation | undefined;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const play = (initial: number) => {
      if (custom) {
        effect = playChartEffect(el, style, duration.value);
        if (style.loop && effect)
          timer = setTimeout(() => play(0), duration.value + delay + 600);
        return;
      }
      from.value = initial;
      progress.value = 0;
      const start = performance.now() + delay;
      function tick(now: number) {
        const p = Math.min(1, Math.max(0, (now - start) / duration.value));
        running.value = p > 0 && p < 1;
        progress.value = metricEase(p, style.easing);
        if (p < 1) frame = requestAnimationFrame(tick);
        else if (style.loop) timer = setTimeout(() => play(0), 600);
      }
      frame = requestAnimationFrame(tick);
    };
    play(refresh && old[3] !== to ? old[3] : 0);
    cleanup(() => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      effect?.cancel();
    });
  },
  { flush: 'post' },
);
</script>
<template>
  <div
    ref="root"
    class="kpi"
    :class="{ legacy: !v.kind }"
    :style="{
      '--ink': v.color || 'hsl(var(--primary))',
      '--duration': `${duration}ms`,
      '--accent': v.endColor || 'hsl(var(--success))',
    }"
    :data-visual="kind"
  >
    <template v-if="Number.isFinite(target)">
      <!-- 刻度和水位均使用独立 SVG 画布坐标，随容器等比缩放。 -->
      <svg
        aria-hidden="true"
        v-if="kind === 'RING' || kind === 'LIQUID' || kind === 'DIAL'"
        viewBox="0 0 200 200"
        class="instrument"
      >
        <circle
          v-if="kind !== 'DIAL'"
          cx="100"
          cy="100"
          r="86"
          fill="none"
          stroke="currentColor"
          opacity=".13"
          stroke-width="12"
        />
        <circle
          v-if="kind === 'RING'"
          cx="100"
          cy="100"
          r="86"
          stroke="var(--ink)"
          fill="none"
          stroke-width="12"
          stroke-linecap="round"
          pathLength="100"
          :stroke-dasharray="`${ratio * 100} 100`"
          transform="rotate(-90 100 100)"
        />
        <g v-if="kind === 'LIQUID'">
          <defs>
            <clipPath :id="id"><circle cx="100" cy="100" r="85" /></clipPath>
          </defs>
          <g :clip-path="`url(#${id})`">
            <g :transform="`translate(0 ${191 - 187 * ratio})`">
              <path
                :class="{ waves: running }"
                fill="var(--accent)"
                opacity=".62"
                d="M-100 0q25 -13 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0v210h-400Z"
              />
              <path
                :class="{ waves: running }"
                style="animation-direction: reverse"
                fill="var(--ink)"
                opacity=".35"
                d="M-100 4q25 12 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0v210h-400Z"
              />
            </g>
          </g>
        </g>
        <g v-if="kind === 'DIAL'">
          <path
            d="M22 145A90 90 0 1 1 178 145"
            stroke="var(--ink)"
            stroke-width="10"
            fill="none"
            opacity=".2"
          />
          <path
            d="M22 145A90 90 0 1 1 178 145"
            stroke="var(--ink)"
            stroke-width="10"
            fill="none"
            pathLength="100"
            :stroke-dasharray="`${ratio * 100} 100`"
          />
          <path
            v-for="n in 21"
            :key="n"
            d="M100 20V28"
            :transform="`rotate(${-120 + 12 * (n - 1)} 100 100)`"
            stroke="currentColor"
          />
          <path
            d="M96 100L100 34L104 100Z"
            :transform="`rotate(${-120 + 240 * ratio} 100 100)`"
            fill="var(--ink)"
          />
          <circle cx="100" cy="100" r="6" fill="var(--ink)" />
        </g>
      </svg>
      <!-- 读屏只播报真实值，避免把动画的逐帧插值误读为业务数据。 -->
      <span v-if="progress < 1" class="sr-only">
        {{ ruleIcon }}{{ final.text }}
      </span>
      <div
        :aria-hidden="progress < 1"
        class="reading"
        :class="{
          overlay: ['DIAL', 'RING', 'LIQUID'].includes(kind),
          dial: kind === 'DIAL',
        }"
      >
        <IconifyIcon v-if="v.icon" :icon="icons[v.icon]" aria-hidden="true" />
        <span v-if="ruleIcon">{{ ruleIcon }}</span>
        <span v-if="v.prefix">{{ v.prefix }}</span>
        <Tooltip :title="final.hint">
          <span
            v-if="kind === 'FLIP'"
            class="flip"
            :class="{ down: v.flipDirection === 'DOWN' }"
          >
            <span
              v-for="(char, i) in body"
              :key="i"
              :class="{ tile: /[0-9]/.test(char) }"
            >
              <i :key="char" :class="{ turn: running }">{{ char }}</i>
            </span>
          </span>
          <strong v-else>{{ body }}</strong>
        </Tooltip>
        <small v-if="final.unit || v.suffix">
          {{ final.unit }}{{ v.suffix }}
        </small>
      </div>
      <div v-if="kind === 'PROGRESS'" class="track">
        <div :style="{ width: `${ratio * 100}%` }"></div>
      </div>
      <div v-if="comparison.length > 0" class="comparisons">
        <span v-for="item in comparison" :key="item.name">
          {{ item.name }} {{ item.text }}
        </span>
      </div>
      <svg v-if="path" viewBox="0 0 200 40" class="trend" aria-label="指标趋势">
        <path
          :d="path"
          stroke="var(--accent)"
          stroke-width="2.5"
          fill="none"
          pathLength="1"
          :stroke-dasharray="`${progress} 1`"
        />
      </svg>
    </template>
    <span v-else>
      {{ ruleIcon }}{{ kind === 'CARD' ? final.text : '暂无有效指标' }}
    </span>
  </div>
</template>
<style scoped>
.kpi {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-items: center;
  gap: 0.75rem;
  min-height: 6rem;
  padding: 0.65rem 0;
  container-type: inline-size;
}
.instrument {
  grid-area: 1/1;
  width: min(100%, 14rem);
}
.reading {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  max-width: 100%;
  font-size: clamp(1.35rem, 10cqw, 2.6rem);
  font-variant-numeric: tabular-nums;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.overlay {
  grid-area: 1/1;
  font-size: clamp(0.9rem, 7cqw, 1.45rem);
  max-width: min(65%, 10rem);
}
[data-visual='LIQUID'] .overlay {
  color: hsl(var(--foreground));
  background: hsl(var(--card) / 0.85);
  border-radius: 0.5rem;
  padding: 0.125rem 0.375rem;
}
.dial {
  transform: translateY(min(23cqw, 3.25rem));
}
.reading small,
.reading > span:not(.flip) {
  font-size: 0.6em;
}
.legacy {
  display: block;
  min-height: 0;
  padding: 0;
}
.legacy .reading,
.legacy .reading > * {
  display: inline;
  color: inherit;
  font-size: inherit;
  font-weight: inherit;
}
.comparisons {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.5rem 1.25rem;
  font-size: 0.9rem;
  overflow-wrap: anywhere;
}
.trend {
  width: min(95%, 17rem);
}
.track {
  width: 90%;
  height: 0.9rem;
  border-radius: 1rem;
  background: hsl(var(--muted));
}
.track div {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--ink), var(--accent));
}
.flip {
  display: flex;
  gap: 0.1em;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
}
.tile {
  padding: 0.06em 0.15em;
  border-radius: 0.13em;
  color: hsl(var(--primary-foreground));
  background: linear-gradient(
    var(--ink) 49%,
    hsl(var(--foreground)) 50%,
    var(--ink) 52%
  );
  overflow: hidden;
}
.flip i {
  display: block;
  font-style: normal;
  font-weight: 700;
}
.tile .turn {
  animation: turn 0.09s ease-out;
}
.down .turn {
  animation-name: fall;
}
.waves {
  animation: wave var(--duration) linear;
}
@keyframes turn {
  from {
    transform: perspective(3em) translateY(28%) rotateX(-46deg);
  }
}
@keyframes fall {
  from {
    transform: perspective(3em) translateY(-28%) rotateX(46deg);
  }
}
@keyframes wave {
  to {
    transform: translateX(-50%);
  }
}
</style>
