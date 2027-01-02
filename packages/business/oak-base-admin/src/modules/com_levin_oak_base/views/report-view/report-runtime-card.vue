<script setup lang="ts">
import MetricCorner from '../report-view/visuals/metric-corner.vue';
import { chartInk } from '../report-view/visuals/official-themes';
import { useVisualTheme, useChartBackground } from '../report-view/visuals/theme-context';
import MetricReading from '../report-view/visuals/metric.vue';
import ReportVisual from '../report-view/visuals/visual.vue';
import ReportDateRange from './report-date-range.vue';
import type { Period } from './report-presets';
import ReportTree from './report-tree.vue';
import ReportSheetView from '../report-view/report-sheet-view.vue';
import CrudColumnList from '@levin/admin-framework/framework-commons/shared/crud-column-list.vue';
import { useReportColumns, type ReportColumnItem } from './report-column-settings';
import { cardSize } from '../report-center/report-size';
import './report-card-size.css';
import { reportFontSize } from '../report-center/report-font';
import type { UserOrgSelectorLoadOrgTree } from '@levin/admin-framework';
import type { ReportComponentState, ReportRuntimePage, ReportFieldSelection, ReportSort } from './report-runtime';
import { computed, h, ref, watch } from 'vue';
import { Card, CardContent, CardHeader, CardTitle } from '@vben-core/ui/shadcn';
import { effectiveSpacing, reportSpacing } from '../report-center/report-spacing';
import { UserOrgSelector } from '@levin/admin-framework';
import { Button, DatePicker, Input, Popover, Select, Spin, Table, Tooltip, message } from 'ant-design-vue';
import { reportBackground } from './report-background';
import type { PivotAxes } from '../../api/report-definition-management-service';
import ReportPivotTable from './report-pivot-table.vue';
import ReportChart from './report-chart.vue';
import ReportDimensionPills from './report-dimension-pills.vue';
import ReportDimensionSelector from './report-dimension-selector.vue';
import { reportParameterMinimumWidthRem } from './report-parameter-width';
import ReportDecoration from './report-decoration.vue';
import { css, evaluateFormats } from '../report-center/report-formats';
import { formatReportCell } from './report-number-format';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

