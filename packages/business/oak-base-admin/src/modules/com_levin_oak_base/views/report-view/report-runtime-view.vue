<script setup lang="ts">
import { toDesignRem } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { gridHeight } from '../report-center/report-size';
import type { UserOrgSelectorModelValue } from '@levin/admin-framework';

import type { ReportReader, ReportFieldSelection, ReportRuntimePage, ReportRuntimeQuery } from './report-runtime';

import { computed, defineAsyncComponent, onBeforeUnmount, ref, shallowRef, watch } from 'vue';

import { UserOrgSelector } from '@levin/admin-framework';
import { getCrudOrgLoadApi } from '@levin/admin-framework/framework-commons/shared/crud-org-selector';
import { buildExcelXlsx, downloadExcelXlsx } from '@levin/admin-framework/framework-commons/shared/crud-file-export';
import {
  Alert,
  Button,
  Checkbox,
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
import ReportPresets from './report-presets.vue';
import type { Snapshot } from './report-presets';
import { resolvePreset } from './report-presets';
import ReportRuntimeCard from './report-runtime-card.vue';
import ReportLayoutBranch from './report-layout-branch.vue';
import { formatReportNumber } from './report-number-format';
import { createReportRuntime } from './report-runtime';

const props = defineProps<{
  contextKey: string;
  printUser?:string;
  printOrg?:string;
  printOrgId?:string;
  presetCode?:string;
  targetTenantId?: string;
  page: ReportRuntimePage;
  query: ReportRuntimeQuery;
  reader?:ReportReader;
  initialParameters?: Readonly<Record<string, string>>;
  initialContextKey?: string;
  exportComponent?: (componentId: string, parameters: Readonly<Record<string, string>>, selection?: ReportFieldSelection) => Promise<{
    pivot?: PivotData;
    title: string; columns: string[]; outputFieldIds?: null | string[];
    snapshotId?: string;
    formats: NonNullable<ReportRuntimePage['components'][number]['formats']>;
    rows: unknown[][];
  }>;
}>();

// 预览使用已加载版本绑定的目标租户，普通菜单仍由选择器获取当前主体授权树。
const orgLoadApi = computed(() => props.targetTenantId
  ? getCrudOrgLoadApi({ key: 'orgId', label: '组织' }, props.targetTenantId) : undefined);
const runtime = shallowRef(createReportRuntime(props.page, props.query,props.reader));
const state = computed(() => runtime.value.state);
const draft=ref<Record<string,string>>({});
const dirty=computed(()=>Object.keys(draft.value).length>0);
const personalMode=ref<'AUTO'|'MANUAL'>();
const manual=computed(()=>(personalMode.value??props.page.filterLayout?.queryMode)==='MANUAL');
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
  if(!manual.value){
    if(type==='TEXT'||type==='NUMBER')delay=setTimeout(applyFilters,500);
    else applyFilters();
  }
}
watch(manual,enabled=>{clearTimeout(delay);if(!enabled&&dirty.value)applyFilters();});
const PrintPanel=defineAsyncComponent(()=>import('./printing/print-panel.vue'));
const printJob=shallowRef<{sources:import('./printing/print-types').PrintSource[];target?:string;pdf:boolean}>();
const canPrint=computed(()=>!dirty.value&&!!props.reader && !!props.exportComponent && !!props.page.snapshotId && !state.value.missingRequired);
function openPrint(target?:string,pdf=false) {
 if(!canPrint.value)return;
 const sources=props.page.components.map(component=>{
 const id=component.id;
 const selection=state.value.selections[id];
 const choices=[...component.chartSelection?.dimensions??[],...component.chartSelection?.metrics??[]];
 const selected=selection?[...selection.dimensions,...selection.metrics].map(key=>choices.find(c=>c.id===key)!):undefined;
 const shown=selected?{...component,columns:selected.map(f=>f.title),formats:selected.map(f=>f.format),outputFieldIds:selected.map(f=>f.id)}:component;
 const status=state.value.components[id];
 const result=component.type==='DECORATION'?{rows:[],hasMore:false}:!status?.loading&&!component.outputRestricted?status?.result:undefined;
 return {component:shown,selection,params:runtime.value.componentParameters(component),axes:state.value.pivots[id],pie:state.value.pie[id],pivotPage:state.value.pivotPages[id],
 result:result?{rows:[],hasMore:result.hasMore,stats:result.stats,pivot:result.pivot}:undefined};
 });
 printJob.value=JSON.parse(JSON.stringify({sources,target,pdf}));
}
watch(()=>[props.page,props.contextKey,props.reader,state.value.parameters,state.value.localParameters,state.value.selections],()=>{printJob.value=undefined;},{deep:true});
const componentById = computed(() => Object.fromEntries(props.page.components.map((component) => [component.id, component])));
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
  if(!props.reader||!props.page.snapshotId||!component||!columns.length)return;
  const input={componentId:component.id,parameters:runtime.value.componentParameters(component),selection:state.value.selections[component.id]};
  void job.start({reader:props.reader,component:JSON.parse(JSON.stringify(component)),columns,input,version:props.page.snapshotId});
  exportTarget.value=undefined;
}


