<script setup lang="ts">
import type { ReportNumberFormat } from '../report-number-format';
import type { VisualStyle } from './options';

import { computed } from 'vue';

import Metric from './metric.vue';
import MetricCorner from './metric-corner.vue';
import { singleItems } from './options';

const props = defineProps<{
  columns?: string[];
  formats?: ReportNumberFormat[];
  rows: unknown[][];
  sample?: boolean;
  still?: boolean;
  visual: VisualStyle;
}>();

// 样本完全独立于真实查询。仪表类使用其量程内的示例，便于观察填充方向。
const examples = [86, 64, 73, 91, 58, 82, 67, 79];
const regions = ['华东', '华南', '华北', '华中', '西南', '西北', '东北'];
function exampleValue(index: number) {
  const display = props.visual.displays?.[index] ?? 'CARD';
  const n = examples[index % examples.length] ?? 76;
  return ['CARD', 'FLIP', 'NUMBER'].includes(display) ? n * 100 + 28 : n;
}
const group = computed(() => {
  const { visual, sample } = props;
  const positions = visual.displays?.length || 3;
  const sampleWidth = visual.byRow ? 2 : positions;
  const count = sample ? sampleWidth : (props.rows[0]?.length ?? 0);
  const columns = props.columns?.length
    ? props.columns
    : Array.from({ length: count }, (_, i) => `指标 ${i + 1}`);
  let rows = props.rows;
  if (sample) {
    rows = visual.byRow
      ? Array.from({ length: positions }, (_, index) => [
          regions[index] ?? `地区 ${index + 1}`,
          exampleValue(index),
        ])
      : (visual.trend ? [0.42, 0.56, 0.48, 0.76, 0.61, 0.86, 0.8, 1] : [1]).map(
          (factor) =>
            columns.map((_, i) => Math.round(factor * exampleValue(i))),
        );
  }
  const items = singleItems(visual, columns, rows, props.formats).map(
    (item) => ({
      ...item,
      display: visual.displays?.[item.index] ?? 'CARD',
    }),
  );
  if (visual.byRow && columns.length !== 2)
    return {
      items: [],
      message: '按记录展示需要两个字段，第一列为标题，第二列为值',
    };
  if (rows.length === 0) return { items: [], message: '暂无可展示的指标' };
  if (items.length === 0) {
    const size = visual.byRow ? rows.length : columns.length;
    const hidden =
      visual.displays?.slice(0, size).filter((display) => display === 'HIDDEN')
        .length === size;
    if (hidden) return { items, message: '全部指标已隐藏' };
    if (visual.byRow)
      return {
        items,
        message: '请检查每条记录，第一列标题不能为空，第二列为值',
      };
    return { items, message: '查询结果与指标列数不一致' };
  }
  return { items, message: '' };
});
</script>
<template>
  <div class="single-group">
    <section
      v-for="item in group.items"
      :key="item.index"
      :data-display="item.display"
      :aria-label="item.title"
      :style="{ '--tone': item.visual.color, '--glow': item.visual.endColor }"
    >
      <MetricCorner v-if="!item.visual.trend && ['CARD','DIAL','GAUGE','NUMBER'].includes(item.display)" :ink="item.visual.color" :seed="item.title+item.index"/>
      <header>{{ item.title }}</header>
      <Metric
        :visual="item.visual"
        :display="item.display"
        :rows="item.rows"
        :formats="item.formats"
        :still="still"
      />
    </section>
    <span v-if="group.message" role="status" class="empty">{{
      group.message
    }}</span>
  </div>
</template>

<style scoped>
.single-group {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: 0.875rem;
  min-width: 0;
}
section {
  isolation:isolate;
  position:relative;
  display: grid;
  grid-template-rows: auto 1fr;
  gap: 0.375rem;
  min-width: 0;
  padding: 1rem;
  border-radius: 1rem;
  background:
    radial-gradient(
      ellipse at 100% 0%,
      color-mix(in srgb, var(--glow) 10%, transparent),
      transparent 65%
    ),
    hsl(var(--card));
  border: 1px solid color-mix(in srgb, var(--tone) 14%, hsl(var(--border)));
  box-shadow: 0 0.25rem 0.875rem -0.5rem
    color-mix(in srgb, var(--tone) 22%, transparent);
}
header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.9375rem;
  line-height: 1.4;
  font-weight: 600;
  color: color-mix(in srgb, hsl(var(--foreground)) 75%, var(--tone));
  overflow-wrap: anywhere;
}
header::before {
  content: '';
  flex: none;
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--glow), var(--tone));
  box-shadow: 0 0 0 0.1875rem color-mix(in srgb, var(--tone) 10%, transparent);
}
[data-display='CARD'] {
  background:
    radial-gradient(
      ellipse at 100% 0%,
      color-mix(in srgb, var(--glow) 17%, transparent),
      transparent 70%
    ),
    linear-gradient(
      135deg,
      color-mix(in srgb, var(--tone) 10%, hsl(var(--card))),
      hsl(var(--card))
    );
}
[data-display='NUMBER'] {
  background: transparent;
  border-color: transparent;
  box-shadow: none;
}
.empty {
  color: hsl(var(--muted-foreground));
  text-align: center;
  padding: 1rem;
}
</style>
