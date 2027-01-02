import type { SingleDisplay, VisualKind } from '../report-view/visuals/options';
import { localEditorCycle } from '@levin/admin-framework/framework-commons/shared/ui-semantics';
import { validHeight } from './report-size';
import { interactionError } from './report-interactions';
import type { Ref } from 'vue';
import type { ReportComponent, ReportDataset, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { ref } from 'vue';
import { message, Modal } from 'ant-design-vue';
import { addComponent, addDataset, addParameter, duplicateComponent } from './report-design';
import { backgroundImage } from '../report-view/report-background';
import { bindStarts, buildQuickDataset, emptyQuickChart } from './report-quick-chart';
import { appendLayoutItem } from './report-layout';
import { adaptChartFields, defaultProjection, ensureFieldIds, projectionError, projectionOptions, singleMetricIds, syncSingleProjection, visualProjection } from './report-projection';
import { syncScopeConditions } from './report-scope-conditions';
import { resultErrors } from './report-result-rules';
import { hasInvalidLocalExternalRelations, isExternalReportDataSource } from './report-source-kind';

/** 统一管理图表与数据编辑快照，嵌套取消只恢复对应层级。 */
export function useReportEditorSession(
  design: Ref<ReportPageDesign>,
  props: { catalog: ReportSourceCatalog; disabled?: boolean; datasetOnly?: boolean },
  catalogFor: (dataset?: ReportDataset) => ReportSourceCatalog,
  externalEnabled: Readonly<Ref<boolean>>, externalPickerDataset: Ref<string>,
  loadExternalMetadata: (id: string, refresh?: boolean) => Promise<void>,
) {
  const chartCycle = localEditorCycle(() => design.value);
  const datasetCycle = localEditorCycle(() => design.value);
  const editingDataset = ref('');
  const editingChart = ref('');
  const editingFilter = ref(false);
  const filterSnapshot = ref<ReportPageDesign>();
  const datasetSnapshot = ref<ReportPageDesign>();
  const chartSnapshot = ref<ReportPageDesign>();
  const chartIsNew = ref(false);
  // 新建草稿的内部 TABLE 初始值不代表用户已经选中明细表格。
  const awaitingChartType = ref(false);
  const quickChart = ref(false);
  const choice = ref(emptyQuickChart());
  const chartParent = ref<string>();
  const nestedDataset = ref(false);
  const copyDesign = () => JSON.parse(JSON.stringify(design.value)) as ReportPageDesign;
  function restoreDesign(value?: ReportPageDesign) {
    if (!value) return;
    const copy = JSON.parse(JSON.stringify(value)) as ReportPageDesign;
    Object.assign(design.value, copy);
    if (!copy.layoutRows) delete design.value.layoutRows;
    if (!copy.dashboard) delete design.value.dashboard;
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
    if (!props.disabled && !item.sharedDatasetId) { item.permissionModel='DATASET'; ensureFieldIds(design.value,item); syncScopeConditions(item, props.catalog); }
  }
  function openFilters() { filterSnapshot.value = copyDesign(); editingFilter.value = true; }
  function closeFilters(save: boolean) { if (save && props.disabled) return; if (!save) restoreDesign(filterSnapshot.value); filterSnapshot.value = undefined; editingFilter.value = false; }
  function newDataset(fromChart = false) {
    if (props.disabled || (!props.catalog.sources.length && !externalEnabled.value)) return;
    if (design.value.datasets.length >= 32) { message.warning('最多可使用 32 个数据集'); return; }
    datasetCycle.open();
    datasetSnapshot.value = copyDesign(); nestedDataset.value = fromChart;
    const item = addDataset(design.value, props.catalog.sources[0]?.id || '');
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
    if (save && dataset) {
      const errors = resultErrors(dataset, catalogFor(dataset));
      if (errors.length) { message.warning(errors[0]!); return; }
    }
    if (save && dataset) ensureFieldIds(design.value, dataset);
    if (!save) restoreDesign(datasetSnapshot.value);
    else if (nestedDataset.value && dataset) {
      const chart = design.value.components.find((item) => item.id === editingChart.value);
      if (chart) {
        if (quickChart.value) {
          design.value.parameters = design.value.parameters.filter(item => item.owner !== chart.id);
          delete chart.chartSelection;
          chart.dataset = dataset.id;
          chart.bindings = { ...dataset.parameterBindings };
          bindStarts(design.value, dataset, chart, props.catalog, choice.value);
          ensureFieldIds(design.value, dataset);
          chart.selectedFields = defaultProjection(chart, dataset, catalogFor(dataset));
          quickChart.value = false;
        } else setComponentDataset(chart, dataset.id);
      }
    }
    // 编辑完成后只同步跟随数据集的图表，手动选择和已有交互保持不变。
    if (save && dataset) {
      for (const chart of design.value.components) {
        if (chart.dataset !== dataset.id) continue;
        if (chart.visual?.kind === 'SINGLE' || chart.chartSelection?.displayMode === 'AUTO' ||
            (!chart.chartSelection && chart.selectedFields?.length === 0))
          adaptChartFields(chart, dataset, catalogFor(dataset));
      }
    }
    if (save && chartSnapshot.value) {
      const current = copyDesign();
      chartSnapshot.value.datasets = current.datasets;
      chartSnapshot.value.parameters = current.parameters;
      chartSnapshot.value.components = chartSnapshot.value.components.map((previous) => {
        const latest = current.components.find((item) => item.id === previous.id);
        if (!latest) return previous;
        if (previous.id !== editingChart.value) return latest;
        const restored = { ...previous, dataset: latest.dataset, bindings: latest.bindings,
          selectedFields: latest.selectedFields, chartSelection: latest.chartSelection };
        if (dataset && restored.dataset === dataset.id && restored.visual?.kind === 'SINGLE')
          syncSingleProjection(restored, dataset, catalogFor(dataset));
        return restored;
      });
    }
    // 数据集页面以 v-model 持有草稿；完成时显式提交最新快照。
    if (save && props.datasetOnly) design.value = copyDesign();
    datasetCycle.close(save);
    externalPickerDataset.value = '';
    editingDataset.value = ''; datasetSnapshot.value = undefined; nestedDataset.value = false;
  }
  function openChart(id: string) {
    const chart = design.value.components.find((item) => item.id === id); if (!chart) return;
    quickChart.value = false;
    chartSnapshot.value = copyDesign(); chartIsNew.value = false; editingChart.value = id;
    const dataset = design.value.datasets.find((item) => item.id === chart.dataset);
    if (dataset) {
      ensureFieldIds(design.value, dataset);
      if (!props.disabled && (chart.visual?.kind === 'SINGLE' || (!chart.chartSelection && chart.selectedFields?.length === 0)))
        adaptChartFields(chart, dataset, catalogFor(dataset));
    }
  }
  function beginAddChart(parentId?: string) {
    if (props.disabled) return;
    if (design.value.layout !== 'GRID') { message.warning('请先将旧自由画布转换为按行布局'); return; }
    chartCycle.open();
    quickChart.value = false;
    choice.value = emptyQuickChart();
    chartSnapshot.value = copyDesign(); chartParent.value = parentId; chartIsNew.value = true;
    awaitingChartType.value = true;
    const chart = addComponent(design.value, design.value.datasets[0]?.id || '');
    // 等图表类型确定后再按数据集的输出字段适配。
    chart.selectedFields = [];
    chart.bindings = { ...design.value.datasets[0]?.parameterBindings };
    if (design.value.datasets[0]) ensureFieldIds(design.value, design.value.datasets[0]);
    editingChart.value = chart.id;
  }
  // 仅新建或重新关联时按指标个数升级旧单值入口，不改动已保存的单指标选择。
  function bindMultipleMetrics(chart: ReportComponent, dataset: ReportDataset) {
    const kind = chart.visual?.kind;
    if (kind === 'SINGLE' || chart.visual?.yoy || chart.visual?.mom) return false;
    const display = chart.type === 'METRIC' ? 'NUMBER' : chart.plotMode === 'GAUGE' ? 'GAUGE' : kind;
    if (!display || !['NUMBER','CARD','FLIP','DIAL','GAUGE','RING','PROGRESS','LIQUID'].includes(display)) return false;
    if (singleMetricIds(projectionOptions(dataset, catalogFor(dataset))).length < 2) return false;
    changeVisual(chart, 'SINGLE', display as SingleDisplay);
    return true;
  }

  function adaptNewMetric(chart: ReportComponent) {
    if (!chartIsNew.value || props.disabled) return;
    const dataset = design.value.datasets.find(item => item.id === chart.dataset);
    if (dataset) bindMultipleMetrics(chart, dataset);
  }

  // 图表库和旧类型下拉共用切换入口。专属图表仅复用后台有序列投影。
  function changeVisual(chart: ReportComponent, kind: VisualKind, initial: SingleDisplay = 'CARD') {
    if (props.disabled || chart.visual?.kind === kind) return;
    const visual = chart.visual;
    const auxiliary = visual?.kind && ['CARD','FLIP','DIAL','RING','PROGRESS','LIQUID'].includes(visual.kind)
      ? chart.selectedFields?.slice(1, 1 + Number(!!visual.yoy) + Number(!!visual.mom)) : [];
    if (chart.type !== 'TABLE') changeChartType(chart, 'TABLE');
    delete chart.sheet;
    delete chart.treeFields;
    delete chart.pivot;
    delete chart.chartSelection;
    delete chart.interactions;
    delete chart.formatRules;
    delete chart.showTable;
    chart.visual = { ...visual, kind };
    delete chart.visual.displays;
    delete chart.visual.itemStyles;
    delete chart.visual.byRow;
    if (!['SINGLE','DIAL','RING','PROGRESS','LIQUID'].includes(kind)) {
      delete chart.visual.min;
      delete chart.visual.max;
    }
    const dataset = design.value.datasets.find(item => item.id === chart.dataset);
    if (kind === 'SINGLE') {
      delete chart.visual.yoy;
      delete chart.visual.mom;
      chart.selectedFields = [];
      chart.visual.displays = [];
      if (dataset) syncSingleProjection(chart, dataset, catalogFor(dataset), initial, auxiliary);
      return;
    }
    chart.selectedFields = dataset ? visualProjection(chart.visual, projectionOptions(dataset, catalogFor(dataset)), chart.selectedFields) : [];
  }

  function changeChartType(chart: ReportComponent, type: ReportComponent['type']) {
    if (props.disabled || (chart.type === type && !chart.visual?.kind)) return;
    if (type === 'DECORATION' || type === 'TABLE') delete chart.visual;
    else if (chart.visual?.kind) {
      delete chart.visual.kind;
      delete chart.visual.displays;
      delete chart.visual.itemStyles;
      delete chart.visual.byRow;
      delete chart.visual.yoy;
      delete chart.visual.mom;
      delete chart.visual.trend;
      delete chart.visual.min;
      delete chart.visual.max;
    }
    const previous = chart.type;
    if(type==='DECORATION'||type==='METRIC') delete chart.interactions;
    if(type==='DECORATION'){delete chart.printOptions;delete chart.formatRules;}
    delete chart.pivot;
    chart.type = type;
    // 切换基本图表时清理不再适用的系列样式。
    if ((chart.plotMode==='AREA'&&type!=='LINE')||(chart.plotMode!=='AREA'&&type!=='BAR')) delete chart.plotMode;
    if(type!=='BAR'&&type!=='LINE')delete chart.referenceLine;
    if (type !== 'TABLE') {delete chart.sheet;delete chart.treeFields;}
    if (type !== 'PIE') delete chart.pieStyle;
    else chart.pieStyle ??= {type:'ROSE',holePercent:12};
    if (!['PIE','LINE','BAR'].includes(type)) delete chart.aspectRatio;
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
    if (chart.chartSelection?.displayMode && ['LINE','BAR','PIE'].includes(type)) {
      chart.chartSelection.multiDimension = type !== 'PIE' && chart.chartSelection.defaultDimensions.length > 1;
      return;
    }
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
  function advancedChart(chart: ReportComponent) {
    if (props.disabled) return;
    if (design.value.datasets.length >= 32) { message.warning('最多可使用 32 个数据集'); return; }
    if (!quickChart.value || !choice.value.source) { newDataset(true); return; }
    // 高级编辑允许未选完的分组和指标，保留已有选择及范围。
    try {
      const dataset = buildQuickDataset(design.value, props.catalog, chart.type, choice.value, true);
      datasetSnapshot.value = copyDesign();
      design.value.datasets.push(dataset);
      nestedDataset.value = true;
      editingDataset.value = dataset.id;
    } catch (error) { message.warning((error as Error).message); }
  }

  function closeChart(save: boolean) {
    if (save && (props.disabled || awaitingChartType.value)) return;
    const chart = design.value.components.find((item) => item.id === editingChart.value);
    if (save && chart && !validHeight(chart)) { message.warning('请输入大于 0 的卡片总高度（rem）'); return; }
    if (save && chart && !chart.title.trim()) { message.warning('请填写图表名称'); return; }
    if (save && chart?.visual && (chart.visual.min ?? 0) >= (chart.visual.max ?? 100)) {
      message.warning('最小值必须小于最大值');
      return;
    }
    let generated: ReportDataset | undefined;
    if (save && chart && chart.type !== 'DECORATION' && quickChart.value) {
      try {
        generated = buildQuickDataset(design.value, props.catalog, chart.type, choice.value);
        if (chart.title === '新报表') {
          const title = props.catalog.sources.find(item => item.id === generated?.root)?.title;
          if (title) chart.title = (title + (generated.fields.some(field => field.aggregation !== 'NONE') ? '统计' : '明细')).slice(0, 128);
        }
        generated.title = chart.title.trim();
      } catch (error) { message.warning((error as Error).message); return; }
    }
    if (save && chart?.type === 'DECORATION' && (!chart.decoration?.items.length || chart.decoration.items.some((item) => !item.value.trim() || (item.type === 'IMAGE' && !backgroundImage(item.value))))) { message.warning('请添加并填写装饰内容'); return; }
    if (save && chart && chart.type !== 'DECORATION' && (chart.dataset || generated)) {
      const dataset = generated ?? design.value.datasets.find((item) => item.id === chart.dataset);
      if (!dataset) { message.warning('请选择图表使用的数据'); return; }
      if (generated) {
        chart.dataset = generated.id;
        chart.bindings = {};
        delete chart.chartSelection;
        chart.selectedFields = generated.fields.map(field => field.fieldId!);
      }
      ensureFieldIds(design.value, dataset);
      if (generated) syncSingleProjection(chart, dataset, catalogFor(dataset));
      const error = projectionError(chart, dataset, catalogFor(dataset)) ||
        (chart.interactions?.length && interactionError(design.value,chart,catalogFor(dataset)));
      if (error) { message.warning(error); return; }
      if (!chart.selectedFields) chart.selectedFields = defaultProjection(chart, dataset, catalogFor(dataset));
    }
    if (!save) restoreDesign(chartSnapshot.value);
    else if (chart && chartIsNew.value) {
      design.value.components = design.value.components.filter((item) => item.id !== chart.id);
      if (!appendLayoutItem(design.value, { type: 'CHART', componentId: chart.id, weight: chart.position.width }, chartParent.value)) {
        design.value.components.push(chart); message.warning('此位置无法添加更多图表或容器'); return;
      }
      if (generated) {
        design.value.parameters = design.value.parameters.filter(item => item.owner !== chart.id);
        bindStarts(design.value, generated, chart, props.catalog, choice.value);
        design.value.datasets.push(generated);
      }
      design.value.components.push(chart);
    }
    awaitingChartType.value = false;
    chartCycle.close(save);
    quickChart.value = false;
    editingChart.value = ''; chartSnapshot.value = undefined; chartIsNew.value = false; chartParent.value = undefined;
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
      delete component.printOptions;
      delete component.formatRules;
      delete component.interactions;
      delete component.pivot;
      component.dataset = dataset;
      delete component.chartSelection;
      component.bindings = { ...design.value.datasets.find((item) => item.id === dataset)?.parameterBindings };
      component.selectedFields = [];
      const selected = design.value.datasets.find((item) => item.id === dataset);
      if (selected) {
        ensureFieldIds(design.value, selected);
        if (component.visual?.kind === 'SINGLE') {
          syncSingleProjection(component, selected, catalogFor(selected));
        } else if (!bindMultipleMetrics(component, selected)) {
          adaptChartFields(component, selected, catalogFor(selected));
        }
      }
    };
    if (Object.keys(component.bindings).length === 0) {
      apply();
      return;
    }
    Modal.confirm({
      width: '26rem',
      title: '切换组件数据集？',
      content: '切换后将清除该组件的共享条件绑定，需要重新配置。',
      onOk: apply,
    });
  }

  return {
    chartCycle, datasetCycle,
    editingDataset,
    editingChart,
    editingFilter,
    datasetSnapshot,
    chartIsNew,
    awaitingChartType,
    quickChart,
    choice,
    openDataset,
    openFilters,
    closeFilters,
    newDataset,
    closeDataset,
    openChart,
    beginAddChart,
    changeChartType,
    changeVisual,
    adaptNewMetric,
    advancedChart,
    closeChart,
    copyChart,
    setComponentDataset,
    copyDesign,
    restoreDesign,
  };
}
