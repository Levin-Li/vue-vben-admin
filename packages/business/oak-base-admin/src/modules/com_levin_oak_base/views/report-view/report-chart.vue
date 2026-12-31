<script setup lang="ts">
import { isExtendedPlot } from '../report-center/report-plot-modes';
import { extendedError } from './report-extended-chart';
import type { ReportPieStyle } from '../../api/report-definition-management-service';
import { chartOption,safeLabel } from './report-chart-option';
import type { EchartsUIType } from '@vben/runtime/plugins/echarts';

import type { ReportNumberFormat } from './report-number-format';
import type { MultidimensionalChartResult } from './report-multidimensional-chart';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { EchartsUI, useEcharts } from '@vben/runtime/plugins/echarts';

import { categoryLabel, chartData } from './report-chart';
import { multidimensionalChartData, percentageSeries } from './report-multidimensional-chart';
import { formatReportNumber } from './report-number-format';

const props = withDefaults(
  defineProps<{
    paints?:import('../report-center/report-formats').Paint[][];
    columns: string[];
    dimensionCount?: number;
    formats?: ReportNumberFormat[];
    height?: string;
    aspectRatio?: number;
    referenceLine?: number;
    plotMode?: import('../../api/report-definition-management-service').ReportComponent['plotMode'];
    pieStyle?: ReportPieStyle;
    rows: unknown[][];
    cells?: Record<string,string>[];
    partial?: boolean;
    type: 'BAR' | 'LINE' | 'PIE';
  }>(),
  { height: '16.25rem', formats: () => [], dimensionCount: 1 },
);
const emit=defineEmits<{pieChange:[number];pick:[row:unknown[]]}>();
function pick(event:unknown) {
  const picked=event as {componentType:string;dataIndex:number;seriesIndex:number;data?:{categoryIndex?:number;metricIndex?:number;rowIndex?:number}};
  const dataIndex=picked.data?.categoryIndex??picked.data?.rowIndex??picked.dataIndex;
  const seriesIndex=picked.data?.metricIndex??picked.seriesIndex;
  const componentType=picked.componentType;
  if(componentType!=='series'||!Number.isInteger(dataIndex))return;
  const multi=multiData.value;
  if(multi && 'error' in multi)return;
  const series=multi?.series[seriesIndex];
  const row=multi ? props.rows.find(values=>series &&
    categoryLabel(values[0])===multi.categories[dataIndex] &&
    JSON.stringify([values.slice(1,props.dimensionCount),series.metricIndex])===series.key) : props.rows[dataIndex];
  if(row)emit('pick',row);
}
// ECharts 需要布局像素。测量实际挂载文档内的 1rem，独立预览窗口不借用主窗口字号。
const remProbe = ref<HTMLElement>();
const rootSize = ref(16);
let fontObserver: ResizeObserver | undefined;
onMounted(() => {
  const Observer = remProbe.value?.ownerDocument.defaultView?.ResizeObserver;
  if (!remProbe.value || !Observer) return;
  fontObserver = new Observer(([entry]) => {
    if (entry && entry.contentRect.width > 0) rootSize.value = entry.contentRect.width;
  });
  fontObserver.observe(remProbe.value);
});
const chartRef = ref<EchartsUIType>();
// 紧凑高度减少刻度数量，避免最小绘图区的纵轴标签重叠。
const plotHeight = ref(0);
const plotWidth = ref(0);
watch(chartRef, (target, _, cleanup) => {
  const element = (target as { $el?: HTMLElement } | undefined)?.$el;
  const view = element?.ownerDocument.defaultView;
  if (!element || !view?.ResizeObserver) return;
  // 跨窗口 Teleport 时主窗口的尺寸监听不会随预览窗口重排。
  const observer = new view.ResizeObserver(([entry]) => {
    if (!entry || !entry.contentRect.height || !entry.contentRect.width) return;
    plotHeight.value = entry.contentRect.height;
    plotWidth.value = entry.contentRect.width;
    if (view !== window) resize();
  });
  observer.observe(element);
  cleanup(() => observer.disconnect());
}, { flush: 'post' });
const { renderEcharts, clearEcharts, resize, getChartInstance } = useEcharts(chartRef);
const pieMetric = ref(1);
watch(pieMetric,value=>emit('pieChange',value),{immediate:true});
watch(() => [props.type, props.columns] as const, () => { pieMetric.value = 1; });
const multiData = computed<MultidimensionalChartResult | undefined>(() => props.type !== 'PIE' && props.dimensionCount > 1
  ? multidimensionalChartData(props.columns, props.rows, props.dimensionCount) : undefined);
