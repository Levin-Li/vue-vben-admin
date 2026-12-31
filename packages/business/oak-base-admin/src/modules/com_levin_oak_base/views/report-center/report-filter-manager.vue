<script setup lang="ts">
import type { ReportPageDesign, ReportParameter, ReportSourceCatalog } from '../../api/report-definition-management-service';
import type { DatasetParameterChoice } from './report-filter-bindings';
import ReportCascadeEditor from './report-cascade-editor.vue';
import { computed, ref } from 'vue';
import { Button, Checkbox, DatePicker, Input, message, Modal, Popconfirm, Select, Switch, Tooltip } from 'ant-design-vue';
import { IconifyIcon } from '@vben/runtime/icons';
import {queryPopupContainer} from './report-query-validation';
import { expressionParameters } from './report-query-expression';
import { filterCatalogOption } from './report-projection';
import { isExternalReportDataSource } from './report-source-kind';
import { addParameter } from './report-design';
import { acceptsParameter, bindDatasetParameter, boundPageParameter, datasetParameterChoices } from './report-filter-bindings';
import { isReportTextContext, reportTextContextOptions } from './report-context-options';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const props = defineProps<{ design: ReportPageDesign; catalog: ReportSourceCatalog; catalogForDataset?: (dataset: ReportPageDesign['datasets'][number]) => ReportSourceCatalog; disabled?: boolean }>();
function setFilterLayout(key: 'label' | 'direction' | 'flow', value: string) {
  if (props.disabled) return;
  const layout: NonNullable<ReportPageDesign['filterLayout']> = props.design.filterLayout || { label: 'TITLE', direction: 'VERTICAL' };
  if (key === 'label' && (value === 'TITLE' || value === 'PLACEHOLDER')) layout.label = value;
  if (key === 'direction' && (value === 'VERTICAL' || value === 'HORIZONTAL')) layout.direction = value;
  if (key === 'flow' && (value === 'WRAP' || value === 'SCROLL')) layout.flow = value;
  props.design.filterLayout = layout;
}
const fieldKeys = ref<string[]>([]);
// 明确选择可筛选的业务字段；绝不把固定身份条件转换为页面参数。
const availableFields = computed(()=>props.design.datasets.flatMap(dataset=>{
  if(dataset.sharedDatasetId || dataset.filterMatch==='ANY') return [];
  const catalog=props.catalogForDataset?.(dataset)??props.catalog;
  const source=(catalog.conditionSources??catalog.sources).find(s=>s.id===dataset.root);
  return (source?.fields??[]).filter(f=>['DATE','DATETIME','STRING'].includes(f.type))
    .map(field=>({dataset,field,value:JSON.stringify([dataset.id,field.id]),label:(dataset.title||dataset.id)+' / '+field.title}));
}));
function addFieldFilter(){
  const selected=availableFields.value.filter(o=>fieldKeys.value.includes(o.value));
  const first=selected[0];
  if(props.disabled || !first || atLimit.value || selected.length!==fieldKeys.value.length) return;
  if(new Set(selected.map(o=>o.dataset.id)).size!==selected.length || selected.some(o=>o.field.type!==first.field.type))
    return void message.warning('同一筛选请在每份数据集中选择一个同类型字段');
  const range=first.field.type!=='STRING';
  const sides = range ? ['START','END'] as const : [undefined] as const;
  if(selected.some(o=>o.dataset.filters.length+sides.length>64)) return void message.warning('筛选条件数量已达上限');
  const parameter=addParameter(props.design);
  parameter.type=first.field.type==='DATE'?'DATE_RANGE':range?'DATETIME_RANGE':'TEXT';
  parameter.title=first.field.title.slice(0,128);
  for(const {dataset,field} of selected){
    for(const boundary of sides){
      let i=1;
      const used=datasetParameterChoices(dataset,props.catalogForDataset?.(dataset)??props.catalog);
      while(used.some(c=>c.localKey==='filter'+i) || dataset.filters.some(f=>f.parameter==='filter'+i) ||
        props.design.components.some(c=>c.dataset===dataset.id && 'filter'+i in c.bindings)) i++;
      const localKey='filter'+i;
      dataset.filters.push({source:dataset.root,name:field.id,parameter:localKey,boundary,
        operator:boundary==='START'?'GE':boundary==='END'?'LE':isExternalReportDataSource(dataset.dataSourceId)?'EQ':'CONTAINS'});
      bindDatasetParameter(props.design,{localKey,datasetId:dataset.id,type:parameter.type,label:field.title,boundary},parameter,true);
    }
  }
  fieldKeys.value=[];
}
const selecting = ref(false);
const selectedKey = ref<string>();
const chosen = ref<string[]>([]);
const choices = computed(() => props.design.datasets.flatMap((dataset) => datasetParameterChoices(dataset, props.catalogForDataset?.(dataset) || props.catalog)));
const pageParameters = computed(() => props.design.parameters.filter((item) => !item.owner));
const selectedParameter = computed(() => pageParameters.value.find((item) => item.key === selectedKey.value));
const typeLabels: Record<string, string> = { TEXT: '文本', NUMBER: '数值', DATE: '日期', DATE_RANGE: '日期范围', DATETIME: '日期时间', DATETIME_RANGE: '日期时间范围', BOOLEAN: '是 / 否', ORGANIZATION: '组织', ENUM: '选项', TIME_GRAIN: '统计周期' };
const defaultOptions = (type: string) => type === 'TEXT'
  ? [{ label: '无默认值', value: '' }, ...reportTextContextOptions, { label: '当前组织 ID', value: 'CURRENT_ORG_ID' }]
  : type === 'ORGANIZATION' ? [{ label: '无默认值', value: '' }, { label: '当前组织', value: 'CURRENT_ORG_ID' }] : [];
