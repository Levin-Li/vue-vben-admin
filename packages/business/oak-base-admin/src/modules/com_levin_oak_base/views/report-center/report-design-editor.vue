<script setup lang="ts">
import ReportSimulation from './report-simulation.vue';
import {reportSourceLabel} from './report-source-label';
import { tenantReportSource } from '../../report-agent-boundary';
import { extendedPlots,allowsReference,isExtendedPlot } from './report-plot-modes';
import ReportMetricEditor from './report-metric-editor.vue';
import ReportPixels from './report-pixels.vue';
import ReportDesignLength from './report-design-length.vue';
import { designModalWidth, toDesignRem } from '@levin/admin-framework/framework-commons/shared/design-scale';
import type { ReportComponent, ReportDataset, ReportGradient, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import type { ReportDatabaseType, ReportExternalMetadata } from '../../api/report-data-source-service';
import { computed, provide, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { IconifyIcon } from '@vben/runtime/icons';
import { Alert, Button, Input, InputNumber, message, Modal, Popconfirm, Popover, Select, Switch, Tag, Tooltip } from 'ant-design-vue';
import ReportDatabaseIcon from './report-database-icon.vue';
import ReportQueryDataset from './report-query-dataset.vue';
import { reportQueryValidationKey, reportQueryDatasetScopeKey, type QueryEditorValidation } from './report-query-validation';
import ReportHavingEditor from './report-having-editor.vue';
import ReportAnalysisEditor from './report-analysis-editor.vue';
import ReportJoinEditor from './report-join-editor.vue';
import { assignRole, describeReport, formulaFields, modeOf, roles, roleName, stats } from './report-join-rules';
import ReportLogicEditor from './report-logic-editor.vue';
import ReportFormulaEditor from './report-formula-editor.vue';
import { periods } from './report-formula';
import ReportExpressionEditor from './report-expression-editor.vue';
import { manyValues, noValue, valueOptions } from './report-operators';
import { initialDatasetFilters, datasetConditionFields, availableRelations, changeLayout, datasetFields, duplicateDataset } from './report-design';
import { backgroundImage, isReportColor, reportBackground } from '../report-view/report-background';
import { layoutRowsForDesign, removeLayoutItem, setLayoutDirection, setLayoutPadding, setLayoutRadius } from './report-layout';
import { filterCatalogOption } from './report-projection';
import { contextTitle } from './report-context-options';
import { syncScopeConditions, scopeNames, scopeShort, canDisableScope } from './report-scope-conditions';
import { canCopyScopeConditions } from '../report-designer/shared-dataset-copy';
import { syncModelSources, removeDatasetBranch, reportDatasetCatalog, setExternalDatasetSource } from './report-dataset-catalog';
import { hasInvalidLocalExternalRelations, isExternalReportDataSource } from './report-source-kind';
import { reportExternalDesignProvider } from './report-external-provider';
import type { ReportExternalSourceProvider } from './report-external-provider';
import { useReportLayoutEditor } from './use-report-layout-editor';
import { useReportDatasetFields } from './use-report-dataset-fields';
import { useReportDatasetFilters } from './use-report-dataset-filters';
import { vLocalEditor } from '@levin/admin-framework/framework-commons/shared/ui-semantics';
import { useReportEditorSession } from './use-report-editor-session';

import { inject } from 'vue';
import { canvasKey } from '../report-designer/saved-canvas';
import ReportDesignPreviewCard from './report-design-preview-card.vue';
import ReportChartSpacingControl from './report-chart-spacing-control.vue';
import ReportDimensions from './report-dimensions.vue';
import { changeHeight } from './report-size';
import ReportFontScale from './report-font-scale.vue';
import ReportDecorationEditor from './report-decoration-editor.vue';
import ReportDesignBranch from './report-design-branch.vue';
import ReportFilterManager from './report-filter-manager.vue';
import ReportChartFilterEditor from './report-chart-filter-editor.vue';
import ReportPrintEditor from './report-print-editor.vue';
import ReportFormatEditor from './report-format-editor.vue';
import ReportDashboardEditor from './report-dashboard-editor.vue';
import ReportInteractionEditor from './report-interaction-editor.vue';
import ReportReuse from './report-reuse.vue';
import ReportEventTemplate from './report-event-template.vue';
import {pruneQueryInputs} from './report-combinations';
import ReportCombinationEditor from './report-combination-editor.vue';
import ReportVisualSettings from './report-visual-settings.vue';
import { kinds, type VisualKind } from '../report-view/visuals/options';
import ReportProjectionEditor from './report-projection-editor.vue';
import ReportViewport from './report-viewport.vue';
import { mountReportViewport } from './report-viewport';
import ReportSurface from '../report-view/report-surface.vue';
import ReportExternalDatasetPicker from './report-external-dataset-picker.vue';
import ReportExternalRelationEditor from './report-external-relation-editor.vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();
// 独立数据集编辑器不接入报表画布取数。
const canvasResults = inject(canvasKey, undefined);

const props = defineProps<{
  legacyDatasetEditor?: boolean;
  catalog: ReportSourceCatalog;
  disabled?: boolean;
  allowSavedDataPreview?: boolean;
  allowSharedDatasets?: boolean;
  allowShareDataset?: boolean;
  datasetOnly?: boolean;
  allowExternalDataSources?: boolean;
  allowCreateDataSource?: boolean;
  externalContextKey?: string;
  externalDatabaseTypes?: ReportDatabaseType[];
  externalSourceProvider?: ReportExternalSourceProvider;
}>();
const queryValidations=new Map<symbol,QueryEditorValidation>();
provide(reportQueryValidationKey,queryValidations);
function finishDataset(save:boolean){if(save){for(const validation of queryValidations.values())if(validation.scope===editingDataset.value){const error=validation.validate();if(error){message.warning(error);return;}}}closeDataset(save);}
const emit = defineEmits<{ 'save-preview-dataset': [string, 5 | 10]; 'image-pending': [boolean]; 'external-loading': [boolean]; 'preview-saved-dataset': [string]; 'share-dataset': [string]; 'copy-shared-dataset': []; 'close-shared-dataset': [] }>();
// 页面草稿只在本地编辑；保存与发布由上层统一调用后端服务。
const design = defineModel<ReportPageDesign>({ required: true });
// 未提供身份与组织上下文键时，即使调用方误开开关也不加载外部目录。
const externalEnabled = computed(() => !!props.allowExternalDataSources && !!props.externalContextKey && !!props.externalDatabaseTypes?.length);
const sourceChoices = ref<import('../../api/report-definition-management-service').ReportDesignDataSource[]>([]);
const externalMetadata = ref<Record<string, ReportExternalMetadata>>({});
const externalPickerDataset = ref('');
const pickerTarget = computed(() => design.value.datasets.find((item) => item.id === externalPickerDataset.value));
let pickerRevision = 0;
watch(externalPickerDataset, () => { pickerRevision++; }, { flush: 'sync' });
let externalGeneration = 0;
const externalRequests = new Map<string, number>();
const externalPending = ref(0);
const externalInFlight = new Map<string, { serial: number; promise: Promise<void> }>();
let externalQueue: Promise<void> = Promise.resolve();
let externalDisposed = false;
let externalInitialized = false;
const catalogFor = (dataset?: ReportDataset) => dataset
  ? reportDatasetCatalog(dataset, props.catalog, externalMetadata.value) : props.catalog;
// 自动加载、重新打开和手动选择共用队列，避免并发占用同一用户的目录读取额度。
function queueMetadata(read: () => Promise<void>) {
  externalPending.value++;
  if (!externalDisposed && externalPending.value === 1) emit('external-loading', true);
  const operation = externalQueue.then(read).finally(() => {
    externalPending.value--;
    if (!externalDisposed && externalPending.value === 0) emit('external-loading', false);
  });
  externalQueue = operation.catch(() => {});
  return operation;
}
async function loadExternalMetadata(id: string, refresh = false) {
  if (!externalEnabled.value || (externalMetadata.value[id] && !refresh)) return;
  const serial = externalGeneration;
  const active = externalInFlight.get(id);
  if (active?.serial === serial && !refresh) return active.promise;
  if (refresh) { const next = { ...externalMetadata.value }; delete next[id]; externalMetadata.value = next; }
  const request = (externalRequests.get(id) || 0) + 1;
  externalRequests.set(id, request);
  const operation = queueMetadata(async () => {
    if (serial !== externalGeneration || !externalEnabled.value || externalDisposed) return;
    try {
      const metadata = await (props.externalSourceProvider || reportExternalDesignProvider).metadata(id);
      if (serial === externalGeneration && request === externalRequests.get(id) && externalEnabled.value && metadata.dataSourceId === id)
        externalMetadata.value = { ...externalMetadata.value, [id]: metadata };
    } catch { if (serial === externalGeneration && request === externalRequests.get(id) && !externalDisposed) message.warning('无法读取外部数据源表和字段'); }
  });
  externalInFlight.set(id, { serial, promise: operation });
  try {
    await operation;
  } finally {
    if (externalInFlight.get(id)?.promise === operation) externalInFlight.delete(id);
  }
}
watch(() => [props.externalContextKey, props.allowExternalDataSources, props.externalDatabaseTypes?.join('|'), props.externalSourceProvider] as const, () => {
  externalGeneration++; externalRequests.clear(); externalMetadata.value = {}; externalPickerDataset.value = ''; sourceChoices.value=[];
  // 数据集页面挂载后会立即打开数据集；避免初始化与打开操作并发请求同一主体的目录。
  const waitForDatasetOpen = !externalInitialized && props.datasetOnly;
  externalInitialized = true;
  if (waitForDatasetOpen) return;
  if (externalEnabled.value) for (const dataset of design.value.datasets)
    if (isExternalReportDataSource(dataset.dataSourceId) && dataset.dataSourceId) void loadExternalMetadata(dataset.dataSourceId);
}, { immediate: true });
onBeforeUnmount(() => { externalGeneration++; externalMetadata.value = {}; if (externalPending.value) emit('external-loading', false); externalDisposed = true; });
function applyExternalSource(metadata: ReportExternalMetadata, root: string) {
  const dataset = pickerTarget.value;
  if (!dataset || dataset.sharedDatasetId || props.disabled || !externalEnabled.value) return;
  const serial = externalGeneration;
  const revision = pickerRevision;
  const sameTable = dataset.dataSourceId === metadata.dataSourceId && dataset.root === root;
  const apply = () => {
    if (props.disabled || !externalEnabled.value || serial !== externalGeneration || externalDisposed
        || revision !== pickerRevision || pickerTarget.value !== dataset || dataset.sharedDatasetId) return;
    externalRequests.set(metadata.dataSourceId, (externalRequests.get(metadata.dataSourceId) || 0) + 1);
    externalMetadata.value = { ...externalMetadata.value, [metadata.dataSourceId]: metadata };
    if (!sameTable) {
      delete bulkFields.value[dataset.id];
      setExternalDatasetSource(dataset, metadata, root);
      clearDatasetComponentBindings(dataset);
    }
    externalPickerDataset.value = '';
  };
  if (sameTable) return apply();
  if (dataset.fields.length || dataset.filters.length || dataset.relations.length
      || design.value.components.some((component) => component.dataset === dataset.id
        && (Object.keys(component.bindings).length || design.value.parameters.some((parameter) => parameter.owner === component.id))))
    Modal.confirm({ width: '26rem', title: '更换数据源？', content: '现有字段、关联、筛选、图表绑定和图表私有条件将被清除。', onOk: apply });
  else apply();
}
const datasetScroll = ref<HTMLElement>();
const datasetOverflow = ref(false);
const datasetCanScrollLeft = ref(false);
const datasetCanScrollRight = ref(false);
let datasetResizeObserver: ResizeObserver | undefined;
function updateDatasetScroll() {
  const element = datasetScroll.value;
  if (!element) return;
  // 按不占用箭头的可用宽度判断，避免窗口变宽后箭头挤占空间导致无法消失。
  const strip = element.parentElement;
  const arrow = strip?.querySelector<HTMLElement>('.dataset-scroll-arrow');
  const reserved = strip && arrow
    ? 2 * (arrow.offsetWidth + (parseFloat(getComputedStyle(strip).columnGap) || 0))
    : 0;
  datasetOverflow.value = element.scrollWidth > element.clientWidth + reserved + 1;
  datasetCanScrollLeft.value = element.scrollLeft > 1;
  datasetCanScrollRight.value = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
}
function scrollDatasets(direction: number) {
  const strip = datasetScroll.value;
  if (!strip) return;
  const card = strip.querySelector<HTMLElement>('.dataset-card');
  const step = (card?.offsetWidth ?? strip.clientWidth) + (parseFloat(getComputedStyle(strip).columnGap) || 0);
  strip.scrollBy({ left: direction * Math.min(step, strip.clientWidth), behavior: 'smooth' });
}
onMounted(() => {
  if (datasetScroll.value && typeof ResizeObserver !== 'undefined') {
    datasetResizeObserver = new ResizeObserver(updateDatasetScroll);
    datasetResizeObserver.observe(datasetScroll.value);
  }
  updateDatasetScroll();
});
watch(() => design.value.datasets.length, () => { void nextTick(updateDatasetScroll); });
onBeforeUnmount(() => datasetResizeObserver?.disconnect());
const componentsById = computed(() => Object.fromEntries(design.value.components.map((item) => [item.id, item])));
const {
  addContainer,
  removeNode,
  setChartSpacing,
  changeChartSpacing,
  setDefaultSpacing,
  dragging,
  startCanvasDrag,
  onCanvasDrop,
  onDrop,
  startGridDrag,
  onGridDrop,
} = useReportLayoutEditor(design, props, componentsById);
const {
  bulkFields,
  datasetSteps,
  datasetStepOptions,
  showDatasetStep,
  fieldOptions,
  unusedFieldOptions,
  appendSelectedFields,
  setDatasetTitle,
  changeField,
  changeProjectionField,
  isDateField,
  setGrain,
  appendField,
  moveField,
  setDatasetLimit,
  isNumericField,
  aggregationOptions,
  changeDisplay,
  changeSort,
  aggregationChanged,
} = useReportDatasetFields(design, catalogFor, cleanBindings);
const {
  filterOperatorOptions,
  conditionFieldOptions,
  appendFilter,
  filterValueOptions,
  setFilterValue,
  changeFilterField,
  filterFieldType,
  setFilterLiteral,
  setFilterOperator,
  literalPlaceholder,
  isTimeFilter,
  setBoundary,
} = useReportDatasetFilters(design, props, catalogFor, changeField, removeBinding, cleanBindings);
const {
  chartCycle, datasetCycle,
  editingDataset,
  editingChart,
  editingFilter,
  datasetSnapshot,
  chartIsNew,
  quickChart,
  openDataset,
  openFilters,
  closeFilters,
  newDataset,
  closeDataset,
  openChart,
  beginAddChart,
  changeChartType,
  changeVisual,
  closeChart,
  copyChart,
  setComponentDataset,
} = useReportEditorSession(design, props, catalogFor, externalEnabled, externalPickerDataset, loadExternalMetadata);
provide(reportQueryDatasetScopeKey,editingDataset);
// 每次打开样式从基础设置开始，不把页签写入报表。
const styleTab = ref('基本样式');
watch(editingChart,()=>{styleTab.value='基本样式'});

// 样式与数据引用使用独立会话；创建数据集复用报表级编辑器。
const moreDatasetSettings=ref<Record<string,boolean>>({});
const creationOpen=ref(false);
const creationMode=ref('NEW');
// 数据源较少，入口直接列出授权连接；模型与系统实体共用系统数据源。
const sourceMenuOpen = ref(false);
const sourceMenuTarget = ref<'REPORT'|'ASSOCIATION'>('REPORT');
// 两个入口只挂载当前打开的列表，关闭时立即废弃仍在返回的目录请求。
const sharedMenu = computed(() =>
  sourceMenuOpen.value && props.allowSharedDatasets && !props.disabled && !props.datasetOnly
    ? sourceMenuTarget.value : undefined,
);
watch(sharedMenu, (target, previous) => {
  if (previous) emit('close-shared-dataset');
  if (target) emit('copy-shared-dataset');
}, { flush: 'sync' });

function finishShared(id: string) {
  // 只在成功后选中新增的数据集，图表关联仍需用户确认。
  if (sharedMenu.value === 'ASSOCIATION' && associatingChart.value) {
    associatedDataset.value = id;
    associationCreating.value = false;
  }
  sourceMenuOpen.value = false;
}
const sourceMenuLoading = ref(false);
const previewSize = ref<5 | 10>(5);
const sourceCreationBusy=ref(false);
async function showSourceMenu(open:boolean) {
  sourceMenuOpen.value = open;
  if (open) await loadSourceChoices();
}
async function loadSourceChoices() {
  if (!externalEnabled.value || sourceMenuLoading.value) return;
  const generation = externalGeneration;
  sourceMenuLoading.value = true;
  try {
    const choices = await (props.externalSourceProvider || reportExternalDesignProvider).list();
    if (!Array.isArray(choices)) throw new Error('数据源目录返回格式无效');
    if (generation === externalGeneration && !externalDisposed) sourceChoices.value = choices;
  } catch { message.warning('无法读取可选数据源'); }
  finally { sourceMenuLoading.value = false; }
}
function startNewDataset(target:'REPORT'|'ASSOCIATION'='REPORT'){ sourceMenuTarget.value=target; if(props.legacyDatasetEditor){ if(!props.allowSharedDatasets)newDataset(false);else{creationMode.value='NEW';creationOpen.value=true;} return; } void showSourceMenu(true); }
async function createForSource(id?:string) {
  if (props.disabled || sourceCreationBusy.value) return;
  const generation=externalGeneration;
  const chart=sourceMenuTarget.value==='ASSOCIATION'?associatingChart.value:undefined;
  sourceCreationBusy.value=true;
  sourceMenuOpen.value = false;
  try {
  if (id) {
    await loadExternalMetadata(id);
    if (generation!==externalGeneration || externalDisposed || props.disabled || chart && chart!==associatingChart.value) return;
    const metadata = externalMetadata.value[id];
    if (!metadata?.tables.length) { message.warning('数据源暂无可用对象'); return; }
    newDataset(false);
    const dataset = design.value.datasets.find(item=>item.id===editingDataset.value);
    if (dataset) setExternalDatasetSource(dataset, metadata, metadata.tables[0]!.id);
    externalPickerDataset.value = '';
  } else {
    newDataset(false);
    const dataset = design.value.datasets.find(item=>item.id===editingDataset.value);
    if (dataset) { dataset.dataSourceId = '__system__'; syncModelSources(dataset, props.catalog); }
    externalPickerDataset.value = '';
  }
  } finally { sourceCreationBusy.value=false; }
}
function createDataset(){creationOpen.value=false;if(creationMode.value==='NEW')newDataset(false);else void showSourceMenu(true);}
// 同一来源目录供卡片和弹窗复用，避免为每个数据集请求一次。
function databaseTypeFor(dataset:ReportDataset){
  return isExternalReportDataSource(dataset.dataSourceId)
    ? sourceChoices.value.find(source=>source.id===dataset.dataSourceId)?.databaseType
    : props.catalog.systemDatabaseType;
}
watch(()=>[externalEnabled.value,props.externalContextKey,design.value.datasets.some(d=>isExternalReportDataSource(d.dataSourceId))],
  ([enabled,,external])=>{if(enabled&&external&&!props.legacyDatasetEditor&&!sourceChoices.value.length)void loadSourceChoices()},
  {immediate:true});
function datasetSourceTitle(dataset:ReportDataset) {
  if (!isExternalReportDataSource(dataset.dataSourceId)) return '系统数据源';
  return sourceChoices.value.find(source=>source.id===dataset.dataSourceId)?.name || '外部数据源 · '+dataset.dataSourceId;
}
function savePreviewDataset(id:string) {
  finishDataset(true);
  if (!editingDataset.value) emit('save-preview-dataset', id, previewSize.value);
}
const associatingChart = ref('');
const associatedDataset = ref('');
const associationCreating = ref(false);
const chartLayoutNode = computed(() => {
  const find = (nodes: import('../../api/report-definition-management-service').ReportLayoutNode[]): import('../../api/report-definition-management-service').ReportLayoutNode | undefined => {
    for (const node of nodes) {
      if (node.type === 'CHART' && node.componentId === editingChart.value) return node;
      if (node.type !== 'CHART') { const child = find(node.children); if (child) return child; }
    }
    return undefined;
  };
  return find(design.value.layoutRows || []);
});
function openChartStyle(id: string) {
  openChart(id);
  if (design.value.layout === 'GRID' && !design.value.layoutRows) {
    design.value.layoutRows = JSON.parse(JSON.stringify(layoutRowsForDesign(design.value)));
  }
}
function openChartAssociation(id: string) {
  const chart = design.value.components.find((item) => item.id === id);
  if (!chart || chart.type === 'DECORATION') return;
  associatingChart.value = id;
  associatedDataset.value = chart.dataset;
}
function finishAssociation() {
  const chart = design.value.components.find((item) => item.id === associatingChart.value);
  if (!chart || !design.value.datasets.some((item) => item.id === associatedDataset.value)) {
    message.warning('请选择报表数据集'); return;
  }
  setComponentDataset(chart, associatedDataset.value);
  associatingChart.value = '';
}
function createAssociationDataset() {
  if(props.legacyDatasetEditor) associationCreating.value = true;
  startNewDataset('ASSOCIATION');
}
watch(editingDataset, (current, previous) => {
  const selected = design.value.datasets.find(item=>item.id===current);
  if (!props.legacyDatasetEditor && selected && isExternalReportDataSource(selected.dataSourceId)) void loadSourceChoices();
  if (current || !previous || !associationCreating.value) return;
  if (design.value.datasets.some((item) => item.id === previous)) associatedDataset.value = previous;
  associationCreating.value = false;
});

const visibleCharts=computed(()=>design.value.components.filter(c=>!c.queryOnly));
const visibleRows = computed(() => layoutRowsForDesign(design.value));
const pageParameters = computed(() => design.value.parameters.filter((item) => !item.owner));
function makeDatasetLocal(dataset: ReportDataset) {
  if (props.disabled) return;
  if (!canCopyScopeConditions(dataset, props.catalog)) {
    message.warning('数据集关闭了部分范围条件，当前账号无权复制到本报表'); return;
  }
  delete dataset.sharedDatasetId; delete dataset.sharedDatasetVersion; dataset.permissionModel='DATASET';
}
watch(()=>design.value.datasets.map(item=>item.id).join('|'),(_current,previous)=>{if(!associationCreating.value)return;const added=design.value.datasets.find(item=>!(previous??'').split('|').includes(item.id));if(added&&!editingDataset.value){associatedDataset.value=added.id;associationCreating.value=false;}});
const openSelectEscapeEvents = new WeakSet<Event>();
function rememberOpenSelectEscape(event: KeyboardEvent) {
  // 捕获阶段记录展开状态，选择控件处理事件时可能立即移除展开标记。
  if (event.key === 'Escape' && event.target instanceof Element && event.target.closest('.ant-select-open')) openSelectEscapeEvents.add(event);
}
function keepEditorOnOpenSelect(event: KeyboardEvent) {
  // 先让选择控件处理 Escape，再阻止同一事件关闭外层编辑弹窗。
  if (openSelectEscapeEvents.has(event)) event.stopPropagation();
}
function setPageMode(value: unknown) {
  const mode = value === 'IMAGE' ? 'IMAGE' : 'GRADIENT';
  design.value.background.mode = mode;
  if (mode === 'GRADIENT' && !design.value.background.gradient) {
    const color = isReportColor(design.value.background.color) ? design.value.background.color : '#ffffff';
    design.value.background.gradient = { from: color, to: color, direction: 'DIAGONAL' };
  }
}
function seriesOptions(type: ReportComponent['type']) {
  const modes = type === 'LINE'
    ? [['AREA','面积图']]
    : [['HORIZONTAL','横向条形'],['STACK','堆叠柱'],['PERCENT','百分比堆叠'],
       ['COMBO','柱线组合'],['DUAL','柱线双轴'],
       ...Object.entries(extendedPlots).map(([key,info]) => [key,info[0]])];
  return [['DEFAULT','默认'], ...modes].map(([value,label]) => ({value,label}));
}
function setSeries(component: ReportComponent, value: string) {
  if (!seriesOptions(component.type).some(item => item.value === value)) return;
  if (value === 'DEFAULT') delete component.plotMode;
  else component.plotMode = value as ReportComponent['plotMode'];
  if (!allowsReference(component.plotMode)) delete component.referenceLine;
}

function setAspect(item:ReportComponent,value:string){
  if(value==='auto') delete item.aspectRatio;
  else item.aspectRatio=value==='custom'?1.5:Number(value);
}
const previewTarget = ref<HTMLElement>();
let previewWindow: Window | null = null;
function dropOnPreview(event: DragEvent, id: string) {
  if (design.value.layout !== 'GRID' || design.value.layoutRows?.length) return;
  event.stopPropagation();
  onDrop(design.value.components.findIndex(item => item.id === id));
}
const simulatorOpen = ref(false);
const fitSample=ref(false);
const simulatorOwner = ref<string>();
function openSimulator(owner?: unknown) {
  previewWindow?.close();
  previewWindow = null;
  previewTarget.value = undefined;
  simulatorOwner.value = owner == null ? undefined : String(owner);
  fitSample.value=false;
  simulatorOpen.value = true;
}
function openDesignPreview() {
  if (simulatorOpen.value) return;
  if (previewWindow && !previewWindow.closed) { previewWindow.focus(); return; }
  const popup = window.open('', '_blank', 'popup,width=1200,height=850');
  if (!popup) { message.warning('预览窗口被浏览器拦截，请允许弹出窗口后重试'); return; }
  previewWindow = popup;
  popup.document.title = '报表设计预览';
  previewTarget.value = mountReportViewport(popup).target;
  popup.addEventListener('beforeunload', () => {
    if (previewWindow === popup) { previewTarget.value = undefined; previewWindow = null; }
  }, { once: true });
}
// 外部共享定义没有经过来源选择器，加入画布前按当前报表身份重新读取目录。
async function prepareSharedSource(dataset: ReportDataset) {
  const id = dataset.dataSourceId;
  if (!id || !isExternalReportDataSource(id) || !externalEnabled.value || props.disabled) return false;
  const serial = externalGeneration;
  await loadExternalMetadata(id, true);
  if (serial !== externalGeneration || externalDisposed || props.disabled || !externalEnabled.value) return false;

  // 已删除的列或变更后的关联不能留到用户保存时才发现。
  const current = catalogFor(dataset);
  const fields = datasetFields(dataset, current);
  return current.sources.some((source) => source.id === dataset.root)
    && [...dataset.fields, ...dataset.filters].every((field) =>
      fields.some((candidate) => candidate.source === field.source && candidate.id === field.name));
}

const lastChartId = ref('');
watch(editingChart, id => { if(id) lastChartId.value=id; });
defineExpose({ selectedComponentId:()=>design.value.components.find(c=>c.id===lastChartId.value)?.id, isEditing:()=>!!(editingChart.value || editingDataset.value || editingFilter.value), openSimulator, openDesignPreview, openDataset, catalogFor, prepareSharedSource, isDatasetEditing: () => !!editingDataset.value });
const backgroundError = ref('');
let imageRevision = 0;
const backgroundStyle = computed(() => ({
  ...reportBackground(design.value.background),
}));
onBeforeUnmount(() => {
  previewTarget.value = undefined;
  previewWindow?.close();
  previewWindow = null;
  imageRevision += 1;
  emit('image-pending', false);
});

function clearBackground() {
  imageRevision += 1;
  emit('image-pending', false);
  delete design.value.background.image;
  delete design.value.background.imageFit;
  backgroundError.value = '';
}

// 渐变只由两个颜色和固定方向组成，避免保存任意样式。
function defaultGradient(): ReportGradient {
  return { from: '#ebf3ff', to: '#f4edff', direction: 'DIAGONAL' };
}
function setComponentBackground(component: ReportComponent, mode: string) {
  if (mode === 'PRESET') delete component.background;
  else if (mode === 'SOLID') component.background = { color: component.background?.color || '#ffffff' };
  else if (mode === 'GRADIENT') component.background = { gradient: defaultGradient() };
}
function setComponentTone(component: ReportComponent, value: unknown) {
  component.tone = value as ReportComponent['tone'];
  delete component.background;
}

// 布局无法安全转换时保留原数据并提示调整组件位置。
function selectLayout(layout: ReportPageDesign['layout']) {
  if (!changeLayout(design.value, layout)) message.warning('布局超出可转换范围，请先调整组件位置或尺寸');
}

function chooseBackground(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  const revision = ++imageRevision;
  emit('image-pending', false);
  backgroundError.value = '';
  input.value = '';
  if (!file) return;
  if (
    !['image/png', 'image/jpeg'].includes(file.type) ||
    file.size < 1 ||
    file.size > 256 * 1024
  ) {
    backgroundError.value = '请选择不超过 256 KiB 的 PNG 或 JPEG 图片';
    return;
  }
  emit('image-pending', true);
  const reader = new FileReader();
  reader.onerror = () => {
    if (revision === imageRevision) {
      backgroundError.value = '图片读取失败';
      emit('image-pending', false);
    }
  };
  reader.onload = () => {
    if (revision !== imageRevision) return;
    if (props.disabled) {
      emit('image-pending', false);
      return;
    }
    if (typeof reader.result !== 'string' || !backgroundImage(reader.result)) {
      backgroundError.value = '图片格式不受支持';
      emit('image-pending', false);
      return;
    }
    const value = reader.result;
    const image = new Image();
    image.onerror = () => {
      if (revision === imageRevision) {
        backgroundError.value = '图片无法解析';
        emit('image-pending', false);
      }
    };
    image.onload = () => {
      if (revision !== imageRevision) return;
      if (
        image.naturalWidth < 1 ||
        image.naturalHeight < 1 ||
        image.naturalWidth > 2048 ||
        image.naturalHeight > 2048
      ) {
        backgroundError.value = '图片宽高均不能超过 2048 像素';
        emit('image-pending', false);
        return;
      }
      design.value.background.image = value;
      emit('image-pending', false);
    };
    image.src = value;
  };
  try {
    reader.readAsDataURL(file);
  } catch {
    backgroundError.value = '图片读取失败';
    emit('image-pending', false);
  }
}
const sources = computed(() =>
  props.catalog.sources.map((item) => ({ label: item.description ? `${item.title}（${item.description}）` : item.title, value: item.id })),
);
const componentTypes = [
  { label: '装饰性图表', value: 'DECORATION' },
  { label: '明细表格', value: 'TABLE' },
  { label: '指标卡片', value: 'METRIC' },
  { label: '折线图', value: 'LINE' },
  { label: '柱状图', value: 'BAR' },
  { label: '饼图', value: 'PIE' },
  ...Object.entries(kinds).map(([value, [label]]) => ({ value, label })),
];

// 图库快捷入口和原有类型下拉使用相同的草稿切换逻辑。
function chooseVisual(component: ReportComponent, key: string, gallery = false) {
  if (props.disabled) return;
  if (Object.hasOwn(kinds,key)) {
    changeVisual(component,key as VisualKind);
    return;
  }
  if (componentTypes.some(item => item.value === key)) {
    changeChartType(component,key as ReportComponent['type']);
    if (gallery && ['BAR','LINE'].includes(key)) setSeries(component,'DEFAULT');
    return;
  }
  changeChartType(component,key === 'AREA' ? 'LINE' : 'BAR');
  setSeries(component,key);
}

// 仅重建当前样式预览，不重新请求报表数据。
const replayKey = ref(0);
function replayVisual() {
  replayKey.value++;
  nextTick(() => {
    const preview = document.querySelector<HTMLDetailsElement>('[data-report-component-editor="' + editingChart.value + '"] .style-live-preview');
    if (preview) {
      preview.open = true;
      preview.scrollIntoView?.({block:'nearest'});
    }
  });
}

function relationOptions(dataset: ReportDataset) {
  return availableRelations(dataset, catalogFor(dataset)).map((relation) => {
    return {
      label: relationLabel(relation.id, false, dataset),
      value: relation.id,
    };
  });
}

function reductions(dataset:ReportDataset,field:ReportDataset['fields'][number]) {
  const type=field.formulaType??catalogFor(dataset).sources.find(s=>s.id===field.source)?.fields.find(f=>f.id===field.name)?.type;
  return ['INTEGER','DECIMAL'].includes(type??'') ? ['COUNT','UNIQUE','SUM','AVG','MIN','MAX'] as const : ['COUNT','UNIQUE'] as const;
}
function relationLabel(id: string, outer = false, dataset?: ReportDataset) {
  const catalog = catalogFor(dataset);
  const relation = catalog.relations.find((item) => item.id === id);
  if (!relation) {
    const edge = dataset?.externalRelations?.find((item) => item.id === id);
    const metadata = dataset?.dataSourceId && externalMetadata.value[dataset.dataSourceId];
    if (!edge || !metadata) return '关联不可用';
    const title = (source: string) => metadata.tables.find((item) => item.id === source)?.name ?? '表不可用';
    return `${title(edge.leftSource)} → ${title(edge.rightSource)}（请检查关联）`;
  }
  const conditionSources = catalog.conditionSources ?? catalog.sources;
  const left = conditionSources.find(
    (item) => item.id === relation.leftSource,
  );
  const right = conditionSources.find(
    (item) => item.id === relation.rightSource,
  );
  const leftField = left?.fields.find(
    (field) => field.id === relation.leftField,
  )?.title;
  const rightField = right?.fields.find(
    (field) => field.id === relation.rightField,
  )?.title;
  const kind = outer ? '保留没有关联数据的记录' : '只保留有关联数据的记录';
  const cardinality = relation.multipliesLeft
    ? relation.leftPrimaryKey ? `（一对多，${kind}，可按主记录统计）` : `（一对多，${kind}，部分统计不可用）`
    : `（最多匹配一条，${kind}）`;
  return `${left?.title || relation.leftSource} / ${leftField || relation.leftField} → ${right?.title || relation.rightSource} / ${rightField || relation.rightField}${cardinality}`;
}

function datasetName(id: string) {
  const index = design.value.datasets.findIndex((item) => item.id === id);
  if (index < 0) return '未选择报表数据';
  const dataset = design.value.datasets[index];
  const source = reportSourceLabel(catalogFor(dataset).sources.find((item) => item.id === dataset?.root)) || dataset?.root || '未选择数据源';
  return dataset?.title?.trim()
    ? `报表数据 ${index + 1} · ${dataset.title.trim()}（${source}）`
    : `报表数据 ${index + 1} · ${source}`;
}

// 切换主来源或移除关联后，清除依赖字段，防止保留失效引用。
function confirmRootChange(dataset: ReportDataset, root: string) {
  if (props.disabled || dataset.sharedDatasetId || root === dataset.root) return;
  const serial = externalGeneration;
  const snapshot = datasetSnapshot.value;
  const previous = dataset.root;
  if (
    dataset.relations.length === 0 &&
    dataset.fields.length === 0 &&
    dataset.filters.length === 0 &&
    !design.value.components.some((component) => component.dataset === dataset.id
      && (Object.keys(component.bindings).length || design.value.parameters.some((parameter) => parameter.owner === component.id)))
  ) {
    resetRoot(dataset, root);
    return;
  }
  Modal.confirm({
    width: '26rem',
    title: '更换数据源？',
    content: '会清除这份报表数据的关联、字段、筛选和图表绑定。',
    onOk: () => {
      if (props.disabled || externalDisposed || serial !== externalGeneration || dataset.root !== previous
          || !design.value.datasets.includes(dataset) || snapshot !== datasetSnapshot.value || dataset.sharedDatasetId) return;
      resetRoot(dataset, root);
    },
  });
}

function resetRoot(dataset: ReportDataset, root: string) {
  delete bulkFields.value[dataset.id];
  delete dataset.joinRules; delete dataset.leftRelations;
  delete dataset.scopeConditions;
  delete dataset.externalRelations;
  delete dataset.parameterBindings;
  delete dataset.limit; delete dataset.filterMatch; delete dataset.having; delete dataset.havingMatch; delete dataset.whereExpression; delete dataset.havingExpression;
  delete dataset.aggregationMode;
  delete dataset.queryRelations;delete dataset.modelSources;
  dataset.root = root;
  syncModelSources(dataset,catalogFor(dataset));
  dataset.relations = [];
  dataset.fields = [];
  dataset.filters = isExternalReportDataSource(dataset.dataSourceId) ? [] : initialDatasetFilters(root);
  syncScopeConditions(dataset, props.catalog);
  clearDatasetComponentBindings(dataset);
}

function clearDatasetComponentBindings(dataset: ReportDataset) {
  const charts = design.value.components.filter((item) => item.dataset === dataset.id);
  const chartIds = new Set(charts.map((item) => item.id));
  design.value.parameters = design.value.parameters.filter((item) => !item.owner || !chartIds.has(item.owner));
  for (const item of charts) { item.bindings = {}; if(item.queryOnly)delete item.selectedFields; else item.selectedFields = []; delete item.chartSelection; }
}

function useLocalSource(dataset: ReportDataset) {
  const root = sources.value[0]?.value;
  if (!root || props.disabled || !isExternalReportDataSource(dataset.dataSourceId)) return;
  const serial = externalGeneration;
  const snapshot = datasetSnapshot.value;
  Modal.confirm({ width: '26rem', title: '切换到本项目数据源？', content: '现有字段、关联、筛选、图表绑定和图表私有条件将被清除。', onOk: () => {
    if (props.disabled || externalDisposed || snapshot !== datasetSnapshot.value || dataset.sharedDatasetId
        || !isExternalReportDataSource(dataset.dataSourceId) || serial !== externalGeneration
        || design.value.datasets.find((item) => item.id === dataset.id) !== dataset) return;
    delete dataset.dataSourceId;
    resetRoot(dataset, root);
  } });
}

function confirmRemoveRelation(dataset: ReportDataset, index: number) {
  const target = dataset.relations[index];
  const serial = externalGeneration;
  if (!target || props.disabled) return;
  Modal.confirm({
    width: '26rem',
    title: '移除关联？',
    content: '依赖该关联的后续关联、字段和筛选项也会被移除。其他分支会保留。',
    onOk: () => {
      if (props.disabled || serial !== externalGeneration || dataset.relations[index] !== target
          || !design.value.datasets.includes(dataset)) return;
      if (!removeDatasetBranch(dataset, props.catalog, target)) {
        message.warning('无法确认关联依赖，已保留草稿。请重新加载目录后再试。');
        return;
      }
      syncAfterRemovingRelation(dataset);
    },
  });
}

function syncAfterRemovingRelation(dataset: ReportDataset) {
  const availableOutputs = new Set(fieldOptions(dataset).map((field) => field.value));
  bulkFields.value[dataset.id] = (bulkFields.value[dataset.id] || []).filter((field) => availableOutputs.has(field));
  syncScopeConditions(dataset, props.catalog);
  cleanBindings(dataset);
}

function setJoinMode(dataset: ReportDataset, relation: string, mode: string) {
  const selected = new Set(dataset.leftRelations || []);
  if (mode === 'LEFT') selected.add(relation);
  else selected.delete(relation);
  if (selected.size) dataset.leftRelations = [...selected];
  else delete dataset.leftRelations;
}

// 删除图表私有范围的一端时同时移除该范围，避免残留无法填写的单边条件。
function removeBinding(component: ReportComponent, localKey: string) {
  const key = component.bindings[localKey];
  delete component.bindings[localKey];
  const parameter = design.value.parameters.find((item) => item.key === key && item.owner === component.id);
  if (!parameter) return;
  if (parameter.type === 'DATE_RANGE' || parameter.type === 'DATETIME_RANGE') {
    for (const [name, value] of Object.entries(component.bindings))
      if (value === key) delete component.bindings[name];
  }
  if (!Object.values(component.bindings).includes(parameter.key))
    design.value.parameters = design.value.parameters.filter((item) => item.key !== parameter.key);
}

function cleanBindings(dataset: ReportDataset) {
  const keys = new Set([...dataset.filters.map((item) => item.parameter), ...dataset.fields.map((item) => item.grainParameter)]);
  if (dataset.parameterBindings) {
    for (const key of Object.keys(dataset.parameterBindings)) if (!keys.has(key)) delete dataset.parameterBindings[key];
  }
  for (const component of design.value.components.filter(
    (item) => item.dataset === dataset.id,
  )) {
    for (const key of Object.keys(component.bindings))
      if (!keys.has(key)) removeBinding(component, key);
  }
}

function removeDataset(index: number) {
  if (props.disabled) return;
  const [removed] = design.value.datasets.splice(index, 1);
  if (removed) {
    if(design.value.metricLinks)design.value.metricLinks=design.value.metricLinks.filter(l=>l.dataset!==removed.id);
    delete bulkFields.value[removed.id];
    delete datasetSteps.value[removed.id];
    const charts = design.value.components.filter((item) => item.dataset === removed.id).map((item) => item.id);
    if (design.value.layoutRows) for (const componentId of charts) removeLayoutItem(design.value, { type: 'CHART', componentId });
    const removedCharts = new Set(design.value.components.filter(item=>item.dataset===removed.id).map(item=>item.id));
    design.value.components = design.value.components.filter((item) => item.dataset !== removed.id);
    pruneQueryInputs(design.value);
    for(const source of design.value.components) if(source.interactions) source.interactions=source.interactions.filter(a=>!removedCharts.has(a.target));
    design.value.parameters = design.value.parameters.filter((item) => !item.owner || !charts.includes(item.owner));
  }
}

function copyDataset(index: number) {
  if (!duplicateDataset(design.value, index)) message.warning('数据集数量已达上限');
}

</script>

<template>
  <div class="design-boundary" :data-agent-exclude="tenantReportSource(design) ? 'tenant-source' : undefined">
  <div class="report-design-workspace" :class="{'has-panels':!datasetOnly}" data-testid="report-design-editor">
    <!-- 各宽度下按文档顺序展开页面样式与打印、数据集和画布。 -->
    <div class="report-design-controls space-y-3">
    <!-- 页面名称由报表管理维护；这里仅配置页面背景。 -->
    <section v-if="!datasetOnly" class="design-properties bg-card rounded-lg border p-3">
      <div class="flex flex-wrap items-center gap-2">
        <strong>页面样式</strong><ReportPrintEditor :design="design" :catalog-for="catalogFor" :disabled="disabled" /><span>背景</span>
        <Select v-bind="selectViewport.select" :value="design.background.mode || (design.background.image ? 'IMAGE' : 'GRADIENT')" :disabled="disabled" class="w-28" aria-label="页面背景模式" :options="[{ label: '渐变色', value: 'GRADIENT' }, { label: '图片填充', value: 'IMAGE' }]" @change="setPageMode" />
        <div v-if="(design.background.mode || (design.background.image ? 'IMAGE' : 'GRADIENT')) === 'GRADIENT'" class="flex flex-wrap items-center gap-2">
          <label class="report-color-field">起始色 <input class="report-color-input" :value="design.background.gradient?.from || '#ffffff'" :disabled="disabled" aria-label="页面渐变起始色" type="color" @input="setPageMode('GRADIENT'); design.background.gradient!.from = ($event.target as HTMLInputElement).value" /></label>
          <label class="report-color-field">结束色 <input class="report-color-input" :value="design.background.gradient?.to || '#ffffff'" :disabled="disabled" aria-label="页面渐变结束色" type="color" @input="setPageMode('GRADIENT'); design.background.gradient!.to = ($event.target as HTMLInputElement).value" /></label>
          <Select v-bind="selectViewport.select" :value="design.background.gradient?.direction || 'DIAGONAL'" :disabled="disabled" class="w-24" aria-label="页面渐变方向" :options="[{ label: '从左到右', value: 'HORIZONTAL' }, { label: '从上到下', value: 'VERTICAL' }, { label: '斜向', value: 'DIAGONAL' }]" @change="(value) => { setPageMode('GRADIENT'); design.background.gradient!.direction = value as ReportGradient['direction']; }" />
        </div>
        <div v-else class="flex flex-wrap items-center gap-2">
          <Tooltip title="支持 PNG、JPEG；大小不超过 256 KiB，宽高均不超过 2048 像素">
            <label class="report-background-upload" :class="{ 'is-disabled': disabled }"><span aria-hidden="true">＋</span><span class="sr-only">选择背景图片</span><input type="file" accept="image/png,image/jpeg" :disabled="disabled" aria-label="背景图片" @change="chooseBackground" /></label>
          </Tooltip>
          <span v-if="design.background.image" class="text-muted-foreground text-xs">已选择图片</span>
          <Button v-if="design.background.image" size="small" :disabled="disabled" @click="clearBackground">移除</Button>
          <Select v-bind="selectViewport.select" :value="design.background.imageFit || 'COVER'" :disabled="disabled || !design.background.image" class="w-36" aria-label="背景图片填充方式" :options="[{ label: '铺满（可能裁剪）', value: 'COVER' }, { label: '完整显示', value: 'CONTAIN' }, { label: '拉伸', value: 'STRETCH' }, { label: '平铺', value: 'TILE' }]" @change="(value) => { design.background.imageFit = value as NonNullable<ReportPageDesign['background']['imageFit']>; }" />
        </div>
        <label class="inline-flex items-center gap-2">
          <Switch :checked="!!design.styleDefaults?.hideRestrictedCharts" :disabled="disabled" size="small"
            aria-label="隐藏无权查看的图表" @change="checked=>{design.styleDefaults??={};design.styleDefaults.hideRestrictedCharts=!!checked}"/>
          隐藏无权查看的图表
        </label>
        <span>内边距</span><ReportDesignLength :value="design.background.padding ?? 12" :max="999" :disabled="disabled" aria-label="页面内边距" style="width: 4.5rem" @change="(value) => { if (typeof value === 'number') design.background.padding = value; }" />
        <Popover v-for="kind in [{ key: 'layout', label: '布局' }, { key: 'chart', label: '图表' }]" :key="kind.key" trigger="click" placement="bottomLeft">
          <template #content><div class="chart-spacing-settings"><strong class="col-span-2">{{ kind.label }}默认内边距与圆角</strong><label v-for="side in [{ key: 'top', label: '上' }, { key: 'right', label: '右' }, { key: 'bottom', label: '下' }, { key: 'left', label: '左' }]" :key="side.key">{{ side.label }} <ReportDesignLength :value="design.styleDefaults?.[kind.key as 'layout' | 'chart']?.padding?.[side.key as 'top' | 'right' | 'bottom' | 'left'] ?? (kind.key === 'chart' ? (side.key === 'top' ? 20 : 24) : 0)" :disabled="disabled" :aria-label="`${kind.label}默认${side.label}内边距`" @change="(value) => setDefaultSpacing(kind.key as 'layout' | 'chart', side.key as 'top' | 'right' | 'bottom' | 'left', value)" /></label><label>圆角 <ReportDesignLength :value="design.styleDefaults?.[kind.key as 'layout' | 'chart']?.radius ?? (kind.key === 'chart' ? 12 : 0)" :disabled="disabled" :aria-label="`${kind.label}默认圆角`" @change="(value) => setDefaultSpacing(kind.key as 'layout' | 'chart', 'radius', value)" /></label></div></template>
          <Tooltip :title="`${kind.label}默认内边距设置`">
            <Button type="text" size="small" :disabled="disabled" :aria-label="`${kind.label}默认内边距设置`">
              <svg viewBox="0 0 24 24" width="1.375rem" height="1.375rem" fill="currentColor" aria-hidden="true">
                <rect x="2" y="2" width="20" height="20" rx="3" fill="none" stroke="currentColor" stroke-width="1.6" />
                <g v-if="kind.key === 'layout'">
                  <rect x="5.5" y="5.5" width="4" height="13" rx="1" />
                  <rect x="11.5" y="5.5" width="7" height="13" rx="1" opacity=".55" />
                </g>
                <g v-else>
                  <rect x="5.5" y="12" width="3" height="6.5" rx=".8" />
                  <rect x="10.5" y="5.5" width="3" height="13" rx=".8" />
                  <rect x="15.5" y="9" width="3" height="9.5" rx=".8" />
                </g>
              </svg>
            </Button>
          </Tooltip>
        </Popover>
      </div>
      <Alert v-if="backgroundError" type="warning" show-icon :message="backgroundError" />
    </section>

    <Modal width="32.5rem" :open="editingFilter" title="页面筛选条件" :get-container="false" ok-text="完成" cancel-text="取消" @ok="closeFilters(true)" @cancel="closeFilters(false)">
      <ReportFilterManager :design="design" :catalog="catalog" :catalog-for-dataset="catalogFor" :disabled="disabled" />
    </Modal>

    <!-- 数据集按受信目录逐步选择主来源、关联数据、字段和筛选项。 -->
    <section class="design-sources bg-card rounded-lg border p-3">
      <div class="dataset-strip">
        <strong>{{ datasetOnly ? '数据集' : '报表数据集' }}</strong>
        <Popover v-if="!datasetOnly" :open="sourceMenuOpen&&sourceMenuTarget==='REPORT'" trigger="hover" placement="bottomLeft" @open-change="open=>{sourceMenuTarget='REPORT';showSourceMenu(open)}">
          <template #content><div class="source-menu grid gap-1 min-w-52" aria-label="选择数据源">
            <Button v-if="sources.length" type="text" @click="createForSource()" class="inline-flex items-center justify-start gap-2"><ReportDatabaseIcon :type="catalog.systemDatabaseType"/><span>系统数据源</span></Button>
            <Button v-for="source in sourceChoices" :key="source.id" type="text" @click="createForSource(source.id)" class="inline-flex items-center justify-start gap-2"><ReportDatabaseIcon :type="source.databaseType"/><span>{{ source.name }}</span></Button>
            <span v-if="sourceMenuLoading" class="text-muted-foreground">正在读取数据源…</span>
            <slot v-if="sharedMenu === 'REPORT'" name="shared-datasets" :finish="finishShared" />
          </div></template>
          <Tooltip title="添加数据集" :trigger="['hover','focus']"><Button class="dataset-add-button" :disabled="disabled || (sources.length === 0 && !externalEnabled && !allowSharedDatasets)" aria-label="添加数据集" v-local-editor="datasetCycle" @click="startNewDataset()"><IconifyIcon icon="lucide:plus" aria-hidden="true" /></Button></Tooltip>
        </Popover>
        <Tooltip v-if="datasetOverflow" title="向左滚动数据集" :trigger="['hover','focus']"><Button  class="dataset-scroll-arrow" type="text" :disabled="!datasetCanScrollLeft" aria-label="向左滚动数据集" @click="scrollDatasets(-1)"><IconifyIcon icon="lucide:chevron-left" aria-hidden="true" /></Button></Tooltip>
        <div ref="datasetScroll" class="dataset-scroll" tabindex="0" aria-label="数据集列表" @scroll="updateDatasetScroll">
        <Tooltip v-for="(dataset, index) in design.datasets" :key="dataset.id" :title="`${dataset.title || `报表数据 ${index + 1}`}\n${dataset.remark || '暂无备注'}`" :trigger="['hover','focus']"><div   class="dataset-card" >
          <ReportDatabaseIcon :type="databaseTypeFor(dataset)"/>
          <div class="dataset-card-copy"><strong>{{ dataset.title || `报表数据 ${index + 1}` }}</strong><span>{{ dataset.sharedDatasetId ? `引用 · 版本 ${dataset.sharedDatasetVersion}` : (dataset.remark || '暂无备注') }}</span></div>
          <div class="dataset-card-actions">
            <Tooltip :title="disabled || dataset.sharedDatasetId ? '查看' : '编辑'"><Button size="small" type="text" :aria-label="`${disabled || dataset.sharedDatasetId ? '查看' : '编辑'}数据集 ${index + 1}`" @click="openDataset(index)"><IconifyIcon :icon="disabled || dataset.sharedDatasetId ? 'lucide:eye' : 'lucide:pencil'" aria-hidden="true" /></Button></Tooltip>
            <Tooltip v-if="dataset.sharedDatasetId" title="复制到本报表"><Button size="small" type="text" :disabled="disabled" :aria-label="`复制到本报表 ${index + 1}`" @click="makeDatasetLocal(dataset)"><IconifyIcon icon="lucide:copy" aria-hidden="true" /></Button></Tooltip>
            <Popconfirm v-if="!datasetOnly" title="删除报表数据及使用它的图表？" @confirm="removeDataset(index)"><Tooltip title="删除"><Button size="small" danger type="text" :disabled="disabled" :aria-label="`删除数据集 ${index + 1}`"><IconifyIcon icon="lucide:trash-2" aria-hidden="true" /></Button></Tooltip></Popconfirm>
          </div>
        </div></Tooltip>
        </div>
        <Tooltip v-if="datasetOverflow" title="向右滚动数据集" :trigger="['hover','focus']"><Button  class="dataset-scroll-arrow" type="text" :disabled="!datasetCanScrollRight" aria-label="向右滚动数据集" @click="scrollDatasets(1)"><IconifyIcon icon="lucide:chevron-right" aria-hidden="true" /></Button></Tooltip>
      </div>
      <Modal v-for="(dataset, index) in design.datasets" :key="dataset.id" :open="editingDataset === dataset.id" :width="designModalWidth('62.5rem')" :get-container="false" ok-text="完成" cancel-text="取消" @ok="finishDataset(true)" @cancel="finishDataset(false)">
      <template #title>
        <div class="dataset-title-line">
          <span>{{ dataset.sharedDatasetId ? '查看' : '编辑' }}数据集 · {{ dataset.title || index + 1 }}</span>
          <span class="dataset-source-badge">
            <ReportDatabaseIcon :type="databaseTypeFor(dataset)"/>
            目标数据源：{{ datasetSourceTitle(dataset) }}
          </span>
        </div>
      </template>
      <template #footer>
        <span v-if="allowSavedDataPreview && !disabled" class="mr-3">预览行数 <Button v-for="size in ([5,10] as const)" :key="size" size="small" :type="previewSize===size?'primary':'default'" @click="previewSize=size">{{ size }}条</Button></span>
        <Button @click="finishDataset(false)">取消</Button>
        <Button v-if="allowSavedDataPreview && !disabled" :disabled="externalPending>0" @click="savePreviewDataset(dataset.id)">保存草稿并预览</Button>
        <Button type="primary" @click="finishDataset(true)">完成</Button>
      </template>
      <ReportQueryDataset @keydown.capture="rememberOpenSelectEscape" @keydown="keepEditorOnOpenSelect" v-if="!legacyDatasetEditor||dataset.permissionModel==='DATASET'" :dataset="dataset" :design="design" :catalog="catalogFor(dataset)" :disabled="disabled||externalPending>0" :allow-external="externalEnabled" :metadata="externalMetadata[dataset.dataSourceId??'']" @select-source="externalPickerDataset=dataset.id" :standalone="datasetOnly" :external="isExternalReportDataSource(dataset.dataSourceId)" @change="cleanBindings(dataset)" @legacy-field="moreDatasetSettings[dataset.id]=true" @change-root="root=>confirmRootChange(dataset,root)" @remove-relation="id=>{removeDatasetBranch(dataset,catalogFor(dataset),id);cleanBindings(dataset)}"/>
      <details v-if="legacyDatasetEditor" :open="moreDatasetSettings[dataset.id]" @toggle="moreDatasetSettings[dataset.id]=($event.target as HTMLDetailsElement).open"><summary>更多设置</summary>
      <div :data-report-dataset="dataset.id" class="space-y-3 p-1" @keydown.capture="rememberOpenSelectEscape" @keydown="keepEditorOnOpenSelect">
        <div class="flex flex-wrap items-center gap-2">
          <Tag>报表数据 {{ index + 1 }}</Tag
          ><Input
            :value="dataset.title || ''"
            :disabled="disabled || !!dataset.sharedDatasetId"
            :maxlength="128"
            class="w-44"
            aria-label="数据集名称"
            placeholder="报表数据名称（可选）"
            @update:value="(value) => setDatasetTitle(dataset, String(value))"
          />
          <Input :value="dataset.remark || ''" :disabled="disabled || !!dataset.sharedDatasetId" :maxlength="256" class="w-52" aria-label="数据集备注" placeholder="备注（可选）" @update:value="(value) => { if (String(value).trim()) dataset.remark = String(value); else delete dataset.remark; }" />
          <span>主要业务对象</span>
          <Button v-if="externalEnabled" size="small" :disabled="disabled || !!dataset.sharedDatasetId" @click="externalPickerDataset = dataset.id">选择外部数据源</Button>
          <Button v-if="externalEnabled && isExternalReportDataSource(dataset.dataSourceId)" size="small" :disabled="disabled || !sources.length" @click="useLocalSource(dataset)">切换到本项目</Button>
          <Select
            v-bind="selectViewport.select"
            :value="dataset.root"
            :disabled="disabled || !!dataset.sharedDatasetId"
            aria-label="主要业务对象"
            show-search
            :filter-option="filterCatalogOption"
            class="w-44"
            :options="catalogFor(dataset).sources.map((item) => ({ value: item.id, label: item.description ? `${item.title}（${item.description}）` : item.title }))"
            @change="(value) => confirmRootChange(dataset, String(value))"
          />
          <span>只显示前</span>
          <InputNumber :value="dataset.limit" :min="1" :max="2147483646" :precision="0"
            :disabled="disabled || !!dataset.sharedDatasetId" class="w-24" aria-label="显示数量" placeholder="无限制"
            @change="(value) => setDatasetLimit(dataset, value)" />
          <span>条</span>
          <Button v-if="!datasetOnly" size="small" :disabled="disabled || !!dataset.sharedDatasetId" :aria-label="`复制数据集 ${index + 1}`"
            @click="copyDataset(index)">复制报表数据</Button>
          <Button v-if="allowShareDataset" size="small" :disabled="disabled || externalPending > 0" @click="emit('share-dataset', dataset.id)">另存为数据集</Button>
          <Button v-if="allowSavedDataPreview" size="small" :disabled="disabled || externalPending > 0"
            :aria-label="`预览数据集 ${index + 1} 的已保存数据`"
            @click="!disabled && externalPending === 0 && emit('preview-saved-dataset', dataset.id)">预览已保存数据</Button>
          <Popconfirm v-if="!datasetOnly"
            title="移除这份报表数据和关联的所有图表？"
            @confirm="removeDataset(index)"
          >
            <Button danger type="link" :disabled="disabled || !!dataset.sharedDatasetId">
              移除报表数据及其图表
            </Button>
          </Popconfirm>
        </div>
        <ReportReuse v-if="!datasetOnly" :design="design" :dataset="dataset" :catalog="catalogFor(dataset)" :disabled="disabled || !!dataset.sharedDatasetId"/>
        <ReportEventTemplate v-if="dataset.permissionModel!=='DATASET'&&!isExternalReportDataSource(dataset.dataSourceId)" :key="dataset.root" :design="design" :dataset="dataset" :catalog="catalogFor(dataset)" :disabled="disabled || !!dataset.sharedDatasetId"/>
        <!-- 每个数据集可独立切换编辑步骤；示例预览始终保留。 -->
        <nav class="flex flex-wrap gap-2" :aria-label="`数据集 ${index + 1} 编辑步骤`">
          <Button v-for="step in datasetStepOptions" :key="step.value" size="small"
            :type="(datasetSteps[dataset.id] || 'ALL') === step.value ? 'primary' : 'default'"
            :aria-pressed="(datasetSteps[dataset.id] || 'ALL') === step.value"
            :aria-label="`数据集 ${index + 1} ${step.label}`"
            @click="datasetSteps[dataset.id] = step.value">{{ ({ALL:'全部配置',RELATIONS:'关联哪些数据',FIELDS:'按什么统计、算什么',FILTERS:'先筛选哪些记录',RESULT:'只保留哪些统计结果'})[step.value] }}</Button>
        </nav>
        <ReportSimulation v-if="!dataset.sharedDatasetId && !datasetOnly && !disabled && dataset.permissionModel!=='DATASET'" :dataset="dataset" :catalog="catalogFor(dataset)" :variables="[]" />
        <p class="bg-muted mb-3 rounded px-3 py-2 text-sm" aria-label="统计口径"><strong>统计口径　</strong>{{ describeReport(dataset,catalogFor(dataset)) }}</p>
        <div v-show="showDatasetStep(dataset.id, 'RELATIONS')" :data-report-step="'relations'">
        <div class="flex flex-wrap items-center gap-2">
          <span>关联数据</span><Tooltip title="没有匹配时，保留的记录会显示空的关联字段。后续筛选可能排除这些记录。"><button type="button" class="design-help" aria-label="关联数据说明">?</button></Tooltip
          ><span v-for="(relation, relationIndex) in dataset.relations" :key="relation" class="inline-flex items-center gap-1">
          <Tag
            :data-relation-id="relation"
            :closable="!disabled"
            @close.prevent="confirmRemoveRelation(dataset, relationIndex)"
          >
            {{ relationLabel(relation, dataset.leftRelations?.includes(relation), dataset) }} </Tag>
          <Select v-bind="selectViewport.select" v-if="['JOIN','SUMMARY'].includes(modeOf(dataset,relation))"
            :value="dataset.leftRelations?.includes(relation) ? 'LEFT' : 'INNER'"
            :disabled="disabled || !!dataset.sharedDatasetId"
            :aria-label="`关联 ${relation} 的连接方式`"
            class="w-56"
            :options="[{ label: '只保留有关联数据的记录', value: 'INNER' }, { label: '保留没有关联数据的记录', value: 'LEFT' }]"
            @change="(value) => setJoinMode(dataset, relation, String(value))"
          />
          </span><Select v-bind="selectViewport.select" v-if="!isExternalReportDataSource(dataset.dataSourceId) && !hasInvalidLocalExternalRelations(dataset)"
            :disabled="disabled || relationOptions(dataset).length === 0"
            :dropdown-match-select-width="false"
            class="w-48"
            aria-label="选择关联表"
            show-search
            :filter-option="filterCatalogOption"
            placeholder="选择关联表"
            :options="relationOptions(dataset)"
            @change="(value) => { dataset.relations.push(String(value)); syncScopeConditions(dataset, catalog); }"
          />
          <Alert v-if="hasInvalidLocalExternalRelations(dataset)" type="warning" show-icon message="本地数据集不能包含外部关联。" />
          <ReportExternalRelationEditor v-else-if="isExternalReportDataSource(dataset.dataSourceId) && externalMetadata[dataset.dataSourceId || '']" :dataset="dataset" :metadata="externalMetadata[dataset.dataSourceId || '']!" :disabled="disabled || !!dataset.sharedDatasetId" />
          <Alert v-else-if="isExternalReportDataSource(dataset.dataSourceId)" type="warning" show-icon message="外部数据源目录不可用，无法配置字段。" />

        </div>
        <ReportJoinEditor :catalog="catalogFor(dataset)" :dataset="dataset" :disabled="disabled || !!dataset.sharedDatasetId" />
        </div>
        <div v-show="showDatasetStep(dataset.id, 'FIELDS')" :data-report-step="'fields'">
        <div class="flex flex-wrap items-center gap-2">
          <ReportMetricEditor v-if="!datasetOnly&&!dataset.sharedDatasetId&&!dataset.aggregationMode&&dataset.root!=='dailyAccess'"
            :dataset="dataset" :design="design" :disabled="disabled || !!dataset.sharedDatasetId" :catalog="catalogFor(dataset)"/>
          <span>汇总方式</span>
          <Select
            v-bind="selectViewport.select"
            :value="dataset.aggregationMode || 'STANDARD'"
            :disabled="disabled || !!dataset.sharedDatasetId"
            :aria-label="`数据集 ${index + 1} 的汇总方式`"
            class="w-44"
            :options="isExternalReportDataSource(dataset.dataSourceId) ? [{ label: '普通汇总', value: 'STANDARD' }] : [{ label: '普通汇总', value: 'STANDARD' }, { label: '按事实去重汇总', value: 'FACT_DISTINCT' }]"
            @change="(value) => { if (value === 'FACT_DISTINCT') dataset.aggregationMode = 'FACT_DISTINCT'; else delete dataset.aggregationMode; }"
          />
          <Tooltip title="按事实去重可避免同一条记录因关联数据被重复统计；不同分组分别计算。"><button type="button" class="design-help" aria-label="汇总方式说明">?</button></Tooltip>
        </div>
        <div>
          <div class="mb-2 flex items-center justify-between">
            <span>展示字段与统计 <Tooltip title="字段顺序就是展示顺序；多个排序依次生效。按日或按月分组使用记录原有时间，不自动换算时区。"><button type="button" class="design-help" aria-label="字段和时间分组说明">?</button></Tooltip></span
            ><Button
              size="small"
              :disabled="disabled || fieldOptions(dataset).length === 0"
              @click="appendField(dataset)"
            >
              添加字段
            </Button>
          </div>
          <div class="mb-2 flex flex-wrap items-center gap-2">
            <Select
              v-bind="selectViewport.select"
              :value="bulkFields[dataset.id] || []"
              :disabled="disabled || unusedFieldOptions(dataset).length === 0"
              :dropdown-match-select-width="false"
              :options="unusedFieldOptions(dataset)"
              :aria-label="`批量选择数据集 ${index + 1} 的字段`"
              class="min-w-64 flex-1"
              mode="multiple"
              :filter-option="filterCatalogOption"
              placeholder="搜索来源或字段，一次选择多个"
              show-search
              @update:value="(value) => { bulkFields[dataset.id] = value as string[]; }"
            />
            <Button
              size="small"
              :disabled="disabled || !(bulkFields[dataset.id] || []).length"
              :aria-label="`批量添加数据集 ${index + 1} 的字段`"
              @click="appendSelectedFields(dataset)"
            >批量添加</Button>
          </div>
          <div
            v-for="(field, fieldIndex) in dataset.fields"
            :key="fieldIndex"
            class="mb-2 flex flex-wrap gap-2"
          >
            <Select
              v-bind="selectViewport.select"
              :value="`${field.source}:${field.name}`"
              aria-label="展示字段"
              show-search
              :filter-option="filterCatalogOption"
              :disabled="disabled || !!dataset.sharedDatasetId"
              class="w-56"
              :options="fieldOptions(dataset)"
              @change="(value) => changeProjectionField(dataset, field, String(value))"
            />
            <select v-if="roles(dataset,catalogFor(dataset),field.source).length>1" :disabled="disabled || !!dataset.sharedDatasetId" aria-label="字段关联角色"
              class="bg-background rounded border px-2" :value="field.via || ''"
              @change="e=>{assignRole(dataset,field,(e.target as HTMLSelectElement).value);aggregationChanged(dataset,field)}">
              <option value="" disabled>选择关联角色</option>
              <option v-for="r in roles(dataset,catalogFor(dataset),field.source).filter(r=>['JOIN','SUMMARY'].includes(modeOf(dataset,r.id)))" :key="r.id" :value="r.id">{{roleName(dataset,catalogFor(dataset),r.id)}}</option>
            </select>
            <label v-if="field.reduce">先对关联数据
              <select v-model="field.reduce" :disabled="disabled || !!dataset.sharedDatasetId" aria-label="关联数据的统计方式" class="bg-background rounded border px-2" @change="aggregationChanged(dataset,field)">
                <option v-for="op in reductions(dataset,field)" :value="op" :key="op">{{stats[op]}}</option>
              </select>再
            </label>
            <Input
              :value="field.title || ''"
              :disabled="disabled || !!dataset.sharedDatasetId"
              :maxlength="128"
              class="w-40"
              aria-label="字段显示名称"
              placeholder="显示名称（可选）"
              @update:value="(value) => { if (value === '') delete field.title; else field.title = String(value); }"
            /><Select
              v-bind="selectViewport.select"
              v-model:value="field.aggregation"
              :disabled="disabled || !!dataset.sharedDatasetId"
              class="w-40"
              :options="aggregationOptions(dataset, field)"
              @change="aggregationChanged(dataset, field)"
            /><Select
              v-bind="selectViewport.select"
              v-if="isDateField(dataset, field)"
              :value="field.grainParameter ? 'PARAMETER' : field.grain || 'NONE'"
              :disabled="disabled || !!dataset.sharedDatasetId"
              class="w-36"
              aria-label="时间分组"
              :options="[
                { label: '原始时间', value: 'NONE' },
                { label: '按日', value: 'DAY' },
                { label: '按月', value: 'MONTH' },
                { label: '按周（周一开始）', value: 'WEEK' },
                { label: '按季', value: 'QUARTER' },
                { label: '按年', value: 'YEAR' },
                ...(!isExternalReportDataSource(dataset.dataSourceId) ? [{ label: '页面共享粒度', value: 'PARAMETER' }] : []),
              ]"
              @change="(value) => setGrain(dataset, field, String(value))"
            /><Select
              v-bind="selectViewport.select"
              :value="field.sort || 'NONE'"
              :disabled="disabled || !!dataset.sharedDatasetId"
              class="w-32"
              aria-label="字段排序"
              :options="[
                { label: '不排序', value: 'NONE' },
                { label: '升序', value: 'ASC' },
                { label: '降序', value: 'DESC' },
              ]"
              @change="(value) => changeSort(field, String(value))"
            /><Select
              v-bind="selectViewport.select"
              v-if="isNumericField(dataset, field)"
              :value="
                ['COUNT','UNIQUE'].includes(field.aggregation)
                  ? 'QUANTITY'
                  : field.display || 'AUTO'
              "
              :disabled="disabled || ['COUNT','UNIQUE'].includes(field.aggregation)"
              class="w-32"
              aria-label="数值展示语义"
              :options="[
                { label: '自动识别', value: 'AUTO' },
                { label: '普通数值', value: 'PLAIN' },
                { label: '金额', value: 'MONEY' },
                { label: '数量', value: 'QUANTITY' },
              ]"
              @change="(value) => changeDisplay(field, String(value))"
            /><Input
              v-if="
                ['COUNT','UNIQUE'].includes(field.aggregation) ||
                field.display === 'MONEY' ||
                field.display === 'QUANTITY'
              "
              v-model:value="field.unit"
              :disabled="disabled || !!dataset.sharedDatasetId"
              :maxlength="12"
              class="w-28"
              placeholder="单位（可选）"
            /><Tooltip :title="`上移字段 ${fieldIndex + 1}`" :trigger="['hover','focus']"><Button
              size="small"
              :disabled="disabled || fieldIndex === 0"
              :aria-label="`上移字段 ${fieldIndex + 1}`"
              @click="moveField(dataset, fieldIndex, -1)"
            >↑</Button></Tooltip><Tooltip :title="`下移字段 ${fieldIndex + 1}`" :trigger="['hover','focus']"><Button
              size="small"
              :disabled="disabled || fieldIndex === dataset.fields.length - 1"
              :aria-label="`下移字段 ${fieldIndex + 1}`"
              @click="moveField(dataset, fieldIndex, 1)"
            >↓</Button></Tooltip><Button
              danger
              type="link"
              :disabled="disabled || !!dataset.sharedDatasetId"
              @click="dataset.fields.splice(fieldIndex, 1); cleanBindings(dataset)"
            >
              移除
            </Button>
            <ReportAnalysisEditor v-if="field.aggregation!=='NONE' && isNumericField(dataset,field) && !dataset.aggregationMode && dataset.root!=='dailyAccess'"
              :design="design" :field="field" :dataset="dataset" :catalog="catalogFor(dataset)" :disabled="disabled || !!dataset.sharedDatasetId" />
            <ReportFormulaEditor :choices="formulaFields(dataset,catalogFor(dataset),field.source).filter(f=>!field.reduce || !f.id.includes(':'))" v-if="dataset.root !== 'dailyAccess' && !dataset.aggregationMode"
              :source="catalogFor(dataset).sources.find(s => s.id === field.source)" :field="field" :disabled="disabled || !!dataset.sharedDatasetId"
              :scalar-only="!!field.reduce || isExternalReportDataSource(dataset.dataSourceId) && field.source !== dataset.root"
              @changed="aggregationChanged(dataset,field)" />
            <ReportExpressionEditor v-if="!dataset.aggregationMode && dataset.root !== 'dailyAccess' && !field.grain && !field.grainParameter"
              :source="catalogFor(dataset).sources.find(s => s.id === field.source)" :field="field" :disabled="disabled || !!dataset.sharedDatasetId" />
          </div>
        </div>
        </div>
        <div v-show="showDatasetStep(dataset.id, 'FILTERS')" :data-report-step="'filters'">
          <div v-if="dataset.scopeConditions?.length" class="mb-3 rounded border p-2" aria-label="默认数据范围条件">
            <div class="mb-2">默认数据范围条件</div>
            <p class="text-muted-foreground text-sm">这些条件单独生效。关闭后，仍须遵守业务数据本身的访问限制。</p>
            <div v-for="condition in dataset.scopeConditions" :key="`${condition.source}:${condition.kind}`" class="flex items-center gap-2 py-1">
              <span>{{ catalog.sources.find((source) => source.id === condition.source)?.title || condition.source }}</span>
              <span>{{ scopeNames[condition.kind] }}</span>
              <Tag :color="condition.enabled ? 'blue' : undefined">{{ condition.enabled ? '已启用' : '已关闭' }}</Tag>
              <Button size="small" :disabled="disabled || (condition.enabled && !canDisableScope(condition.kind,catalog))"
                :aria-label="`${condition.enabled ? '关闭' : '恢复'}${scopeShort[condition.kind]}条件 ${condition.source}`"
                @click="condition.enabled = !condition.enabled">{{ condition.enabled ? '关闭' : '恢复' }}</Button>
            </div>
          </div>
          <div class="mb-2 flex items-center justify-between">
            <span>筛选条件</span
            ><Button
              size="small"
              :disabled="disabled || conditionFieldOptions(dataset).length === 0"
              @click="appendFilter(dataset)"
            >
              添加筛选
            </Button>
          </div>
          <div v-if="dataset.root !== 'dailyAccess'" class="mb-2 grid gap-2">
            <label>明细条件组合
              <select class="bg-background rounded border p-1" aria-label="明细条件组合" :disabled="disabled || !!dataset.sharedDatasetId" :value="dataset.filterMatch ?? 'ALL'"
                @change="e=>dataset.filterMatch=(e.target as HTMLSelectElement).value as 'ALL'|'ANY'">
                <option value="ALL">全部满足</option><option value="ANY">任一满足</option>
              </select>
            </label>
            <small v-if="catalog.filterVariables?.length && !isExternalReportDataSource(dataset.dataSourceId)" class="text-muted-foreground">多个组织或人员满足其一时，先添加“任一满足”条件组，再为组内各行选择变量。未入组的身份条件始终单独生效。</small>
            <ReportLogicEditor :append="()=>appendFilter(dataset)" :rows="dataset.filters" :labels="dataset.filters.filter(f=>!f.context||!!f.groupPath).map(f=>(datasetConditionFields(dataset,catalogFor(dataset)).find(meta=>meta.source===f.source && meta.id===f.name)?.title??'失效字段')+(f.context?' · '+(contextTitle(f.context,catalog)):''))" :disabled="disabled || !!dataset.sharedDatasetId" :any="dataset.filterMatch==='ANY'" />
          </div>
          <div
            v-for="(filter, filterIndex) in dataset.filters"
            :key="filterIndex"
            class="mb-2 flex flex-wrap gap-2"
          >
            <span class="text-muted-foreground self-center">{{ filter.context && !filter.groupPath ? '身份' : dataset.filters.slice(0,filterIndex+1).filter(f=>!f.context||!!f.groupPath).length }}</span>
            <Select
              v-bind="selectViewport.select"
              :value="filter.source + ':' + filter.name"
              aria-label="筛选字段"
              show-search
              :filter-option="filterCatalogOption"
              :disabled="disabled || !!dataset.sharedDatasetId"
              class="w-56"
              :options="conditionFieldOptions(dataset)"
              @change="(value) => changeFilterField(dataset, filter, String(value))"
            /><Select
              v-bind="selectViewport.select"
              :value="filter.operator"
              @update:value="(value) => setFilterOperator(dataset, filter, String(value))"
              :disabled="disabled || !!filter.context || !!filter.boundary || !!filter.period"
              aria-label="筛选操作符"
              class="w-36"
              :options="filterOperatorOptions(dataset, filter)"
            /><Select
              v-bind="selectViewport.select"
              v-if="isTimeFilter(dataset, filter) && !noValue(filter.operator) && !manyValues(filter.operator)"
              :value="filter.boundary || 'NONE'"
              :disabled="disabled || !filter.parameter"
              class="w-36"
              aria-label="时间范围边界"
              :options="[
                { label: '单个时间', value: 'NONE' },
                { label: '范围开始', value: 'START' },
                { label: '范围结束', value: 'END' },
              ]"
              @change="(value) => setBoundary(dataset, filter, String(value))"
            /><Select
              v-bind="selectViewport.select"
              v-if="!noValue(filter.operator) && !manyValues(filter.operator)"
              :value="filter.compareField != null ? 'FIELD' : filter.period ? 'PERIOD' : filter.literal !== undefined ? (filterFieldType(dataset, filter) === 'ENUM' ? `LITERAL:${filter.literal}` : 'FIXED') : filter.context || 'PARAMETER'"
              :disabled="disabled || !!dataset.sharedDatasetId"
              aria-label="筛选值来源"
              show-search
              :filter-option="filterCatalogOption"
              class="w-44"
              :options="filterValueOptions(dataset, filter)"
              @change="
                (value) => setFilterValue(dataset, filter, String(value))
              "
            />
            <small v-if="filter.context" class="text-muted-foreground">{{ catalog.filterVariables?.find(v=>v.id===filter.context)?.description }}</small>
            <Select
              v-bind="selectViewport.select"
              v-if="filter.compareField != null" v-model:value="filter.compareField" aria-label="比较字段" class="w-52" :disabled="disabled || !!dataset.sharedDatasetId"
              :options="catalogFor(dataset).sources.find(s=>s.id===filter.source)?.fields.filter(f=>f.id!==filter.name && f.type===filterFieldType(dataset,filter)).map(f=>({label:f.title,value:f.id}))" />
            <select v-if="filter.period" aria-label="动态日期" v-model="filter.period" class="bg-background rounded border p-1" :disabled="disabled || !!dataset.sharedDatasetId"
              @change="['RECENT','COMPLETE'].includes(filter.period??'') ? filter.days=7 : delete filter.days">
              <option v-for="(title,key) in periods" :key="key" :value="key">{{ title }}</option>
            </select>
            <input v-if="['RECENT','COMPLETE'].includes(filter.period??'')" v-model.number="filter.days" aria-label="最近天数" type="number" min="1" max="36500" :disabled="disabled || !!dataset.sharedDatasetId" class="bg-background w-24 rounded border p-1" />
            <Select
              v-bind="selectViewport.select"
              v-if="manyValues(filter.operator)" aria-label="多选筛选值" :disabled="disabled || !!dataset.sharedDatasetId" class="min-w-52"
              :mode="['BOOLEAN','ENUM'].includes(filterFieldType(dataset,filter) || '') ? 'multiple' : 'tags'"
              :options="valueOptions(datasetConditionFields(dataset,catalogFor(dataset)).find(f => f.id === filter.name && f.source === filter.source))"
              v-model:value="filter.literals" placeholder="逐项选择或输入后按回车"
            /><Select
              v-bind="selectViewport.select"
              v-if="filter.literal !== undefined && filterFieldType(dataset, filter) === 'BOOLEAN'"
              :value="filter.literal" @update:value="(value) => setFilterLiteral(filter, value)" :disabled="disabled || !!dataset.sharedDatasetId" aria-label="筛选固定值" class="w-36" placeholder="请选择"
              :options="[{ label: '是', value: 'true' }, { label: '否', value: 'false' }]"
            /><Input
              v-else-if="filter.literal !== undefined && filterFieldType(dataset, filter) !== 'ENUM'"
              :value="filter.literal" @update:value="(value) => setFilterLiteral(filter, value)" :disabled="disabled || !!dataset.sharedDatasetId" aria-label="筛选固定值" class="w-48"
              :maxlength="256" :placeholder="literalPlaceholder(dataset, filter)"
            /><Tooltip :title="filter.parameter ? '在页面筛选条件中绑定此字段，访问者可输入或修改查询值。' : '由服务端根据当前登录上下文或固定选项决定，访问者无法覆盖。'"><Tag :color="filter.parameter ? 'blue' : 'purple'">{{ filter.parameter ? '页面查询条件' : '固定条件' }}</Tag></Tooltip><Button
              danger
              type="link"
              :disabled="disabled || !!dataset.sharedDatasetId"
              @click="
                dataset.filters.splice(filterIndex, 1);
                cleanBindings(dataset);
              "
            >
              移除
            </Button>
          </div>
        </div>
        <ReportHavingEditor v-show="showDatasetStep(dataset.id, 'RESULT')" :dataset="dataset" :design="design"
          :catalog="catalogFor(dataset)" :disabled="disabled || !!dataset.sharedDatasetId" />
        <!-- 数据集预览只演示所选列，不运行未保存的查询。 -->
        <details class="rounded border p-2" :data-dataset-preview="dataset.id">
          <summary class="cursor-pointer text-sm">预览已选字段（示例数据）</summary>
          <ReportDesignPreviewCard :catalog="catalogFor(dataset)" :dataset="dataset"
            :component="{ id: `preview_${dataset.id}`, title: dataset.title || '数据集预览', type: 'TABLE', dataset: dataset.id, bindings: {}, position: { x: 0, y: 0, width: 12, height: 4 } }" />
        </details>
      </div>
      </details>
      </Modal>
      <ReportExternalDatasetPicker v-if="externalEnabled" :open="!!externalPickerDataset"
        :current-source-id="isExternalReportDataSource(pickerTarget?.dataSourceId) ? pickerTarget?.dataSourceId || undefined : undefined"
        :current-root="pickerTarget?.root" :allow-create="!!allowCreateDataSource" :context-key="externalContextKey || ''" :supported-types="externalDatabaseTypes || []" :provider="externalSourceProvider" :queue-metadata="queueMetadata" @cancel="externalPickerDataset = ''" @select="applyExternalSource" />
    </section>

    <section v-if="!datasetOnly && !visibleCharts.length && design.layout === 'GRID'" class="bg-card flex flex-wrap items-center gap-3 rounded-lg border p-3">
      <Button type="primary" :disabled="disabled" v-local-editor="chartCycle" @click="beginAddChart()">添加图表</Button>
      <span class="text-muted-foreground">先选图表和业务数据，再设置分组与统计。已有数据可以直接使用。</span>
    </section>

    <Modal :open="creationOpen" title="创建报表数据集" width="34rem" :get-container="false" ok-text="继续" cancel-text="取消" @ok="createDataset" @cancel="creationOpen=false">
      <div class="grid gap-3"><label><input v-model="creationMode" type="radio" value="NEW"/> 新建定义</label><label v-if="allowSharedDatasets"><input v-model="creationMode" type="radio" value="PUBLIC"/> 使用公共数据集 <span class="text-muted-foreground text-xs">下一步选择引用或复制</span></label></div>
    </Modal>
    <Modal :open="!!associatingChart && !editingDataset && !creationOpen" title="关联数据集" :width="designModalWidth('48rem')" :get-container="false" ok-text="确认关联" cancel-text="取消" @ok="finishAssociation" @cancel="associatingChart = '';associationCreating=false;sourceMenuOpen=false">
      <div class="dataset-association-row">
        <label>报表数据集<Select v-bind="selectViewport.select" v-model:value="associatedDataset" show-search :filter-option="filterCatalogOption" :disabled="disabled" placeholder="选择本报表数据集" aria-label="关联报表数据集" :options="design.datasets.map(item => ({value:item.id,label:datasetName(item.id)}))" /></label>
        <Popover :open="sourceMenuOpen&&sourceMenuTarget==='ASSOCIATION'" trigger="hover" placement="bottomLeft" @open-change="open=>{sourceMenuTarget='ASSOCIATION';showSourceMenu(open)}">
          <template #content><div class="source-menu grid gap-1 min-w-52" aria-label="选择新数据集来源">
            <Button v-if="sources.length" type="text" @click="associationCreating=true;createForSource()" class="inline-flex items-center justify-start gap-2"><ReportDatabaseIcon :type="catalog.systemDatabaseType"/><span>系统数据源</span></Button>
            <Button v-for="source in sourceChoices" :key="source.id" type="text" @click="associationCreating=true;createForSource(source.id)" class="inline-flex items-center justify-start gap-2"><ReportDatabaseIcon :type="source.databaseType"/><span>{{source.name}}</span></Button>
            <span v-if="sourceMenuLoading" class="text-muted-foreground">正在读取数据源…</span>
            <slot v-if="sharedMenu === 'ASSOCIATION'" name="shared-datasets" :finish="finishShared" />
          </div></template>
          <Button :disabled="disabled" @click="createAssociationDataset">＋ 创建新数据集</Button>
        </Popover>
      </div>
    </Modal>

    <!-- 每个组件明确选择数据集并绑定页面共享参数。 -->
    <div>
      <Modal v-for="(component, index) in design.components" :key="component.id" :open="editingChart === component.id && !editingDataset" :title="chartIsNew ? '添加图表 · 样式设置' : '设置图表样式'" :width="designModalWidth('56.25rem')" :get-container="false" ok-text="完成" cancel-text="取消" @ok="closeChart(true)" @cancel="closeChart(false)">
      <div :data-report-component-editor="component.id" class="space-y-3 p-1" @keydown.capture="rememberOpenSelectEscape" @keydown="keepEditorOnOpenSelect">
        <nav v-if="component.type!=='DECORATION'" class="chart-style-tabs" aria-label="图表设置">
          <button v-for="label in ['基本样式','展示设置','交互设置']" :key="label" type="button"
            :aria-pressed="styleTab===label" @click="styleTab=label">{{label}}</button>
        </nav>
        <section class="space-y-3" v-show="styleTab==='基本样式'||component.type==='DECORATION'">
        <div class="flex flex-wrap items-center gap-2">
          <Tag>报表 {{ index + 1 }}</Tag
          ><Input
            v-model:value="component.title"
            :disabled="disabled"
            class="w-40"
            placeholder="报表名称"
          /><Select
            v-bind="selectViewport.select"
            :value="component.visual?.kind ?? component.type" show-search :filter-option="filterCatalogOption" aria-label="图表类型"
            :disabled="disabled"
            class="w-36"
            :options="componentTypes"
            @change="(value) => chooseVisual(component,String(value))"
          /><ReportFontScale
            v-if="component.type !== 'DECORATION'"
            v-model="component.titleFontScale"
            label="标题字号倍率"
            :fallback="1"
            :disabled="disabled"
          /><Select
            v-bind="selectViewport.select"
            v-if="design.layout === 'GRID'"
            :value="component.heightMode ?? 'AUTO'"
            @change="(mode) => changeHeight(component, mode as NonNullable<ReportComponent['heightMode']>)"
            :disabled="disabled"
            class="w-32"
            aria-label="图表高度"
            placeholder="自动高度"
            :options="[{ label: '自动高度', value: 'AUTO' }, { label: '指定高度 (rem)', value: 'REM' }, { label: '百分比高度', value: 'PERCENT' }, { label: '填满父容器', value: 'FILL' }]"
          /><Select
            v-bind="selectViewport.select"
            :value="component.tone || 'NEUTRAL'"
            :disabled="disabled"
            class="w-36"
            aria-label="面板配色"
            :options="[
              { label: '默认背景', value: 'NEUTRAL' },
              { label: '蓝紫渐变', value: 'LAVENDER' },
              { label: '柔粉渐变', value: 'ROSE' },
              { label: '暖金渐变', value: 'AMBER' },
            ]"
            @change="(value) => setComponentTone(component, value)"
          />
          <Button v-if="!chartIsNew" size="small" :disabled="disabled" :aria-label="`复制报表 ${index + 1}`" @click="copyChart(index)">复制图表</Button>
        </div>
        <!-- 分类缩略图、角色与动画只在现有样式弹层内编辑。 -->
        <ReportVisualSettings v-if="editingChart===component.id" :component="component"
          :dataset="design.datasets.find(item => item.id === component.dataset)"
          :catalog="catalogFor(design.datasets.find(item => item.id === component.dataset))"
          :disabled="disabled" @choose="key=>chooseVisual(component,key,true)" @replay="replayVisual"/>
        <section class="chart-style-dimensions">
          <strong>尺寸与边距</strong>
          <ReportDimensions v-if="chartLayoutNode" :node="chartLayoutNode" :disabled="disabled" />
          <label v-else-if="design.layout === 'CANVAS'">宽度 <InputNumber v-model:value="component.position.width" :min="1" :disabled="disabled" aria-label="图表画布宽度" /></label>
          <ReportChartSpacingControl inline :value="component.spacing" :defaults="design.styleDefaults?.chart" :disabled="disabled" @change="(side, value) => setChartSpacing(component, side, value)" />
        </section>
        <!-- 自定义背景仅影响当前报表组件，不改变页面背景。 -->
        <div class="flex flex-wrap items-center gap-2">
          <span>图表背景</span>
          <Select v-bind="selectViewport.select" :value="component.background?.gradient ? 'GRADIENT' : component.background?.color ? 'SOLID' : 'PRESET'"
            :disabled="disabled" class="w-32" aria-label="图表背景模式"
            :options="[{ label: '预设配色', value: 'PRESET' }, { label: '纯色', value: 'SOLID' }, { label: '渐变', value: 'GRADIENT' }]"
            @change="(value) => setComponentBackground(component, String(value))" />
          <label v-if="component.background?.color">颜色 <input v-model="component.background.color" :disabled="disabled" aria-label="图表背景颜色" type="color" /></label>
          <template v-if="component.background?.gradient">
            <label>起始色 <input v-model="component.background.gradient.from" :disabled="disabled" aria-label="图表渐变起始色" type="color" /></label>
            <label>结束色 <input v-model="component.background.gradient.to" :disabled="disabled" aria-label="图表渐变结束色" type="color" /></label>
            <Select v-bind="selectViewport.select" v-model:value="component.background.gradient.direction" :disabled="disabled" class="w-32" aria-label="图表渐变方向"
              :options="[{ label: '从左到右', value: 'HORIZONTAL' }, { label: '从上到下', value: 'VERTICAL' }, { label: '斜向', value: 'DIAGONAL' }]" />
          </template>
        </div>
        <ReportDecorationEditor v-if="component.type === 'DECORATION' && component.decoration" :value="component.decoration" :disabled="disabled" @image-pending="(value) => emit('image-pending', value)" />
        <label v-if="design.layout==='GRID' && ['PIE','BAR','LINE'].includes(component.type) && (!component.heightMode||component.heightMode==='AUTO')" class="flex flex-wrap items-center gap-2">
          绘图区宽高比
          <select aria-label="绘图区宽高比" :disabled="disabled" :value="component.aspectRatio==null?'auto':[1,16/9,4/3].includes(component.aspectRatio)?String(component.aspectRatio):'custom'" @change="setAspect(component, ($event.target as HTMLSelectElement).value)">
            <option value="auto">默认高度</option><option :value="String(16/9)">16:9</option><option :value="String(4/3)">4:3</option><option value="1">1:1</option><option value="custom">自定义</option>
          </select>
          <InputNumber v-if="component.aspectRatio!=null" v-model:value="component.aspectRatio" :min="0.25" :max="8" :step="0.05" aria-label="宽除以高" :disabled="disabled"/>
        </label>
        <label v-if="design.layout === 'GRID' && component.heightMode === 'REM'" class="flex items-center gap-2">
          卡片总高度
          <InputNumber v-model:value="component.heightRem" :step="0.5" :disabled="disabled" aria-label="卡片总高度" /> rem <ReportPixels :rem="component.heightRem" />
          <span class="text-muted-foreground text-xs">包含标题、筛选和内边距，空间不足时卡片内滚动</span>
        </label>
        <label v-else-if="component.heightMode === 'PERCENT'">父容器高度 (%)
          <InputNumber v-model:value="component.heightPercent" aria-label="高度百分比" :min="0.01" :max="100" :disabled="disabled"/>
        </label>
        <small v-if="component.heightMode === 'FILL'||component.heightMode === 'PERCENT'">父容器未指定高度时，按自动高度显示。</small>
        <div v-if="design.layout==='GRID'" class="flex flex-wrap gap-3">
          <label>最小高度 (rem) <InputNumber v-model:value="component.minHeightRem" :disabled="disabled" :min="0.01" placeholder="不限" aria-label="图表最小高度"/><ReportPixels :rem="component.minHeightRem" /></label>
          <label>最大高度 (rem) <InputNumber v-model:value="component.maxHeightRem" :disabled="disabled" :min="0.01" placeholder="不限" aria-label="图表最大高度"/><ReportPixels :rem="component.maxHeightRem" /></label>
        </div>
        <!-- 系列样式只影响展示，金额、占比等指标仍可从下方数据表核对。 -->
        <label v-if="component.type==='BAR'||component.type==='LINE'" class="flex flex-wrap items-center gap-2">系列样式
          <Select v-bind="selectViewport.select" aria-label="系列样式" class="w-36 max-w-full"
            :disabled="disabled" :value="component.plotMode || 'DEFAULT'"
            :options="seriesOptions(component.type)" @change="value => setSeries(component, String(value))" />
          <small v-if="isExtendedPlot(component.plotMode)">{{extendedPlots[component.plotMode][1]}}</small>
          <small v-if="component.plotMode==='COMBO'||component.plotMode==='DUAL'">首个指标画柱，后续指标画线。双轴时折线使用右轴。</small>
        </label>
        <label v-if="(component.type==='BAR'||component.type==='LINE')&&allowsReference(component.plotMode)" class="flex items-center gap-2">
          主轴参考线
          <InputNumber aria-label="主轴参考线" :value="component.referenceLine" :disabled="disabled" placeholder="留空隐藏" :min="-1e15" :max="1e15" @change="v=>component.referenceLine=typeof v==='number'?v:undefined"/>
        </label>
        <div v-if="component.type==='PIE'" class="flex flex-wrap items-center gap-3">
          <label>饼图样式 <Select v-bind="selectViewport.select" :value="component.pieStyle?.type??'DONUT'" class="w-28" aria-label="饼图样式" :disabled="disabled" :options="[{label:'普通饼图',value:'PIE'},{label:'环形图',value:'DONUT'}]" @change="v=>component.pieStyle={type:v==='PIE'?'PIE':'DONUT'}"/></label>
          <label v-if="component.pieStyle?.type!=='PIE'">空心比例 (%) <InputNumber :value="component.pieStyle?.holePercent??60" aria-label="空心比例" :min="0" :max="90" :disabled="disabled" @change="v=>component.pieStyle={type:'DONUT',holePercent:typeof v==='number'?v:60}"/></label>
        </div>
        </section>
        <section class="space-y-3" v-show="styleTab==='展示设置'">
          <p v-if="component.visual?.kind" class="text-muted-foreground">可在基本样式中按图表类型设置展示字段。</p>
          <label v-if="chartIsNew && design.datasets.length" class="flex items-center gap-2">报表数据集
            <Select v-bind="selectViewport.select" aria-label="选择报表数据集" class="w-64" :disabled="disabled" :value="component.dataset"
              :options="design.datasets.map(item=>({value:item.id,label:datasetName(item.id)}))" @change="value=>setComponentDataset(component,String(value))"/>
          </label>
          <p v-if="!component.dataset" class="text-muted-foreground">完成样式后，可从图表卡片关联数据集。</p>
        <label
          v-if="['BAR', 'LINE', 'PIE'].includes(component.type)"
          class="flex items-center gap-2"
        >
          <Switch
            v-model:checked="component.showTable"
            :disabled="disabled"
            size="small"
          />图表下方显示数据表
        </label>
        <ReportProjectionEditor mode="display" v-if="!component.visual?.kind && component.type !== 'DECORATION' && !quickChart" :design="design" :component="component" :dataset="design.datasets.find((item) => item.id === component.dataset)" :catalog="catalogFor(design.datasets.find((item) => item.id === component.dataset))" :disabled="disabled" />
        <ReportFormatEditor v-if="!component.visual?.kind && !quickChart && !datasetOnly && component.type!=='DECORATION'" :design="design" :component="component" :catalog="catalogFor(design.datasets.find(item=>item.id===component.dataset))" :disabled="disabled" />
        </section>
        <section class="space-y-3" v-show="styleTab==='交互设置'">
        <ReportProjectionEditor mode="interaction" v-if="['BAR','LINE','PIE'].includes(component.type) && !quickChart" :design="design" :component="component" :dataset="design.datasets.find((item) => item.id === component.dataset)" :catalog="catalogFor(design.datasets.find((item) => item.id === component.dataset))" :disabled="disabled" />
        <ReportInteractionEditor v-if="!component.visual?.kind && !quickChart && !datasetOnly && ['TABLE','LINE','BAR','PIE'].includes(component.type)" :design="design" :component="component" :catalog="catalogFor(design.datasets.find(item => item.id === component.dataset))" :disabled="disabled" />
          <p v-if="component.visual?.kind||component.type==='METRIC'||quickChart" class="text-muted-foreground">当前图表暂无可设置的交互。</p>
        </section>
        <!-- 旧版组合、二次分析和私有筛选保留原数据，正常图表设置不展示。 -->
        <template v-if="legacyDatasetEditor">
        <ReportCombinationEditor :catalog-for="c=>catalogFor(design.datasets.find(d=>d.id===c.dataset))" :can-preview="false" v-if="!quickChart && !datasetOnly" :design="design" :component="component" :disabled="disabled" />
        <ReportChartFilterEditor v-if="component.type !== 'DECORATION' && !quickChart" :design="design" :component="component" :catalog="catalogFor(design.datasets.find((item) => item.id === component.dataset))" :disabled="disabled" />
        </template>
        <details class="style-live-preview" open><summary>样式实时预览 · 示例数据</summary><ReportDesignPreviewCard :key="replayKey" :component="component" :dataset="design.datasets.find(item => item.id === component.dataset)" :catalog="catalogFor(design.datasets.find(item => item.id === component.dataset))" :spacing-defaults="design.styleDefaults?.chart" /></details>
      </div>
      </Modal>
    </div>

    <section v-if="!datasetOnly" class="design-canvas bg-card rounded-lg border p-3" :style="{ ...backgroundStyle, padding: toDesignRem(design.background.padding ?? 12) }">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2"><div class="flex flex-wrap items-center gap-2"><strong>报表内容</strong>
        <span v-if="canvasResults && visibleCharts.length" class="text-xs text-muted-foreground" role="status">{{ canvasResults.label }}</span>
      </div><Button size="small" @click="openFilters">筛选条件设置</Button></div>
      <ReportDashboardEditor :design="design" :disabled="disabled" />
      <div v-if="pageParameters.length" class="report-preview-parameters" :class="{ 'is-scroll': design.filterLayout?.flow === 'SCROLL' }" aria-label="页面筛选条件预览"><label v-for="parameter in pageParameters" :key="parameter.key" :class="{ 'is-horizontal': design.filterLayout?.direction === 'HORIZONTAL' && design.filterLayout?.label !== 'PLACEHOLDER' }"><span v-if="design.filterLayout?.label !== 'PLACEHOLDER' || parameter.type === 'TIME_GRAIN'">{{ parameter.title || '未命名条件' }}{{ parameter.required ? '（必填）' : '' }}</span><input disabled :aria-label="parameter.title || parameter.key" :placeholder="design.filterLayout?.label === 'PLACEHOLDER' && parameter.type !== 'TIME_GRAIN' ? (parameter.title || parameter.key) : '保存后可使用'" /></label></div>
      <div v-if="design.layout === 'CANVAS'">
        <div class="legacy-layout-note"><span>此报表使用旧自由画布，转换后可按行编辑。</span><Button size="small" :disabled="disabled" @click="selectLayout('GRID')">转换为按行布局</Button></div>
        <!-- 历史自由画布按原坐标展示，打开时不转换或改写布局。 -->
        <div class="legacy-canvas" data-testid="legacy-design-canvas">
          <div class="legacy-canvas-content" :style="{ width: `${Math.max(800, ...visibleCharts.map((item) => item.position.x + item.position.width))}px`, height: `${Math.max(384, ...visibleCharts.map((item) => item.position.y + item.position.height))}px` }">
            <div v-for="component in visibleCharts" :key="component.id" class="legacy-canvas-chart" :style="{ left: `${component.position.x}px`, top: `${component.position.y}px`, width: `${component.position.width}px`, height: `${component.position.height}px` }">
              <ReportDesignPreviewCard live :spacing-defaults="design.styleDefaults?.chart" :component="component" :dataset="design.datasets.find((item) => item.id === component.dataset)" :catalog="catalogFor(design.datasets.find((item) => item.id === component.dataset))" />
              <div class="legacy-chart-actions"><Tooltip title="设置图表样式"><Button size="small" aria-label="设置图表样式" :disabled="disabled" @click="openChartStyle(component.id)"><IconifyIcon icon="lucide:paintbrush" aria-hidden="true"/></Button></Tooltip><Tooltip v-if="component.type !== 'DECORATION'" title="关联数据集"><Button aria-label="关联数据集" size="small" :disabled="disabled" @click="openChartAssociation(component.id)"><IconifyIcon icon="lucide:database" aria-hidden="true"/></Button></Tooltip></div>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="design-rows">
        <ReportDesignBranch v-for="row in visibleRows" :key="row.id" :node="row" :components="visibleCharts" :datasets="design.datasets" :parameters="design.parameters" :catalog="catalog" :catalog-for-dataset="catalogFor" :disabled="disabled" :layout-defaults="design.styleDefaults?.layout" :chart-defaults="design.styleDefaults?.chart" root @edit-style="openChartStyle" @edit-dataset="openChartAssociation" @remove="removeNode" @add-chart="beginAddChart" @add-container="(id, type) => addContainer(type, id)" @direction="(id, direction) => !disabled && setLayoutDirection(design, id, direction)" @padding="(id, side, value) => !disabled && setLayoutPadding(design, id, side, value)" @radius="(id, value) => !disabled && setLayoutRadius(design, id, value)" @chart-spacing="changeChartSpacing" @image-pending="(value) => emit('image-pending', value)" @prepare="(id, type) => !design.layoutRows && setLayoutDirection(design, id, type)" />
        <div v-if="!visibleRows.length" class="design-empty-page">从添加图表开始设计报表</div>
        <div class="flex flex-wrap gap-2"><Tooltip title="新建一行横向布局并添加图表"><Button :disabled="disabled" v-local-editor="chartCycle" @click="beginAddChart()">＋ 图表</Button></Tooltip><Button :disabled="disabled" @click="addContainer('HORIZONTAL')">＋ 布局</Button></div>
      </div>
    </section>
    </div>
    <!-- 模拟视口共用设计画布的同一版本，独立示例页仍使用样例。 -->
    <ReportViewport v-if="simulatorOpen" :source="canvasResults?.label" :owner="simulatorOwner" @fit="fitSample=$event" @ready="previewTarget=$event" @close="previewTarget=undefined; simulatorOpen=false" />
    <Teleport :to="previewTarget || 'body'" :disabled="!previewTarget">
    <section :key="previewTarget ? 'window' : 'inline'" v-show="previewTarget" class="report-design-preview bg-card" :class="{'report-screen-fit':simulatorOpen && fitSample}">
      <h3 class="mb-2 font-semibold">整张报表预览</h3>
      <p class="text-muted-foreground mb-3 text-xs">{{ canvasResults?.label || '当前未保存的布局使用示例数据；真实预览只读取已保存的草稿。' }}</p>
      <div v-if="pageParameters.length" class="report-preview-parameters" :class="{ 'is-scroll': design.filterLayout?.flow === 'SCROLL' }" aria-label="页面筛选条件预览">
        <label v-for="parameter in pageParameters" :key="parameter.key" :class="{ 'is-horizontal': design.filterLayout?.direction === 'HORIZONTAL' && design.filterLayout?.label !== 'PLACEHOLDER' }">
          <span v-if="design.filterLayout?.label !== 'PLACEHOLDER' || parameter.type === 'TIME_GRAIN'">{{ parameter.title || '未命名条件' }}{{ parameter.required ? '（必填）' : '' }}</span>
          <input disabled :aria-label="parameter.title || parameter.key" :placeholder="design.filterLayout?.label === 'PLACEHOLDER' && parameter.type !== 'TIME_GRAIN' ? (parameter.title || parameter.key) : '保存后可使用'" />
        </label>
      </div>
      <ReportSurface
        :components="visibleCharts"
        :layout="design.layout"
        :layout-rows="design.layoutRows"
        :layout-defaults="design.styleDefaults?.layout"
        :style="{ ...backgroundStyle, padding: toDesignRem(design.background.padding ?? 12) }"
        :data-testid="design.layout === 'GRID' ? 'report-grid-preview' : 'report-canvas-preview'"
        @dragover.prevent
        @drop.prevent="design.layout === 'CANVAS' ? onCanvasDrop($event) : onGridDrop($event)"
      >
        <template #default="{ componentId, position, bounded }">
          <div v-if="componentsById[componentId]" class="report-preview-cell relative min-w-0" :class="{ 'h-full': bounded }"
            :data-report-component="componentId" :style="position"
            :draggable="!disabled && !design.layoutRows?.length"
            @dragstart="!design.layoutRows?.length && (design.layout === 'GRID' ? startGridDrag : startCanvasDrag)($event, design.components.indexOf(componentsById[componentId]!))"
            @dragend="dragging = undefined"
            @drop="dropOnPreview($event, componentId)"
          >
            <ReportDesignPreviewCard live full :bounded="bounded" :canvas="design.layout === 'CANVAS'"
              :spacing-defaults="design.styleDefaults?.chart"
              :component="componentsById[componentId]!"
              :dataset="design.datasets.find(item => item.id === componentsById[componentId]?.dataset)"
              :local-parameters="design.parameters.filter(item => item.owner === componentId)"
              :catalog="catalogFor(design.datasets.find(item => item.id === componentsById[componentId]?.dataset))" />
            <span v-if="!previewTarget && !design.layoutRows?.length" class="report-design-dataset-label">{{ datasetName(componentsById[componentId]!.dataset) }}</span>
          </div>
        </template>
      </ReportSurface>
    </section>
    </Teleport>
  </div>
  </div>
