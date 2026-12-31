<script setup lang="ts">
import { Tooltip } from 'ant-design-vue';
import { defineAdminAsyncComponent as defineAsyncComponent } from '@levin/admin-framework/framework-commons/shared/async-component';
import {visibleChoices,resetChildren} from '../report-center/report-cascade';
import {sheetWorkbook} from './printing/sheet-workbook';
import ReportViewport from '../report-center/report-viewport.vue';
import {useReportWidth} from '../report-center/report-container';
import { toDesignRem } from '@levin/admin-framework/framework-commons/shared/design-scale';
import type { UserOrgSelectorModelValue } from '@levin/admin-framework';

import type { ReportReader, ReportFieldSelection, ReportSort, ReportRuntimePage, ReportRuntimeQuery } from './report-runtime';

import { datasetPreviewPage } from './report-runtime';
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';

import { UserOrgSelector } from '@levin/admin-framework';
import { getCrudOrgLoadApi } from '@levin/admin-framework/framework-commons/shared/crud-org-selector';
import { buildExcelXlsx, downloadExcelXlsx } from '@levin/admin-framework/framework-commons/shared/crud-file-export';
import {
  Alert,
  Button,
  Checkbox,
  ConfigProvider,
  DatePicker,
  Input,
  Modal,
  Radio,
  Select,
  message,
} from 'ant-design-vue';

import {reportHint} from './report-errors';
import { useReportExportJob } from './use-report-export-job';
import { reportBackground } from './report-background';
import type { PivotAxes } from '../../api/report-definition-management-service';
import { evaluateFormats } from '../report-center/report-formats';
import { pivotGrid, type PivotData } from './report-pivot';
import ReportDateRange from './report-date-range.vue';
import type { Dynamic, Period } from './report-presets';
import ReportPresets from './report-presets.vue';
import type { Snapshot } from './report-presets';
import { resolvePreset } from './report-presets';
import ReportRuntimeCard from './report-runtime-card.vue';
import {tabSurface} from './report-dashboard';
import ReportDashboardToolbar from './report-dashboard-toolbar.vue';
import ReportSurface from './report-surface.vue';
import { formatReportNumber } from './report-number-format';
import { createReportRuntime } from './report-runtime';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';
import { reportParameterMinimumWidthRem, reportParametersMinimumWidthRem } from './report-parameter-width';

const selectViewport = useSelectViewport();

const props = defineProps<{
  contextKey: string;
  printUser?:string;
  printOrg?:string;
  printOrgId?:string;
  allowSimulation?: boolean;
  simulationSource?:string;
  simulationOwner?:string;
  presetCode?:string;
  favoriteKey?:string;
  targetTenantId?: string;
  page: ReportRuntimePage;
  query: ReportRuntimeQuery;
  reader?:ReportReader;
  initialParameters?: Readonly<Record<string, string>>;
  initialContextKey?: string;
  exportComponent?: (componentId: string, parameters: Readonly<Record<string, string>>, selection?: ReportFieldSelection) => Promise<{
    pivot?: PivotData; hasMore?: boolean; cells?: Record<string,string>[];
    title: string; columns: string[]; outputFieldIds?: null | string[];
    snapshotId?: string;
    formats: NonNullable<ReportRuntimePage['components'][number]['formats']>;
    rows: unknown[][];
  }>;
}>();

// 预览使用已加载版本绑定的目标租户，普通菜单仍由选择器获取当前主体授权树。
const orgLoadApi = computed(() => props.targetTenantId
  ? getCrudOrgLoadApi({ key: 'orgId', label: '组织' }, props.targetTenantId) : undefined);