function setDefault(parameter: ReportParameter, value: string) {
  if (props.disabled) return;
  if (!value) delete parameter.defaultContext;
  else if (isReportTextContext(value) || value === 'CURRENT_ORG_ID') parameter.defaultContext = value;
}
const choiceId = (item: DatasetParameterChoice) => `${item.datasetId}:${item.localKey}`;
const selectedOptions = computed(() => choices.value.filter((item) => chosen.value.includes(choiceId(item))));
const useOrganization = ref(false);
const atLimit = computed(() => props.design.parameters.length >= 32);
const sourceId = (item: DatasetParameterChoice) => props.design.datasets.find(dataset => dataset.id === item.datasetId)?.dataSourceId;
const externalText = (item: DatasetParameterChoice) => item.type === 'TEXT' && acceptsParameter(sourceId(item), item.type, 'ORGANIZATION');
const canChooseOrganization = computed(() => !selectedKey.value && selectedOptions.value.length > 0 && selectedOptions.value.every(externalText));
function bindingType(items: DatasetParameterChoice[]) {
  if (selectedParameter.value) return selectedParameter.value.type;
  if (items.some(item => item.type === 'ORGANIZATION') || (useOrganization.value && items.some(externalText))) return 'ORGANIZATION';
  return items[0]?.type;
}
function compatible(items: DatasetParameterChoice[]) {
  const type = bindingType(items);
  return !!type && items.every(item => acceptsParameter(sourceId(item), item.type, type)
    && (type !== 'ENUM' || item.enumKey === items[0]?.enumKey));
}
function choiceLabel(choice: DatasetParameterChoice) {
  return choices.value.some(other => other.datasetId === choice.datasetId && other.localKey !== choice.localKey && other.label === choice.label)
    ? choice.label + ' · ' + choice.localKey : choice.label;
}
const label = (id: string) => props.design.datasets.find((item) => item.id === id)?.title || id;
function count(parameter: ReportParameter) { return choices.value.filter((item) => boundPageParameter(props.design, item) === parameter.key).length+props.design.datasets.filter(dataset=>expressionParameters(dataset).includes(parameter.key)).length; }
function createPageVariable(){if(props.disabled||atLimit.value)return;const parameter=addParameter(props.design);parameter.title='页面变量';}
function changeVariableType(parameter:ReportParameter,type:ReportParameter['type']){if(props.disabled||isBound(parameter))return;parameter.type=type;parameter.required=type==='TIME_GRAIN';delete parameter.defaultValue;delete parameter.defaultContext;}
function setDateDefault(parameter:ReportParameter,value:unknown){if(props.disabled)return;if(typeof value==='string'&&value)parameter.defaultValue=value;else delete parameter.defaultValue;}
function isBound(parameter: ReportParameter) {
  return count(parameter) > 0 || props.design.components.some((item) => Object.values(item.bindings).includes(parameter.key));
}
function openBinding(parameter?: ReportParameter) {
  if (props.disabled) return;
  if (!parameter && atLimit.value) return;
  useOrganization.value = false;
  selectedKey.value = parameter?.key;
  chosen.value = parameter ? choices.value.filter((item) => boundPageParameter(props.design, item) === parameter.key).map(choiceId) : [];
  selecting.value = true;
}
function toggle(item: DatasetParameterChoice, checked: boolean) {
  if (props.disabled) return;
  const id = choiceId(item);
  if (checked && (chosen.value.includes(id) || blocked(item))) return;
  chosen.value = checked ? [...chosen.value, id] : chosen.value.filter((value) => value !== id);
  if (!selectedOptions.value.some(externalText)) useOrganization.value = false;
}
function blocked(item: DatasetParameterChoice) {
  const current = boundPageParameter(props.design, item);
  return Boolean((current && current !== selectedKey.value) || !compatible([...selectedOptions.value, item]));
}
function saveBinding() {
  if (props.disabled) return;
  if (!selectedKey.value && atLimit.value) return void message.warning('筛选条件数量已达上限');
  if ((selectedKey.value && !selectedParameter.value) || selectedOptions.value.length !== chosen.value.length)
    return void message.warning('筛选项已变化，请重新选择');
  if (!selectedOptions.value.length) { message.warning('请至少选择一个数据集参数'); return; }
  const type = bindingType(selectedOptions.value);
  if (!type || !compatible(selectedOptions.value)) return void message.warning('请选择类型和枚举选项一致的参数');
  // 两端必须来自同一数据集，不能把不同数据集各一半的时间条件拼成一组。
  const ranges = new Map<string, Set<string>>();
  for (const option of selectedOptions.value) {
    if (!option.boundary) continue;
    const bounds = ranges.get(option.datasetId) ?? new Set<string>();
    bounds.add(option.boundary);
    ranges.set(option.datasetId, bounds);
  }
  for (const [id, bounds] of ranges) {
    if (bounds.size !== 2) {
      message.warning(`请同时选择「${label(id)}」的范围开始和范围结束`);
      return;
    }
  }
  const snapshot = JSON.parse(JSON.stringify(props.design)) as ReportPageDesign;
  let parameter = selectedParameter.value;
  if (!parameter) {
    parameter = addParameter(props.design);
    const primary = selectedOptions.value.find(item => item.type === type) || selectedOptions.value[0]!;
    parameter.title = primary.label.split(' / ').at(-1)?.replace(/（范围(?:开始|结束)）$/, '范围') || '筛选条件';
    parameter.title = parameter.title.slice(0, 128);
    parameter.type = type;
    parameter.required = parameter.type === 'TIME_GRAIN';
  }
  for (const candidate of choices.value) {
    const existing = boundPageParameter(props.design, candidate) === parameter.key;
    const wanted = chosen.value.includes(choiceId(candidate));
    // 用户确认已勾选的历史绑定时，也要将该明确选择应用到新加入的图表。
    if ((wanted || existing !== wanted) && !bindDatasetParameter(props.design, candidate, parameter, wanted)) {
      Object.assign(props.design, snapshot);
      if (!snapshot.layoutRows) delete props.design.layoutRows;
      message.warning('该参数已被其他条件使用，请先解除原绑定'); return;
    }
  }
  // 用户重新确认绑定范围后，旧版“所有图表联动”改为本次显式选择。
  parameter.requiredForAll = false;
  selecting.value = false;
}
function remove(parameter: ReportParameter) {
  if (props.disabled) return;
  if(props.design.datasets.some(dataset=>expressionParameters(dataset).includes(parameter.key))){message.warning('请先移除数据集表达式中的变量引用');return;}
  for (const choice of choices.value) if (boundPageParameter(props.design, choice) === parameter.key)
    bindDatasetParameter(props.design, choice, parameter, false);
  for (const dataset of props.design.datasets) for (const [key, value] of Object.entries(dataset.parameterBindings || {}))
    if (value === parameter.key) delete dataset.parameterBindings![key];
  for (const component of props.design.components) for (const [key, value] of Object.entries(component.bindings))
    if (value === parameter.key) delete component.bindings[key];
  props.design.parameters = props.design.parameters.filter((item) => item.key !== parameter.key);
}
</script>
<template>
  <div class="filter-manager">
    <div class="filter-display-settings">
      <span>标题显示</span><Select :get-popup-container="queryPopupContainer" v-bind="selectViewport.select" :value="design.filterLayout?.label || 'TITLE'" :disabled="disabled" aria-label="筛选条件标题显示" style="width: 8.75rem" :options="[{ label: '显示标题', value: 'TITLE' }, { label: '输入框提示', value: 'PLACEHOLDER' }]" @change="(value) => setFilterLayout('label', String(value))" />
      <span>标题布局</span><Select :get-popup-container="queryPopupContainer" v-bind="selectViewport.select" :value="design.filterLayout?.direction || 'VERTICAL'" :disabled="disabled || design.filterLayout?.label === 'PLACEHOLDER'" aria-label="筛选条件标题布局" style="width: 7.5rem" :options="[{ label: '上下排列', value: 'VERTICAL' }, { label: '左右排列', value: 'HORIZONTAL' }]" @change="(value) => setFilterLayout('direction', String(value))" />
      <span>条件排列</span><Select :get-popup-container="queryPopupContainer" v-bind="selectViewport.select" :value="design.filterLayout?.flow || 'WRAP'" :disabled="disabled" aria-label="筛选条件排列方式" style="width: 7.5rem" :options="[{ label: '自动换行', value: 'WRAP' }, { label: '横向滚动', value: 'SCROLL' }]" @change="(value) => setFilterLayout('flow', String(value))" />
    </div>
    <div v-if="availableFields.length" class="flex items-center gap-2">
      <Select v-model:value="fieldKeys" mode="multiple" show-search :virtual="false"
        :disabled="disabled||atLimit" class="min-w-0 flex-1" aria-label="公共筛选字段" placeholder="选择数据集字段"
        :options="availableFields.map(({label,value})=>({label,value}))" :filter-option="filterCatalogOption" :get-popup-container="queryPopupContainer" />
      <Button :disabled="disabled||atLimit||!fieldKeys.length" @click="addFieldFilter">从字段添加筛选</Button>
    </div>
    <ReportCascadeEditor :design="design" :choices="choices" :disabled="disabled"/>
    <div v-for="parameter in pageParameters"  :key="parameter.key" :data-report-parameter="parameter.key" class="filter-item">
      <Input v-model:value="parameter.title" :disabled="disabled" :maxlength="128" aria-label="筛选条件名称" placeholder="筛选条件名称" />
      <code class="text-xs" aria-label="页面变量标识">{{parameter.key}}</code><Select :get-popup-container="queryPopupContainer" v-bind="selectViewport.select" :value="parameter.type" :disabled="disabled||isBound(parameter)" aria-label="页面变量类型" :options="Object.entries(typeLabels).map(([value,label])=>({value,label}))" style="width:8rem" @change="value=>changeVariableType(parameter,value as ReportParameter['type'])"/><label class="filter-required"><Switch v-model:checked="parameter.required" :disabled="disabled || parameter.type === 'TIME_GRAIN'" size="small" /> 必填</label><span class="filter-count">引用 {{ count(parameter) }} 项</span>
      <Select :get-popup-container="queryPopupContainer" v-bind="selectViewport.select" v-if="defaultOptions(parameter.type).length" :value="parameter.defaultContext || ''" :disabled="disabled" size="small" aria-label="筛选条件默认值" :options="defaultOptions(parameter.type)" @change="(value) => setDefault(parameter, String(value))" />
      <DatePicker :get-popup-container="queryPopupContainer" v-if="parameter.type==='DATE'||parameter.type==='DATETIME'" :value="parameter.defaultValue" :show-time="parameter.type==='DATETIME'" :value-format="parameter.type==='DATE'?'YYYY-MM-DD':'YYYY-MM-DDTHH:mm:ss'" :disabled="disabled" placeholder="默认时间（可选）" aria-label="页面变量默认时间" @change="value=>setDateDefault(parameter,value)"/>
      <div class="filter-actions"><Button size="small" :disabled="disabled" @click="openBinding(parameter)">绑定</Button>
      <Popconfirm title="删除后将解除组件绑定，确定删除？" :disabled="disabled || !isBound(parameter)" @confirm="remove(parameter)"><Tooltip title="删除"><Button danger type="text" size="small" :disabled="disabled" :aria-label="`删除${parameter.title || '筛选条件'}`" @click="!isBound(parameter) && remove(parameter)"><IconifyIcon icon="lucide:trash-2" aria-hidden="true" /></Button></Tooltip></Popconfirm></div>
    </div>
    <div v-if="!pageParameters.length" class="filter-empty">尚未添加筛选条件</div>
    <Button :disabled="disabled||atLimit" @click="createPageVariable">＋ 添加页面变量</Button>
    <Button :disabled="disabled || atLimit || !choices.length" @click="openBinding()">＋ 添加筛选</Button>
    <span v-if="atLimit" class="filter-empty">已达 32 个筛选条件上限，可修改已有绑定</span>
    <span v-else-if="!choices.length" class="filter-empty">请先在数据集中配置可筛选参数</span>
    <Modal width="32.5rem" v-model:open="selecting" title="选择数据集参数" :get-container="false" ok-text="完成" cancel-text="取消" @ok="saveBinding">
      <Checkbox v-if="canChooseOrganization" v-model:checked="useOrganization" :disabled="disabled">使用组织选择器（外部字段须存储组织 ID）</Checkbox>
      <p v-if="selectedOptions.some(item => item.type === 'ENUM')" class="filter-empty">枚举联动要求选项值和名称一致，顺序不限。</p>
      <p v-if="bindingType(selectedOptions) === 'ORGANIZATION' && selectedOptions.some(externalText)" class="filter-empty">将按组织 ID 筛选外部文本字段。</p>
      <div v-for="dataset in design.datasets" :key="dataset.id" class="filter-dataset">
        <strong>{{ label(dataset.id) }}</strong>
        <div v-for="choice in choices.filter((item) => item.datasetId === dataset.id)" :key="choice.localKey" class="filter-choice">
          <Checkbox :checked="chosen.includes(choiceId(choice))" :disabled="disabled || (!chosen.includes(choiceId(choice)) && blocked(choice))" @change="(event) => toggle(choice, event.target.checked)">{{ choiceLabel(choice) }}</Checkbox>
          <span>{{ typeLabels[choice.type] || choice.type }}</span>
        </div>
        <span v-if="!choices.some((item) => item.datasetId === dataset.id)" class="filter-empty">没有可筛选参数</span>
      </div>
    </Modal>
  </div>
