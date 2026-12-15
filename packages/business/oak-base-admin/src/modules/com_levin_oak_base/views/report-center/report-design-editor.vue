<script setup lang="ts">
import type {
  ReportComponent,
  ReportDataset,
  ReportDatasetField,
  ReportDatasetFilter,
  ReportGradient,
  ReportLayoutNode,
  ReportPageDesign,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import type { ReportDatabaseType, ReportExternalMetadata } from '../../api/report-data-source-service';

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';

import {
  Alert,
  Button,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Popover,
  Select,
  Switch,
  Tag,
  Tooltip,
} from 'ant-design-vue';

import {
  addComponent,
  addDataset,
  addParameter,
  availableRelations,
  changeLayout,
  datasetConditionFields,
  datasetFields,
  duplicateDataset,
  duplicateComponent,
  moveCanvasComponent,
  moveGridComponent,
  swapGridComponents,
} from './report-design';
import { backgroundImage, isReportColor, reportBackground } from '../report-view/report-background';
import ReportDesignPreviewCard from './report-design-preview-card.vue';
import ReportChartSpacingControl from './report-chart-spacing-control.vue';
import ReportDecorationEditor from './report-decoration-editor.vue';
import ReportDesignBranch from './report-design-branch.vue';
import ReportFilterManager from './report-filter-manager.vue';
import ReportChartFilterEditor from './report-chart-filter-editor.vue';
import ReportProjectionEditor from './report-projection-editor.vue';
import ReportLayoutBranch from '../report-view/report-layout-branch.vue';
import { appendLayoutItem, layoutRowsForDesign, nextContainerId, removeLayoutItem, setLayoutDirection, setLayoutPadding, setLayoutRadius } from './report-layout';
import { defaultProjection, ensureFieldIds, renewFieldId, filterCatalogOption, projectionError, projectionOptions } from './report-projection';
import { syncScopeConditions } from './report-scope-conditions';
import { canCopyScopeConditions } from '../report-designer/shared-dataset-copy';
import { removeDatasetBranch, reportDatasetCatalog, setExternalDatasetSource } from './report-dataset-catalog';
import { hasInvalidLocalExternalRelations, isExternalReportDataSource } from './report-source-kind';
import ReportExternalDatasetPicker from './report-external-dataset-picker.vue';
import ReportExternalRelationEditor from './report-external-relation-editor.vue';
import { isReportTextContext, reportTextContextOptions } from './report-context-options';
import { reportExternalDesignProvider } from './report-external-provider';
import type { ReportExternalSourceProvider } from './report-external-provider';

const props = defineProps<{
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
const emit = defineEmits<{ 'image-pending': [boolean]; 'external-loading': [boolean]; 'preview-saved-dataset': [string]; 'share-dataset': [string]; 'copy-shared-dataset': [] }>();
// 页面草稿只在本地编辑；保存与发布由上层统一调用后端服务。
const design = defineModel<ReportPageDesign>({ required: true });
// 未提供身份与组织上下文键时，即使调用方误开开关也不加载外部目录。
const externalEnabled = computed(() => !!props.allowExternalDataSources && !!props.externalContextKey && !!props.externalDatabaseTypes?.length);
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
  externalGeneration++; externalRequests.clear(); externalMetadata.value = {}; externalPickerDataset.value = '';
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
    Modal.confirm({ title: '更换数据源？', content: '现有字段、关联、筛选、图表绑定和图表私有条件将被清除。', onOk: apply });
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
  datasetOverflow.value = element.scrollWidth > element.clientWidth + 1;
  datasetCanScrollLeft.value = element.scrollLeft > 1;
  datasetCanScrollRight.value = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
}
function scrollDatasets(direction: number) {
  datasetScroll.value?.scrollBy({ left: direction * 182, behavior: 'smooth' });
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
const editingDataset = ref('');
const editingChart = ref('');
const editingFilter = ref(false);
const filterSnapshot = ref<ReportPageDesign>();
const datasetSnapshot = ref<ReportPageDesign>();
const chartSnapshot = ref<ReportPageDesign>();
const chartIsNew = ref(false);
const chartParent = ref<string>();
const nestedDataset = ref(false);
const visibleRows = computed(() => layoutRowsForDesign(design.value));
const componentsById = computed(() => Object.fromEntries(design.value.components.map((item) => [item.id, item])));
const pageParameters = computed(() => design.value.parameters.filter((item) => !item.owner));
const copyDesign = () => JSON.parse(JSON.stringify(design.value)) as ReportPageDesign;
function restoreDesign(value?: ReportPageDesign) {
  if (!value) return;
  const copy = JSON.parse(JSON.stringify(value)) as ReportPageDesign;
  Object.assign(design.value, copy);
  if (!copy.layoutRows) delete design.value.layoutRows;
  if (!copy.filterLayout) delete design.value.filterLayout;
  if (!copy.styleDefaults) delete design.value.styleDefaults;
}
function openDataset(index: number) {
  const item = design.value.datasets[index]; if (!item) return;
  datasetSnapshot.value = copyDesign(); nestedDataset.value = false; editingDataset.value = item.id;
  // 只有外部数据源的空草稿直接打开选择器，取消后仍可重新选择。
  if (!props.disabled && !item.root && !item.dataSourceId && externalEnabled.value) {
    externalPickerDataset.value = item.id;
  }
  if (isExternalReportDataSource(item.dataSourceId) && item.dataSourceId) void loadExternalMetadata(item.dataSourceId, true);
  if (!props.disabled) syncScopeConditions(item, props.catalog);
}
function makeDatasetLocal(dataset: ReportDataset) {
  if (props.disabled) return;
  if (!canCopyScopeConditions(dataset, props.catalog)) {
    message.warning('数据集关闭了部分范围条件，当前账号无权转为本报表数据集'); return;
  }
  delete dataset.sharedDatasetId; delete dataset.sharedDatasetVersion;
}
function openFilters() { filterSnapshot.value = copyDesign(); editingFilter.value = true; }
function closeFilters(save: boolean) { if (save && props.disabled) return; if (!save) restoreDesign(filterSnapshot.value); filterSnapshot.value = undefined; editingFilter.value = false; }
const openSelectEscapeEvents = new WeakSet<Event>();
function rememberOpenSelectEscape(event: KeyboardEvent) {
  // 捕获阶段记录展开状态，选择控件处理事件时可能立即移除展开标记。
  if (event.key === 'Escape' && event.target instanceof Element && event.target.closest('.ant-select-open')) openSelectEscapeEvents.add(event);
}
function keepEditorOnOpenSelect(event: KeyboardEvent) {
  // 先让选择控件处理 Escape，再阻止同一事件关闭外层编辑弹窗。
  if (openSelectEscapeEvents.has(event)) event.stopPropagation();
}
function newDataset(fromChart = false) {
  if (props.disabled || (!sources.value.length && !externalEnabled.value)) return;
  datasetSnapshot.value = copyDesign(); nestedDataset.value = fromChart;
  const item = addDataset(design.value, sources.value[0]?.value || '');
  syncScopeConditions(item, props.catalog);
  editingDataset.value = item.id;
  if (!item.root) externalPickerDataset.value = item.id;
}
function closeDataset(save: boolean) {
  if (save && props.disabled) return;
  const dataset = design.value.datasets.find((item) => item.id === editingDataset.value);
  if (save && dataset && hasInvalidLocalExternalRelations(dataset)) {
    message.warning('本地数据集不能包含外部关联'); return;
  }
  if (save && dataset && (!dataset.fields.length || (dataset.title != null && !dataset.title.trim()) || (dataset.remark != null && !dataset.remark.trim()))) {
    message.warning('请填写数据集名称并选择展示字段'); return;
  }
  if (save && dataset && isExternalReportDataSource(dataset.dataSourceId)) ensureFieldIds(design.value, dataset);
  if (!save) restoreDesign(datasetSnapshot.value);
  else if (nestedDataset.value && dataset) {
    const chart = design.value.components.find((item) => item.id === editingChart.value);
    if (chart) setComponentDataset(chart, dataset.id);
  }
  // 数据集页面以 v-model 持有草稿；完成时显式提交最新快照。
  if (save && props.datasetOnly) design.value = copyDesign();
  externalPickerDataset.value = '';
  editingDataset.value = ''; datasetSnapshot.value = undefined; nestedDataset.value = false;
}
function openChart(id: string) {
  const chart = design.value.components.find((item) => item.id === id); if (!chart) return;
  chartSnapshot.value = copyDesign(); chartIsNew.value = false; editingChart.value = id;
  const dataset = design.value.datasets.find((item) => item.id === chart.dataset);
  if (dataset) ensureFieldIds(design.value, dataset);
}
function beginAddChart(parentId?: string) {
  if (props.disabled) return;
  if (design.value.layout !== 'GRID') { message.warning('请先将旧自由画布转换为按行布局'); return; }
  chartSnapshot.value = copyDesign(); chartParent.value = parentId; chartIsNew.value = true;
  const chart = addComponent(design.value, design.value.datasets[0]?.id || '');
  // 新图表必须由设计者明确选择字段；旧图表未保存选择时仍沿用历史默认投影。
  chart.selectedFields = [];
  chart.bindings = { ...design.value.datasets[0]?.parameterBindings };
  if (design.value.datasets[0]) ensureFieldIds(design.value, design.value.datasets[0]);
  editingChart.value = chart.id;
}
function changeChartType(chart: ReportComponent, type: ReportComponent['type']) {
  if (props.disabled || chart.type === type) return;
  const previous = chart.type;
  chart.type = type;
  if (type === 'DECORATION') {
    design.value.parameters = design.value.parameters.filter((item) => item.owner !== chart.id);
    chart.decoration = { direction: 'HORIZONTAL', align: 'CENTER', gap: 8, items: [] };
    chart.dataset = '';
    chart.bindings = {};
    delete chart.selectedFields;
    delete chart.chartSelection;
    return;
  }
  delete chart.decoration;
  if (previous === 'DECORATION') {
    chart.selectedFields = [];
    return;
  }
  if (['LINE', 'BAR'].includes(previous) && ['LINE', 'BAR'].includes(type)) return;
  const dataset = design.value.datasets.find((item) => item.id === chart.dataset);
  const config = chart.chartSelection;
  delete chart.chartSelection;
  if (!dataset) return;
  const catalog = catalogFor(dataset);
  const selected = chart.selectedFields ?? defaultProjection({ ...chart, type: previous }, dataset, catalog);
  const fields = projectionOptions(dataset, catalog);
  const numeric = (id: string) => fields.some((field) => field.id === id && field.numeric);
  if (type === 'TABLE') chart.selectedFields = selected.filter(Boolean);
  else if (type === 'METRIC') chart.selectedFields = (config?.defaultMetrics ?? selected.slice(previous === 'TABLE' ? 0 : 1)).filter(numeric).slice(0, 1);
  else {
    const dimension = previous === 'METRIC' ? '' : selected.find((id) => fields.some((field) => field.id === id && field.dimension)) || '';
    const metrics = (config?.defaultMetrics ?? selected).filter((id) => id !== dimension && numeric(id));
    chart.selectedFields = dimension || metrics.length ? [dimension, ...metrics] : [];
  }
}
function closeChart(save: boolean) {
  if (save && props.disabled) return;
  const chart = design.value.components.find((item) => item.id === editingChart.value);
  if (save && chart && (!chart.title.trim() || (chart.type !== 'DECORATION' && !design.value.datasets.some((dataset) => dataset.id === chart.dataset)))) {
    message.warning('请填写图表名称并选择数据集'); return;
  }
  if (save && chart?.type === 'DECORATION' && (!chart.decoration?.items.length || chart.decoration.items.some((item) => !item.value.trim() || (item.type === 'IMAGE' && !backgroundImage(item.value))))) { message.warning('请添加并填写装饰内容'); return; }
  if (save && chart && chart.type !== 'DECORATION') {
    const dataset = design.value.datasets.find((item) => item.id === chart.dataset)!;
    ensureFieldIds(design.value, dataset);
    const error = projectionError(chart, dataset, catalogFor(dataset));
    if (error) { message.warning(error); return; }
    if (!chart.selectedFields) chart.selectedFields = defaultProjection(chart, dataset, catalogFor(dataset));
  }
  if (!save) restoreDesign(chartSnapshot.value);
  else if (chart && chartIsNew.value) {
    design.value.components = design.value.components.filter((item) => item.id !== chart.id);
    if (!appendLayoutItem(design.value, { type: 'CHART', componentId: chart.id, weight: chart.position.width }, chartParent.value)) {
      design.value.components.push(chart); message.warning('此位置无法添加更多图表或容器'); return;
    }
    design.value.components.push(chart);
  }
  editingChart.value = ''; chartSnapshot.value = undefined; chartIsNew.value = false; chartParent.value = undefined;
}
function addContainer(type: 'HORIZONTAL' | 'VERTICAL', parentId?: string) {
  if (props.disabled || design.value.layout !== 'GRID') return;
  const node: ReportLayoutNode = { id: nextContainerId(design.value), type, children: [] };
  if (!appendLayoutItem(design.value, node, parentId)) message.warning('容器数量或嵌套层数已达上限');
}
function removeNode(node: ReportLayoutNode) { if (!props.disabled) removeLayoutItem(design.value, node); }
function setChartSpacing(component: ReportComponent, side: 'top' | 'right' | 'bottom' | 'left' | 'radius', value: unknown) {
  if (props.disabled || typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 64) return;
  component.spacing ||= {};
  if (side === 'radius') component.spacing.radius = value;
  else {
    component.spacing.padding ||= { top: 20, right: 24, bottom: 24, left: 24, ...design.value.styleDefaults?.chart?.padding };
    component.spacing.padding[side] = value;
  }
}
function changeChartSpacing(id: string, side: 'top' | 'right' | 'bottom' | 'left' | 'radius', value: number) {
  const component = componentsById.value[id];
  if (component) setChartSpacing(component, side, value);
}
function setDefaultSpacing(kind: 'layout' | 'chart', side: 'top' | 'right' | 'bottom' | 'left' | 'radius', value: unknown) {
  if (props.disabled || typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 64) return;
  design.value.styleDefaults ||= {};
  if (!design.value.styleDefaults[kind]) design.value.styleDefaults[kind] = {};
  const target = design.value.styleDefaults[kind]!;
  if (side === 'radius') target.radius = value;
  else {
    target.padding ||= kind === 'layout' ? { top: 0, right: 0, bottom: 0, left: 0 } : { top: 20, right: 24, bottom: 24, left: 24 };
    target.padding[side] = value;
  }
}
function setPageMode(value: unknown) {
  const mode = value === 'IMAGE' ? 'IMAGE' : 'GRADIENT';
  design.value.background.mode = mode;
  if (mode === 'GRADIENT' && !design.value.background.gradient) {
    const color = isReportColor(design.value.background.color) ? design.value.background.color : '#ffffff';
    design.value.background.gradient = { from: color, to: color, direction: 'DIAGONAL' };
  }
}
const dragging = ref<number>();
const bulkFields = ref<Record<string, string[]>>({});
// 步骤只影响当前编辑视图，不进入报表配置。
type DatasetStep = 'ALL' | 'RELATIONS' | 'FIELDS' | 'FILTERS';
const datasetSteps = ref<Record<string, DatasetStep>>({});
const datasetStepOptions: Array<{ label: string; value: DatasetStep }> = [
  { label: '全部配置', value: 'ALL' },
  { label: '1 关联来源', value: 'RELATIONS' },
  { label: '2 字段与统计', value: 'FIELDS' },
  { label: '3 筛选条件', value: 'FILTERS' },
];
function showDatasetStep(id: string, step: DatasetStep) {
  return !datasetSteps.value[id] || datasetSteps.value[id] === 'ALL' || datasetSteps.value[id] === step;
}
const gridDragOffset = ref({ x: 0, y: 0 });
const canvasDragOffset = ref({ x: 0, y: 0 });
const previewTarget = ref<HTMLElement>();
let previewWindow: Window | null = null;
function openDesignPreview() {
  if (previewWindow && !previewWindow.closed) { previewWindow.focus(); return; }
  const popup = window.open('', '_blank', 'popup,width=1200,height=850');
  if (!popup) { message.warning('预览窗口被浏览器拦截，请允许弹出窗口后重试'); return; }
  previewWindow = popup;
  popup.document.title = '报表设计预览';
  popup.document.documentElement.className = document.documentElement.className;
  document.querySelectorAll('style, link[rel="stylesheet"]').forEach((style) => popup.document.head.appendChild(style.cloneNode(true)));
  popup.document.body.style.margin = '16px';
  const target = popup.document.createElement('div');
  popup.document.body.appendChild(target);
  previewTarget.value = target;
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

defineExpose({ openDesignPreview, openDataset, catalogFor, prepareSharedSource, isDatasetEditing: () => !!editingDataset.value });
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
];
const aggregations = [
  { label: '直接显示 / 分组', value: 'NONE' },
  { label: '求和', value: 'SUM' },
  { label: '计数', value: 'COUNT' },
  { label: '平均值', value: 'AVG' },
  { label: '最小值', value: 'MIN' },
  { label: '最大值', value: 'MAX' },
];
const operators = [
  { label: '等于', value: 'EQ' },
  { label: '大于或等于', value: 'GE' },
  { label: '小于或等于', value: 'LE' },
];
function filterOperatorOptions(dataset: ReportDataset, filter: ReportDatasetFilter) {
  if (filter.context === 'AUTHORIZED_ORG_IDS') return [...operators, { label: '属于', value: 'IN' }];
  const field = datasetConditionFields(dataset, catalogFor(dataset)).find((item) => item.source === filter.source && item.id === filter.name);
  return field?.type === 'BOOLEAN' || field?.type === 'ENUM' ? operators.filter((item) => item.value === 'EQ') : operators;
}

// 字段选项始终来自后端登记的受信目录。
function fieldOptions(dataset: ReportDataset) {
  return datasetFields(dataset, catalogFor(dataset)).map((field) => ({
    label: `${field.sourceTitle} / ${field.title}${field.description ? `（${field.description}）` : ''}`,
    value: `${field.source}:${field.id}`,
  }));
}

// 条件字段不因输出权限裁剪，但仍只能来自服务端受信目录。
function conditionFieldOptions(dataset: ReportDataset) {
  return datasetConditionFields(dataset, catalogFor(dataset)).map((field) => ({
    label: `${field.sourceTitle} / ${field.title}${field.description ? `（${field.description}）` : ''}`,
    value: `${field.source}:${field.id}`,
  }));
}

function unusedFieldOptions(dataset: ReportDataset) {
  const used = new Set(dataset.fields.map((field) => `${field.source}:${field.name}`));
  return fieldOptions(dataset).filter((option) => !used.has(option.value));
}

function reconcileBulkFields(dataset: ReportDataset) {
  const available = new Set(unusedFieldOptions(dataset).map((option) => option.value));
  bulkFields.value[dataset.id] = (bulkFields.value[dataset.id] || []).filter((value) => available.has(value));
}

function appendSelectedFields(dataset: ReportDataset) {
  const selected = bulkFields.value[dataset.id] || [];
  const available = new Set(unusedFieldOptions(dataset).map((option) => option.value));
  if (!selected.length || selected.some((value) => !available.has(value)) || new Set(selected).size !== selected.length) {
    message.warning('请选择当前可用且尚未添加的字段');
    return;
  }
  if (dataset.fields.length + selected.length > 64) {
    message.warning('一个数据集最多可添加 64 个展示字段');
    return;
  }
  for (const value of selected) {
    const [source, name] = value.split(':');
    if (source && name) dataset.fields.push({ source, name, aggregation: 'NONE' });
  }
  bulkFields.value[dataset.id] = [];
}

function relationOptions(dataset: ReportDataset) {
  return availableRelations(dataset, catalogFor(dataset)).map((relation) => {
    return {
      label: relationLabel(relation.id, false, dataset),
      value: relation.id,
    };
  });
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
  const kind = outer ? '左连接' : '内连接';
  const cardinality = relation.multipliesLeft
    ? relation.leftPrimaryKey ? `（一对多，${kind}，主键已验证）` : `（一对多，${kind}，聚合受限）`
    : `（最多匹配一条，${kind}）`;
  return `${left?.title || relation.leftSource} / ${leftField || relation.leftField} → ${right?.title || relation.rightSource} / ${rightField || relation.rightField}${cardinality}`;
}

function datasetName(id: string) {
  const index = design.value.datasets.findIndex((item) => item.id === id);
  if (index < 0) return '未选择数据集';
  const dataset = design.value.datasets[index];
  const source = catalogFor(dataset).sources.find((item) => item.id === dataset?.root)?.title || dataset?.root || '未选择数据源';
  return dataset?.title?.trim()
    ? `数据集 ${index + 1} · ${dataset.title.trim()}（${source}）`
    : `数据集 ${index + 1} · ${source}`;
}

function setDatasetTitle(dataset: ReportDataset, value: string) {
  if (value.length === 0) delete dataset.title;
  else dataset.title = value;
}

function changeField(
  target: ReportDatasetField | ReportDatasetFilter,
  value: string,
) {
  const [source, name] = value.split(':');
  if (source && name) {
    target.source = source;
    target.name = name;
    if ('aggregation' in target) delete target.grain;
  }
}

function changeProjectionField(dataset: ReportDataset, field: ReportDatasetField, value: string) {
  if (`${field.source}:${field.name}` !== value) { delete field.title; renewFieldId(design.value, dataset, field); }
  changeField(field, value);
  delete field.grainParameter;
  if (!aggregationOptions(dataset, field).some((option) => option.value === field.aggregation)) field.aggregation = 'NONE';
  if (!isNumericField(dataset, field)) { delete field.display; delete field.unit; }
  reconcileBulkFields(dataset);
  cleanBindings(dataset);
}

function isDateField(dataset: ReportDataset, field: ReportDatasetField) {
  const metadata = datasetFields(dataset, catalogFor(dataset)).find((item) => item.source === field.source && item.id === field.name);
  return !isExternalReportDataSource(dataset.dataSourceId) && field.aggregation === 'NONE' && (metadata?.type === 'DATE' || metadata?.type === 'DATETIME');
}

function setGrain(dataset: ReportDataset, field: ReportDatasetField, value: string) {
  // 粒度改变会改变维度含义，不能让图表继续引用原字段标识。
  const previous = field.grainParameter ? 'PARAMETER' : field.grain || 'NONE';
  if (previous === value) return;
  renewFieldId(design.value, dataset, field);
  if (value === 'PARAMETER') {
    delete field.grain;
    const used = new Set([...dataset.filters.map((item) => item.parameter), ...dataset.fields.map((item) => item.grainParameter)]);
    let index = 1;
    while (used.has(`grain${index}`)) index += 1;
    field.grainParameter = `grain${index}`;
  } else {
    delete field.grainParameter;
    if (value === 'DAY' || value === 'MONTH') field.grain = value;
    else delete field.grain;
  }
  cleanBindings(dataset);
}

function appendField(dataset: ReportDataset) {
  // 优先选择尚未展示的字段；全部使用后仍允许重复以配置不同聚合。
  const available = datasetFields(dataset, catalogFor(dataset));
  const first = available.find((candidate) => !dataset.fields.some((field) =>
    field.source === candidate.source && field.name === candidate.id)) || available[0];
  if (first) {
    dataset.fields.push({
      source: first.source,
      name: first.id,
      aggregation: 'NONE',
    });
    reconcileBulkFields(dataset);
  }
}

function moveField(dataset: ReportDataset, index: number, offset: number) {
  const target = index + offset;
  if (target < 0 || target >= dataset.fields.length) return;
  const [field] = dataset.fields.splice(index, 1);
  if (field) dataset.fields.splice(target, 0, field);
}

function setDatasetLimit(dataset: ReportDataset, value: number | string | null) {
  if (value === null || value === '') delete dataset.limit;
  else dataset.limit = Number(value);
}

function isNumericField(dataset: ReportDataset, field: ReportDatasetField) {
  const metadata = datasetFields(dataset, catalogFor(dataset)).find(
    (item) => item.source === field.source && item.id === field.name,
  );
  return (
    field.aggregation === 'COUNT' ||
    metadata?.type === 'INTEGER' ||
    metadata?.type === 'DECIMAL'
  );
}

function aggregationOptions(dataset: ReportDataset, field: ReportDatasetField) {
  // 字段和每一跳关联使用同一次解析的目录。
  const currentCatalog = catalogFor(dataset);
  const type = datasetFields(dataset, currentCatalog).find((item) => item.source === field.source && item.id === field.name)?.type;
  if (!type) return [];
  if (isExternalReportDataSource(dataset.dataSourceId) && (field.source !== dataset.root
      || dataset.relations.some((id) => currentCatalog.relations.find((item) => item.id === id)?.multipliesLeft !== false)))
    return aggregations.filter((option) => option.value === 'NONE');
  if (type === 'ENUM' || type === 'BOOLEAN') return aggregations.filter((option) => ['NONE', 'COUNT'].includes(option.value));
  if (type !== 'INTEGER' && type !== 'DECIMAL') return aggregations.filter((option) => !['SUM', 'AVG'].includes(option.value));
  return aggregations;
}

function changeDisplay(field: ReportDatasetField, value: string) {
  if (value === 'MONEY' || value === 'QUANTITY' || value === 'PLAIN') {
    field.display = value;
    if (value === 'PLAIN') delete field.unit;
  } else {
    delete field.display;
    delete field.unit;
  }
}

function changeSort(field: ReportDatasetField, value: string) {
  if (value === 'ASC' || value === 'DESC') field.sort = value;
  else delete field.sort;
}

function aggregationChanged(dataset: ReportDataset, field: ReportDatasetField) {
  renewFieldId(design.value, dataset, field);
  if (field.aggregation !== 'NONE') { delete field.grain; delete field.grainParameter; cleanBindings(dataset); }
  if (field.aggregation === 'COUNT' && field.display === 'MONEY') {
    delete field.display;
    delete field.unit;
  }
  if (field.aggregation !== 'COUNT' && !field.display) delete field.unit;
}

function appendFilter(dataset: ReportDataset) {
  const first = datasetConditionFields(dataset, catalogFor(dataset))[0];
  if (!first) return;
  const used = new Set(dataset.filters.map((item) => item.parameter));
  let index = 1;
  while (used.has(`condition${index}`)) index += 1;
  dataset.filters.push({
    source: first.source,
    name: first.id,
    operator: 'EQ',
    ...(first.type === 'ENUM' && first.choices?.[0]
      ? { literal: first.choices[0].value }
      : { parameter: `condition${index}` }),
  });
}

function filterValueOptions(
  dataset: ReportDataset,
  filter: ReportDatasetFilter,
) {
  const field = datasetConditionFields(dataset, catalogFor(dataset)).find(
    (item) => item.source === filter.source && item.id === filter.name,
  );
  if (field?.type === 'ENUM') return [
    { label: '页面共享条件', value: 'PARAMETER' },
    ...(field.choices || []).map((choice) => ({ label: choice.label, value: `LITERAL:${choice.value}` })),
  ];
  return [
    { label: '页面共享条件', value: 'PARAMETER' },
    ...(['STRING', 'INTEGER', 'DECIMAL', 'DATE', 'DATETIME', 'BOOLEAN'].includes(field?.type || '')
      ? [{ label: '固定值', value: 'FIXED' }] : []),
    ...(field?.type === 'STRING'
      ? [
          ...reportTextContextOptions,
          ...(isExternalReportDataSource(dataset.dataSourceId) ? [
            { label: '当前用户组织', value: 'CURRENT_ORG_ID' },
            { label: '当前授权组织列表', value: 'AUTHORIZED_ORG_IDS' },
          ] : []),
        ]
      : []),
    ...(field?.type === 'ORGANIZATION'
      ? [
          { label: '当前用户组织', value: 'CURRENT_ORG_ID' },
          { label: '当前授权组织列表', value: 'AUTHORIZED_ORG_IDS' },
        ]
      : []),
  ];
}

function setFilterValue(
  dataset: ReportDataset,
  filter: ReportDatasetFilter,
  value: string,
) {
  if (props.disabled) return;
  if (value === 'PARAMETER') {
    delete filter.context;
    delete filter.literal;
    if (filter.operator === 'IN') filter.operator = 'EQ';
    const used = new Set(dataset.filters.map((item) => item.parameter));
    let index = 1;
    while (used.has(`condition${index}`)) index += 1;
    filter.parameter = `condition${index}`;
  } else if (
    isReportTextContext(value) || ['CURRENT_ORG_ID', 'AUTHORIZED_ORG_IDS'].includes(value)
  ) {
    delete filter.parameter;
    delete filter.literal;
    delete filter.boundary;
    filter.context = value as NonNullable<ReportDatasetFilter['context']>;
    filter.operator = value === 'AUTHORIZED_ORG_IDS' ? 'IN' : 'EQ';
  } else if (value === 'FIXED') {
    delete filter.parameter;
    delete filter.context;
    delete filter.boundary;
    filter.literal = '';
    if (['STRING', 'BOOLEAN'].includes(filterFieldType(dataset, filter) || '') || filter.operator === 'IN') filter.operator = 'EQ';
  } else if (value.startsWith('LITERAL:')) {
    delete filter.parameter;
    delete filter.context;
    delete filter.boundary;
    filter.literal = value.slice('LITERAL:'.length);
    filter.operator = 'EQ';
  }
  cleanBindings(dataset);
}

function changeFilterField(dataset: ReportDataset, filter: ReportDatasetFilter, value: string) {
  if (props.disabled) return;
  changeField(filter, value);
  delete filter.boundary;
  const field = datasetConditionFields(dataset, catalogFor(dataset)).find((item) => item.source === filter.source && item.id === filter.name);
  const first = field?.type === 'ENUM' ? field.choices?.[0] : undefined;
  if (field?.type === 'BOOLEAN' || field?.type === 'ENUM') filter.operator = 'EQ';
  setFilterValue(dataset, filter, first ? `LITERAL:${first.value}` : 'PARAMETER');
}

function filterFieldType(dataset: ReportDataset, filter: ReportDatasetFilter) {
  return datasetConditionFields(dataset, catalogFor(dataset)).find((item) => item.source === filter.source && item.id === filter.name)?.type;
}

function setFilterLiteral(filter: ReportDatasetFilter, value: unknown) {
  if (!props.disabled && filter.literal !== undefined && typeof value === 'string') filter.literal = value;
}

function setFilterOperator(dataset: ReportDataset, filter: ReportDatasetFilter, value: string) {
  if (props.disabled || filter.context || filter.boundary ||
      (filter.literal !== undefined && ['STRING', 'ENUM', 'BOOLEAN'].includes(filterFieldType(dataset, filter) || ''))) return;
  if (filterOperatorOptions(dataset, filter).some((option) => option.value === value))
    filter.operator = value as ReportDatasetFilter['operator'];
}

function literalPlaceholder(dataset: ReportDataset, filter: ReportDatasetFilter) {
  switch (filterFieldType(dataset, filter)) {
    case 'DATE': return 'YYYY-MM-DD';
    case 'DATETIME': return 'YYYY-MM-DDTHH:mm[:ss]';
    case 'INTEGER': return '输入整数';
    case 'DECIMAL': return '输入小数';
    default: return '输入固定值';
  }
}

function isTimeFilter(dataset: ReportDataset, filter: ReportDatasetFilter) {
  const field = datasetConditionFields(dataset, catalogFor(dataset)).find((item) => item.source === filter.source && item.id === filter.name);
  return field?.type === 'DATE' || field?.type === 'DATETIME';
}

function setBoundary(dataset: ReportDataset, filter: ReportDatasetFilter, value: string) {
  if (props.disabled || !filter.parameter || !isTimeFilter(dataset, filter)
    || !['START', 'END', 'NONE'].includes(value) || value === (filter.boundary || 'NONE')) return;
  const typeChanged = Boolean(filter.boundary) !== (value !== 'NONE');
  if (value === 'START' || value === 'END') {
    filter.boundary = value;
    filter.operator = value === 'START' ? 'GE' : 'LE';
  } else delete filter.boundary;
  if (!typeChanged) return;
  if (dataset.parameterBindings) delete dataset.parameterBindings[filter.parameter];
  for (const component of design.value.components.filter((item) => item.dataset === dataset.id))
    if (filter.parameter) removeBinding(component, filter.parameter);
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
    title: '更换数据源？',
    content: '当前数据集的关联、字段、筛选、组件绑定和图表私有条件会被清除。',
    onOk: () => {
      if (props.disabled || externalDisposed || serial !== externalGeneration || dataset.root !== previous
          || !design.value.datasets.includes(dataset) || snapshot !== datasetSnapshot.value || dataset.sharedDatasetId) return;
      resetRoot(dataset, root);
    },
  });
}