const originalData = computed<{ error: string } | { categories: string[]; series: Array<Array<null | number>> }>(() => {
  if (multiData.value) {
    if ('error' in multiData.value) return multiData.value;
    return { categories: multiData.value.categories, series: multiData.value.series.map((item) => item.values) };
  }
  const result = props.type === 'PIE'
    ? chartData('PIE', [props.columns[0] || '', props.columns[pieMetric.value] || ''],
      props.rows.map((row) => row.length === props.columns.length ? [row[0], row[pieMetric.value]] : []))
    : chartData(props.type, props.columns, props.rows);
  return 'error' in result ? { error: result.error || '图表数据不可用' } : result;
});
// 图形只使用完整分类及数据库返回的百分比。鼠标提示保留原始值。
const data=computed(()=>{
  if(props.partial)return {error:'图表需要完整分类，请缩小筛选范围或明确选择前几名'};
  const raw=originalData.value;
  if('error' in raw)return raw;
  if((props.plotMode==='COMBO'||props.plotMode==='DUAL')&&props.columns.length-props.dimensionCount<2)
    return {error:'柱线组合至少需要两个指标'};
  if(isExtendedPlot(props.plotMode)){
    if(props.plotMode==='HEATMAP'&&props.columns.length-props.dimensionCount!==1)return {error:'热力图需要一个指标'};
    const error=extendedError(props.plotMode,raw,props.dimensionCount);
    if(error)return {error};
  }
  if(props.plotMode!=='PERCENT')return raw;
  if(raw.series.some(values=>values.some(v=>v!=null&&v<0)))return {error:'百分比堆叠需要非负指标'};
  const metrics=props.columns.slice(props.dimensionCount).map((_,i)=>i+props.dimensionCount);
  const series=percentageSeries(props.rows,props.cells,props.dimensionCount,metrics,multiData.value);
  if(!series)return {error:'缺少完整的数据库占比，请重新预览'};
  return {categories:raw.categories,series};
});
const failed = ref(false);
let revision = 0;
let userZoom=false;
function rememberZoom(){userZoom=true}

function tooltip(input: unknown) {
  const values = (Array.isArray(input) ? input : [input]).filter(
    (
      item,
    ): item is {
      axisValueLabel?: unknown;
      dataIndex: number;
      name?: unknown;
      seriesIndex: number;
      seriesName?: unknown;
    } =>
      !!item &&
      typeof item === 'object' &&
      Number.isInteger((item as { dataIndex?: unknown }).dataIndex),
  );
  if (values.length === 0) return '';
  const first = values[0];
  if (!first) return '';
  const title = safeLabel(first.axisValueLabel ?? first.name);
  const lines = values.map((item) => {
    const series = multiData.value && !('error' in multiData.value) ? multiData.value.series[item.seriesIndex] : undefined;
    const column = props.type === 'PIE' ? pieMetric.value : series ? props.dimensionCount + series.metricIndex : Number(item.seriesIndex) + 1;
    const value = series ? series.rawValues[item.dataIndex] : props.rows[item.dataIndex]?.[column];
    const formatted = formatReportNumber(value, props.formats?.[column]);
    const label = safeLabel(
      props.type === 'PIE' ? props.columns[column] : item.seriesName,
    );
    return `${label}: ${safeLabel(formatted.hint || formatted.text, 512)}`;
  });
  return [title, ...lines].filter(Boolean).join('\n');
}
watch(
  data,
  () => {
    failed.value = false;
  },
  { flush: 'sync' },
);
onBeforeUnmount(() => {
  fontObserver?.disconnect();
  revision += 1;
});

watch(
  [data, chartRef, () => props.paints, rootSize, plotHeight, plotWidth, () => props.pieStyle?.type, () => props.pieStyle?.holePercent, () => props.plotMode, () => props.referenceLine,()=>props.cells],
  ([value, target, paints, root, height], previous) => {
    const current = ++revision;
    if ('error' in value || !target) {
      clearEcharts();
      return;
    }
    // 尺寸重排时保留用户框选区间；新数据仍按密度选择初始窗口。
    const resizing = previous?.[0] === value && previous[1] === target && previous[2] === paints;
    const saved = resizing && userZoom ? (getChartInstance?.()?.getOption()?.dataZoom as Array<{start:number;end:number}> | undefined)?.[0] : undefined;
    if (!resizing) userZoom=false;
    const option=chartOption(props,value,multiData.value,pieMetric.value,plotWidth.value||root*32,height,root,remProbe.value,tooltip,saved);
    const rendered = resizing ? renderEcharts(option, false) : renderEcharts(option);
    void rendered.then(instance=>{
      if(instance && current===revision) {
        instance.off('click',pick);
        instance.on('click',pick);
        instance.off('datazoom',rememberZoom);
        instance.on('datazoom',rememberZoom);
      }
    }).catch(() => {
      if (current === revision) failed.value = true;
    });
  },
  { flush: 'post', immediate: true },
);
</script>

<template>
  <span ref="remProbe" aria-hidden="true" style="position: absolute; width: 1rem; height: 0; font-size: 0.75rem; visibility: hidden"></span>
  <div v-if="type === 'PIE' && columns.length > 2" class="report-chart-metrics" role="group" aria-label="饼图统计指标">
    <button v-for="(column, index) in columns.slice(1)" :key="index" type="button" :aria-pressed="pieMetric === index + 1" @click="pieMetric = index + 1">{{ column }}</button>
  </div>
  <div v-if="'error' in data" class="text-muted-foreground py-6 text-sm">
    {{ data.error }}
  </div>
  <div v-else-if="failed" class="text-muted-foreground py-6 text-sm">
    图表暂不可用，请查看数据表。
  </div>
  <EchartsUI v-else class="report-plot" ref="chartRef" :height="aspectRatio && plotWidth ? Math.max(rootSize*7.5,plotWidth/aspectRatio)+'px' : height" />
</template>

<style scoped>
.report-chart-metrics { display: flex; flex-wrap: wrap; gap: 0.25rem; margin-bottom: 0.5rem; }
.report-chart-metrics button { padding: 0.25rem 0.5625rem; border: 1px solid hsl(var(--border)); border-radius: 0.375rem; background: transparent; color: hsl(var(--muted-foreground)); cursor: pointer; }
.report-chart-metrics button[aria-pressed='true'] { color: white; border-color: #7064f5; background: #7064f5; }
</style>
