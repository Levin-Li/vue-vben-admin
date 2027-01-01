<script setup lang="ts">
import type { EchartsUIType } from '@vben/runtime/plugins/echarts';
import type { ReportNumberFormat } from '../report-number-format';
import type { VisualStyle } from './options';
import { computed, ref, watch } from 'vue';
import { EchartsUI, useEcharts } from '@vben/runtime/plugins/echarts';
import { kinds } from './options';
import { playChartEffect, useChartSwitch } from './motion';
import Metric from './metric.vue';
import SingleGroup from './single-group.vue';
import { visualOption } from './build';
const props = defineProps<{
  visual: VisualStyle;
  columns?: string[];
  rows: unknown[][];
  formats?: ReportNumberFormat[];
  height?: string;
  sample?: boolean;
  partial?: boolean;
  still?: boolean;
}>();
const holder = ref<EchartsUIType>();
const { renderEcharts, clearEcharts } = useEcharts(holder);
const switches = useChartSwitch();
const metric = computed(() => kinds[props.visual.kind!]?.[1] === '指标');
// 仅自动高度的地理图按容器增高。固定高度、打印和其他图表遵循既有尺寸。
const autoMap = computed(
  () =>
    (!props.height || props.height === '16.25rem') &&
    ['CHINA', 'GEO_HEAT', 'FLIGHT', 'RIPPLE'].includes(props.visual.kind!),
);
const error = ref('');
const rows = computed(() => {
  if (!props.sample) return props.rows;
  const k = props.visual.kind;
  if (k === 'SINGLE') return [];
  if (metric.value)
    return [
      [21, 2, 1],
      [56, 8, 4],
      [76, 11, -2],
    ];
  if (k === 'BOX')
    return [
      ['华东', 10, 28, 42, 59, 75],
      ['华南', 14, 21, 40, 52, 69],
      ['华北', 23, 35, 49, 64, 92],
    ];
  if (k === 'RANK')
    return [
      ['华南', 74],
      ['华北', 62],
      ['华东', 52],
      ['西南', 48],
      ['华中', 30],
    ];
  return [52, 30, 74, 48, 62].map((v, i) => {
    const label = ['华东', '华中', '华南', '西南', '华北'][i];
    if (k === 'CALENDAR')
      return [(props.visual.year || 2026) + '-0' + (i + 1) + '-13', v];
    if (['MATRIX', 'SUNBURST', 'SANKEY', 'NETWORK'].includes(k!))
      return [label, ['零售', '批发'][i % 2], v];
    return [label, v];
  });
});
watch(
  [
    holder,
    rows,
    () => JSON.stringify(props.visual),
    () => props.still,
    switches,
    () => props.partial,
    () => props.formats,
  ],
  ([el, values, config, still, tab], prev, cleanup) => {
    if (!el || metric.value) {
      clearEcharts();
      return;
    }
    let valid = true,
      timer: ReturnType<typeof setTimeout> | undefined,
      effect: Animation | undefined;
    cleanup(() => {
      valid = false;
      clearTimeout(timer);
      effect?.cancel();
    });
    const style = props.visual;
    const kind = style.kind!;
    const switched = tab > 0 && (!prev?.[0] || prev[4] !== tab);
    const update =
      !switched &&
      prev?.[0] === el &&
      prev?.[2] === config &&
      prev?.[3] === still;
    const delayedGeo = ['FLIGHT', 'RIPPLE'].includes(kind);
    const quiet =
      !!still ||
      (switched && style.onSwitch === false) ||
      (update && style.onRefresh === false) ||
      style.enabled === false;
    const draw = async (refresh = false, frozen = false) => {
      if (!valid) return;
      try {
        const current = {
          ...style,
          enabled: !quiet && !frozen,
          delay: delayedGeo ? 0 : style.delay,
        };
        const option = visualOption(
          current,
          values,
          false,
          refresh,
          props.formats,
        );
        error.value = '';
        const chart = await renderEcharts(
          option,
          !refresh || delayedGeo || kind === 'CHINA',
        );
        if (!valid || !chart || !option.animation) return;
        const duration = Number(option.animationDuration);
        const delay = Number(option.animationDelay);
        const auto = !style.effect || style.effect === 'AUTO';
        const fade =
          auto &&
          ['MATRIX', 'CALENDAR', 'CHINA', 'GEO_HEAT', 'NETWORK'].includes(kind);
        effect = playChartEffect(
          chart.getDom(),
          fade ? { ...current, effect: 'FADE' } : current,
          duration,
        );
        if (kind === 'RIPPLE' && style.loop === false)
          timer = setTimeout(
            () => draw(false, true),
            (style.rippleSpeed ?? 3) * 1000 + delay,
          );
        else if (style.loop && !['FLIGHT', 'RIPPLE'].includes(kind))
          timer = setTimeout(() => draw(), duration + delay + 900);
      } catch (e) {
        if (!valid) return;
        clearEcharts();
        error.value = e instanceof Error ? e.message : '无法展示图表';
      }
    };
    // 飞线与涟漪的特效独立于系列入场动画，必须在延迟结束后再启动。
    if (delayedGeo && !quiet && style.delay) {
      clearEcharts();
      error.value = '';
      timer = setTimeout(() => draw(update), style.delay);
    } else void draw(update);
  },
  { immediate: true, flush: 'post' },
);
</script>
<template>
  <div
    class="visual"
    :class="{ 'auto-map': autoMap }"
    :data-chart-kind="visual.kind"
  >
    <p v-if="partial && !sample" role="status">
      当前仅有部分数据，请缩小查询范围后展示完整图表
    </p>
    <SingleGroup
      v-else-if="visual.kind === 'SINGLE'"
      :columns="columns"
      :visual="visual"
      :rows="rows"
      :formats="formats"
      :sample="sample"
      :still="still"
    />
    <Metric
      v-else-if="metric"
      :visual="visual"
      :rows="rows"
      :formats="formats"
      :still="still"
    />
    <template v-else>
      <p v-if="error" role="status">{{ error }}</p>
      <EchartsUI
        v-show="!error"
        ref="holder"
        :height="autoMap ? 'clamp(16.25rem, 52cqw, 32rem)' : height || '17rem'"
        class="report-plot"
      />
    </template>
    <small
      v-if="
        !partial &&
        visual.kind === 'RANK' &&
        !error &&
        rows.length > (visual.limit ?? 10)
      "
      >仅展示前 {{ visual.limit ?? 10 }} 名</small
    >
  </div>
</template>

<style scoped>
.auto-map {
  container-type: inline-size;
}
</style>