const simulation=ref(false);
const screenTarget=shallowRef<HTMLElement>();
// 弹层属于触发控件所在文档，防止模拟器打开后选择器仍落在主页面背后。
function popupParent(trigger?: HTMLElement){
  return screenTarget.value?.ownerDocument.body ?? trigger?.ownerDocument.body ?? document.body;
}
const fitScreen=ref(false);
const available=ref<string>();
function measureAvailable(){
  const el=runtimeElement.value;
  if (!el || screenTarget.value || !fitScreen.value){available.value=undefined;return}
  const zoom=Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--admin-interface-scale'))||1;
  const rect=el.getBoundingClientRect();
  let bottom=window.innerHeight;
  for(let ancestor=el.parentElement;ancestor && ancestor!==document.body;ancestor=ancestor.parentElement){
    const style=getComputedStyle(ancestor);
    if(['auto','scroll','hidden'].includes(style.overflowY) && ancestor.clientHeight>0) bottom=Math.min(bottom,ancestor.getBoundingClientRect().bottom);
  }
  available.value=Math.max(1,(bottom-Math.max(0,rect.top))/zoom)+'px';
}
const expandedFilters=ref(false);
const {container:runtimeElement,remWidth}=useReportWidth();
function bindRuntime(el:unknown){runtimeElement.value=el as HTMLElement}
const filterCapacity=computed(()=>Math.max(1,Math.floor((remWidth.value||60)/16)));
const reportParameterMinWidth = computed(
  () => `${reportParametersMinimumWidthRem(props.page.parameters)}rem`,
);
watch([fitScreen,runtimeElement,remWidth,screenTarget],measureAvailable,{flush:'post'});
watch(fitScreen,(fit,_,cleanup)=>{
  if(!fit)return;
  window.addEventListener('resize',measureAvailable);
  cleanup(()=>window.removeEventListener('resize',measureAvailable));
});
async function closeScreen(){
  // 先移回所有节点再销毁 iframe，避免浏览器清除事件监听或重建筛选方案。
  screenTarget.value=undefined;
  await nextTick();
  simulation.value=false;
}
watch(()=>[props.contextKey,props.targetTenantId,props.page],closeScreen);
const runtime = shallowRef(createReportRuntime(props.page, props.query,props.reader));
const state = computed(() => ({...runtime.value.state,components:runtime.value.displayComponents.value}));
const shortcuts=ref<Dynamic>({});
const draft=ref<Record<string,string>>({});
const dirty=computed(()=>Object.keys(draft.value).length>0);
const sharedValues=computed(()=>({...state.value.parameters,...draft.value}));
const localValues=(id:string)=>({...state.value.localParameters[id],...draft.value});
let delay:ReturnType<typeof setTimeout>|undefined;
function discard(){clearTimeout(delay);draft.value={};}
function applyFilters(){
  if(!dirty.value)return;
  const changes=draft.value;
  discard();
  void runtime.value.applyFilters(changes);
}
function stage(key:string,value:string,type?:string){
  job.stop();cancelExport();printJob.value=undefined;
  draft.value[key]=value;
  clearTimeout(delay);
  if(type==='TEXT'||type==='NUMBER')delay=setTimeout(applyFilters,500);
  else applyFilters();
}
const PrintPanel=defineAsyncComponent(()=>import('./printing/print-panel.vue'));
const printJob=shallowRef<{sources:import('./printing/print-types').PrintSource[];target?:string;pdf:boolean}>();
const canPrint=computed(()=>props.page.components.every(c=>c.queryOnly||!props.page.combinations?.[c.id]||runtime.value.canQuery(c.id))&&!dirty.value&&!!props.reader && !!props.exportComponent && !!props.page.snapshotId && !state.value.missingRequired);
function openPrint(target?:string,pdf=false) {
 if(!canPrint.value)return;
 const sources=props.page.components.filter(c=>!c.queryOnly).map(component=>{
 const id=component.id;
 const selection=state.value.selections[id];
 const choices=[...component.chartSelection?.dimensions??[],...component.chartSelection?.metrics??[]];
 const selected=selection?[...selection.dimensions,...selection.metrics].map(key=>choices.find(c=>c.id===key)!):undefined;
 const shown=selected?{...component,columns:selected.map(f=>f.title),formats:selected.map(f=>f.format),outputFieldIds:selected.map(f=>f.id)}:component;
 const status=state.value.components[id];
 const result=component.type==='DECORATION'?{rows:[],hasMore:false}:!status?.loading&&!component.outputRestricted?status?.result:undefined;
 return {component:shown,selection:runtime.value.requestSelection(id),params:runtime.value.componentParameters(component),axes:state.value.pivots[id],pie:state.value.pie[id],pivotPage:state.value.pivotPages[id],
 result:result?{rows:[],hasMore:result.hasMore,stats:result.stats,pivot:result.pivot}:undefined};
 });
 printJob.value=JSON.parse(JSON.stringify({sources,target,pdf}));
}
watch(()=>[props.page,props.contextKey,props.reader,state.value.parameters,state.value.localParameters,state.value.selections,state.value.sorting],()=>{printJob.value=undefined;},{deep:true});
const componentById = computed(() => Object.fromEntries(props.page.components.filter(c=>!c.queryOnly).map((component) => [component.id, component])));
defineExpose({ getParameters: () => ({ ...state.value.parameters }) });
const exportTarget = ref<ReportRuntimePage['components'][number]>();
const exportFields = ref<Array<{ index: number; title: string; selected: boolean }>>([]);
const exporting = ref(false);
let exportGeneration = 0;
let initialized = false;
const job=useReportExportJob();
const jobLabels={running:'正在读取',packing:'正在生成工作簿',ready:'可下载（保留 5 分钟）',checking:'正在核验下载权限',cancelled:'已取消',failed:'导出失败，请检查范围、权限或缩小数据量',expired:'文件已过期'};
function backgroundExport(){
  const component=exportTarget.value;
  const columns=exportFields.value.filter(c=>c.selected).map(c=>({...c}));
  if(!props.reader||!props.page.snapshotId||!component||!runtime.value.canQuery(component.id)||!columns.length)return;
  const input={componentId:component.id,parameters:runtime.value.componentParameters(component),selection:runtime.value.requestSelection(component.id)};
  void job.start({reader:props.reader,component:JSON.parse(JSON.stringify(component)),columns,input,version:props.page.snapshotId});
  exportTarget.value=undefined;
}