function resetRoot(dataset: ReportDataset, root: string) {
  delete bulkFields.value[dataset.id];
  delete dataset.leftRelations;
  delete dataset.scopeConditions;
  delete dataset.externalRelations;
  delete dataset.parameterBindings;
  delete dataset.limit;
  delete dataset.aggregationMode;
  dataset.root = root;
  dataset.relations = [];
  dataset.fields = [];
  dataset.filters = [];
  syncScopeConditions(dataset, props.catalog);
  clearDatasetComponentBindings(dataset);
}

function clearDatasetComponentBindings(dataset: ReportDataset) {
  const charts = design.value.components.filter((item) => item.dataset === dataset.id);
  const chartIds = new Set(charts.map((item) => item.id));
  design.value.parameters = design.value.parameters.filter((item) => !item.owner || !chartIds.has(item.owner));
  for (const item of charts) { item.bindings = {}; item.selectedFields = []; delete item.chartSelection; }
}

function useLocalSource(dataset: ReportDataset) {
  const root = sources.value[0]?.value;
  if (!root || props.disabled || !isExternalReportDataSource(dataset.dataSourceId)) return;
  const serial = externalGeneration;
  const snapshot = datasetSnapshot.value;
  Modal.confirm({ title: '切换到本项目数据源？', content: '现有字段、关联、筛选、图表绑定和图表私有条件将被清除。', onOk: () => {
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
    delete bulkFields.value[removed.id];
    delete datasetSteps.value[removed.id];
    const charts = design.value.components.filter((item) => item.dataset === removed.id).map((item) => item.id);
    if (design.value.layoutRows) for (const componentId of charts) removeLayoutItem(design.value, { type: 'CHART', componentId });
    design.value.components = design.value.components.filter((item) => item.dataset !== removed.id);
    design.value.parameters = design.value.parameters.filter((item) => !item.owner || !charts.includes(item.owner));
  }
}

function copyDataset(index: number) {
  if (!duplicateDataset(design.value, index)) message.warning('数据集数量已达上限');
}

function copyChart(index: number) {
  if (props.disabled || design.value.layout !== 'GRID') return;
  const before = copyDesign();
  const original = design.value.components[index];
  const copy = duplicateComponent(design.value, index);
  if (!copy) { message.warning('图表数量已达上限或没有可用位置'); return; }
  const localKeys = [...new Set(Object.values(copy.bindings).filter((key) => design.value.parameters.some((item) => item.key === key && item.owner === original?.id)))];
  if (design.value.parameters.length + localKeys.length > 32) { restoreDesign(before); message.warning('筛选条件数量已达上限'); return; }
  for (const oldKey of localKeys) {
    const source = design.value.parameters.find((item) => item.key === oldKey)!;
    const fresh = addParameter(design.value); const freshKey = fresh.key;
    Object.assign(fresh, JSON.parse(JSON.stringify(source)), { key: freshKey, owner: copy.id });
    for (const [key, value] of Object.entries(copy.bindings)) if (value === oldKey) copy.bindings[key] = freshKey;
  }
  design.value.components = design.value.components.filter((item) => item.id !== copy.id);
  if (!appendLayoutItem(design.value, { type: 'CHART', componentId: copy.id, weight: copy.position.width })) {
    restoreDesign(before); message.warning('无法复制图表，请检查布局'); return;
  }
  design.value.components.push(copy);
}


function setComponentDataset(component: ReportComponent, dataset: string) {
  if (component.dataset === dataset) return;
  const apply = () => {
    if (props.disabled) return;
    design.value.parameters = design.value.parameters.filter((item) => item.owner !== component.id);
    component.dataset = dataset;
    delete component.chartSelection;
    component.bindings = { ...design.value.datasets.find((item) => item.id === dataset)?.parameterBindings };
    component.selectedFields = [];
    const selected = design.value.datasets.find((item) => item.id === dataset);
    if (selected) ensureFieldIds(design.value, selected);
  };
  if (Object.keys(component.bindings).length === 0) {
    apply();
    return;
  }
  Modal.confirm({
    title: '切换组件数据集？',
    content: '切换后将清除该组件的共享条件绑定，需要重新配置。',
    onOk: apply,
  });
}

// 保留抓取点，避免组件在拖放后跳到鼠标左上角。
function startCanvasDrag(event: DragEvent, index: number) {
  if (props.disabled) return;
  dragging.value = index;
  if (event.currentTarget) {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    canvasDragOffset.value = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }
  event.dataTransfer?.setData('text/plain', String(index));
}

// 自由画布按拖放位置更新坐标，允许输入框继续进行精确调整。
function onCanvasDrop(event: DragEvent) {
  if (props.disabled) { dragging.value = undefined; return; }
  if (
    dragging.value === undefined ||
    !event.currentTarget
  )
    return;
  const target = event.currentTarget as HTMLElement;
  const bounds = target.getBoundingClientRect();
  moveCanvasComponent(
    design.value,
    dragging.value,
    event.clientX - bounds.left + target.scrollLeft - canvasDragOffset.value.x,
    event.clientY - bounds.top + target.scrollTop - canvasDragOffset.value.y,
  );
  dragging.value = undefined;
}

function onDrop(index: number) {
  if (props.disabled) { dragging.value = undefined; return; }
  if (dragging.value !== undefined && dragging.value !== index
      && !swapGridComponents(design.value, dragging.value, index))
    message.warning('目标位置无法放置，请调整组件尺寸或选择空白区域');
  dragging.value = undefined;
}

function startGridDrag(event: DragEvent, index: number) {
  if (props.disabled) return;
  dragging.value = index;
  if (event.currentTarget) {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    gridDragOffset.value = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }
  event.dataTransfer?.setData('text/plain', String(index));
}

function onGridDrop(event: DragEvent) {
  if (props.disabled) { dragging.value = undefined; return; }
  const index = dragging.value;
  if (index === undefined || !event.currentTarget) return;
  const grid = event.currentTarget as HTMLElement;
  const bounds = grid.getBoundingClientRect();
  const style = (grid.ownerDocument.defaultView || window).getComputedStyle(grid);
  const left = Number.parseFloat(style.paddingLeft) || 0;
  const top = Number.parseFloat(style.paddingTop) || 0;
  const right = Number.parseFloat(style.paddingRight) || 0;
  const columnGap = Number.parseFloat(style.columnGap) || 0;
  const rowGap = Number.parseFloat(style.rowGap) || 0;
  const rowHeight = Number.parseFloat(style.gridAutoRows) || 40;
  const columnStep = (grid.clientWidth - left - right + columnGap) / 12;
  const x = Math.round((event.clientX - bounds.left - left - gridDragOffset.value.x) / columnStep);
  const y = Math.round((event.clientY - bounds.top - top - gridDragOffset.value.y) / (rowHeight + rowGap));
  if (!Number.isFinite(columnStep) || columnStep <= 0 || !moveGridComponent(design.value, index, x, y))
    message.warning('目标位置无法放置，请选择不重叠的网格区域');
  dragging.value = undefined;
}
</script>

<template>
  <div class="report-design-workspace" data-testid="report-design-editor">
    <div class="report-design-controls space-y-3">
    <!-- 页面名称由报表管理维护；这里仅配置页面背景。 -->
    <section v-if="!datasetOnly" class="bg-card rounded-lg border p-3">
      <div class="flex flex-wrap items-center gap-2">
        <strong>页面样式</strong><span>背景</span>
        <Select :value="design.background.mode || (design.background.image ? 'IMAGE' : 'GRADIENT')" :disabled="disabled" class="w-28" aria-label="页面背景模式" :options="[{ label: '渐变色', value: 'GRADIENT' }, { label: '图片填充', value: 'IMAGE' }]" @change="setPageMode" />
        <div v-if="(design.background.mode || (design.background.image ? 'IMAGE' : 'GRADIENT')) === 'GRADIENT'" class="flex flex-wrap items-center gap-2">
          <label class="report-color-field">起始色 <input class="report-color-input" :value="design.background.gradient?.from || '#ffffff'" :disabled="disabled" aria-label="页面渐变起始色" type="color" @input="setPageMode('GRADIENT'); design.background.gradient!.from = ($event.target as HTMLInputElement).value" /></label>
          <label class="report-color-field">结束色 <input class="report-color-input" :value="design.background.gradient?.to || '#ffffff'" :disabled="disabled" aria-label="页面渐变结束色" type="color" @input="setPageMode('GRADIENT'); design.background.gradient!.to = ($event.target as HTMLInputElement).value" /></label>
          <Select :value="design.background.gradient?.direction || 'DIAGONAL'" :disabled="disabled" class="w-24" aria-label="页面渐变方向" :options="[{ label: '从左到右', value: 'HORIZONTAL' }, { label: '从上到下', value: 'VERTICAL' }, { label: '斜向', value: 'DIAGONAL' }]" @change="(value) => { setPageMode('GRADIENT'); design.background.gradient!.direction = value as ReportGradient['direction']; }" />
        </div>
        <div v-else class="flex flex-wrap items-center gap-2">
          <Tooltip title="支持 PNG、JPEG；大小不超过 256 KiB，宽高均不超过 2048 像素">
            <label class="report-background-upload" :class="{ 'is-disabled': disabled }"><span aria-hidden="true">＋</span><span class="sr-only">选择背景图片</span><input type="file" accept="image/png,image/jpeg" :disabled="disabled" aria-label="背景图片" @change="chooseBackground" /></label>
          </Tooltip>
          <span v-if="design.background.image" class="text-muted-foreground text-xs">已选择图片</span>
          <Button v-if="design.background.image" size="small" :disabled="disabled" @click="clearBackground">移除</Button>
          <Select :value="design.background.imageFit || 'COVER'" :disabled="disabled || !design.background.image" class="w-36" aria-label="背景图片填充方式" :options="[{ label: '铺满（可能裁剪）', value: 'COVER' }, { label: '完整显示', value: 'CONTAIN' }, { label: '拉伸', value: 'STRETCH' }, { label: '平铺', value: 'TILE' }]" @change="(value) => { design.background.imageFit = value as NonNullable<ReportPageDesign['background']['imageFit']>; }" />
        </div>
        <span>内边距</span><InputNumber :value="design.background.padding ?? 12" :min="0" :max="999" :precision="0" :disabled="disabled" aria-label="页面内边距" class="w-16" @change="(value) => { if (typeof value === 'number') design.background.padding = value; }" /><span>px</span>
        <Popover v-for="kind in [{ key: 'layout', label: '布局' }, { key: 'chart', label: '图表' }]" :key="kind.key" trigger="click" placement="bottomLeft">
          <template #content><div class="chart-spacing-settings"><strong class="col-span-2">{{ kind.label }}默认内边距与圆角</strong><label v-for="side in [{ key: 'top', label: '上' }, { key: 'right', label: '右' }, { key: 'bottom', label: '下' }, { key: 'left', label: '左' }]" :key="side.key">{{ side.label }} <InputNumber :value="design.styleDefaults?.[kind.key as 'layout' | 'chart']?.padding?.[side.key as 'top' | 'right' | 'bottom' | 'left'] ?? (kind.key === 'chart' ? (side.key === 'top' ? 20 : 24) : 0)" :min="0" :max="64" :precision="0" :disabled="disabled" :aria-label="`${kind.label}默认${side.label}内边距`" @change="(value) => setDefaultSpacing(kind.key as 'layout' | 'chart', side.key as 'top' | 'right' | 'bottom' | 'left', value)" /></label><label>圆角 <InputNumber :value="design.styleDefaults?.[kind.key as 'layout' | 'chart']?.radius ?? (kind.key === 'chart' ? 12 : 0)" :min="0" :max="64" :precision="0" :disabled="disabled" :aria-label="`${kind.label}默认圆角`" @change="(value) => setDefaultSpacing(kind.key as 'layout' | 'chart', 'radius', value)" /></label></div></template>
          <Tooltip :title="`${kind.label}默认内边距设置`"><Button type="text" size="small" :disabled="disabled" :aria-label="`${kind.label}默认内边距设置`"><IconifyIcon :icon="kind.key === 'layout' ? 'lucide:panels-top-left' : 'lucide:chart-no-axes-combined'" aria-hidden="true" /></Button></Tooltip>
        </Popover>
      </div>
      <Alert v-if="backgroundError" type="warning" show-icon :message="backgroundError" />
    </section>

    <Modal :open="editingFilter" title="页面筛选条件" :get-container="false" ok-text="完成" cancel-text="取消" @ok="closeFilters(true)" @cancel="closeFilters(false)">
      <ReportFilterManager :design="design" :catalog="catalog" :catalog-for-dataset="catalogFor" :disabled="disabled" />
    </Modal>

    <!-- 数据集按受信目录逐步选择主来源、多表关联、字段和筛选项。 -->
    <section class="bg-card rounded-lg border p-3">
      <div class="dataset-strip">
        <strong>数据集</strong>
        <Button v-if="allowSharedDatasets" size="small" :disabled="disabled || externalPending > 0" @click="emit('copy-shared-dataset')">使用数据集</Button>
        <Tooltip v-if="!datasetOnly" title="添加数据集"><Button class="dataset-add-button" :disabled="disabled || (sources.length === 0 && !externalEnabled)" aria-label="添加数据集" @click="newDataset(false)"><IconifyIcon icon="lucide:plus" aria-hidden="true" /></Button></Tooltip>
        <Button v-if="datasetOverflow" class="dataset-scroll-arrow" type="text" :disabled="!datasetCanScrollLeft" aria-label="向左滚动数据集" @click="scrollDatasets(-1)"><IconifyIcon icon="lucide:chevron-left" aria-hidden="true" /></Button>
        <div ref="datasetScroll" class="dataset-scroll" tabindex="0" aria-label="数据集列表" @scroll="updateDatasetScroll">
        <div v-for="(dataset, index) in design.datasets" :key="dataset.id" class="dataset-card" :title="`${dataset.title || `数据集 ${index + 1}`}\n${dataset.remark || '暂无备注'}`">
          <div class="dataset-card-copy"><strong>{{ dataset.title || `数据集 ${index + 1}` }}</strong><span>{{ dataset.sharedDatasetId ? `引用 · 版本 ${dataset.sharedDatasetVersion}` : (dataset.remark || '暂无备注') }}</span></div>
          <div class="dataset-card-actions">
            <Tooltip v-if="!dataset.sharedDatasetId" :title="disabled ? '查看' : '编辑'"><Button size="small" type="text" :aria-label="`${disabled ? '查看' : '编辑'}数据集 ${index + 1}`" @click="openDataset(index)"><IconifyIcon :icon="disabled ? 'lucide:eye' : 'lucide:pencil'" aria-hidden="true" /></Button></Tooltip>
            <Tooltip v-if="dataset.sharedDatasetId" title="转为本报表数据集"><Button size="small" type="text" :disabled="disabled" :aria-label="`转为本报表数据集 ${index + 1}`" @click="makeDatasetLocal(dataset)"><IconifyIcon icon="lucide:copy" aria-hidden="true" /></Button></Tooltip>
            <Popconfirm v-if="!datasetOnly" title="删除数据集及使用它的图表？" @confirm="removeDataset(index)"><Tooltip title="删除"><Button size="small" danger type="text" :disabled="disabled" :aria-label="`删除数据集 ${index + 1}`"><IconifyIcon icon="lucide:trash-2" aria-hidden="true" /></Button></Tooltip></Popconfirm>
          </div>
        </div>
        <Button v-if="datasetOverflow" class="dataset-scroll-arrow" type="text" :disabled="!datasetCanScrollRight" aria-label="向右滚动数据集" @click="scrollDatasets(1)"><IconifyIcon icon="lucide:chevron-right" aria-hidden="true" /></Button>
        </div>
      </div>
      <Modal v-for="(dataset, index) in design.datasets" :key="dataset.id" :open="editingDataset === dataset.id" :title="`编辑数据集 ${index + 1}`" :width="1000" :get-container="false" ok-text="完成" cancel-text="取消" @ok="closeDataset(true)" @cancel="closeDataset(false)">
      <div :data-report-dataset="dataset.id" class="space-y-3 p-1" @keydown.capture="rememberOpenSelectEscape" @keydown="keepEditorOnOpenSelect">
        <div class="flex flex-wrap items-center gap-2">
          <Tag>数据集 {{ index + 1 }}</Tag
          ><Input
            :value="dataset.title || ''"
            :disabled="disabled"
            :maxlength="128"
            class="w-44"
            aria-label="数据集名称"
            placeholder="数据集名称（可选）"
            @update:value="(value) => setDatasetTitle(dataset, String(value))"
          />
          <Input :value="dataset.remark || ''" :disabled="disabled" :maxlength="256" class="w-52" aria-label="数据集备注" placeholder="备注（可选）" @update:value="(value) => { if (String(value).trim()) dataset.remark = String(value); else delete dataset.remark; }" />
          <span>主数据源</span>
          <Button v-if="externalEnabled" size="small" :disabled="disabled" @click="externalPickerDataset = dataset.id">选择外部数据源</Button>
          <Button v-if="externalEnabled && isExternalReportDataSource(dataset.dataSourceId)" size="small" :disabled="disabled || !sources.length" @click="useLocalSource(dataset)">切换到本项目</Button>
          <Select
            :value="dataset.root"
            :disabled="disabled"
            aria-label="主数据源"
            show-search
            :filter-option="filterCatalogOption"
            class="w-44"
            :options="catalogFor(dataset).sources.map((item) => ({ value: item.id, label: item.description ? `${item.title}（${item.description}）` : item.title }))"
            @change="(value) => confirmRootChange(dataset, String(value))"
          />
          <span>显示前</span>
          <InputNumber :value="dataset.limit" :min="1" :max="100" :precision="0"
            :disabled="disabled" class="w-24" aria-label="显示数量" placeholder="100"
            @change="(value) => setDatasetLimit(dataset, value)" />
          <span>条</span>
          <Button v-if="!datasetOnly" size="small" :disabled="disabled" :aria-label="`复制数据集 ${index + 1}`"
            @click="copyDataset(index)">复制数据集</Button>
          <Button v-if="allowShareDataset" size="small" :disabled="disabled || externalPending > 0" @click="emit('share-dataset', dataset.id)">另存为数据集</Button>
          <Button v-if="allowSavedDataPreview" size="small" :disabled="disabled || externalPending > 0"
            :aria-label="`预览数据集 ${index + 1} 的已保存数据`"
            @click="!disabled && externalPending === 0 && emit('preview-saved-dataset', dataset.id)">预览已保存数据</Button>
          <Popconfirm v-if="!datasetOnly"
            title="移除数据集及其所有组件？"
            @confirm="removeDataset(index)"
          >
            <Button danger type="link" :disabled="disabled">
              移除数据集及其组件
            </Button>
          </Popconfirm>
        </div>
        <!-- 每个数据集可独立切换编辑步骤；示例预览始终保留。 -->
        <nav class="flex flex-wrap gap-2" :aria-label="`数据集 ${index + 1} 编辑步骤`">
          <Button v-for="step in datasetStepOptions" :key="step.value" size="small"
            :type="(datasetSteps[dataset.id] || 'ALL') === step.value ? 'primary' : 'default'"
            :aria-pressed="(datasetSteps[dataset.id] || 'ALL') === step.value"
            :aria-label="`数据集 ${index + 1} ${step.label}`"
            @click="datasetSteps[dataset.id] = step.value">{{ step.label }}</Button>
        </nav>
        <div v-show="showDatasetStep(dataset.id, 'RELATIONS')" :data-report-step="'relations'">
        <div class="flex flex-wrap items-center gap-2">
          <span>多表关联</span><Tooltip title="内连接只保留双方匹配的数据；左连接保留主表数据，没有匹配时关联字段为空。关联表的筛选可能排除空值。统计一对多数据时请以明细记录为准。"><button type="button" class="design-help" aria-label="多表关联说明">?</button></Tooltip
          ><span v-for="(relation, relationIndex) in dataset.relations" :key="relation" class="inline-flex items-center gap-1">
          <Tag
            :data-relation-id="relation"
            :closable="!disabled"
            @close.prevent="confirmRemoveRelation(dataset, relationIndex)"
          >
            {{ relationLabel(relation, dataset.leftRelations?.includes(relation), dataset) }} </Tag>
          <Select
            :value="dataset.leftRelations?.includes(relation) ? 'LEFT' : 'INNER'"
            :disabled="disabled"
            :aria-label="`关联 ${relation} 的连接方式`"
            class="w-28"
            :options="[{ label: '内连接', value: 'INNER' }, { label: '左连接', value: 'LEFT' }]"
            @change="(value) => setJoinMode(dataset, relation, String(value))"
          />
          </span><Select v-if="!isExternalReportDataSource(dataset.dataSourceId) && !hasInvalidLocalExternalRelations(dataset)"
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
          <ReportExternalRelationEditor v-else-if="isExternalReportDataSource(dataset.dataSourceId) && externalMetadata[dataset.dataSourceId || '']" :dataset="dataset" :metadata="externalMetadata[dataset.dataSourceId || '']!" :disabled="disabled" />
          <Alert v-else-if="isExternalReportDataSource(dataset.dataSourceId)" type="warning" show-icon message="外部数据源目录不可用，无法配置字段。" />

        </div>
        </div>
        <div v-show="showDatasetStep(dataset.id, 'FIELDS')" :data-report-step="'fields'">
        <div class="flex flex-wrap items-center gap-2">
          <span>汇总方式</span>
          <Select
            :value="dataset.aggregationMode || 'STANDARD'"
            :disabled="disabled"
            :aria-label="`数据集 ${index + 1} 的汇总方式`"
            class="w-44"
            :options="isExternalReportDataSource(dataset.dataSourceId) ? [{ label: '普通汇总', value: 'STANDARD' }] : [{ label: '普通汇总', value: 'STANDARD' }, { label: '按事实去重汇总', value: 'FACT_DISTINCT' }]"
            @change="(value) => { if (value === 'FACT_DISTINCT') dataset.aggregationMode = 'FACT_DISTINCT'; else delete dataset.aggregationMode; }"
          />
          <Tooltip title="按事实去重可避免同一条记录因多表关联被重复统计；不同分组分别计算。"><button type="button" class="design-help" aria-label="汇总方式说明">?</button></Tooltip>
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
              :value="`${field.source}:${field.name}`"
              aria-label="展示字段"
              show-search
              :filter-option="filterCatalogOption"
              :disabled="disabled"
              class="w-56"
              :options="fieldOptions(dataset)"
              @change="(value) => changeProjectionField(dataset, field, String(value))"
            /><Input
              :value="field.title || ''"
              :disabled="disabled"
              :maxlength="128"
              class="w-40"
              aria-label="字段显示名称"
              placeholder="显示名称（可选）"
              @update:value="(value) => { if (value === '') delete field.title; else field.title = String(value); }"
            /><Select
              v-model:value="field.aggregation"
              :disabled="disabled"
              class="w-40"
              :options="aggregationOptions(dataset, field)"
              @change="aggregationChanged(dataset, field)"
            /><Select
              v-if="isDateField(dataset, field)"
              :value="field.grainParameter ? 'PARAMETER' : field.grain || 'NONE'"
              :disabled="disabled"
              class="w-36"
              aria-label="时间分组"
              :options="[
                { label: '原始时间', value: 'NONE' },
                { label: '按日', value: 'DAY' },
                { label: '按月', value: 'MONTH' },
                { label: '页面共享粒度', value: 'PARAMETER' },
              ]"
              @change="(value) => setGrain(dataset, field, String(value))"
            /><Select
              :value="field.sort || 'NONE'"
              :disabled="disabled"
              class="w-32"
              aria-label="字段排序"
              :options="[
                { label: '不排序', value: 'NONE' },
                { label: '升序', value: 'ASC' },
                { label: '降序', value: 'DESC' },
              ]"
              @change="(value) => changeSort(field, String(value))"
            /><Select
              v-if="isNumericField(dataset, field)"
              :value="
                field.aggregation === 'COUNT'
                  ? 'QUANTITY'
                  : field.display || 'AUTO'
              "
              :disabled="disabled || field.aggregation === 'COUNT'"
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
                field.aggregation === 'COUNT' ||
                field.display === 'MONEY' ||
                field.display === 'QUANTITY'
              "
              v-model:value="field.unit"
              :disabled="disabled"
              :maxlength="12"
              class="w-28"
              placeholder="单位（可选）"
            /><Button
              size="small"
              :disabled="disabled || fieldIndex === 0"
              :aria-label="`上移字段 ${fieldIndex + 1}`"
              @click="moveField(dataset, fieldIndex, -1)"
            >↑</Button><Button
              size="small"
              :disabled="disabled || fieldIndex === dataset.fields.length - 1"
              :aria-label="`下移字段 ${fieldIndex + 1}`"
              @click="moveField(dataset, fieldIndex, 1)"
            >↓</Button><Button
              danger
              type="link"
              :disabled="disabled"
              @click="dataset.fields.splice(fieldIndex, 1); cleanBindings(dataset)"
            >
              移除
            </Button>
          </div>
        </div>
        </div>
        <div v-show="showDatasetStep(dataset.id, 'FILTERS')" :data-report-step="'filters'">
          <div v-if="dataset.scopeConditions?.length" class="mb-3 rounded border p-2" aria-label="默认数据范围条件">
            <div class="mb-2">默认数据范围条件</div>
            <div v-for="condition in dataset.scopeConditions" :key="`${condition.source}:${condition.kind}`" class="flex items-center gap-2 py-1">
              <span>{{ catalog.sources.find((source) => source.id === condition.source)?.title || condition.source }}</span>
              <span>{{ condition.kind === 'TENANT' ? '当前租户' : '当前组织' }}</span>
              <Tag :color="condition.enabled ? 'blue' : undefined">{{ condition.enabled ? '已启用' : '已关闭' }}</Tag>
              <Button size="small" :disabled="disabled || (condition.enabled && !(condition.kind === 'TENANT' ? catalog.scopeConditionPermissions?.canDisableTenant : catalog.scopeConditionPermissions?.canDisableOrganization))"
                :aria-label="`${condition.enabled ? '关闭' : '恢复'}${condition.kind === 'TENANT' ? '租户' : '组织'}条件 ${condition.source}`"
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
          <div
            v-for="(filter, filterIndex) in dataset.filters"
            :key="filterIndex"
            class="mb-2 flex flex-wrap gap-2"
          >
            <Select
              :value="`${filter.source}:${filter.name}`"
              aria-label="筛选字段"
              show-search
              :filter-option="filterCatalogOption"
              :disabled="disabled"
              class="w-56"
              :options="conditionFieldOptions(dataset)"
              @change="(value) => changeFilterField(dataset, filter, String(value))"
            /><Select
              :value="filter.operator"
              @update:value="(value) => setFilterOperator(dataset, filter, String(value))"
              :disabled="disabled || !!filter.context || !!filter.boundary || (filter.literal !== undefined && ['STRING', 'ENUM', 'BOOLEAN'].includes(filterFieldType(dataset, filter) || ''))"
              aria-label="筛选操作符"
              class="w-36"
              :options="filterOperatorOptions(dataset, filter)"
            /><Select
              v-if="isTimeFilter(dataset, filter)"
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
              :value="filter.literal !== undefined ? (filterFieldType(dataset, filter) === 'ENUM' ? `LITERAL:${filter.literal}` : 'FIXED') : filter.context || 'PARAMETER'"
              :disabled="disabled"
              aria-label="筛选值来源"
              show-search
              :filter-option="filterCatalogOption"
              class="w-44"
              :options="filterValueOptions(dataset, filter)"
              @change="
                (value) => setFilterValue(dataset, filter, String(value))
              "
            /><Select
              v-if="filter.literal !== undefined && filterFieldType(dataset, filter) === 'BOOLEAN'"
              :value="filter.literal" @update:value="(value) => setFilterLiteral(filter, value)" :disabled="disabled" aria-label="筛选固定值" class="w-36" placeholder="请选择"
              :options="[{ label: '是', value: 'true' }, { label: '否', value: 'false' }]"
            /><Input
              v-else-if="filter.literal !== undefined && filterFieldType(dataset, filter) !== 'ENUM'"
              :value="filter.literal" @update:value="(value) => setFilterLiteral(filter, value)" :disabled="disabled" aria-label="筛选固定值" class="w-48"
              :maxlength="256" :placeholder="literalPlaceholder(dataset, filter)"
            /><Tooltip :title="filter.parameter ? '在页面筛选条件中绑定此字段，访问者可输入或修改查询值。' : '由服务端根据当前登录上下文或固定选项决定，访问者无法覆盖。'"><Tag :color="filter.parameter ? 'blue' : 'purple'">{{ filter.parameter ? '页面查询条件' : '固定条件' }}</Tag></Tooltip><Button
              danger
              type="link"
              :disabled="disabled"
              @click="
                dataset.filters.splice(filterIndex, 1);
                cleanBindings(dataset);
              "
            >
              移除
            </Button>
          </div>
        </div>
        <!-- 数据集预览只演示所选列，不运行未保存的查询。 -->
        <details class="rounded border p-2" :data-dataset-preview="dataset.id">
          <summary class="cursor-pointer text-sm">预览已选字段（示例数据）</summary>
          <ReportDesignPreviewCard :catalog="catalogFor(dataset)" :dataset="dataset"
            :component="{ id: `preview_${dataset.id}`, title: dataset.title || '数据集预览', type: 'TABLE', dataset: dataset.id, bindings: {}, position: { x: 0, y: 0, width: 12, height: 4 } }" />
        </details>
      </div>
      </Modal>
      <ReportExternalDatasetPicker v-if="externalEnabled" :open="!!externalPickerDataset"
        :current-source-id="isExternalReportDataSource(pickerTarget?.dataSourceId) ? pickerTarget?.dataSourceId || undefined : undefined"
        :current-root="pickerTarget?.root" :allow-create="!!allowCreateDataSource" :context-key="externalContextKey || ''" :supported-types="externalDatabaseTypes || []" :provider="externalSourceProvider" :queue-metadata="queueMetadata" @cancel="externalPickerDataset = ''" @select="applyExternalSource" />
    </section>

    <!-- 每个组件明确选择数据集并绑定页面共享参数。 -->
    <div>
      <Modal v-for="(component, index) in design.components" :key="component.id" :open="editingChart === component.id && !editingDataset" :title="chartIsNew ? '添加图表' : '编辑图表'" :width="900" :get-container="false" ok-text="完成" cancel-text="取消" @ok="closeChart(true)" @cancel="closeChart(false)">
      <div :data-report-component-editor="component.id" class="space-y-3 p-1" @keydown.capture="rememberOpenSelectEscape" @keydown="keepEditorOnOpenSelect">
        <div class="flex flex-wrap items-center gap-2">
          <Tag>报表 {{ index + 1 }}</Tag
          ><Input
            v-model:value="component.title"
            :disabled="disabled"
            class="w-40"
            placeholder="报表名称"
          /><Select
            :value="component.type" show-search :filter-option="filterCatalogOption" aria-label="图表类型"
            :disabled="disabled"
            class="w-36"
            :options="componentTypes"
            @change="(value) => changeChartType(component, value as ReportComponent['type'])"
          /><Select
            v-model:value="component.titleSize"
            :disabled="disabled"
            class="w-28"
            aria-label="标题字号"
            placeholder="标题字号"
            :options="[12, 14, 16, 18, 20, 24, 28].map((size) => ({ label: `${size}px`, value: size }))"
          /><Select
            v-if="design.layout === 'GRID'"
            v-model:value="component.heightMode"
            :disabled="disabled"
            class="w-32"
            aria-label="图表高度"
            placeholder="高度自适应"
            :options="[{ label: '高度自适应', value: 'AUTO' }, { label: '固定高度', value: 'FIXED' }]"
          /><Select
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
          /><Select
            v-if="component.type !== 'DECORATION'"
            :value="component.dataset" show-search :filter-option="filterCatalogOption"
            :disabled="disabled"
            aria-label="组件数据集"
            class="w-44"
            :options="
              design.datasets.map((item) => ({
                label: datasetName(item.id),
                value: item.id,
              }))
            "
            @change="(value) => setComponentDataset(component, String(value))"
          /><Button v-if="component.type !== 'DECORATION'" size="small" :disabled="disabled || (sources.length === 0 && !externalEnabled)" @click="newDataset(true)">＋ 新建数据集</Button>
          <Button v-if="!chartIsNew" size="small" :disabled="disabled" :aria-label="`复制报表 ${index + 1}`" @click="copyChart(index)">复制图表</Button>
        </div>
        <!-- 自定义背景仅影响当前报表组件，不改变页面背景。 -->
        <div class="flex flex-wrap items-center gap-2">
          <span>图表背景</span>
          <Select :value="component.background?.gradient ? 'GRADIENT' : component.background?.color ? 'SOLID' : 'PRESET'"
            :disabled="disabled" class="w-32" aria-label="图表背景模式"
            :options="[{ label: '预设配色', value: 'PRESET' }, { label: '纯色', value: 'SOLID' }, { label: '渐变', value: 'GRADIENT' }]"
            @change="(value) => setComponentBackground(component, String(value))" />
          <label v-if="component.background?.color">颜色 <input v-model="component.background.color" :disabled="disabled" aria-label="图表背景颜色" type="color" /></label>
          <template v-if="component.background?.gradient">
            <label>起始色 <input v-model="component.background.gradient.from" :disabled="disabled" aria-label="图表渐变起始色" type="color" /></label>
            <label>结束色 <input v-model="component.background.gradient.to" :disabled="disabled" aria-label="图表渐变结束色" type="color" /></label>
            <Select v-model:value="component.background.gradient.direction" :disabled="disabled" class="w-32" aria-label="图表渐变方向"
              :options="[{ label: '从左到右', value: 'HORIZONTAL' }, { label: '从上到下', value: 'VERTICAL' }, { label: '斜向', value: 'DIAGONAL' }]" />
          </template>
        </div>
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
        <ReportDecorationEditor v-if="component.type === 'DECORATION' && component.decoration" :value="component.decoration" :disabled="disabled" @image-pending="(value) => emit('image-pending', value)" />
        <ReportProjectionEditor v-if="component.type !== 'DECORATION'" :design="design" :component="component" :dataset="design.datasets.find((item) => item.id === component.dataset)" :catalog="catalogFor(design.datasets.find((item) => item.id === component.dataset))" :disabled="disabled" />
        <ReportChartFilterEditor v-if="component.type !== 'DECORATION'" :design="design" :component="component" :catalog="catalogFor(design.datasets.find((item) => item.id === component.dataset))" :disabled="disabled" />
        <label v-if="component.heightMode === 'FIXED'" class="flex items-center gap-2">图表高度 <InputNumber v-model:value="component.position.height" :min="1" :max="100" :precision="0" :disabled="disabled" aria-label="图表固定高度" /><Tooltip title="固定高度按布局行数计算；高度不足时图表内可滚动。"><button type="button" class="design-help" aria-label="图表高度说明">?</button></Tooltip></label>
      </div>
      </Modal>
    </div>

    <section v-if="!datasetOnly" class="design-canvas bg-card rounded-lg border p-3" :style="{ ...backgroundStyle, padding: `${design.background.padding ?? 12}px` }">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2"><strong>报表内容</strong><Button size="small" @click="openFilters">筛选条件设置</Button></div>
      <div v-if="pageParameters.length" class="report-preview-parameters" :class="{ 'is-scroll': design.filterLayout?.flow === 'SCROLL' }" aria-label="页面筛选条件预览"><label v-for="parameter in pageParameters" :key="parameter.key" :class="{ 'is-horizontal': design.filterLayout?.direction === 'HORIZONTAL' && design.filterLayout?.label !== 'PLACEHOLDER' }"><span v-if="design.filterLayout?.label !== 'PLACEHOLDER' || parameter.type === 'TIME_GRAIN'">{{ parameter.title || '未命名条件' }}{{ parameter.required ? '（必填）' : '' }}</span><input disabled :aria-label="parameter.title || parameter.key" :placeholder="design.filterLayout?.label === 'PLACEHOLDER' && parameter.type !== 'TIME_GRAIN' ? (parameter.title || parameter.key) : '保存后可使用'" /></label></div>
      <div v-if="design.layout === 'CANVAS'">
        <div class="legacy-layout-note"><span>此报表使用旧自由画布，转换后可按行编辑。</span><Button size="small" :disabled="disabled" @click="selectLayout('GRID')">转换为按行布局</Button></div>
        <!-- 历史自由画布按原坐标展示，打开时不转换或改写布局。 -->
        <div class="legacy-canvas" data-testid="legacy-design-canvas">
          <div class="legacy-canvas-content" :style="{ width: `${Math.max(800, ...design.components.map((item) => item.position.x + item.position.width))}px`, height: `${Math.max(384, ...design.components.map((item) => item.position.y + item.position.height))}px` }">
            <div v-for="component in design.components" :key="component.id" class="legacy-canvas-chart" :style="{ left: `${component.position.x}px`, top: `${component.position.y}px`, width: `${component.position.width}px`, height: `${component.position.height}px` }">
              <ReportDesignPreviewCard :spacing-defaults="design.styleDefaults?.chart" :component="component" :dataset="design.datasets.find((item) => item.id === component.dataset)" :catalog="catalogFor(design.datasets.find((item) => item.id === component.dataset))" />
              <div class="legacy-chart-actions"><ReportChartSpacingControl :value="component.spacing" :defaults="design.styleDefaults?.chart" :disabled="disabled" @change="(side, value) => setChartSpacing(component, side, value)" /><Button size="small" :disabled="disabled" @click="openChart(component.id)">编辑</Button></div>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="design-rows">
        <ReportDesignBranch v-for="row in visibleRows" :key="row.id" :node="row" :components="design.components" :datasets="design.datasets" :parameters="design.parameters" :catalog="catalog" :catalog-for-dataset="catalogFor" :disabled="disabled" :layout-defaults="design.styleDefaults?.layout" :chart-defaults="design.styleDefaults?.chart" root @edit="openChart" @remove="removeNode" @add-chart="beginAddChart" @add-container="(id, type) => addContainer(type, id)" @direction="(id, direction) => !disabled && setLayoutDirection(design, id, direction)" @padding="(id, side, value) => !disabled && setLayoutPadding(design, id, side, value)" @radius="(id, value) => !disabled && setLayoutRadius(design, id, value)" @chart-spacing="changeChartSpacing" @image-pending="(value) => emit('image-pending', value)" @prepare="(id, type) => !design.layoutRows && setLayoutDirection(design, id, type)" />
        <div v-if="!visibleRows.length" class="design-empty-page">从添加图表开始设计报表</div>
        <div class="flex flex-wrap gap-2"><Tooltip title="新建一行横向布局并添加图表"><Button :disabled="disabled" @click="beginAddChart()">＋ 图表</Button></Tooltip><Button :disabled="disabled" @click="addContainer('HORIZONTAL')">＋ 布局</Button></div>
      </div>
    </section>
    </div>
    <!-- 预览只使用示例数据；拖动卡片直接更新草稿布局。 -->
    <Teleport :to="previewTarget || 'body'" :disabled="!previewTarget">
    <section v-show="previewTarget" class="report-design-preview bg-card rounded-lg border p-4">
      <h3 class="mb-2 font-semibold">整张报表预览</h3>
      <p class="text-muted-foreground mb-3 text-xs">当前未保存的布局使用示例数据；保存后可通过“预览已保存草稿”查看实际数据。</p>
      <div v-if="pageParameters.length" class="report-preview-parameters" :class="{ 'is-scroll': design.filterLayout?.flow === 'SCROLL' }" aria-label="页面筛选条件预览">
        <label v-for="parameter in pageParameters" :key="parameter.key" :class="{ 'is-horizontal': design.filterLayout?.direction === 'HORIZONTAL' && design.filterLayout?.label !== 'PLACEHOLDER' }">
          <span v-if="design.filterLayout?.label !== 'PLACEHOLDER' || parameter.type === 'TIME_GRAIN'">{{ parameter.title || '未命名条件' }}{{ parameter.required ? '（必填）' : '' }}</span>
          <input disabled :aria-label="parameter.title || parameter.key" :placeholder="design.filterLayout?.label === 'PLACEHOLDER' && parameter.type !== 'TIME_GRAIN' ? (parameter.title || parameter.key) : '保存后可使用'" />
        </label>
      </div>
      <div v-if="design.layoutRows?.length" class="design-rows" :style="backgroundStyle">
        <ReportLayoutBranch v-for="row in design.layoutRows" :key="row.type === 'CHART' ? row.componentId : row.id" :node="row" :layout-defaults="design.styleDefaults?.layout">
          <template #chart="{ componentId }"><ReportDesignPreviewCard :spacing-defaults="design.styleDefaults?.chart" v-if="componentsById[componentId]" :component="componentsById[componentId]!" :dataset="design.datasets.find((item) => item.id === componentsById[componentId]?.dataset)" :local-parameters="design.parameters.filter((item) => item.owner === componentId)" :catalog="catalogFor(design.datasets.find((item) => item.id === componentsById[componentId]?.dataset))" /></template>
        </ReportLayoutBranch>
      </div>
      <div
        v-else-if="design.layout === 'GRID'"
        data-testid="report-grid-preview"
        class="grid gap-3 rounded-md border border-dashed p-3"
        :style="{
          ...backgroundStyle,
          gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
          gridAutoRows: '40px',
        }"
        @dragover.prevent
        @drop.self.prevent="onGridDrop"
      >
        <div
          v-for="(component, index) in design.components"
          :key="component.id"
          :data-report-component="component.id"
          class="relative cursor-move overflow-hidden rounded-md"
          :draggable="!disabled"
          :style="{
            gridColumn: `${component.position.x + 1} / span ${component.position.width}`,
            gridRow: `${component.position.y + 1} / span ${component.position.height}`,
          }"
          @dragstart="startGridDrag($event, index)"
          @dragend="dragging = undefined"
          @dragover.prevent
          @drop.stop.prevent="onDrop(index)"
        >
          <ReportDesignPreviewCard :spacing-defaults="design.styleDefaults?.chart" :component="component" :dataset="design.datasets.find((item) => item.id === component.dataset)" :catalog="catalogFor(design.datasets.find((item) => item.id === component.dataset))" />
          <span class="report-design-dataset-label">{{ datasetName(component.dataset) }}</span>
        </div>
        <p v-if="design.components.length === 0" class="text-muted-foreground">
          添加报表后可在此拖动调整顺序。
        </p>
      </div>
      <div
        v-else
        data-testid="report-canvas-preview"
        class="relative min-h-96 overflow-auto rounded-md border border-dashed"
        :style="backgroundStyle"
        @dragover.prevent
        @drop.prevent="onCanvasDrop"
      >
        <div
          v-for="(component, index) in design.components"
          :key="component.id"
          :data-report-component="component.id"
          class="absolute cursor-move overflow-hidden rounded-md"
          :draggable="!disabled"
          :style="{
            left: `${component.position.x}px`,
            top: `${component.position.y}px`,
            width: `${component.position.width}px`,
            height: `${component.position.height}px`,
          }"
          @dragstart="startCanvasDrag($event, index)"
          @dragend="dragging = undefined"
        >
          <ReportDesignPreviewCard :spacing-defaults="design.styleDefaults?.chart" :component="component" :dataset="design.datasets.find((item) => item.id === component.dataset)" :catalog="catalogFor(design.datasets.find((item) => item.id === component.dataset))" />
          <span class="report-design-dataset-label">{{ datasetName(component.dataset) }}</span>
        </div>
        <p
          v-if="design.components.length === 0"
          class="text-muted-foreground p-4"
        >
          添加报表后可拖动调整位置。
        </p>
      </div>
    </section>
    </Teleport>
  </div>
