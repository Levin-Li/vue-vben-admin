<script setup lang="ts">
import { useVisualTheme, useChartBackground } from '../report-view/visuals/theme-context';
import MetricReading from '../report-view/visuals/metric.vue';
import ReportVisual from '../report-view/visuals/visual.vue';
import ReportSheetView from '../report-view/report-sheet-view.vue';
import { css, evaluateFormats } from './report-formats';
import { cardSize } from './report-size';
import '../report-view/report-card-size.css';
import { reportFontSize } from '../report-center/report-font';
import { reducedLabel } from './report-join-rules';
import type { ReportComponent, ReportDataset, ReportParameter, ReportSourceCatalog } from '../../api/report-definition-management-service';

import { computed, inject } from 'vue';
import { canvasKey } from '../report-designer/saved-canvas';
import SavedCanvasCard from '../report-designer/saved-canvas-card.vue';

import { Card, CardContent, CardHeader, CardTitle } from '@vben-core/ui/shadcn';
import { effectiveSpacing, reportSpacing } from './report-spacing';

import ReportChart from '../report-view/report-chart.vue';
import ReportDecoration from '../report-view/report-decoration.vue';
import { analysisTitle } from './report-analysis';
import { formatReportNumber } from '../report-view/report-number-format';
import { reportBackground } from '../report-view/report-background';

const props = defineProps<{
  live?: boolean;
  full?: boolean;
  bounded?: boolean;
  canvas?: boolean;
  catalog: ReportSourceCatalog;
  component: ReportComponent;
  dataset?: ReportDataset;
  localParameters?: ReportParameter[];
  spacingDefaults?: ReportComponent['spacing'];
}>();

// 样式和字段编辑弹窗始终使用示例；只有画布与模拟视口可读取草稿结果。
const canvasResults = inject(canvasKey, undefined);
const chartBackground = useChartBackground(() => props.component);
const themedVisual = useVisualTheme(() => props.component.visual);
const size = computed(() => cardSize(props.component, !!props.bounded, !props.full, props.canvas));
// 使用当前字段配置生成固定示例，不访问接口或执行未保存的查询。
const selectedFields = computed(() => {
  const all = props.dataset?.fields || [];
  const selection = props.component.chartSelection;
  if (selection && ['LINE','BAR'].includes(props.component.type)) {
    const ids = [...selection.defaultDimensions, ...selection.defaultMetrics];
    return ids.flatMap(id => all.filter(field => field.fieldId === id && (!props.component.selectedFields || props.component.selectedFields.includes(id))));
  }
  return props.component.selectedFields ? props.component.selectedFields.map((id) => all.find((field) => field.fieldId === id)).filter((field): field is NonNullable<typeof field> => Boolean(field)) : all;
});
const fields = computed(() => {
  // 示例预览也不展示当前设计者无输出权限的字段，但不改写已保存配置。
  return selectedFields.value.filter((field) => props.catalog.sources.some((source) => source.id === field.source
    && source.fields.some((item) => item.id === field.name)));
});
const visibleDimensionCount = computed(() => props.component.chartSelection?.defaultDimensions
  .filter((id) => fields.value.some((field) => field.fieldId === id)).length || 1);