function openExport(component: ReportRuntimePage['components'][number], axes?:PivotAxes) {
  if (!runtime.value.canQuery(component.id) || dirty.value || !props.exportComponent || component.outputRestricted || state.value.missingRequired || state.value.components[component.id]?.missingRequired) return;
  const selection = state.value.selections[component.id];
  const candidates = component.chartSelection ? [...component.chartSelection.dimensions, ...component.chartSelection.metrics] : [];
  const fields = selection ? [...selection.dimensions, ...selection.metrics].map((id) => candidates.find((field) => field.id === id)!) : undefined;
  exportTarget.value = fields ? { ...component, columns: fields.map((field) => field.title), formats: fields.map((field) => field.format),
    outputFieldIds: component.outputFieldIds == null ? null : [...selection!.dimensions, ...selection!.metrics] } : component;
  exportFields.value = exportTarget.value.columns.map((title, index) => ({ index, title, selected: true }));
  if (axes) {
    exportTarget.value=undefined;
    void exportReport(component,axes);
  }
}
function cancelExport() {
  exportGeneration += 1;
  exporting.value = false;
  exportTarget.value = undefined;
}
function moveExportField(index: number, step: number) {
  const target = index + step;
  if (target < 0 || target >= exportFields.value.length) return;
  const fields = [...exportFields.value];
  [fields[index], fields[target]] = [fields[target]!, fields[index]!];
  exportFields.value = fields;
}

// Excel 无法无损表示时拒绝下载，避免长文本或非法 Unicode 被静默修改。
class ReportExportTextError extends Error {}
function checkedExportText(value: string) {
  if (value.length > 32_767) throw new ReportExportTextError('导出内容超过 Excel 单元格长度限制，请取消该列或缩小范围');
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0;
    if ((codePoint >= 55_296 && codePoint <= 57_343)
      || (codePoint > 65_535 && (codePoint & 65_535) >= 65_534)) {
      throw new ReportExportTextError('导出内容包含 Excel 无法表示的字符，请取消该列或调整数据');
    }
  }
  return value;
}