</template>

<style scoped>
.report-design-workspace { display: grid; gap: 16px; align-items: start; }
.report-design-controls, .report-design-preview { min-width: 0; }
.report-background-upload { position: relative; display: inline-grid; place-items: center; width: 32px; height: 32px; border: 1px dashed #aebbd0; border-radius: 6px; color: #6258eb; cursor: pointer; }
.report-background-upload input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.report-background-upload:focus-within { outline: 2px solid #7064f5; outline-offset: 2px; }
.report-background-upload.is-disabled { opacity: .5; cursor: default; }
.dataset-strip { display: flex; align-items: center; min-width: 0; gap: 8px; }
.dataset-strip > strong { flex: none; }
.dataset-scroll { display: flex; flex: 1 1 0; min-width: 0; gap: 8px; overflow-x: auto; }
.dataset-card { display: flex; flex: 0 0 174px; align-items: center; height: 50px; min-width: 0; gap: 4px; padding: 8px; border: 1px solid #e1e7f0; border-radius: 8px; }
.dataset-card-copy { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.dataset-card-copy strong, .dataset-card-copy span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dataset-card-copy span { color: #8190a5; font-size: 12px; }
.dataset-add-button { display: inline-flex; align-items: center; justify-content: center; width: 50px; height: 50px; padding: 0; font-size: 22px; }
.dataset-scroll-arrow { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 28px; padding: 0; font-size: 18px; }
.report-color-field { display: inline-flex; align-items: center; gap: 6px; }
.report-color-input { width: 44px; height: 30px; padding: 3px; border: 1px solid #d6deeb; border-radius: 7px; background: #fff; cursor: pointer; }
.report-color-input::-webkit-color-swatch-wrapper { padding: 0; }
.report-color-input::-webkit-color-swatch { border: 0; border-radius: 4px; }
.report-color-input::-moz-color-swatch { border: 0; border-radius: 4px; }
.report-color-input:disabled { cursor: not-allowed; opacity: .6; }
.chart-spacing-settings { display: grid; grid-template-columns: repeat(2, auto); gap: 8px; }
.chart-spacing-settings label { display: flex; align-items: center; gap: 4px; }
.chart-spacing-settings :deep(.ant-input-number) { width: 80px; }
.dataset-card-actions { display: flex; flex-shrink: 0; opacity: 0; transition: opacity .15s; }
.dataset-card:hover .dataset-card-actions, .dataset-card:focus-within .dataset-card-actions { opacity: 1; }
@media (hover: none) { .dataset-card-actions { opacity: 1; } }
.design-canvas { min-width: 0; }
.design-rows { display: flex; flex-direction: column; gap: 12px; }
.design-empty-page, .legacy-layout-note { display: flex; align-items: center; gap: 12px; padding: 18px; color: #8190a5; }
.legacy-canvas { overflow: auto; max-height: 700px; border: 1px dashed #d5ddef; }
.legacy-canvas-content { position: relative; }
.legacy-canvas-chart { position: absolute; overflow: hidden; }
.legacy-chart-actions { position: absolute; top: 8px; right: 8px; display: flex; opacity: 0; }
.legacy-canvas-chart:hover .legacy-chart-actions, .legacy-canvas-chart:focus-within .legacy-chart-actions { opacity: 1; }
@media (hover: none) { .legacy-chart-actions { opacity: 1; } }
.design-help { display: inline-grid; place-items: center; width: 18px; height: 18px; border: 1px solid #aebbd0; border-radius: 50%; color: #70819a; font-size: 12px; }
.report-design-controls > section { box-shadow: 0 1px 3px rgb(15 23 42 / 4%); }
.report-design-controls h3 { margin-bottom: 8px; font-weight: 600; }
.report-design-dataset-label { position: absolute; right: 8px; bottom: 4px; left: 8px; overflow: hidden; color: #8190a5; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; pointer-events: none; }
.report-preview-parameters { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 12px; }
.report-preview-parameters.is-scroll { flex-wrap: nowrap; overflow-x: auto; }
.report-preview-parameters.is-scroll label { flex: none; }
.report-preview-parameters label { display: flex; flex-direction: column; gap: 4px; }
.report-preview-parameters label.is-horizontal { flex-direction: row; align-items: center; }
.report-preview-parameters input { min-width: 150px; padding: 6px 8px; border: 1px solid #d9d9d9; border-radius: 6px; background: #fff; }
</style>