</template>

<style scoped>
.chart-style-tabs{display:flex;gap:1.5rem;border-bottom:1px solid hsl(var(--border))}
.chart-style-tabs button{padding:.6rem 0;border:0;border-bottom:.125rem solid transparent;background:transparent;cursor:pointer}
.chart-style-tabs button[aria-pressed=true]{color:hsl(var(--primary));border-color:currentColor;font-weight:600}

/* 数据源独立靠右，预留关闭按钮宽度。 */
.dataset-title-line{display:flex;align-items:center;flex-wrap:wrap;gap:.5rem;padding-inline-end:2rem;overflow-wrap:anywhere}
.dataset-source-badge{margin-inline-start:auto;display:inline-flex;align-items:center;gap:.375rem;background:hsl(var(--primary)/.1);color:hsl(var(--primary));border:1px solid hsl(var(--primary)/.25);border-radius:.4rem;font-size:.875rem;padding:.25rem .625rem}

.report-design-workspace { display: grid; gap: 1rem; align-items: start; }
.report-design-controls, .report-design-preview { min-width: 0; }
.report-background-upload { position: relative; display: inline-grid; place-items: center; width: 2rem; height: 2rem; border: 1px dashed #aebbd0; border-radius: 0.375rem; color: #6258eb; cursor: pointer; }
.report-background-upload input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.report-background-upload:focus-within { outline: 0.125rem solid #7064f5; outline-offset: 0.125rem; }
.report-background-upload.is-disabled { opacity: .5; cursor: default; }
/* 保留原有系统和外部数据源，窄屏允许整个来源菜单滚动。 */
.source-menu { max-height: min(30rem, 65vh); overflow-y: auto; max-width: calc(100vw - 3rem); }
.dataset-strip { display: flex; align-items: center; min-width: 0; gap: 0.5rem; }
.dataset-strip > strong { flex: none; }
.dataset-scroll { display: flex; flex: 1 1 0; min-width: 0; gap: 0.5rem; overflow-x: auto; scrollbar-width: none; }
.dataset-scroll::-webkit-scrollbar { display: none; }
.dataset-card { display: flex; flex: 0 0 10.875rem; align-items: center; height: 3.125rem; min-width: 0; gap: 0.25rem; padding: 0.5rem; border: 1px solid #e1e7f0; border-radius: 0.5rem; }
.dataset-card-copy { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.dataset-card-copy strong, .dataset-card-copy span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dataset-card-copy span { color: #8190a5; font-size: 0.75rem; }
.dataset-add-button { display: inline-flex; align-items: center; justify-content: center; width: 3.125rem; height: 3.125rem; padding: 0; font-size: 1.375rem; }
.dataset-scroll-arrow { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 1.75rem; padding: 0; font-size: 1.125rem; }
.report-color-field { display: inline-flex; align-items: center; gap: 0.375rem; }
.report-color-input { width: 2.75rem; height: 1.875rem; padding: 0.1875rem; border: 1px solid #d6deeb; border-radius: 0.4375rem; background: #fff; cursor: pointer; }
.report-color-input::-webkit-color-swatch-wrapper { padding: 0; }
.report-color-input::-webkit-color-swatch { border: 0; border-radius: 0.25rem; }
.report-color-input::-moz-color-swatch { border: 0; border-radius: 0.25rem; }
.report-color-input:disabled { cursor: not-allowed; opacity: .6; }
.chart-spacing-settings { display: grid; width: min(32rem, 78vw); grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem; }
.chart-spacing-settings label { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; }
.dataset-card-actions { display: flex; flex-shrink: 0; opacity: 0; transition: opacity .15s; }
.dataset-card:hover .dataset-card-actions, .dataset-card:focus-within .dataset-card-actions { opacity: 1; }
@media (hover: none) { .dataset-card-actions { opacity: 1; } }
.design-canvas { min-width: 0; }
.design-empty-page, .legacy-layout-note { display: flex; align-items: center; gap: 0.75rem; padding: 1.125rem; color: #8190a5; }
.legacy-canvas { overflow: auto; max-height: 43.75rem; border: 1px dashed #d5ddef; }
.legacy-canvas-content { position: relative; }
.legacy-canvas-chart { position: absolute; overflow: hidden; }
/* 移出后短暂停留，重新悬停立即取消隐藏。 */
.legacy-chart-actions { transition: opacity 0s .7s; position: absolute; top: 0.5rem; right: 0.5rem; display: flex; opacity: 0; }
.legacy-canvas-chart:hover .legacy-chart-actions, .legacy-canvas-chart:focus-within .legacy-chart-actions { transition-delay: 0s; opacity: 1; }
@media (hover: none) { .legacy-chart-actions { opacity: 1; } }
.design-help { display: inline-grid; place-items: center; width: 1.125rem; height: 1.125rem; border: 1px solid #aebbd0; border-radius: 50%; color: #70819a; font-size: 0.75rem; }
.report-design-controls > section { box-shadow: 0 1px 0.1875rem rgb(15 23 42 / 4%); }
.report-design-controls h3 { margin-bottom: 0.5rem; font-weight: 600; }
.report-design-dataset-label { position: absolute; right: 0.5rem; bottom: 0.25rem; left: 0.5rem; overflow: hidden; color: #8190a5; font-size: 0.75rem; text-overflow: ellipsis; white-space: nowrap; pointer-events: none; }
.report-preview-parameters { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 0.75rem; }
.report-preview-parameters.is-scroll { flex-wrap: nowrap; overflow-x: auto; }
.report-preview-parameters.is-scroll label { flex: none; }
.report-preview-parameters label { display: flex; flex-direction: column; gap: 0.25rem; }
.report-preview-parameters label.is-horizontal { flex-direction: row; align-items: center; }
.report-preview-parameters input { min-width: 9.375rem; padding: 0.375rem 0.5rem; border: 1px solid #d9d9d9; border-radius: 0.375rem; background: #fff; }
.design-boundary{container-type:inline-size;min-width:0}
.report-design-workspace.has-panels{container-type:inline-size;grid-template-columns:minmax(0,1fr)}
.report-screen-fit{height:var(--admin-interface-viewport-height,100dvh);display:flex;flex-direction:column;overflow:auto}
.report-screen-fit>*{flex-shrink:0}

/* 图表样式和数据关联各自独立布局，修改响应式草稿即刻预览。 */
.dataset-association-row { display: flex; align-items: end; gap: .75rem; flex-wrap: wrap; }
.dataset-association-row label { display: grid; gap: .5rem; flex: 1; min-width: 14rem; }
.chart-style-dimensions { display: grid; gap: .75rem; padding: .75rem 0; border-block: 1px solid hsl(var(--border)); }
.style-live-preview { min-width: 0; max-height: 26rem; overflow: auto; }
.style-live-preview summary { cursor: pointer; margin-bottom: .75rem; color: hsl(var(--muted-foreground)); }

</style>