async function exportReport(pivotComponent?:ReportRuntimePage['components'][number],axes?:PivotAxes) {
  const component = axes ? pivotComponent : exportTarget.value;
  const selected = exportFields.value.filter((field) => field.selected);
  if (!component || !runtime.value.canQuery(component.id) || !props.exportComponent || exporting.value) return;
  if (!selected.length) return void message.warning('请选择至少一个导出字段');
  const parameters = runtime.value.componentParameters(component);
  const snapshot = JSON.stringify(parameters);
  const serial = exportGeneration;
  exporting.value = true;
  try {
    const selection = runtime.value.requestSelection(component.id);
    const send = props.exportComponent;
    const current = () => serial === exportGeneration && snapshot === JSON.stringify(runtime.value.componentParameters(component));
    const result = await runtime.value.schedule(component.serialQuery === true, current, () =>
      selection ? send(component.id, parameters, selection) : send(component.id, parameters));
    if (!current() || !result) return;
    if (props.page.snapshotId && result.snapshotId !== props.page.snapshotId) throw new Error('报表已更新，请重新打开报表后再导出');
    if ((component.outputFieldIds != null && JSON.stringify(result.outputFieldIds) !== JSON.stringify(component.outputFieldIds))
      || JSON.stringify(result.columns) !== JSON.stringify(component.columns)
      || result.rows.some((row) => !Array.isArray(row) || row.length !== component.columns.length)) {
      throw new Error('报表已更新，请重新打开报表后再导出');
    }
    // 以文本写入已有工作簿构造器，不把单元格文本当作 Excel 公式。
    if(component.sheet){
      if(result.hasMore)throw new ReportExportTextError('自由格式表格需要完整结果，请改用后台导出');
      let bytes;
      try {
        bytes=buildExcelXlsx(sheetWorkbook(component.sheet,result.outputFieldIds??[],selected.map(f=>f.index),
          result.rows,result.title,component.printOptions,checkedExportText,result.cells));
      } catch(error) {
        throw new ReportExportTextError(error instanceof Error?error.message:'自由格式区域不可用');
      }
      downloadExcelXlsx(bytes,(result.title.replace(/[\/:*?"<>|]/g,'_')||'报表')+'.xlsx');
      exportTarget.value=undefined;
      message.success('已导出自由格式表格');
      return;
    }
    if (result.pivot || axes) {
      if (!axes || !result.pivot) throw new Error('报表已更新，请重新打开报表后再导出');
      const grid=pivotGrid(result.pivot,result.columns,result.formats,axes,undefined,component.formatRules,result.outputFieldIds);
      const fields=grid.headers[0]!.map((label,i)=>({key:String(i),label,type:'text' as const}));
      const bytes=buildExcelXlsx({fields,worksheetName:result.title,headerRows:grid.headers.map(row=>row.map(checkedExportText)),
        headerMerges:grid.merges,cellStyles:component.formatRules?.length?grid.paints:undefined,records:grid.body,getFieldHeader:field=>field.label,getFieldWidth:()=>18,
        formatCellValue:(field,row)=>checkedExportText(row[Number(field.key)]!)});
      downloadExcelXlsx(bytes, `${result.title.replace(/[\\/:*?"<>|]/g, '_') || '报表'}.xlsx`);
      message.success('已导出全部交叉表分组');
      return;
    }
    const fields = selected.map((field) => ({ key: `c${field.index}`, label: field.title, type: 'text' as const }));
    const records = result.rows.map((row) => Object.fromEntries(row.map((value, index) => [`c${index}`, value])));
    const cellStyles=component.formatRules?.length?result.rows.map(row=>{
      const paint=evaluateFormats(component.formatRules,result.outputFieldIds,row);
      return selected.map(c=>paint[c.index]);
    }):undefined;
    const bytes = buildExcelXlsx({ fields, records, cellStyles, worksheetName: result.title,
      getFieldHeader: (field) => checkedExportText(String(field.label ?? '')),
      formatCellValue: (field, record) => {
        const index = Number(field.key.slice(1));
        const value = record[field.key];
        return checkedExportText(formatReportNumber(value, result.formats[index]).text);
      },
    });
    downloadExcelXlsx(bytes, `${result.title.replace(/[\\/:*?"<>|]/g, '_') || '报表'}.xlsx`);
    exportTarget.value = undefined;
    message.success('报表导出成功');
  } catch (error) {
    const status=(error as {response?:{status?:number};status?:number})?.response?.status??(error as {status?:number})?.status;
    if(serial===exportGeneration&&status===403){runtime.value.restrict(component.id);exportTarget.value=undefined;exportFields.value=[];}
    if (serial === exportGeneration) message.error(error instanceof ReportExportTextError || error instanceof Error && error.message === '报表已更新，请重新打开报表后再导出'
      ? error.message : reportHint(error)??'发生服务器异常');
  } finally {
    if (serial === exportGeneration) exporting.value = false;
  }
}


// 条件或数据版本变化后，旧导出请求不得再次下载，即使条件随后恢复原值。
function refresh(parameters: Readonly<Record<string, string>>) {
  job.stop();
  exportGeneration += 1;
  exporting.value = false;
  exportTarget.value = undefined;
  void runtime.value.refresh(parameters);
}
const presetGeneration=ref(0);
const loadingPreset=ref(false);
const hasFilters=computed(()=>props.page.parameters.length>0 || props.page.components.some(
  c=>!c.queryOnly && !c.outputRestricted && c.type!=='DECORATION' && c.localParameters?.length,
));
function applyPreset(snapshot?:Snapshot) {
  const initialLoad=loadingPreset.value;
  const value=snapshot?resolvePreset(props.page,snapshot):undefined;
  discard();
  shortcuts.value={...snapshot?.dynamic};
  job.stop();cancelExport();showDetail.value=false;loadingPreset.value=false;
  if (value && !initialLoad && !state.value.linked && Object.keys(state.value.components).length) {
    const changes: Record<string,string> = {};
    for (const p of props.page.parameters) {
      const next = value.shared[p.key] ?? '';
      if (next !== (state.value.parameters[p.key] ?? '')) changes[p.key] = next;
    }
    for (const component of props.page.components) {
      for (const p of component.localParameters ?? []) {
        const next = value.locals[component.id]?.[p.key] ?? '';
        if (next !== (state.value.localParameters[component.id]?.[p.key] ?? '')) changes[p.key] = next;
      }
    }
    if (Object.keys(changes).length) void runtime.value.applyFilters(changes);
  } else void runtime.value.applyPreset(value);
}
const showDetail=ref(false);
const tabIndex=ref(0);
const surface=computed(()=>{
  const selected=tabSurface(props.page,tabIndex.value);
  const components=selected.components.filter(c=>!c.queryOnly);
  if (!props.page.styleDefaults?.hideRestrictedCharts) return {...selected,components};
  const visible=components.filter(c=>!c.outputRestricted && !state.value.components[c.id]?.restricted);
  return datasetPreviewPage(selected,visible.map(c=>({id:c.id,bindings:{}})));
});
const dashboardBusy=computed(()=>!!(dirty.value || loadingPreset.value || showDetail.value || state.value.linked || state.value.missingRequired || exportTarget.value || printJob.value || job.phase.value || Object.values(state.value.components).some(c=>c.loading||c.versionMismatch)));
function refreshDashboard(){
  if(!dashboardBusy.value)void runtime.value.refreshVisible(new Set(surface.value.components.map(c=>c.id)));
}
function previousLevel(){
  job.stop(); cancelExport();
  void runtime.value.previousLevel();
  showDetail.value=!!state.value.linked?.detail;
}
const detail=computed(()=>componentById.value[state.value.linked?.detail??'']);
function interact(id:string,row:unknown[]) {
  if(dirty.value)return void message.warning("筛选更新中，请稍后再试");
  if(!runtime.value.interact(id,row)) {
    message.warning('当前分组值为空、字段已切换或目标不可用，请重新选择');
    return;
  }
  job.stop();
  cancelExport();
  showDetail.value=!!state.value.linked?.detail;
}
function clearLinks() {
  job.stop();
  cancelExport();
  showDetail.value=false;
  void runtime.value.clearLinks();
}
function refreshComponent(id: string) {
  if(dirty.value)return applyFilters();
  exportGeneration += 1;
  exporting.value = false;
  exportTarget.value = undefined;
  void runtime.value.refreshComponent(id);
}
function change(key:string,value:string){
  // 一次提交父值与所有失效的子值，禁止短暂使用旧子项查询。
  if(value!==sharedValues.value[key])for(const child of resetChildren(key,props.page.filterLayout?.cascades))draft.value[child]='';
  stage(key,value,props.page.parameters.find(p=>p.key===key)?.type);
}
function rememberPeriod(key:string, period?:Period) {
  if (period) shortcuts.value[key]=period;
  else delete shortcuts.value[key];
}
function changeLocal(id:string,key:string,value:string,period?:Period){
  rememberPeriod(key,period);
  stage(key,value,componentById.value[id]?.localParameters?.find(p=>p.key===key)?.type);
}
function turnPage(...args:Parameters<typeof runtime.value.turn>){
  if(!dirty.value)void runtime.value.turn(...args);
  else message.warning('筛选更新中，请稍后再试');
}
function changeSort(id: string, sorting?: ReportSort) {
  if (dirty.value) return void message.warning('筛选更新中，请稍后再试');
  job.stop();
  exportGeneration += 1; exporting.value = false; exportTarget.value = undefined;
  void runtime.value.changeSort(id, sorting);
}
function changeSelection(id: string, selection: ReportFieldSelection) {
  if(dirty.value)return void message.warning('筛选更新中，请稍后再试');
  job.stop();
  exportGeneration += 1; exporting.value = false; exportTarget.value = undefined;
  void runtime.value.changeSelection(id, selection);
}
function setOrg(key: string, value: UserOrgSelectorModelValue) {
  change(key, typeof value === 'string' ? value : '');
}
function rangeValue(key: string): [string, string] | undefined {
  const values = sharedValues.value[key]?.split('/');
  return values?.length === 2 && values[0] && values[1] ? [values[0], values[1]] : undefined;
}
function setRange(key: string, value: unknown,period?:Period) {
  rememberPeriod(key,period);
  change(key, Array.isArray(value) && value.length === 2 && value.every((item) => typeof item === 'string' && item)
    ? `${value[0]}/${value[1]}` : '');
}
function pagePadding(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999 ? value : 12;
}
watch(
  () => [props.page, props.query, props.reader, props.contextKey, props.targetTenantId] as const,
  () => {
    exportGeneration += 1;
    exporting.value = false;
    exportTarget.value = undefined;
    job.stop();
    showDetail.value=false;
    tabIndex.value=0;
    runtime.value.dispose();
    runtime.value = createReportRuntime(props.page, props.query,props.reader);
    const defaults = Object.fromEntries(props.page.parameters
      .filter((parameter) => parameter.defaultValue || parameter.type === 'TIME_GRAIN')
      .map((parameter) => [parameter.key, parameter.defaultValue || 'DAY']));
    const initial = !initialized && props.initialContextKey === props.contextKey
      ? { ...defaults, ...props.initialParameters } : defaults;
    initialized = true;
    discard();
    shortcuts.value={};
    presetGeneration.value++;
    loadingPreset.value=!!props.favoriteKey && hasFilters.value;
    if(!loadingPreset.value)void runtime.value.refresh(initial);
  },
  { immediate: true },
);
onBeforeUnmount(() => { discard(); exportGeneration += 1; runtime.value.dispose(); });
</script>

<template>
  <ReportViewport v-if="simulation" :owner="simulationOwner" :source="simulationSource || '当前报表 · 真实数据'" @ready="screenTarget=$event" @close="closeScreen"/>
  <Teleport :to="screenTarget || 'body'" :disabled="!screenTarget">
  <ConfigProvider :get-popup-container="popupParent">
  <section
    :data-agent-exclude="page.agentRestricted !== false ? 'report-source-unverified' : undefined"
    :ref="bindRuntime"
    :class="{'report-screen-fit':fitScreen, 'inside-simulator':screenTarget}"
    :key="JSON.stringify([contextKey, targetTenantId])"
    class="report-runtime" :data-theme="page.dashboard?.theme"
    :style="{ height:fitScreen && !screenTarget ? available : undefined, ...reportBackground(page.background), padding: toDesignRem(pagePadding(page.background.padding)) }"
  >
    <div class="screen-tools" role="group" aria-label="报表操作">
      <button v-if="allowSimulation && !screenTarget" type="button" @click="simulation=true">真实数据模拟</button>
      <button v-if="page.parameters.length>filterCapacity && page.filterLayout?.flow!=='SCROLL'" :aria-expanded="expandedFilters" @click="expandedFilters=!expandedFilters">{{expandedFilters?'收起筛选':'展开筛选'}}</button>
      <slot name="actions"></slot>
      <Tooltip :title="fitScreen?'退出一屏':'一屏展示'" :trigger="['hover','focus']"><button type="button" class="report-tool" :aria-label="fitScreen?'退出一屏':'一屏展示'"
         :aria-pressed="fitScreen" @click="fitScreen=!fitScreen">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="fitScreen?'M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6':'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6'"/></svg>
      </button></Tooltip>
      <template v-if="canPrint && !loadingPreset">
        <Tooltip title="打印" :trigger="['hover','focus']"><button type="button" class="report-tool" aria-label="打印"  @click="openPrint()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1"/></svg>
        </button></Tooltip>
        <Tooltip title="导出 PDF" :trigger="['hover','focus']"><button type="button" class="report-tool" aria-label="导出 PDF"  @click="openPrint(undefined,true)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>
        </button></Tooltip>
      </template>
    <ReportPresets :active-periods="shortcuts" :pending="dirty" v-if="favoriteKey && hasFilters" :key="favoriteKey + presetGeneration" :code="favoriteKey" :page="page" :state="state" :apply="applyPreset" />
    </div>
    <ReportDashboardToolbar v-if="page.dashboard" :key="presetGeneration" :board="page.dashboard" :busy="dashboardBusy" :index="tabIndex" :allow-links="!!presetCode && !targetTenantId" @tab="tabIndex=$event" @refresh="refreshDashboard" />
    <template v-if="!loadingPreset">
    <div v-if="page.parameters.length" :key="String(!!screenTarget)" class="report-parameters" :class="{ 'is-scroll': page.filterLayout?.flow === 'SCROLL' }" :style="{ '--report-parameter-min-width': reportParameterMinWidth }">
      <label v-for="(parameter,index) in page.parameters" v-show="expandedFilters || parameter.required || index<filterCapacity || page.filterLayout?.flow==='SCROLL' " :key="parameter.key" :class="{ 'is-horizontal': page.filterLayout?.direction === 'HORIZONTAL' && page.filterLayout?.label !== 'PLACEHOLDER', 'is-range': parameter.type === 'DATE_RANGE' || parameter.type === 'DATETIME_RANGE' }">
        <span
          v-if="page.filterLayout?.label !== 'PLACEHOLDER' || parameter.type === 'TIME_GRAIN'"
          v-text="
            (parameter.title || parameter.key) +
            (parameter.required ? ' *' : '')
          "
        ></span>
        <UserOrgSelector
          v-if="parameter.type === 'ORGANIZATION'"
          :org-load-api="orgLoadApi"
          :load-on-initial-value="true"
          :model-value="sharedValues[parameter.key] || undefined"
          :selectable-types="['org']"
          :max-select-count="1"
          :placeholder="page.filterLayout?.label === 'PLACEHOLDER' ? (parameter.title || parameter.key) : undefined"
          :aria-label="parameter.title || parameter.key"
          value-mode="id"
          @update:model-value="setOrg(parameter.key, $event)"
        />
        <Radio.Group
          v-else-if="parameter.type === 'TIME_GRAIN'"
          :value="sharedValues[parameter.key] || 'DAY'"
          :options="parameter.choices || []"
          :aria-label="parameter.title || parameter.key"
          option-type="button"
          button-style="solid"
          @change="(event) => change(parameter.key, String(event.target.value))"
        />
        <Select
          v-bind="selectViewport.select"
          v-else-if="parameter.type === 'ENUM'"
          :value="sharedValues[parameter.key] || (page.filterLayout?.label === 'PLACEHOLDER' ? undefined : '')"
          :placeholder="page.filterLayout?.label === 'PLACEHOLDER' ? (parameter.title || parameter.key) : undefined"
          :options="[{ label: '全部', value: '' }, ...visibleChoices(parameter,page.filterLayout?.cascades,sharedValues)]"
          :aria-label="parameter.title || parameter.key"
          @change="(value) => change(parameter.key, String(value))"
        />
        <Select
          v-bind="selectViewport.select"
          v-else-if="parameter.type === 'BOOLEAN'"
          :value="sharedValues[parameter.key] || (page.filterLayout?.label === 'PLACEHOLDER' ? undefined : '')"
          :placeholder="page.filterLayout?.label === 'PLACEHOLDER' ? (parameter.title || parameter.key) : undefined"
          :aria-label="parameter.title || parameter.key"
          :options="[
            { label: '全部', value: '' },
            { label: '是', value: 'true' },
            { label: '否', value: 'false' },
          ]"
          @change="(value) => change(parameter.key, String(value))"
        />
        <ReportDateRange
          v-else-if="parameter.type === 'DATE_RANGE' || parameter.type === 'DATETIME_RANGE'"
          :value="rangeValue(parameter.key)"
          :show-time="parameter.type === 'DATETIME_RANGE'"
          :value-format="parameter.type === 'DATE_RANGE' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm:ss'"
          :style="{ minWidth: `${reportParameterMinimumWidthRem(parameter.type)}rem` }"
          :aria-label="parameter.title || parameter.key"
          :placeholder="page.filterLayout?.label === 'PLACEHOLDER' ? [`${parameter.title || parameter.key}开始`, `${parameter.title || parameter.key}结束`] : undefined"
          @change="(value,period) => setRange(parameter.key, value,period)"
        />
        <DatePicker
          v-else-if="parameter.type === 'DATE' || parameter.type === 'DATETIME'"
          :value="sharedValues[parameter.key] || undefined"
          :show-time="parameter.type === 'DATETIME'"
          :value-format="
            parameter.type === 'DATE' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm:ss'
          "
          :placeholder="
            page.filterLayout?.label === 'PLACEHOLDER' ? (parameter.title || parameter.key) : parameter.type === 'DATE' ? '请选择日期' : '请选择日期时间'
          "
          :aria-label="parameter.title || parameter.key"
          :style="{ minWidth: `${reportParameterMinimumWidthRem(parameter.type)}rem` }"
          @change="
            (value) =>
              change(parameter.key, typeof value === 'string' ? value : '')
          "
        />
        <Input
          v-else
          :type="parameter.type === 'NUMBER' ? 'number' : 'text'"
          :value="sharedValues[parameter.key] || ''"
          :maxlength="256"
          :placeholder="page.filterLayout?.label === 'PLACEHOLDER' ? (parameter.title || parameter.key) : undefined"
          :aria-label="parameter.title || parameter.key"
          @change="
            change(parameter.key, ($event.target as HTMLInputElement).value)
          "
        />
      </label>
      <div class="flex items-center gap-2">
        <Button class="report-refresh" @click="dirty?applyFilters():refresh(state.parameters)">查询</Button>
        <Button @click="applyPreset()">重置</Button>
      </div>
    </div>
    <Alert
      v-if="state.missingRequired"
      type="info"
      :message="'请选择必填条件后查看报表 · '+page.parameters.filter(p=>p.required&&!state.parameters[p.key]).map(p=>p.title||p.key).join('、')"
      show-icon
    />
    <div v-if="job.phase.value" role="status" class="bg-muted mb-3 flex flex-wrap items-center gap-3 rounded p-3">
      <strong>{{job.title.value}}</strong><span>{{job.phase.value==='failed' && job.hint.value || jobLabels[job.phase.value]}}</span>
      <template v-if="job.phase.value==='running' || job.phase.value==='packing'">
        <progress :value="job.progress.value" :max="job.total.value || 1" /> {{job.progress.value}} / {{job.total.value}} 条
        <Button @click="job.stop(false)">取消导出</Button>
      </template>
      <Button v-if="job.phase.value==='ready'" type="primary" @click="job.download()">下载工作簿</Button>
      <Button v-if="['failed','cancelled'].includes(job.phase.value)" @click="job.retry()">重新执行</Button>
      <Button v-if="!['running','packing'].includes(job.phase.value)" @click="job.stop()">清除</Button>
    </div>
    <div v-if="state.linked" class="bg-muted mb-2 flex flex-wrap items-center gap-3 rounded p-2" role="status">
      <strong>当前联动</strong><span>{{ componentById[state.linked.source]?.title }} · {{ state.linked.label }}</span>
      <Button v-if="detail" size="small" @click="showDetail=true">查看明细</Button>
      <Button size="small" @click="clearLinks">清除联动</Button>
    </div>
    <Modal v-if="detail" :open="showDetail" :title="'查看明细 · '+state.linked?.label" :footer="null" width="85%" @cancel="showDetail=false">
      <div v-if="state.history.length" class="mb-2 flex flex-wrap items-center gap-2">
        <Button size="small" @click="previousLevel">返回上一级</Button>
        <span v-for="(step,i) in state.history" :key="i">{{step.label}} ›</span>
        <span>{{state.linked?.label}}</span>
      </div>
      <ReportRuntimeCard :key="detail.id" @interact="interact" :printing="canPrint" @print="openPrint" @print-page="(id,value)=>state.pivotPages[id]=value" @pie-change="(id,value)=>state.pie[id]=value" :component="{...detail, localParameters:[],heightMode:'AUTO'}"
        :component-state="state.components[detail.id]" :local-values="localValues(detail.id)"
        layout="GRID" :missing-required="state.missingRequired" :export-enabled="!!exportComponent && !dirty"
        :paged="!!reader" @refresh="refreshComponent" @turn="turnPage" @cancel-query="runtime.cancel" @export="openExport"/>
    </Modal>
    <ReportSurface :components="surface.components" :layout="page.layout" :layout-rows="surface.layoutRows" :layout-defaults="page.styleDefaults?.layout">
      <template #default="{ componentId, position, bounded }">
          <ReportRuntimeCard :sorting="state.sorting[componentId]" @sort-change="changeSort" :simulated="!!screenTarget" :bounded="bounded" :style="position" :printing="canPrint" @print="openPrint" @print-page="(id,value)=>state.pivotPages[id]=value" @pie-change="(id,value)=>state.pie[id]=value" :restored-pivot="state.pivots[componentId]" @layout-change="(id,axes)=>state.pivots[id]=axes" :org-load-api="orgLoadApi" v-if="componentById[componentId]" :key="`${contextKey}:${componentId}`" :component="componentById[componentId]!" :spacing-defaults="page.styleDefaults?.chart" :component-state="state.components[componentId]" :local-values="localValues(componentId)" :selection="state.selections[componentId]" :layout="page.layout" :missing-required="state.missingRequired" :export-enabled="!!exportComponent && !dirty && runtime.canQuery(componentId)" @refresh="refreshComponent" :paged="!!reader" :diagnostics="reader?.diagnostics" @turn="turnPage" @cancel-query="runtime.cancel" @interact="interact" @export="openExport" @local-change="(key, value) => changeLocal(componentId, key, value)" @selection-change="(value) => changeSelection(componentId, value)" />
      </template>
    </ReportSurface>
    <PrintPanel v-if="printJob && reader" v-bind="printJob" :page="page" :reader="reader" :user="printUser||''" :org="printOrg||''" :org-id="printOrgId" :code="presetCode?.replace('report.filters.v1.','report.print.v1.')" @close="printJob=undefined"/>
    <Modal width="32.5rem" :open="Boolean(exportTarget)" title="选择导出字段" ok-text="导出"
      :confirm-loading="exporting" @ok="exportReport()" @cancel="cancelExport">
      <p>按当前筛选条件导出，最多 5000 条。</p>
      <div v-if="reader && page.snapshotId" class="mb-3 flex items-center gap-2">
        <Button v-if="!exportTarget || runtime.canQuery(exportTarget.id)" :disabled="exporting || !exportFields.some(c=>c.selected) || ['running','packing','checking'].includes(job.phase.value)" @click="backgroundExport">后台导出</Button>
        <small>每批 500 条，最多 10 万行或 60 万个单元格。请保持本页打开，修改筛选会清除任务。</small>
      </div>
      <div v-for="(field, index) in exportFields" :key="field.index" class="report-export-field">
        <Checkbox v-model:checked="field.selected">{{ field.title }}</Checkbox>
        <span>
          <Tooltip :title="`上移${field.title}`" :trigger="['hover','focus']"><Button size="small" :disabled="index === 0" :aria-label="`上移${field.title}`" @click="moveExportField(index, -1)">↑</Button></Tooltip>
          <Tooltip :title="`下移${field.title}`" :trigger="['hover','focus']"><Button size="small" :disabled="index === exportFields.length - 1" :aria-label="`下移${field.title}`" @click="moveExportField(index, 1)">↓</Button></Tooltip>
        </span>
      </div>
    </Modal>
    </template>
  </section>
  </ConfigProvider>
  </Teleport>
</template>

<style scoped>
.report-runtime[data-theme="NIGHT"] {
  --card: 222 42% 17%; --background: 223 46% 11%; --foreground: 213 60% 94%; --card-foreground: 213 60% 94%; --border: 221 32% 34%; --muted: 222 38% 23%; --muted-foreground: 216 32% 78%;
  color: hsl(var(--foreground)); background:linear-gradient(135deg,#101729,#192d4b) !important;
}
.report-runtime[data-theme="OCEAN"] {
  --card: 0 0% 100%; --background: 188 55% 95%; --foreground: 210 54% 18%; --card-foreground: 210 54% 18%; --border: 193 42% 78%;
  color:hsl(var(--foreground)); background:linear-gradient(135deg,#eafafa,#c6e5f7) !important;
}
.report-runtime {
  min-height: 100%;
  padding: 0.75rem;
  background-size: cover;
  background-position: center;
}
.report-parameters {
  --report-parameter-min-width: 14rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: end;
  margin-bottom: 1.25rem;
  padding: 1rem;
  border: 1px solid hsl(var(--border));
  border-radius: var(--radius);
  background: hsl(var(--card));
}
.report-parameters.is-scroll { flex-wrap: nowrap; overflow-x: auto; }
.report-parameters.is-scroll > * { flex-shrink: 0; }
.report-parameters.is-scroll label.is-range { min-width: var(--report-parameter-min-width); }
.report-parameters label {
  display: flex;
  flex-direction: column;
  gap: 0.3125rem;
  min-width: 10rem;
}
.report-parameters label.is-horizontal { flex-direction: row; align-items: center; }
.report-refresh {
  margin-left: auto;
}
.report-export-field { display: flex; justify-content: space-between; align-items: center; padding: 0.25rem 0; }
@media (max-width: 43.75rem) {
  .report-runtime { padding: 1rem; }
}
.screen-tools {display:flex;align-items:center;justify-content:flex-end;gap:.375rem;flex-wrap:wrap;margin-bottom:.5rem}
.screen-tools :deep(.report-tool) {
  display:inline-grid;place-items:center;width:2rem;height:2rem;flex:none;
  background:hsl(var(--background));color:hsl(var(--foreground));border:1px solid hsl(var(--border));border-radius:.4rem;
}
.screen-tools :deep(.report-tool svg) {width:1rem;height:1rem;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}
.screen-tools :deep(.report-tool:is(:hover,:focus-visible,[aria-pressed=true],[aria-expanded=true])) {color:hsl(var(--primary));border-color:currentColor}
.report-parameters :deep(button){max-width:100%;white-space:normal;overflow-wrap:anywhere;height:auto}
.report-parameters:not(.is-scroll){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,var(--report-parameter-min-width)),1fr))}
.report-parameters:not(.is-scroll) label{min-width:0;max-width:100%;flex-wrap:wrap;overflow-wrap:anywhere}
.report-parameters:not(.is-scroll) label :deep(> *){max-width:100%;min-width:0}
.report-runtime.report-screen-fit{display:flex;flex-direction:column;min-height:0;height:100%;max-height:var(--admin-interface-viewport-height,100dvh);overflow:auto;gap:.4rem}
.report-runtime.report-screen-fit.inside-simulator{height:var(--admin-interface-viewport-height,100dvh)}
.report-screen-fit > *{flex-shrink:0}
.report-screen-fit .report-parameters{max-height:30%;overflow:auto;margin-bottom:0}
</style>
