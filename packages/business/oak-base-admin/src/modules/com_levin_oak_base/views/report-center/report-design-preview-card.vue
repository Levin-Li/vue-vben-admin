<script setup lang="ts">
import ReportDatasetLink from './report-dataset-link.vue';
import MetricCorner from '../report-view/visuals/metric-corner.vue';
import { chartInk } from '../report-view/visuals/official-themes';
import { useVisualTheme, useChartBackground } from '../report-view/visuals/theme-context';
import MetricReading from '../report-view/visuals/metric.vue';
import ReportVisual from '../report-view/visuals/visual.vue';
import ReportSheetView from '../report-view/report-sheet-view.vue';
import { css, evaluateFormats } from './report-formats';
import { cardSize } from './report-size';
import '../report-view/report-card-size.css';
import { reportFontSize } from '../report-center/report-font';
import { projectionError } from './report-projection';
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
  themeSample?: boolean;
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
const linkedDataset = computed(() => props.live && !props.full && props.component.type !== 'DECORATION'
  && props.component.dataset === props.dataset?.id ? props.dataset : undefined);
const chartBackground = useChartBackground(() => props.component);
const themedVisual = useVisualTheme(() => props.component.visual, () => chartBackground.value?.color);
const themeText = computed(() => themedVisual.value.chartTheme && chartInk(themedVisual.value.chartTheme, themedVisual.value.surfaceColor));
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
const displayIssue = computed(() => props.component.chartSelection?.displayMode && props.dataset
  ? projectionError(props.component, props.dataset, props.catalog) : '');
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
const sampleGroups = computed(() => {
  if (props.component.plotMode === 'GAUGE') return ['示例甲'];
  if (props.themeSample && props.component.type === 'LINE') {
    return ['一月', '二月', '三月', '四月', '五月', '六月', '七月'];
  }
  return ['示例甲', '示例乙', '示例丙'];
});
const rows = computed(() => sampleGroups.value.map((label, row) =>
  fields.value.map((field, index) => {
    const metadata = props.catalog.sources.find((source) => source.id === field.source)?.fields.find((item) => item.id === field.name);
    if (['LINE','BAR','PIE'].includes(props.component.type)) {
      const metric = index-visibleDimensionCount.value;
      if(metric<0)return index===0?label:'分组1';
      if (props.themeSample && props.component.type === 'LINE') {
        const trend = [36, 58, 47, 74, 65, 86, 76];
        return trend[(row + metric * 2) % trend.length]! * 100 * (metric + 1);
      }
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

// 仅设计画布中未关联的图表复用本地样例，真实查询失败或无数据时不回退到样例。
const unbound = computed(() => props.live && !props.component.dataset && props.component.type !== 'DECORATION');
const example = computed(() => {
  const type = props.component.type;
  const mode = props.component.plotMode;
  if(mode==='PERCENT')return {
    columns:['季度','华东','华南'],
    rows:[['第一季度',36,64],['第二季度',60,40],['第三季度',48,52]],
    cells:[{percent1:'36',percent2:'64'},{percent1:'60',percent2:'40'},{percent1:'48',percent2:'52'}],
  };
  if(type==='LINE')return {columns:['月份','华东','华南','华北'],rows:[
    ['1月',48,26,12],['2月',67,38,18],['3月',56,29,16],['4月',79,52,33],['5月',68,45,25],['6月',91,64,38],
  ]};
  if(mode==='RADAR')return {columns:['渠道','触达','下单','复购','回款','留存'],rows:[
    ['直营',78,94,69,82,53],['经销',58,68,89,57,91],['零售',90,57,58,71,83],
  ]};
  const labels = ['华东','华南','华北','西南','华中'];
  const values = [36,25,18,13,8];
  if (mode === 'GAUGE') return {columns:['类别','完成率'],rows:[['本季',76]]};
  if (mode === 'MAP') return {columns:['城市','经度','纬度'],rows:[['北京',116.4,39.9],['上海',121.5,31.2],['广州',113.3,23.1]]};
  if (type === 'PIE' || mode === 'FUNNEL' || mode === 'TREEMAP' || mode === 'WATERFALL' || mode === 'HEATMAP')
    return {columns:['地区','销售额'],rows:labels.map((name,i)=>[name,values[i]!]),cells:values.map(n=>({percent1:String(n)}))};
  const counts = mode === 'SCATTER' || mode==='DUAL' || mode==='COMBO' ? 2 : 3;
  return {columns:['季度','华东','华南','西南'].slice(0,counts+1),rows:[[46,34,28],[72,51,37],[65,44,51],[93,68,58]].map((v,i)=>['第'+(i+1)+'季度',...v.slice(0,counts)])};
});
const tableColumns = computed(() => unbound.value ? example.value.columns : columns.value);
const tableRows = computed(() => unbound.value ? example.value.rows : rows.value);
const chartReady = computed(() => columns.value.length >= 2);
const chartType = computed(() => ['BAR', 'LINE', 'PIE'].includes(props.component.type)
  ? props.component.type as 'BAR' | 'LINE' | 'PIE' : undefined);
</script>

<template>
  <!-- 复用运行页面板和图表；示例值只用于说明样式。 -->
  <SavedCanvasCard v-if="live && component.dataset && canvasResults && canvasResults.mode !== 'sample' && component.type !== 'DECORATION'"
    :id="component.id" :title="component.title || '未命名报表'" :bounded="bounded">
    <template v-if="linkedDataset" #after-title>
      <ReportDatasetLink :dataset="linkedDataset" />
    </template>
  </SavedCanvasCard>
  <Card v-else class="design-preview-card" :class="[`design-tone-${(component.tone || 'NEUTRAL').toLowerCase()}`, { 'report-fit-card': !!(size.height || size.maxHeight || size.minHeight), 'report-card-auto': full && !size.height && !size.maxHeight, 'design-compact': !full }]" :style="{ height: component.heightMode==='PERCENT' && size.height ? `var(--report-assigned-height, ${size.height})` : size.height, minHeight:size.minHeight, maxHeight:size.maxHeight, ...reportBackground(chartBackground, true), color: themeText, ...reportSpacing(effectiveSpacing(spacingDefaults, component.spacing)), '--report-title-size': reportFontSize(component.titleFontScale) }">
    <MetricCorner v-if=" !missingChartOutput && !component.visual?.trend && (component.type==='METRIC' || component.plotMode==='GAUGE' || component.visual?.kind==='CARD' || component.visual?.kind==='DIAL')"
      :seed="component.id" :ink="themedVisual.color || themedVisual.themeColor" />
    <CardHeader v-if="component.type !== 'DECORATION'" class="design-preview-header" :class="{ 'dataset-header': linkedDataset }" :style="effectiveSpacing(spacingDefaults, component.spacing)?.padding ? { padding: 0 } : undefined"><CardTitle class="design-preview-title" :style="{color:themeText}">{{ component.title || '未命名报表' }}</CardTitle>
      <ReportDatasetLink v-if="linkedDataset" :dataset="linkedDataset" />
      <div v-if="localParameters?.length" class="design-local-filters"><label v-for="item in localParameters" :key="item.key">{{ item.title || item.key }} <input disabled placeholder="保存后可使用" /></label></div></CardHeader>
    <CardContent class="report-content" :class="{ 'design-sample': unbound }" :style="effectiveSpacing(spacingDefaults, component.spacing)?.padding ? { padding: 0 } : undefined">
    <ReportDecoration v-if="component.type === 'DECORATION'" :decoration="component.decoration" />
    <div v-else-if="missingChartOutput" class="design-preview-empty">无权查看此图表所需的字段</div>
    <div v-else-if="displayIssue" class="design-preview-empty" role="status">{{ displayIssue }}</div>
    <ReportVisual :columns="columns" v-else-if="component.visual?.kind" :height="unbound ? size.plot : undefined" :visual="themedVisual" :formats="formats" :rows="rows" sample />
    <ReportChart v-else-if="(unbound || themeSample) && chartType && !chartReady"
      :height="unbound ? size.plot : undefined"
      :type="chartType" :columns="example.columns" :rows="example.rows" :cells="example.cells"
      :plot-mode="component.plotMode" :visual="themedVisual" :pie-style="component.pieStyle" />
    <div v-else-if="unbound && component.type === 'METRIC'" class="design-preview-metric">
      <MetricReading :rows="[[1280], [1560], [2340]]" :visual="themedVisual" />
    </div>
    <div v-else-if="!unbound && !fields.length" class="design-preview-empty">{{ component.dataset ? '请选择要展示的字段' : '请选择报表数据和展示字段' }}</div>
    <div v-else-if="component.type === 'METRIC'" class="design-preview-metric" :style="css(paints[0]?.[0])"><MetricReading :rows="rows" :formats="formats" :visual="themedVisual" /></div>
    <ReportChart :visual="themedVisual" :paints="paints" :cells="cells" :reference-line="component.referenceLine" :plot-mode="component.plotMode" :pie-style="component.pieStyle" v-else-if="component.type !== 'TABLE' && chartReady && chartType" :type="chartType" :columns="columns" :rows="rows" :formats="formats" :dimension-count="visibleDimensionCount" :aspect-ratio="!size.height && (!component.heightMode || component.heightMode==='AUTO') ? component.aspectRatio : undefined" :height="size.plot" />
    <div v-else-if="component.type !== 'TABLE'" class="design-preview-empty">请配置图表分类和数值字段</div>
    <ReportSheetView v-if="component.sheet && !unbound" :sheet="component.sheet" :fields="fields.map(f=>f.fieldId??'')" :rows="rows.slice(0,1)"/>
    <div v-else-if="!component.visual?.kind && tableRows.length && tableColumns.length && (component.type === 'TABLE' || (chartReady && component.showTable))" class="design-preview-table-wrap">
      <table class="design-preview-table">
        <thead><tr><th v-for="(column, index) in tableColumns" :key="index">{{ column }}</th></tr></thead>
        <tbody><tr v-for="(row, rowIndex) in tableRows" :key="rowIndex"><td v-for="(value, index) in row" :key="index" :style="css(paints[rowIndex]?.[index])">{{ paints[rowIndex]?.[index]?.icon }}{{ formatReportNumber(value, formats[index]).text }}</td></tr></tbody>
      </table>
    </div>
    <div v-if="unbound" class="design-sample-mask" role="status"><span>未关联数据</span></div>
    </CardContent>
  </Card>
</template>

<style scoped>
.design-preview-card {position:relative;isolation:isolate;}
.design-sample { position: relative; isolation: isolate; }
.design-sample-mask {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: grid;
  place-items: center;
  background: hsl(var(--card) / 55%);
}
.design-sample-mask span {
  padding: 0.25rem 0.75rem;
  border-radius: 0.375rem;
  background: hsl(var(--card) / 94%);
  color: hsl(var(--card-foreground));
  font-weight: 500;
}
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