const missingChartOutput = computed(() => {
  if (selectedFields.value.length === fields.value.length || props.component.type === 'TABLE') return false;
  const selection = props.component.chartSelection;
  if (selection) return !selection.defaultDimensions.some((id) => fields.value.some((field) => field.fieldId === id))
    || !selection.defaultMetrics.some((id) => fields.value.some((field) => field.fieldId === id));
  if (!selectedFields.value[0] || !fields.value.includes(selectedFields.value[0])) return true;
  return props.component.type !== 'METRIC' && fields.value.length < 2;
});
const columns = computed(() => fields.value.map((field) => {
  const source = props.catalog.sources.find((item) => item.id === field.source);
  const title = source?.fields.find((item) => item.id === field.name)?.title || field.name || '字段';
  const suffix = field.analysis ? analysisTitle(field.analysis) : field.reduce ? reducedLabel(field) : { SUM: '求和', COUNT: '计数', UNIQUE: '去重计数', CALC: '汇总公式', AVG: '平均', MIN: '最小', MAX: '最大', NONE: '' }[field.aggregation];
  return field.title || (suffix ? `${title}（${suffix}）` : title);
}));
const formats = computed(() => fields.value.map((field) => {
  if (field.analysis?.mode === 'GROWTH') return { kind: 'PLAIN' as const, unit: '%' };
  const metadata = props.catalog.sources.find((source) => source.id === field.source)?.fields.find((item) => item.id === field.name);
  const name = `${field.name} ${metadata?.title || ''}`;
  let kind: 'MONEY' | 'PLAIN' | 'QUANTITY' = 'PLAIN';
  if (['COUNT','UNIQUE'].includes(field.aggregation)) kind = 'QUANTITY';
  else if (field.display) kind = field.display;
  else if (['INTEGER', 'DECIMAL'].includes(metadata?.type || '') && !/(id|code|number)$/i.test(field.name)
    && !/编号|rate|ratio|percent|percentage|费率|汇率|比率|比例|比重|百分比/i.test(name)) {
    if (/amount|balance|price|fee|revenue|income|cost|profit|金额|余额|价格|费用|额度|收入|成本|利润|销售额/i.test(name)) kind = 'MONEY';
    else if (/quantity|qty|count|数量|件数|人数|订单数|次数|总数|用户数/i.test(name)) kind = 'QUANTITY';
  }
  return { kind, unit: field.unit };
}));
// 固定的展示样本不参与真实取数和比例计算。
const rows = computed(() => (props.component.plotMode==='GAUGE'?['示例甲']:['示例甲', '示例乙', '示例丙']).map((label, row) =>
  fields.value.map((field, index) => {
    const metadata = props.catalog.sources.find((source) => source.id === field.source)?.fields.find((item) => item.id === field.name);
    if (['LINE','BAR','PIE'].includes(props.component.type)) {
      const metric = index-visibleDimensionCount.value;
      if(metric<0)return index===0?label:'分组1';
      if(props.component.plotMode==='GAUGE')return 72;
      if(props.component.plotMode==='MAP')return [[116.4,39.9],[121.5,31.2],[113.3,23.1]][row]?.[metric];
      if(props.component.plotMode==='WATERFALL')return [60,-20,35][row];
      if(props.component.plotMode==='PERCENT')return percentSample(index);
      if(props.component.type==='PIE')return [20,30,50][row]!*(metric+1);
    }
    if (field.aggregation === 'NONE' && !['INTEGER', 'DECIMAL'].includes(metadata?.type || '')) return index === 0 ? label : `分组${row + 1}`;
    return (row + 1) * (index + 1) * 12000;
  }),
));
// 同一分类只有一个分组。单维样本按指标给出预设比例。
function percentSample(index:number) {
  const offset = index - visibleDimensionCount.value;
  if (fields.value.length - visibleDimensionCount.value === 1) return 100;
  return offset === 0 ? 40 : offset === 1 ? 60 : 0;
}
const cells = computed(() => {
  if (props.component.type !== 'PIE' && props.component.plotMode !== 'PERCENT') return;
  return rows.value.map((_, row) => Object.fromEntries(fields.value.map((_, index) =>
    ['percent' + index, props.component.type === 'PIE' ? ['20','30','50'][row]! : String(percentSample(index))])));
});
const paints = computed(()=>rows.value.map(row=>evaluateFormats(props.component.formatRules,fields.value.map(f=>f.fieldId??''),row)));

const chartReady = computed(() => columns.value.length >= 2);
const chartType = computed(() => ['BAR', 'LINE', 'PIE'].includes(props.component.type)
  ? props.component.type as 'BAR' | 'LINE' | 'PIE' : undefined);
</script>

