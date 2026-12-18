<script setup lang="ts">
import ReportPixels from './report-pixels.vue';
import type {
  ReportDimensionMode,
  ReportLayoutNode,
} from '../../api/report-definition-management-service';
import { InputNumber } from 'ant-design-vue';
import { changeHeight } from './report-size';
import { changeWidth, validSizing } from './report-responsive';

const props = defineProps<{ node: ReportLayoutNode; disabled?: boolean }>();
const modes = {
  AUTO: '自动',
  REM: '指定 REM',
  PERCENT: '百分比',
  FILL: '填满剩余空间',
};
function selectMode(event: Event, axis: 'width' | 'height') {
  const value = (event.target as HTMLSelectElement)
    .value as ReportDimensionMode;
  const node = props.node;
  if (props.disabled) return;
  if (axis === 'width') changeWidth(node, value);
  else if (node.type !== 'CHART') {
    const old = node.height;
    delete node.height;
    changeHeight(node, value);
    if (value === 'REM' && old) node.heightRem = old / 16;
  }
}
</script>
<template>
  <fieldset class="dimensions" :disabled="disabled">
    <template v-if="node.type !== 'CHART'">
      <label v-if="node.type === 'HORIZONTAL'"
        >排列方式
        <select
          aria-label="排列方式"
          :value="node.layoutMode ?? 'WEIGHT'"
          @change="
            node.layoutMode = ($event.target as HTMLSelectElement).value as
              | 'AUTO'
              | 'WEIGHT'
              | 'WRAP'
          "
        >
          <option value="WEIGHT">固定权重</option>
          <option value="AUTO">自动列数</option>
          <option value="WRAP">自动换行</option>
        </select>
      </label>
      <div v-if="node.type === 'HORIZONTAL'" class="rules">
        <strong>按容器宽度排列</strong>
        <div v-for="(rule, index) in node.breakpoints" :key="index">
          ≤
          <InputNumber
            v-model:value="rule.maxRem"
            aria-label="断点宽度"
            :min="1"
            :max="10000"
          />
          rem <ReportPixels :rem="rule.maxRem" />
          <InputNumber
            v-model:value="rule.columns"
            aria-label="断点列数"
            :min="1"
            :max="12"
            :precision="0"
          />
          列
          <button type="button" @click="node.breakpoints?.splice(index, 1)">
            移除
          </button>
        </div>
        <button
          type="button"
          :disabled="(node.breakpoints?.length || 0) >= 8"
          @click="
            (node.breakpoints ??= []).push({
              maxRem: 48 + 24 * (node.breakpoints?.length || 0),
              columns: (node.breakpoints?.length || 0) + 1,
            })
          "
        >
          ＋ 添加断点
        </button>
        <small>最小匹配宽度优先。1 列纵向堆叠，多列按顺序等分。</small>
      </div>
      <template
        v-if="
          node.type === 'HORIZONTAL' &&
          (node.layoutMode === 'AUTO' || node.layoutMode === 'WRAP')
        "
      >
        <label
          >最小列宽 (rem)<InputNumber
            v-model:value="node.minColumnWidthRem"
            aria-label="最小列宽"
            :min="0.1"
            :max="10000"
            placeholder="24" /><ReportPixels
            :rem="node.minColumnWidthRem ?? 24"
        /></label>
        <label
          >最大列数<InputNumber
            v-model:value="node.maxColumns"
            aria-label="最大列数"
            :min="1"
            :max="12"
            :precision="0"
            placeholder="4"
        /></label>
      </template>
      <label
        >水平间距 (rem)<InputNumber
          v-model:value="node.columnGapRem"
          aria-label="水平间距"
          :min="0"
          :max="16"
          :step="0.25"
          :placeholder="String((node.gap ?? 12) / 16)" /><ReportPixels
          :rem="node.columnGapRem ?? (node.gap ?? 12) / 16"
      /></label>
      <label
        >垂直间距 (rem)<InputNumber
          v-model:value="node.rowGapRem"
          aria-label="垂直间距"
          :min="0"
          :max="16"
          :step="0.25"
          :placeholder="String((node.gap ?? 12) / 16)" /><ReportPixels
          :rem="node.rowGapRem ?? (node.gap ?? 12) / 16"
      /></label>
    </template>
    <label
      >宽度模式<select
        aria-label="宽度模式"
        :value="
          node.widthMode ??
          (node.type !== 'CHART' && node.width ? 'REM' : 'AUTO')
        "
        @change="selectMode($event, 'width')"
      >
        <option v-for="(label, value) in modes" :key="value" :value="value">
          {{ label }}
        </option>
      </select></label
    >
    <label
      v-if="node.widthMode === 'REM' || (node.type !== 'CHART' && node.width)"
      >宽度 (rem)<InputNumber
        :value="
          node.widthRem ??
          (node.type !== 'CHART' && node.width ? node.width / 16 : undefined)
        "
        aria-label="布局宽度"
        :min="0.01"
        @change="
          (v) => {
            if (typeof v === 'number') {
              changeWidth(node, 'REM');
              node.widthRem = v;
            }
          }
        " /><ReportPixels
        :rem="
          node.widthRem ??
          (node.type !== 'CHART' && node.width ? node.width / 16 : undefined)
        "
    /></label>
    <label v-if="node.widthMode === 'PERCENT'"
      >宽度 (%)<InputNumber
        v-model:value="node.widthPercent"
        aria-label="宽度百分比"
        :min="0.01"
        :max="100"
    /></label>
    <label
      >最小宽度 (rem)<InputNumber
        v-model:value="node.minWidthRem"
        :min="0.01"
        aria-label="最小宽度"
        placeholder="不限" /><ReportPixels :rem="node.minWidthRem"
    /></label>
    <label
      >最大宽度 (rem)<InputNumber
        v-model:value="node.maxWidthRem"
        :min="0.01"
        aria-label="最大宽度"
        placeholder="不限" /><ReportPixels :rem="node.maxWidthRem"
    /></label>
    <template v-if="node.type !== 'CHART'">
      <label
        >高度模式<select
          aria-label="容器高度模式"
          :value="node.heightMode ?? (node.height ? 'REM' : 'AUTO')"
          @change="selectMode($event, 'height')"
        >
          <option v-for="(label, value) in modes" :key="value" :value="value">
            {{ label }}
          </option>
        </select></label
      >
      <label v-if="node.heightMode === 'REM' || node.height"
        >高度 (rem)<InputNumber
          :value="
            node.heightRem ?? (node.height ? node.height / 16 : undefined)
          "
          aria-label="布局高度"
          :min="0.01"
          @change="
            (v) => {
              if (node.type !== 'CHART' && typeof v === 'number') {
                delete node.height;
                node.heightMode = 'REM';
                node.heightRem = v;
              }
            }
          " /><ReportPixels
          :rem="node.heightRem ?? (node.height ? node.height / 16 : undefined)"
      /></label>
      <label v-if="node.heightMode === 'PERCENT'"
        >高度 (%)<InputNumber
          v-model:value="node.heightPercent"
          aria-label="容器高度百分比"
          :min="0.01"
          :max="100"
      /></label>
      <label
        >最小高度 (rem)<InputNumber
          v-model:value="node.minHeightRem"
          :min="0.01"
          aria-label="容器最小高度"
          placeholder="不限" /><ReportPixels :rem="node.minHeightRem"
      /></label>
      <label
        >最大高度 (rem)<InputNumber
          v-model:value="node.maxHeightRem"
          :min="0.01"
          aria-label="容器最大高度"
          placeholder="不限" /><ReportPixels :rem="node.maxHeightRem"
      /></label>
      <small v-if="['PERCENT', 'FILL'].includes(node.heightMode ?? '')"
        >父容器未指定高度时，按自动高度显示。</small
      >
    </template>
    <small v-if="!validSizing(node)" role="alert"
      >请填写有效尺寸，最小值不能超过最大值。</small
    >
  </fieldset>
</template>
<style scoped>
.dimensions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr));
  gap: 0.625rem;
  min-width: 0;
  width: min(26rem, 75vw);
  padding: 0.5rem 0;
}
.dimensions label {
  display: grid;
  gap: 0.25rem;
  min-width: 0;
  font-size: 0.8125rem;
}
.dimensions select,
.dimensions :deep(.ant-input-number) {
  width: 100%;
  min-width: 0;
}
.dimensions select {
  color: inherit;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 0.375rem;
  padding: 0.375rem;
}
.dimensions small {
  grid-column: 1/-1;
}
.dimensions [role='alert'] {
  color: hsl(var(--destructive));
}
.rules {
  grid-column: 1/-1;
  display: grid;
  gap: 0.4rem;
}
.rules > div {
  display: grid;
  grid-template-columns: auto 1fr auto 1fr auto auto;
  align-items: center;
  gap: 0.4rem;
}
.rules button {
  color: hsl(var(--primary));
  text-align: left;
}
</style>