</template>
<style scoped>
.filter-manager { display: flex; flex-direction: column; gap: 0.625rem; }
.filter-display-settings { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem; padding: 0.75rem; border-radius: 0.5rem; background: hsl(var(--muted) / 0.45); }
.filter-display-settings > span { color: hsl(var(--muted-foreground)); font-size: 0.75rem; }
.filter-item { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; padding: 0.625rem; border: 1px solid hsl(var(--border)); border-radius: 0.5rem; }
.filter-item > :first-child { flex: 1 1 6.875rem; }
.filter-item > :nth-child(5) { min-width: 7.375rem; }
.filter-actions { display: flex; align-items: center; gap: 0.125rem; white-space: nowrap; }
.filter-required { display: flex; align-items: center; gap: 0.3125rem; white-space: nowrap; }
.filter-count { white-space: nowrap; }
.filter-item > span, .filter-empty { color: #8190a5; font-size: 0.75rem; }
@media (max-width: 680px) { .filter-item { grid-template-columns: minmax(6.875rem, 1fr) auto auto; } .filter-count { grid-column: 1 / 3; } .filter-actions { justify-self: end; } }
.filter-dataset { padding: 0.625rem; margin-bottom: 0.5rem; border: 1px solid #e2e8f2; border-radius: 0.5rem; }
.filter-choice { display: flex; justify-content: space-between; gap: 0.5rem; padding-top: 0.5rem; }
.filter-choice > span { color: #8190a5; font-size: 0.75rem; }
</style>