type Component = ReportRuntimePage['components'][number];
const props = defineProps<{ designPreview?:boolean; columnScope?: string; sorting?: ReportSort; simulated?:boolean; bounded?: boolean; printing?:boolean; restoredPivot?:PivotAxes; paged?:boolean; diagnostics?:boolean; orgLoadApi?: UserOrgSelectorLoadOrgTree; component: Component; componentState?: ReportComponentState; localValues: Record<string, string>; selection?: ReportFieldSelection; layout: 'GRID' | 'CANVAS'; missingRequired: boolean; exportEnabled: boolean; spacingDefaults?: Component['spacing'] }>();
const emit = defineEmits<{ sortChange:[string, ReportSort | undefined]; print:[string]; pieChange:[string,number]; printPage:[string,{start:number;size:number;closed:string[]}]; layoutChange:[string,PivotAxes]; interact:[string,unknown[]]; cancelQuery:[string]; turn:[string,number,number,boolean?]; refresh: [string]; export: [Component,PivotAxes?,ReportColumnItem[]?]; localChange: [string, string, Period?]; selectionChange: [ReportFieldSelection] }>();
const pivotAxes=ref<PivotAxes>();
const openData = ref<boolean>();
const selectionRevision = ref(0);
const chartBackground = useChartBackground(() => props.component);
const themedVisual = useVisualTheme(() => props.component.visual, () => chartBackground.value?.color);
const themeText = computed(() => themedVisual.value.chartTheme && chartInk(themedVisual.value.chartTheme, themedVisual.value.surfaceColor));
const isDataOpen = computed(() => openData.value ?? Boolean(props.component.showTable));
const queryFailed=computed(()=>props.componentState?.error && !props.componentState.versionMismatch && !props.componentState.cancelled);
const restricted=computed(()=>!!props.component.outputRestricted||!!props.componentState?.restricted);
const result = computed(() => restricted.value ? undefined : props.componentState?.result);
// 缺少可区分各组的维度时，同一横轴和系列无法对应多个数值，直接显示当前可见的原始行。
const repeatedGroups = computed(() => {
  const count = props.selection?.dimensions.length ?? 0;
  if (count < 2 || !result.value) return false;
  const seen = new Set<string>();
  for (const row of result.value.rows) {
    const key = JSON.stringify(row.slice(0, count));
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
});
const selectedFields = computed(() => {
  if (!props.selection || !props.component.chartSelection) return undefined;
  const candidates = [...props.component.chartSelection.dimensions, ...props.component.chartSelection.metrics];
  return [...props.selection.dimensions, ...props.selection.metrics].map((id) => candidates.find((field) => field.id === id)).filter((field): field is NonNullable<typeof field> => !!field);
});
const titles = computed(() => selectedFields.value?.map((field) => field.title) ?? props.component.columns);
const formats = computed(() => selectedFields.value?.map((field) => field.format) ?? props.component.formats);
const styles=computed(()=>result.value?.rows.map(row=>evaluateFormats(props.component.formatRules,result.value?.outputFieldIds,row))??[]);
// 设计画布保留原编辑工具栏，完整联动与筛选在整页预览使用。
const actions=computed(()=>props.designPreview ? [] : props.component.interactions??[]);
const actionLabel=computed(()=>actions.value.some(a=>a.mode==='DRILL')?'查看明细':'联动筛选');
const indexes=computed(()=>actions.value.map(a=>result.value?.outputFieldIds?.indexOf(a.fieldId)??-1));
type PointChoice = { id: string; label: string; value: string };
const choices = ref<PointChoice[]>([]);
watch([result, () => props.selection], () => { choices.value = []; });
const activeFilter = computed(() => props.component.chartSelection?.dimensions.find(item =>
  item.id === props.selection?.filterField));
function filterPoint(choice?: PointChoice) {
  const selection = props.selection;
  if (!selection || props.designPreview || restricted.value) return;
  choices.value = [];
  emit('selectionChange', {dimensions:[...selection.dimensions], metrics:[...selection.metrics],
    ...(choice ? {filterField:choice.id, filterValue:choice.value} : {})});
}
function pick(row:unknown[]) {
  if (props.designPreview || !result.value || props.componentState?.loading || restricted.value) return;
  if (actions.value.length) return emit('interact',props.component.id,row);
  const config = props.component.chartSelection;
  const ids = result.value.outputFieldIds;
  if (!config?.fixedDisplay || !ids || !props.selection) return;
  const options = props.selection.dimensions.flatMap(id => {
    const raw = row[ids.indexOf(id)];
    if (!config.filterableDimensions?.includes(id) || !['string','number','boolean'].includes(typeof raw)
        || typeof raw === 'number' && !Number.isFinite(raw)) return [];
    const value = String(raw);
    if (!value.trim() || value.length > 256) return [];
    const field = config.dimensions.find(item => item.id === id);
    return field ? [{id, label:field.title, value}] : [];
  });
  if (options.length === 1) filterPoint(options[0]);
  else if (options.length) choices.value = options;
  else message.info('这个数据点没有可直接筛选的分类值，请使用页面筛选。');
}
watch(() => props.componentState?.sortFailed, failed => {
  if (failed) message.error('排序失败，已保留原结果，请重试。');
});
function sortTable(_page: unknown, _filters: unknown, sorter: any) {
  const item = Array.isArray(sorter) ? sorter.find((value) => value.order) : sorter;
  const match = /^c(\d+)$/.exec(String(item?.columnKey ?? ''));
  const sortBy = match && result.value?.outputFieldIds?.[Number(match[1])];
  if (sortBy && item.order) emit('sortChange', props.component.id, { sortBy, sortDirection: item.order === 'ascend' ? 'ASC' : 'DESC' });
}
const pivotSortOptions = computed(() => {
  const cube = result.value?.pivot;
  if (!cube) return [];
  return (result.value?.outputFieldIds ?? []).flatMap((id, index) => index >= cube.rowCount + cube.columnCount && props.component.sortableFields?.includes(id)
    ? [{ label: titles.value[index] ?? id, value: id }] : []);
});
function sortPivot(value: string) {
  emit('sortChange', props.component.id, value ? { sortBy: value, sortDirection: props.sorting?.sortDirection ?? 'DESC' } : undefined);
}
const columns = computed(() => titles.value.map((title, index) => ({
  title, dataIndex: `c${index}`, key: `c${index}`,
  // 有版本绑定的授权输出标识才提供服务端排序，旧响应不猜测字段。
  sorter: Boolean(result.value?.outputFieldIds?.[index] && props.component.sortableFields?.includes(result.value.outputFieldIds[index]!)),
  sortOrder: props.sorting && props.sorting.sortBy === result.value?.outputFieldIds?.[index]
    ? props.sorting.sortDirection === 'ASC' ? 'ascend' as const : 'descend' as const : null,
  sortDirections: ['descend', 'ascend', 'descend'] as Array<'ascend' | 'descend'>,
  customCell: (record:{key:number})=>({style:css(styles.value[record.key]?.[index])}),
  customRender: ({ text, record }: { text: unknown; record:{key:number} }) => {
    const display = formatReportCell(text, formats.value?.[index]);
    const paint=styles.value[record?.key]?.[index];
    if(paint?.icon)display.text=paint.icon+' '+display.text;
    if(actions.value.length && text!=null && result.value?.rows[record?.key]) {
      const row=result.value.rows[record.key]!;
      if(indexes.value.every(i=>i>=0 && row[i]!=null && String(row[i]).trim()))
        return h(Tooltip, { title:actionLabel.value }, () => h('button',{type:'button',class:'text-primary underline',style:{color:paint?.color},onClick:()=>pick(row)},display.text));
    }
    const content = () => h('span', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, display.text);
    return display.hint ? h(Tooltip, { title: display.hint }, content) : content();
  },
})));
const plainTable = computed(() => props.component.type==='TABLE' && !props.component.visual?.kind && !props.component.sheet &&
  !props.component.treeFields && !result.value?.pivot && !restricted.value);
const {items,visible,open:columnsOpen,all,changed,move,shift,toggle,reset,showAll} = useReportColumns(() => ({
  scope: props.columnScope,
  id: props.component.id,
  labels: plainTable.value ? titles.value : [],
  ids: props.selection && props.component.chartSelection
    ? [...props.selection.dimensions, ...props.selection.metrics] : props.component.outputFieldIds,
}));
const tableColumns=computed(()=>visible.value.map(item=>columns.value[item.index]!));
const rows = computed(() => (result.value?.rows || []).map((row, index) => ({
  key: index, ...Object.fromEntries(row.map((value, column) => [`c${column}`, value ?? '—'])),
})));
const size = computed(() => cardSize(props.component, !!props.bounded, false, props.layout === 'CANVAS'));

const hoveredFilter = ref<string>();
const focusedFilter = ref<string>();
function filterHint(parameter: {title?:string; key:string; required?:boolean}) {
  return (parameter.title || parameter.key) + (parameter.required ? ' *' : '');
}
function rangeValue(key: string): [string, string] | undefined {
  const values = props.localValues[key]?.split('/');
  return values?.length === 2 && values[0] && values[1] ? [values[0], values[1]] : undefined;
}
const dimensionOptions = computed(() => props.component.chartSelection?.dimensions
  .filter(field => !props.selection?.metrics.includes(field.id)) ?? []);
function changeDimensions(value: string | string[]) {
  if (!props.selection) return;
  const dimensions = Array.isArray(value) ? value : [value];
  if (props.component.chartSelection?.requiredFields?.some((id) => props.selection!.dimensions.includes(id) && !dimensions.includes(id))) {
    selectionRevision.value += 1; message.warning('排行排序字段必须保留'); return;
  }
  if (!dimensions.length) { selectionRevision.value += 1; message.warning('请至少选择一个维度'); return; }
  if (dimensions.some((id) => props.selection!.metrics.includes(id))) return;
  emit('selectionChange', { ...props.selection, dimensions, metrics: [...props.selection.metrics] });
}
function changeMetrics(value: string | string[]) {
  if (!props.selection) return;
  const metrics = Array.isArray(value) ? value : [value];
  if (props.component.chartSelection?.requiredFields?.some((id) => props.selection!.metrics.includes(id) && !metrics.includes(id))) {
    selectionRevision.value += 1; message.warning('排行排序字段必须保留'); return;
  }
  if (!metrics.length) { selectionRevision.value += 1; message.warning('请至少选择一个指标'); return; }
  if (metrics.some((id) => props.selection!.dimensions.includes(id))) return;
  emit('selectionChange', { dimensions: [...props.selection.dimensions], metrics });
}
</script>

<template>
  <Card class="report-card" :class="[`report-tone-${(component.tone || 'NEUTRAL').toLowerCase()}`, { 'report-card-restricted': restricted, 'report-card-auto': !size.height && !size.maxHeight, 'report-fit-card': !!(size.height || size.maxHeight || size.minHeight) }]" :style="{ ...reportBackground(chartBackground, true), color: themeText, ...reportSpacing(effectiveSpacing(spacingDefaults, component.spacing)), height: component.heightMode==='PERCENT' && size.height ? `var(--report-assigned-height, ${size.height})` : size.height, minHeight:size.minHeight, maxHeight:size.maxHeight, '--report-title-size': reportFontSize(component.titleFontScale) }">
    <MetricCorner v-if="!restricted && !queryFailed && !component.visual?.trend && (component.type==='METRIC' || component.plotMode==='GAUGE' || component.visual?.kind==='CARD' || component.visual?.kind==='DIAL')"
      :seed="component.id" :ink="themedVisual.color || themedVisual.themeColor" />
    <CardHeader v-if="!restricted && component.type !== 'DECORATION'" class="report-card-header" :class="{ 'dataset-header': designPreview && $slots['after-title'] }" :style="effectiveSpacing(spacingDefaults, component.spacing)?.padding ? { padding: 0 } : undefined">
      <CardTitle class="report-card-title" :style="{color:themeText}">{{ component.title }}</CardTitle>
      <ReportDimensionPills
        v-if="!designPreview && component.chartSelection?.multiDimension && selection && dimensionOptions.length > 1"
        :options="dimensionOptions"
        :selected="selection.dimensions"
        :required="component.chartSelection.requiredFields"
        :fixed-order="component.chartSelection.fixedDisplay"
        @change="changeDimensions"
      />
      <slot v-if="designPreview" name="after-title" />
      <div v-if="!designPreview && choices.length" class="report-local-parameters" aria-label="按分类筛选">
        <span>按哪一项筛选？</span>
        <Button v-for="item in choices" :key="item.id" @click="filterPoint(item)">{{ item.label }} · {{ item.value }}</Button>
        <Button type="text" @click="choices = []">取消</Button>
      </div>
      <div v-else-if="!designPreview && activeFilter" class="report-local-parameters" role="status">
        <span>{{ activeFilter.title }} · {{ selection?.filterValue }}</span>
        <Button type="link" @click="filterPoint()">清除筛选</Button>
      </div>
      <div v-if="!designPreview && !restricted && component.chartSelection && !component.chartSelection.fixedDisplay && selection" class="report-local-parameters" aria-label="图表维度和指标">
        <div v-if="!component.chartSelection.multiDimension && dimensionOptions.length > 1" class="dimension-setting"><span>分组维度</span><ReportDimensionSelector :key="`dimension-${selectionRevision}`" :options="component.chartSelection.dimensions.filter((item) => !selection!.metrics.includes(item.id))" :required="component.chartSelection.requiredFields" :selected="selection.dimensions" :multiple="component.chartSelection.multiDimension" :control-id="`report-dimensions-${component.id}`" @change="changeDimensions" /></div>
        <label v-if="component.chartSelection.allowMetricSelection!==false && component.chartSelection.metrics.length>1"><span>指标</span><Select v-bind="selectViewport.select" :key="`metric-${selectionRevision}`" :mode="component.type === 'PIE' ? undefined : 'multiple'" :value="component.type === 'PIE' ? selection.metrics[0] : selection.metrics" :options="component.chartSelection.metrics.filter((item) => !selection!.dimensions.includes(item.id)).map((item) => ({ value: item.id, label: item.title }))" aria-label="选择指标" @change="(value) => changeMetrics(value as string | string[])" /></label>
        <span v-if="component.chartSelection.requiredFields?.length" class="report-ranking-hint">排行排序字段必须保留</span>
      </div>
      <div v-if="!designPreview && !restricted && component.localParameters?.length" :key="String(!!simulated)" class="report-local-parameters" aria-label="图表筛选条件">
        <Tooltip v-for="parameter in component.localParameters" :key="parameter.key" :title="filterHint(parameter)"
          :open="!!(localValues[parameter.key] || parameter.type === 'TIME_GRAIN') && (hoveredFilter === parameter.key || focusedFilter === parameter.key)">
          <label @mouseenter="hoveredFilter=parameter.key" @mouseleave="hoveredFilter=undefined"
            @focusin="focusedFilter=parameter.key" @focusout="focusedFilter=undefined">
          <UserOrgSelector v-if="parameter.type === 'ORGANIZATION'" :org-load-api="orgLoadApi" :load-on-initial-value="true" :aria-label="parameter.title || parameter.key" :aria-required="!!parameter.required" :placeholder="filterHint(parameter)" :model-value="localValues[parameter.key] || undefined" :selectable-types="['org']" :max-select-count="1" value-mode="id" @update:model-value="(value: unknown) => emit('localChange', parameter.key, typeof value === 'string' ? value : '')" />
          <Select v-bind="selectViewport.select" v-else-if="parameter.type === 'ENUM' || parameter.type === 'TIME_GRAIN' || parameter.type === 'BOOLEAN'" :value="localValues[parameter.key] || (parameter.type === 'TIME_GRAIN' ? 'DAY' : undefined)" :options="parameter.type === 'BOOLEAN' ? [{ label: '全部', value: '' }, { label: '是', value: 'true' }, { label: '否', value: 'false' }] : parameter.type === 'ENUM' ? [{ label: '全部', value: '' }, ...(parameter.choices || [])] : parameter.choices || []" :aria-label="parameter.title || parameter.key" :aria-required="!!parameter.required" :placeholder="filterHint(parameter)" @change="(value) => emit('localChange', parameter.key, String(value ?? ''))" />
          <ReportDateRange v-else-if="parameter.type === 'DATE_RANGE' || parameter.type === 'DATETIME_RANGE'" :value="rangeValue(parameter.key)" :show-time="parameter.type === 'DATETIME_RANGE'" :value-format="parameter.type === 'DATE_RANGE' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm:ss'" :aria-label="parameter.title || parameter.key" :aria-required="!!parameter.required" :placeholder="[filterHint(parameter) + '开始', filterHint(parameter) + '结束']" :style="{ minWidth: `${reportParameterMinimumWidthRem(parameter.type)}rem` }" @change="(value,period) => emit('localChange', parameter.key, Array.isArray(value) && value.length === 2 && value.every((item) => typeof item === 'string' && item) ? `${value[0]}/${value[1]}` : '',period)" />
          <DatePicker v-else-if="parameter.type === 'DATE' || parameter.type === 'DATETIME'" :value="localValues[parameter.key] || undefined" :show-time="parameter.type === 'DATETIME'" :value-format="parameter.type === 'DATE' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm:ss'" :aria-label="parameter.title || parameter.key" :aria-required="!!parameter.required" :placeholder="filterHint(parameter)" :style="{ minWidth: `${reportParameterMinimumWidthRem(parameter.type)}rem` }" @change="(value) => emit('localChange', parameter.key, typeof value === 'string' ? value : '')" />
          <Input v-else :type="parameter.type === 'NUMBER' ? 'number' : 'text'" :value="localValues[parameter.key] || ''" :maxlength="256" :aria-label="parameter.title || parameter.key" :aria-required="!!parameter.required" :placeholder="filterHint(parameter)" @change="emit('localChange', parameter.key, ($event.target as HTMLInputElement).value)" />
          </label>
        </Tooltip>
      </div>
    <div v-if="!designPreview && !restricted" class="report-card-actions">
      <Tooltip v-if="!repeatedGroups && component.type !== 'TABLE' && component.type !== 'METRIC'" :title="isDataOpen ? '收起数据' : '查看数据'" :trigger="['hover','focus']"><button  type="button" class="report-icon-button"  :aria-label="`${isDataOpen ? '收起' : '查看'}${component.title}数据`" :aria-expanded="isDataOpen" :disabled="!result" @click="openData = !isDataOpen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM4 10h16M10 10v9" /></svg></button></Tooltip>
      <Tooltip title="刷新" :trigger="['hover','focus']"><button type="button" class="report-icon-button"  :aria-label="`刷新${component.title}`" :disabled="missingRequired || componentState?.loading" @click="emit('refresh', component.id)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5.6 9a7 7 0 0 1 11.7-2L20 12M4 12l2.7 5A7 7 0 0 0 18.4 15" /></svg></button></Tooltip>
      <Popover v-if="plainTable && items.length" v-model:open="columnsOpen" placement="bottomRight" trigger="click">
        <template #content>
          <section class="report-column-settings" aria-label="列设置">
            <header><strong>列设置</strong>
              <Button size="small" type="link" :disabled="all" @click="showAll">全部显示</Button>
              <Button size="small" type="link" :disabled="!changed" @click="reset">恢复默认</Button>
            </header>
            <CrudColumnList :active="columnsOpen" :items="items" @toggle="toggle" @move="move" @shift="shift" />
          </section>
        </template>
        <Tooltip :title="columnsOpen ? undefined : '列设置'" :trigger="['hover','focus']">
          <button type="button" class="report-icon-button" :aria-label="component.title+'列设置'" :aria-expanded="columnsOpen" @keydown.esc="columnsOpen=false">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h5m4 0h9M3 12h11m4 0h3M3 18h2m4 0h12"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="7" cy="18" r="2"/></svg>
          </button>
        </Tooltip>
      </Popover>
      <Tooltip v-if="printing && exportEnabled" title="打印 / PDF" :trigger="['hover','focus']"><button  type="button" class="report-icon-button" :aria-label="'打印'+component.title"  :disabled="!result||componentState?.loading" @click="emit('print',component.id)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1"/></svg></button></Tooltip>
      <Tooltip v-if="exportEnabled" title="导出" :trigger="['hover','focus']"><button  type="button" class="report-icon-button"  :aria-label="`导出${component.title}`" :disabled="missingRequired || componentState?.missingRequired || (result?.pivot && componentState?.loading)" @click="result?.pivot ? emit('export', component,pivotAxes) : emit('export',component,undefined,plainTable ? items : undefined)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 17v3h14v-3" /></svg></button></Tooltip>
      <Tooltip v-if="result?.stats" :trigger="['hover','focus']">
        <template #title>{{ result.stats.elapsedMs }} ms · {{ result.pivot ? (result.pivot.levels[0]?.values.length ?? 0) + ' 个分组' : result.rows.length + ' 行' }}{{ result.stats.reused ? ' · 已复用' : '' }}</template>
        <button type="button" class="report-icon-button" :aria-label="component.title+'查询详情'">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/></svg>
        </button>
      </Tooltip>
    </div>
      <button v-if="paged && componentState?.loading" type="button" class="text-primary" @click="emit('cancelQuery', component.id)">取消查询</button>

      <button v-if="diagnostics && result?.stats" type="button" class="text-primary" @click="emit('turn',component.id,result.stats.pageIndex,result.stats.pageSize,true)">诊断</button>
    </CardHeader>
    <CardContent class="report-content" :style="effectiveSpacing(spacingDefaults, component.spacing)?.padding ? { padding: 0 } : undefined">
    <section v-if="component.unboundPreview && component.type==='DECORATION'" class="dataset-placeholder">
      <strong>{{ component.title }}</strong>
      <div>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65">
          <ellipse cx="12" cy="5" rx="8" ry="3" />
          <path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0" />
        </svg>
        <b>未关联数据集</b>
        <span>返回设计，在这张图表上选择「关联数据集」</span>
      </div>
    </section>
    <ReportDecoration v-else-if="component.type === 'DECORATION'" :decoration="component.decoration" />
    <div v-else-if="restricted" role="status" class="report-access-mask" aria-label="无权查看">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3" /></svg>
      <strong>无权查看</strong>
    </div>
    <div v-else-if="queryFailed" role="alert" class="report-query-mask">
      <span>{{ componentState?.hint || '请检查数据集是否正确' }}</span>
      <button type="button" class="text-primary" :disabled="componentState?.loading" @click="emit('refresh',component.id)">重试</button>
    </div>
    <Spin v-else :spinning="componentState?.loading || false">
      <div v-if="pivotSortOptions.length" class="dimension-setting">
        <label>指标排序 <select aria-label="交叉表排序指标" :value="sorting?.sortBy ?? ''" @change="sortPivot(($event.target as HTMLSelectElement).value)">
          <option value="">初始顺序</option><option v-for="option in pivotSortOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select></label>
        <button v-if="sorting" type="button" @click="emit('sortChange', component.id, { ...sorting, sortDirection: sorting.sortDirection === 'ASC' ? 'DESC' : 'ASC' })">{{ sorting.sortDirection === 'ASC' ? '升序' : '降序' }}</button>
      </div>
      <div v-if="componentState?.cancelled" role="status">查询已取消</div>
      <div v-else-if="componentState?.versionMismatch" role="alert" class="text-destructive p-3">报表已更新，请重新打开报表。</div>
      <div v-else-if="componentState?.missingRequired" role="status" class="text-muted-foreground p-3">{{componentState.hint||'请选择该图表的必填条件'}}</div>
      <template v-else-if="result">
        <div v-if="actions.length" class="report-hint">{{indexes.includes(-1)?'请切回已配置的分组字段':'点击分组数据可'+actionLabel+(actions.some(a=>a.mode==='DRILL') && actions.some(a=>a.mode==='LINK')?'并联动筛选':'')}}</div>
        <ReportVisual :columns="titles" v-if="component.visual?.kind" :visual="themedVisual" :height="size.plot" :formats="formats" :rows="result.rows" :partial="result.hasMore||!!result.stats&&(result.stats.pageIndex!==1||result.stats.total>result.rows.length)" />
        <ReportTree @pick="pick" :interactive="!!actions.length" v-else-if="component.treeFields" :levels="component.treeFields" :ids="result.outputFieldIds??[]" :rows="result.rows" :columns="titles" :formats="formats" :partial="result.hasMore||!!result.stats&&result.stats.total>result.rows.length" />
        <ReportSheetView v-else-if="component.sheet" :cells="result.cells" :partial="result.hasMore||!!result.stats&&(result.stats.total>result.rows.length||result.stats.pageIndex!==1)"  :sheet="component.sheet" :fields="result.outputFieldIds??[]" :rows="result.rows"/>
        <ReportPivotTable @print-page="emit('printPage',component.id,$event)" v-else-if="result.pivot" :rules="component.formatRules" :output-ids="result.outputFieldIds" :action-indexes="indexes" :action-label="actionLabel" @pick="pick" :data="result.pivot" :titles="titles" :formats="formats"  :restored="restoredPivot" @change="pivotAxes=$event; if(result.pivot.interactive) emit('layoutChange',component.id,$event)" />
        <div v-else-if="component.type === 'METRIC'" class="report-metric" :style="css(styles[0]?.[0])"><MetricReading :rows="result.rows" :formats="formats" :visual="themedVisual" :rule-icon="styles[0]?.[0]?.icon" /></div>
        <template v-else>
          <div v-if="repeatedGroups" role="status" class="report-hint">当前维度组合有重复，已按原分组显示数据。</div>
          <ReportChart :visual="themedVisual" :cells="result.cells" :partial="result.hasMore || !!result.stats && (result.stats.pageIndex!==1||result.stats.total>result.rows.length)" :reference-line="component.referenceLine" :plot-mode="component.plotMode" :pie-style="component.pieStyle" v-else-if="component.type === 'BAR' || component.type === 'LINE' || component.type === 'PIE'" @pie-change="emit('pieChange',component.id,$event)" :paints="styles" @pick="pick" :type="component.type" :columns="titles" :formats="formats" :dimension-count="selection?.dimensions.length || 1" :rows="result.rows" :aspect-ratio="!size.height && (!component.heightMode || component.heightMode==='AUTO') ? component.aspectRatio : undefined" :height="size.plot" />
          <div v-if="component.type !== 'TABLE' && (repeatedGroups || isDataOpen)" class="report-data-details"><Table @change="sortTable" :columns="columns" :data-source="rows" :pagination="false" size="small" :scroll="{ x: true }" /></div>
          <div v-if="component.type==='TABLE'" class="report-responsive-table">
            <div class="table-scroll"><div :style="{minWidth:tableColumns.length*8+'rem'}"><Table @change="sortTable" :columns="tableColumns" :data-source="rows" :pagination="false" size="small" /></div></div>
          </div>
        </template>
        <div v-if="!result.pivot && result.stats && component.type==='TABLE' && (!component.visual?.kind || result.stats.total>result.stats.pageSize)" class="flex flex-wrap items-center justify-end gap-3 pt-2 text-sm">
          <span>共 {{result.stats.total}} 条</span>
          <select aria-label="每页条数" class="bg-background rounded border" :value="result.stats.pageSize" @change="e=>emit('turn',component.id,1,Number((e.target as HTMLSelectElement).value))"><option v-for="n in [10,20,50,100]" :key="n" :value="n">每页 {{n}} 条</option></select>
          <button type="button" :disabled="result.stats.pageIndex<=1" @click="emit('turn',component.id,result.stats.pageIndex-1,result.stats.pageSize)">上一页</button>
          <input aria-label="跳转页码" class="bg-background w-16 rounded border text-center" type="number" min="1" :max="Math.max(1,Math.ceil(result.stats.total/result.stats.pageSize))" :value="result.stats.pageIndex"
            @change="e=>emit('turn',component.id,Math.min(Math.max(1,Math.ceil(result!.stats!.total/result!.stats!.pageSize)),Math.max(1,Math.floor(Number((e.target as HTMLInputElement).value)))),result!.stats!.pageSize)" />
          <span>/ {{ Math.max(1,Math.ceil(result.stats.total/result.stats.pageSize)) }}</span>
          <button type="button" :disabled="!result.hasMore" @click="emit('turn',component.id,result.stats.pageIndex+1,result.stats.pageSize)">下一页</button>
        </div>
        <div v-else-if="result.hasMore" class="report-hint">结果已按配置限制显示数量</div>
        <div v-for="note in result.stats?.diagnostics" :key="note" class="text-muted-foreground text-xs">{{note}}</div>
      </template>
    </Spin>
    </CardContent>
  </Card>
</template>

<style scoped>
.report-card {position:relative;isolation:isolate;}
.report-card { position: relative; min-width: 0; overflow: auto; }
.report-card-auto { overflow: visible; }
.report-card-header { display: flex; flex-flow: row wrap; align-items: center; gap: 0.625rem; }
.report-card-title { color: #6258eb; font-size: var(--report-title-size, 1rem); }
.report-local-parameters { display: flex; flex: 1 1 auto; flex-wrap: wrap; align-items: center; gap: 0.5rem; min-width: 0; }
.report-local-parameters label { display: flex; flex-wrap: wrap; align-items: center; gap: 0.375rem; font-size: 0.75rem; }
.report-local-parameters :deep(.ant-select), .report-local-parameters :deep(.ant-picker), .report-local-parameters :deep(input) { min-width: 7.5rem; }
.report-card-actions { display: flex; gap: 0.25rem; margin-left: auto; }
.report-icon-button { display: grid; place-items: center; width: 1.75rem; height: 1.75rem; border: 0; border-radius: 0.25rem; background: transparent; color: #6258eb; cursor: pointer; opacity: 0; }
.dimension-setting { display: flex; align-items: center; flex-wrap: wrap; gap: 0.375rem; font-size: 0.75rem; }
.report-ranking-hint { color: hsl(var(--muted-foreground)); font-size: 0.75rem; }
.report-card:hover .report-icon-button, .report-card:focus-within .report-icon-button, .report-icon-button[aria-expanded='true'] { opacity: 1; }
@media (hover: none) { .report-icon-button { opacity: 1; } }
.report-icon-button:hover, .report-icon-button:focus-visible, .report-icon-button[aria-expanded='true'] { background: rgb(98 88 235 / 12%); }
.report-icon-button:disabled { opacity: .45; cursor: default; }
.report-icon-button svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.report-tone-lavender { background: linear-gradient(115deg, #eef5ff 0%, #fff 55%, #f5efff 100%); border-color: #d7d0ff; }
.report-tone-rose { background: linear-gradient(115deg, #fff1f1 0%, #fff 64%, #f9f5ff 100%); border-color: #f2dfe5; }
.report-tone-amber { background: linear-gradient(115deg, #fff7e6 0%, #fff 65%, #f6fbfb 100%); border-color: #f4dfb7; }
.dark .report-tone-lavender, .dark .report-tone-rose, .dark .report-tone-amber { background: hsl(var(--card)); border-color: hsl(var(--border)); }
.dark .report-card-title { color: #b5acff; }
.report-metric { font-size: 2.25rem; font-weight: 600; letter-spacing: -0.03em; white-space: pre-wrap; overflow-wrap: anywhere; }
.report-data-details, .report-hint { margin-top: 0.5rem; }
.report-hint { color: hsl(var(--muted-foreground)); font-size: 0.75rem; }
.report-responsive-table{min-width:0;min-height:0;display:flex;flex:1;flex-direction:column}
.report-column-settings{width:min(20rem,76vw)}
.report-column-settings header{display:flex;align-items:center;gap:.25rem;padding-bottom:.5rem;margin-bottom:.25rem;border-bottom:1px solid hsl(var(--border))}
.report-column-settings strong{margin-right:auto}
.table-scroll{min-height:0;flex:1 1 auto;overflow:auto;max-height:60vh}
.table-scroll :deep(th){position:sticky!important;top:0;z-index:1;min-width:8rem;overflow-wrap:anywhere}
.table-scroll :deep(table){width:100%}
.report-fit-card .table-scroll,.report-screen-fit .table-scroll{max-height:none}
/* 数据滚动只发生在表体，避免加载容器把整张卡片撑开。 */
.report-fit-card:has(.report-responsive-table) :deep(.report-content),
.report-fit-card:has(.report-responsive-table) :deep(.report-content > .ant-spin-nested-loading),
.report-fit-card:has(.report-responsive-table) :deep(.report-content > .ant-spin-nested-loading > .ant-spin-container) {
  min-height:0;flex:1 1 0;
}
.table-scroll :deep(.ant-table-wrapper){min-width:0}
.table-scroll :deep(.ant-table-cell){overflow-wrap:anywhere}

/* 整卡拒绝状态不渲染旧图表或交互控件，蒙版覆盖标题与数据区域。 */
.report-content:has(.report-query-mask) {position:relative;min-height:9rem;flex:1}
.report-query-mask {position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.625rem;padding:1rem;background:hsl(var(--muted)/.94);text-align:center;overflow:auto}
.report-card-restricted { position: relative; min-height: 12rem; overflow: hidden; }
.report-access-mask { position: absolute; inset: 0; z-index: 2; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .75rem; background: hsl(var(--muted, 220 14% 92%)); color: hsl(var(--muted-foreground, 220 12% 40%)); pointer-events: auto; user-select: none; }
.report-access-mask svg { width: 2.5rem; height: 2.5rem; fill: none; stroke: currentColor; stroke-width: 1.7; }
.report-access-mask strong { font-size: 1.125rem; font-weight: 600; }

</style>

<style scoped>
.dataset-placeholder {
  display: grid;
  width: 100%;
  min-height: min(12rem, 100%);
  gap: .75rem;
  color: hsl(var(--foreground));
}
.dataset-placeholder strong {font-size: 1rem; overflow-wrap:anywhere}
.dataset-placeholder div {
  display: grid;
  justify-items: center;
  align-content:center;
  gap: .45rem;
  text-align:center;
  padding: 1.25rem .75rem;
  border: 1px dashed hsl(var(--primary) / .3);
  border-radius: .625rem;
  background: hsl(var(--primary) / .035);
}
.dataset-placeholder svg {width: 1.8rem; height: 1.8rem; color: hsl(var(--primary))}
.dataset-placeholder span {font-size: .8125rem; color: hsl(var(--muted-foreground))}
</style>