function openExport(component: ReportRuntimePage['components'][number], axes?:PivotAxes) {
  if (dirty.value || !props.exportComponent || component.outputRestricted || state.value.missingRequired || state.value.components[component.id]?.missingRequired) return;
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
  if (!component || !props.exportComponent || exporting.value) return;
  if (!selected.length) return void message.warning('请选择至少一个导出字段');
  const parameters = runtime.value.componentParameters(component);
  const snapshot = JSON.stringify(parameters);
  const serial = exportGeneration;
  exporting.value = true;
  try {
    const selection = state.value.selections[component.id];
    const send = props.exportComponent;
    const current = () => serial === exportGeneration && snapshot === JSON.stringify(runtime.value.componentParameters(component));
    const result = await runtime.value.schedule(component.serialQuery === true, current, () =>
      selection ? send(component.id, parameters, selection) : send(component.id, parameters));
    if (!current() || !result) return;
    if (props.page.snapshotId && result.snapshotId !== props.page.snapshotId) throw new Error('报表已更新，请重新打开报表后再导出');
    if ((component.outputFieldIds != null && JSON.stringify(result.outputFieldIds) !== JSON.stringify(component.outputFieldIds))
      || JSON.stringify(result.columns) !== JSON.stringify(component.columns)
      || result.rows.some((row) => !Array.isArray(row) || row.length !== result.columns.length)) {
      throw new Error('报表已更新，请重新打开报表后再导出');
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
    if (serial === exportGeneration) message.error(error instanceof ReportExportTextError || error instanceof Error && error.message === '报表已更新，请重新打开报表后再导出'
      ? error.message : reportHint(error)??'发生服务器异常');
  } finally {
    if (serial === exportGeneration) exporting.value = false;
  }
}
const height = computed(() =>
  Math.max(
    240,
    ...props.page.components.map(
      (component) => component.position.y + component.position.height,
    ),
  ),
);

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
function applyPreset(snapshot?:Snapshot) {
  const value=snapshot?resolvePreset(props.page,snapshot):undefined;
  discard();
  job.stop();cancelExport();showDetail.value=false;loadingPreset.value=false;
  void runtime.value.applyPreset(value);
}
const showDetail=ref(false);
const detail=computed(()=>componentById.value[state.value.linked?.detail??'']);
function interact(id:string,row:unknown[]) {
  if(dirty.value)return void message.warning("请先应用筛选条件");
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
  stage(key,value,props.page.parameters.find(p=>p.key===key)?.type);
}
function changeLocal(id:string,key:string,value:string){
  stage(key,value,componentById.value[id]?.localParameters?.find(p=>p.key===key)?.type);
}
function turnPage(...args:Parameters<typeof runtime.value.turn>){
  if(!dirty.value)void runtime.value.turn(...args);
  else message.warning('请先应用筛选条件');
}
function changeSelection(id: string, selection: ReportFieldSelection) {
  if(dirty.value)return void message.warning('请先应用筛选条件');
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
function setRange(key: string, value: unknown) {
  change(key, Array.isArray(value) && value.length === 2 && value.every((item) => typeof item === 'string' && item)
    ? `${value[0]}/${value[1]}` : '');
}
function pagePadding(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999 ? value : 12;
}
function position(component: ReportRuntimePage['components'][number]) {
  const { x, y, width, height: h } = component.position;
  return props.page.layout === 'GRID'
    ? {
        gridColumn: `${x + 1} / span ${width}`,
        gridRow: `${y + 1} / span ${h}`,
        // 窄屏会变为纵向排列，保持与桌面网格一致的从上到下、从左到右顺序。
        order: y * 12 + x,
        ...(component.heightMode === 'FIXED' ? { maxHeight: gridHeight(h, component.type) } : {}),
      }
    : {
        position: 'absolute' as const,
        left: `${x}px`,
        top: `${y}px`,
        width: `${width}px`,
        height: `${h}px`,
      };
}

// 旧坐标只有在行间没有重叠且全部自适应时才可安全按内容收缩。
const legacyAutoRows = computed(() => {
  if (props.page.layout !== 'GRID' || props.page.layoutRows?.length || props.page.components.some((item) => item.heightMode === 'FIXED')) return undefined;
  const grouped = new Map<number, ReportRuntimePage['components']>();
  for (const component of props.page.components) {
    const row = grouped.get(component.position.y) || [];
    row.push(component);
    grouped.set(component.position.y, row);
  }
  const rows = [...grouped.entries()].sort(([a], [b]) => a - b);
  if (rows.some(([y, row], index) => index + 1 < rows.length && row.some((item) => y + item.position.height > rows[index + 1]![0]))) return undefined;
  if (rows.some(([, row]) => {
    const sorted = row.toSorted((a, b) => a.position.x - b.position.x);
    return sorted.some((item, index) => index + 1 < sorted.length && item.position.x + item.position.width > sorted[index + 1]!.position.x);
  })) return undefined;
  return rows.map(([y, row]) => ({ y, components: row.toSorted((a, b) => a.position.x - b.position.x) }));
});

watch(
  () => [props.page, props.query, props.reader, props.contextKey, props.targetTenantId] as const,
  () => {
    exportGeneration += 1;
    exporting.value = false;
    exportTarget.value = undefined;
    job.stop();
    showDetail.value=false;
    runtime.value.dispose();
    runtime.value = createReportRuntime(props.page, props.query,props.reader);
    const defaults = Object.fromEntries(props.page.parameters
      .filter((parameter) => parameter.defaultValue || parameter.type === 'TIME_GRAIN')
      .map((parameter) => [parameter.key, parameter.defaultValue || 'DAY']));
    const initial = !initialized && props.initialContextKey === props.contextKey
      ? { ...defaults, ...props.initialParameters } : defaults;
    initialized = true;
    discard(); personalMode.value=undefined;
    presetGeneration.value++;
    loadingPreset.value=!!props.presetCode;
    if(!props.presetCode)void runtime.value.refresh(initial);
  },
  { immediate: true },
);
onBeforeUnmount(() => { discard(); exportGeneration += 1; runtime.value.dispose(); });
</script>

<template>
  <section
    :key="JSON.stringify([contextKey, targetTenantId])"
    class="report-runtime"
    :style="{ ...reportBackground(page.background), padding: toDesignRem(pagePadding(page.background.padding)) }"
  >
    <ReportPresets @mode="personalMode=$event" :pending="dirty" v-if="presetCode" :key="presetGeneration" :code="presetCode" :page="page" :state="state" :apply="applyPreset" />
    <template v-if="!loadingPreset">
    <div v-if="manual||dirty" class="flex items-center gap-2 py-2">
      <Button type="primary" data-apply-filters :disabled="!dirty" @click="applyFilters">应用筛选</Button>
      <Button v-if="dirty" @click="discard">撤销修改</Button>
      <span v-if="dirty" role="status">筛选待应用，当前仍显示上次结果</span>
    </div>
    <div v-if="page.parameters.length" class="report-parameters" :class="{ 'is-scroll': page.filterLayout?.flow === 'SCROLL' }">
      <label v-for="parameter in page.parameters" :key="parameter.key" :class="{ 'is-horizontal': page.filterLayout?.direction === 'HORIZONTAL' && page.filterLayout?.label !== 'PLACEHOLDER' }">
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
          v-else-if="parameter.type === 'ENUM'"
          :value="sharedValues[parameter.key] || (page.filterLayout?.label === 'PLACEHOLDER' ? undefined : '')"
          :placeholder="page.filterLayout?.label === 'PLACEHOLDER' ? (parameter.title || parameter.key) : undefined"
          :options="[{ label: '全部', value: '' }, ...(parameter.choices || [])]"
          :aria-label="parameter.title || parameter.key"
          @change="(value) => change(parameter.key, String(value))"
        />
        <Select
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
        <DatePicker.RangePicker
          v-else-if="parameter.type === 'DATE_RANGE' || parameter.type === 'DATETIME_RANGE'"
          :value="rangeValue(parameter.key)"
          :show-time="parameter.type === 'DATETIME_RANGE'"
          :value-format="parameter.type === 'DATE_RANGE' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm:ss'"
          :aria-label="parameter.title || parameter.key"
          :placeholder="page.filterLayout?.label === 'PLACEHOLDER' ? [`${parameter.title || parameter.key}开始`, `${parameter.title || parameter.key}结束`] : undefined"
          @change="(value) => setRange(parameter.key, value)"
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
      <Button class="report-refresh" @click="dirty?applyFilters():refresh(state.parameters)">
        刷新
      </Button>
      <template v-if="canPrint"><Button @click="openPrint()">打印</Button><Button @click="openPrint(undefined,true)">导出 PDF</Button></template><slot name="actions"></slot>
    </div>
    <div v-else class="report-actions"><template v-if="canPrint"><Button @click="openPrint()">打印</Button><Button @click="openPrint(undefined,true)">导出 PDF</Button></template><slot name="actions"></slot></div>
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
      <ReportRuntimeCard :printing="canPrint" @print="openPrint" @print-page="(id,value)=>state.pivotPages[id]=value" @pie-change="(id,value)=>state.pie[id]=value" :component="{...detail, interactions:[], localParameters:[],heightMode:'AUTO'}"
        :component-state="state.components[detail.id]" :local-values="localValues(detail.id)"
        layout="GRID" :missing-required="state.missingRequired" :export-enabled="!!exportComponent && !dirty"
        :paged="!!reader" @refresh="refreshComponent" @turn="turnPage" @cancel-query="runtime.cancel" @export="openExport"/>
    </Modal>
    <div v-if="page.layoutRows?.length" class="report-layout-tree">
      <ReportLayoutBranch v-for="row in page.layoutRows" :key="row.type === 'CHART' ? row.componentId : row.id" :node="row" :layout-defaults="page.styleDefaults?.layout">
        <template #chart="{ componentId }">
          <ReportRuntimeCard :printing="canPrint" @print="openPrint" @print-page="(id,value)=>state.pivotPages[id]=value" @pie-change="(id,value)=>state.pie[id]=value" :restored-pivot="state.pivots[componentId]" @layout-change="(id,axes)=>state.pivots[id]=axes" :org-load-api="orgLoadApi" v-if="componentById[componentId]" :key="`${contextKey}:${componentId}`" :component="componentById[componentId]!" :spacing-defaults="page.styleDefaults?.chart" :component-state="state.components[componentId]" :local-values="localValues(componentId)" :selection="state.selections[componentId]" :layout="page.layout" :missing-required="state.missingRequired" :export-enabled="!!exportComponent && !dirty" @refresh="refreshComponent" :paged="!!reader" :diagnostics="reader?.diagnostics" @turn="turnPage" @cancel-query="runtime.cancel" @interact="interact" @export="openExport" @local-change="(key, value) => changeLocal(componentId, key, value)" @selection-change="(value) => changeSelection(componentId, value)" />
        </template>
      </ReportLayoutBranch>
    </div>
    <div v-else-if="legacyAutoRows" class="report-legacy-rows">
      <div v-for="row in legacyAutoRows" :key="row.y" class="report-legacy-row">
        <ReportRuntimeCard :printing="canPrint" @print="openPrint" @print-page="(id,value)=>state.pivotPages[id]=value" @pie-change="(id,value)=>state.pie[id]=value" :restored-pivot="state.pivots[component.id]" @layout-change="(id,axes)=>state.pivots[id]=axes" :org-load-api="orgLoadApi" v-for="component in row.components" :key="`${contextKey}:${component.id}`" :component="component" :spacing-defaults="page.styleDefaults?.chart" :component-state="state.components[component.id]" :local-values="localValues(component.id)" :selection="state.selections[component.id]" :layout="page.layout" :missing-required="state.missingRequired" :export-enabled="!!exportComponent && !dirty" :style="{ gridColumn: `${component.position.x + 1} / span ${component.position.width}` }" @refresh="refreshComponent" :paged="!!reader" :diagnostics="reader?.diagnostics" @turn="turnPage" @cancel-query="runtime.cancel" @interact="interact" @export="openExport" @local-change="(key, value) => changeLocal(component.id, key, value)" @selection-change="(value) => changeSelection(component.id, value)" />
      </div>
    </div>
    <div v-else class="report-layout" :class="page.layout === 'GRID' ? 'report-grid' : 'report-canvas'" :style="page.layout === 'CANVAS' ? { minHeight: `${height}px` } : undefined">
      <ReportRuntimeCard :printing="canPrint" @print="openPrint" @print-page="(id,value)=>state.pivotPages[id]=value" @pie-change="(id,value)=>state.pie[id]=value" :restored-pivot="state.pivots[component.id]" @layout-change="(id,axes)=>state.pivots[id]=axes" :org-load-api="orgLoadApi" v-for="component in page.components" :key="`${contextKey}:${component.id}`" :component="component" :spacing-defaults="page.styleDefaults?.chart" :component-state="state.components[component.id]" :local-values="localValues(component.id)" :selection="state.selections[component.id]" :layout="page.layout" :missing-required="state.missingRequired" :export-enabled="!!exportComponent && !dirty" :style="position(component)" @refresh="refreshComponent" :paged="!!reader" :diagnostics="reader?.diagnostics" @turn="turnPage" @cancel-query="runtime.cancel" @interact="interact" @export="openExport" @local-change="(key, value) => changeLocal(component.id, key, value)" @selection-change="(value) => changeSelection(component.id, value)" />
    </div>
    <PrintPanel v-if="printJob && reader" v-bind="printJob" :page="page" :reader="reader" :user="printUser||''" :org="printOrg||''" :org-id="printOrgId" :code="presetCode?.replace('report.filters.v1.','report.print.v1.')" @close="printJob=undefined"/>
    <Modal :open="Boolean(exportTarget)" title="选择导出字段" ok-text="导出"
      :confirm-loading="exporting" @ok="exportReport()" @cancel="cancelExport">
      <p>按当前筛选条件导出，最多 5000 条。</p>
      <div v-if="reader && page.snapshotId" class="mb-3 flex items-center gap-2">
        <Button :disabled="exporting || !exportFields.some(c=>c.selected) || ['running','packing','checking'].includes(job.phase.value)" @click="backgroundExport">后台导出</Button>
        <small>每批 500 条，最多 10 万行或 60 万个单元格。请保持本页打开，修改筛选会清除任务。</small>
      </div>
      <div v-for="(field, index) in exportFields" :key="field.index" class="report-export-field">
        <Checkbox v-model:checked="field.selected">{{ field.title }}</Checkbox>
        <span>
          <Button size="small" :disabled="index === 0" :aria-label="`上移${field.title}`" @click="moveExportField(index, -1)">↑</Button>
          <Button size="small" :disabled="index === exportFields.length - 1" :aria-label="`下移${field.title}`" @click="moveExportField(index, 1)">↓</Button>
        </span>
      </div>
    </Modal>
    </template>
  </section>
</template>

<style scoped>
.report-runtime {
  min-height: 100%;
  padding: 0.75rem;
  background-size: cover;
  background-position: center;
}
.report-parameters {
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
.report-actions:empty { display: none; }
.report-actions:not(:empty) { display: flex; justify-content: flex-end; margin-bottom: 0.75rem; }
.report-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-auto-rows: minmax(2.5rem, auto);
  gap: 0.75rem;
}
/* 桌面按坐标跨行定位时不拉伸自适应卡片；窄屏纵向排列时恢复铺满行宽。 */
.report-grid > :deep(.report-card-auto) { align-self: start; }
.report-canvas {
  position: relative;
  overflow: auto;
}
.report-export-field { display: flex; justify-content: space-between; align-items: center; padding: 0.25rem 0; }
.report-layout-tree { display: flex; flex-direction: column; gap: 0.75rem; }
.report-legacy-rows { display: flex; flex-direction: column; gap: 0.75rem; }
.report-legacy-row { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); align-items: start; gap: 0.75rem; }
@media (max-width: 700px) {
  .report-runtime {
    padding: 1rem;
  }
  .report-grid {
    display: flex;
    flex-direction: column;
  }
  .report-grid > :deep(.report-card-auto) { align-self: stretch; }
  .report-legacy-row { display: flex; flex-direction: column; align-items: stretch; }
}
</style>