<template>
  <!-- 复用运行页面板和图表；示例值只用于说明样式。 -->
  <SavedCanvasCard v-if="live && canvasResults && canvasResults.mode !== 'sample' && component.type !== 'DECORATION'"
    :id="component.id" :title="component.title || '未命名报表'" :bounded="bounded" />
  <Card v-else class="design-preview-card" :class="[`design-tone-${(component.tone || 'NEUTRAL').toLowerCase()}`, { 'report-fit-card': !!(size.height || size.maxHeight || size.minHeight), 'report-card-auto': full && !size.height && !size.maxHeight, 'design-compact': !full }]" :style="{ height: component.heightMode==='PERCENT' && size.height ? `var(--report-assigned-height, ${size.height})` : size.height, minHeight:size.minHeight, maxHeight:size.maxHeight, ...reportBackground(chartBackground, true), ...reportSpacing(effectiveSpacing(spacingDefaults, component.spacing)), '--report-title-size': reportFontSize(component.titleFontScale) }">
    <CardHeader v-if="component.type !== 'DECORATION'" class="design-preview-header" :style="effectiveSpacing(spacingDefaults, component.spacing)?.padding ? { padding: 0 } : undefined"><CardTitle class="design-preview-title">{{ component.title || '未命名报表' }}</CardTitle><div v-if="localParameters?.length" class="design-local-filters"><label v-for="item in localParameters" :key="item.key">{{ item.title || item.key }} <input disabled placeholder="保存后可使用" /></label></div></CardHeader>
    <CardContent class="report-content" :style="effectiveSpacing(spacingDefaults, component.spacing)?.padding ? { padding: 0 } : undefined">
    <ReportDecoration v-if="component.type === 'DECORATION'" :decoration="component.decoration" />
    <div v-else-if="missingChartOutput" class="design-preview-empty">无权查看此图表所需的字段</div>
    <ReportVisual :columns="columns" v-else-if="component.visual?.kind" :visual="themedVisual" :formats="formats" :rows="rows" sample />
    <div v-else-if="!fields.length" class="design-preview-empty">请选择报表数据和展示字段</div>
    <div v-else-if="component.type === 'METRIC'" class="design-preview-metric" :style="css(paints[0]?.[0])"><MetricReading :rows="rows" :formats="formats" :visual="themedVisual" /></div>
    <ReportChart :visual="themedVisual" :paints="paints" :cells="cells" :reference-line="component.referenceLine" :plot-mode="component.plotMode" :pie-style="component.pieStyle" v-else-if="component.type !== 'TABLE' && chartReady && chartType" :type="chartType" :columns="columns" :rows="rows" :formats="formats" :dimension-count="visibleDimensionCount" :aspect-ratio="!size.height && (!component.heightMode || component.heightMode==='AUTO') ? component.aspectRatio : undefined" :height="size.plot" />
    <div v-else-if="component.type !== 'TABLE'" class="design-preview-empty">请配置图表分类和数值字段</div>
    <ReportSheetView v-if="component.sheet" :sheet="component.sheet" :fields="fields.map(f=>f.fieldId??'')" :rows="rows.slice(0,1)"/>
    <div v-else-if="!component.visual?.kind && fields.length && (component.type === 'TABLE' || (chartReady && component.showTable))" class="design-preview-table-wrap">
      <table class="design-preview-table">
        <thead><tr><th v-for="(column, index) in columns" :key="index">{{ column }}</th></tr></thead>
        <tbody><tr v-for="(row, rowIndex) in rows" :key="rowIndex"><td v-for="(value, index) in row" :key="index" :style="css(paints[rowIndex]?.[index])">{{ paints[rowIndex]?.[index]?.icon }}{{ formatReportNumber(value, formats[index]).text }}</td></tr></tbody>
      </table>
    </div>
    </CardContent>
  </Card>
</template>

<style scoped>
/* 与运行页保持一致的卡片配色。 */
.design-preview-card { min-width: 0; }
.design-compact { height: 100%; overflow: hidden; }
.design-preview-card:not(.design-compact) .design-preview-title { line-height: 1.75rem; }
.design-tone-lavender { background: linear-gradient(115deg, #eef5ff 0%, #fff 55%, #f5efff 100%); border-color: #d7d0ff; }
.design-tone-rose { background: linear-gradient(115deg, #fff1f1 0%, #fff 64%, #f9f5ff 100%); border-color: #f2dfe5; }
.design-tone-amber { background: linear-gradient(115deg, #fff7e6 0%, #fff 65%, #f6fbfb 100%); border-color: #f4dfb7; }
.design-preview-header { display: flex; flex-flow: row wrap; align-items: center; gap: 0.625rem; }
.design-preview-title { color: #6258eb; font-size: var(--report-title-size, 1rem); }
.design-local-filters { display: flex; flex-wrap: wrap; gap: 0.5rem; font-size: 0.75rem; }
.design-local-filters input { width: 8.125rem; border: 1px solid #d9d9d9; border-radius: 0.375rem; padding: 0.25rem; }
.dark .design-tone-lavender, .dark .design-tone-rose, .dark .design-tone-amber { background: hsl(var(--card)); border-color: hsl(var(--border)); }
.design-preview-metric { padding: 1.5rem 0; font-size: 1.75rem; font-weight: 600; }
.design-preview-empty { padding: 1.5rem 0; color: #8190a5; }
.design-preview-table-wrap { overflow: auto; }
.design-preview-table { width: 100%; border-collapse: collapse; text-align: left; }
.design-preview-table th, .design-preview-table td { border-bottom: 1px solid #e8edf3; padding: 0.5rem; white-space: nowrap; }
</style>
