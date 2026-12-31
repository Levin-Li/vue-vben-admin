<script setup lang="ts">
import { Tooltip } from 'ant-design-vue';
import type { ReportDataset, ReportDatasetField, ReportHaving, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { computed, ref } from 'vue';
import ReportLogicEditor from './report-logic-editor.vue';
import { ensureFieldIds } from './report-projection';
import { noValue } from './report-operators';
import { resultErrors, resultOperators, resultType } from './report-result-rules';

const props = defineProps<{ dataset: ReportDataset; design: ReportPageDesign; catalog: ReportSourceCatalog; disabled?: boolean; sortOnly?:boolean }>();
const statistics = { NONE: '', COUNT: '计数', UNIQUE: '去重计数', CALC: '汇总公式', SUM: '求和', AVG: '平均值', MIN: '最小值', MAX: '最大值' };
const options = computed(() => props.dataset.fields.map((field, index) => {
  const source = props.catalog.sources.find(s => s.id === field.source);
  const metadata = source?.fields.find(f => f.id === field.name);
  const label = field.title || (metadata ? source!.title + ' / ' + metadata.title : '字段不可用');
  return { field, index, label: (index + 1) + '. ' + label + (field.aggregation === 'NONE' ? '' : '（' + statistics[field.aggregation] + '）') };
}));
const metrics = computed(() => options.value);
const sorted = computed(() => options.value.filter(o => o.field.sort)
  .sort((a,b) => (a.field.sortPriority ?? 65) - (b.field.sortPriority ?? 65)));
const available = computed(() => options.value.filter(o => !o.field.sort));
const errors = computed(() => resultErrors(props.dataset,props.catalog));
const drag = ref<number>();
const needsDatabase = computed(() => !!props.dataset.aggregationMode || props.dataset.root === 'dailyAccess');
function typeOf(item: ReportHaving) {
  const field = metrics.value.find(o => o.field.fieldId === item.fieldId)?.field;
  return field && resultType(field, props.catalog);
}
function addCondition() {
  if (props.disabled || !metrics.value.length || needsDatabase.value || (props.dataset.having?.length ?? 0) >= 32) return;
  ensureFieldIds(props.design, props.dataset);
  const metric = metrics.value[0]!.field;
  (props.dataset.having ??= []).push({ fieldId: metric.fieldId!, operator: 'EQ', literal: '' });
  props.dataset.havingMatch ??= 'ALL';
}
function chooseMetric(item: ReportHaving, index: number) {
  const option = metrics.value.find(o => o.index === index);
  if (!option || props.disabled) return;
  ensureFieldIds(props.design, props.dataset);
  item.fieldId = option.field.fieldId!;
  item.literal = '';
  item.operator = 'EQ';
}
function removeCondition(index: number) {
  props.dataset.having?.splice(index,1);
  if (!props.dataset.having?.length) {
    delete props.dataset.having;
    delete props.dataset.havingMatch;
  }
}
function setOperator(item: ReportHaving, operator: ReportHaving['operator']) {
  item.operator = operator;
  if (noValue(operator)) delete item.literal;
  else item.literal ??= '';
}
function priority(fields: ReportDatasetField[]) {
  fields.forEach((field,i) => { field.sortPriority = i+1; });
}
function addSort(event: Event) {
  const input = event.target as HTMLSelectElement;
  const option = available.value.find(o => String(o.index) === input.value);
  input.value = '';
  if (props.disabled || !option) return;
  const fields = sorted.value.map(o => o.field);
  option.field.sort = 'ASC';
  option.field.nulls = 'LAST';
  priority([...fields, option.field]);
}
function removeSort(field: ReportDatasetField) {
  delete field.sort;
  delete field.nulls;
  delete field.sortPriority;
  priority(sorted.value.map(o => o.field));
}
function move(from: number | undefined, to: number) {
  if (props.disabled || from == null || from === to || to < 0 || to >= sorted.value.length) return;
  const fields = sorted.value.map(o => o.field);
  fields.splice(to,0,fields.splice(from,1)[0]!);
  priority(fields);
  drag.value = undefined;
}
</script>
<template>
  <fieldset data-report-step="result" :disabled="disabled" class="grid gap-3 rounded border p-3">
    <template v-if="!sortOnly">
    <div class="flex flex-wrap items-center gap-3">
      <strong>汇总后过滤条件</strong>
      <select v-if="dataset.having?.length" aria-label="统计条件组合" :value="dataset.havingMatch ?? 'ALL'"
        @change="event => dataset.havingMatch = (event.target as HTMLSelectElement).value as 'ALL' | 'ANY'">
        <option value="ALL">全部满足</option><option value="ANY">任一满足</option>
      </select>
      <button type="button" data-add-having :disabled="!metrics.length || needsDatabase || (dataset.having?.length ?? 0) >= 32" @click="addCondition">＋ 添加统计条件</button>
    </div>
    <small class="text-muted-foreground">{{ needsDatabase ? '当前汇总方式不支持汇总后过滤条件' : metrics.length ? '先按明细条件过滤，汇总后再筛选。例如只看订单数超过 10 的部门。' : '先在字段与统计中添加计数、求和等指标。' }}</small>
    <ReportLogicEditor :append="addCondition" v-if="dataset.having" :rows="dataset.having" :labels="dataset.having.map(h=>metrics.find(o=>o.field.fieldId===h.fieldId)?.label??'失效指标')" :disabled="disabled" :any="dataset.havingMatch==='ANY'" />
    <div v-for="(item,i) in dataset.having" :key="i" class="flex flex-wrap items-center gap-2">
      <span>{{i+1}}</span><select :aria-label="'统计指标 ' + (i+1)" :value="metrics.find(o => o.field.fieldId === item.fieldId)?.index ?? -1"
        @change="event => chooseMetric(item,Number((event.target as HTMLSelectElement).value))">
        <option v-if="!typeOf(item)" :value="-1">请重新选择指标</option>
        <option v-for="o in metrics" :key="o.index" :value="o.index">{{ o.label }}</option>
      </select>
      <select :aria-label="'统计操作符 ' + (i+1)" :value="item.operator"
        @change="event => setOperator(item, (event.target as HTMLSelectElement).value as ReportHaving['operator'])">
        <option v-for="op in resultOperators(typeOf(item))" :key="op.value" :value="op.value">{{ op.label }}</option>
      </select>
      <input v-if="!noValue(item.operator)" :aria-label="'统计比较值 ' + (i+1)" v-model="item.literal" maxlength="256"
        :type="typeOf(item) === 'DATE' ? 'date' : typeOf(item) === 'DATETIME' ? 'datetime-local' : 'text'" step="1" placeholder="输入比较值" />
      <button type="button" @click="removeCondition(i)">移除统计条件</button>
    </div>
    </template>
    <div class="flex flex-wrap items-center gap-3">
      <strong>排序设置</strong>
      <select aria-label="添加排序字段" value="" :disabled="!available.length" @change="addSort">
        <option value="">＋ 添加排序字段</option>
        <option v-for="o in available" :key="o.index" :value="o.index">{{ o.label }}</option>
      </select>
      <small class="text-muted-foreground">从上到下依次排序，再取前 N 条。拖动调整优先级，不改变展示列顺序。</small>
    </div>
    <div v-for="(o,i) in sorted" :key="o.index" class="flex flex-wrap items-center gap-2" :draggable="!disabled"
      @dragstart.stop="drag = i" @dragend="drag = undefined" @dragover.prevent @drop.prevent.stop="move(drag,i)">
      <span class="cursor-move">⠿ 第 {{ i+1 }} 顺位</span><span class="flex-1">{{ o.label }}</span>
      <select v-model="o.field.sort" :aria-label="'排序方向 ' + (i+1)"><option value="ASC">升序</option><option value="DESC">降序</option></select>
      <select :aria-label="'空值位置 ' + (i+1)" :value="o.field.nulls ?? ''" @change="event => o.field.nulls = (event.target as HTMLSelectElement).value as 'FIRST' | 'LAST'">
        <option value="" disabled>沿用原规则</option><option value="FIRST">空值在前</option><option value="LAST">空值在后</option>
      </select>
      <Tooltip :title="'上移排序 ' + (i+1)" :trigger="['hover','focus']"><button type="button" :aria-label="'上移排序 ' + (i+1)" :disabled="!i" @click="move(i,i-1)">↑</button></Tooltip>
      <Tooltip :title="'下移排序 ' + (i+1)" :trigger="['hover','focus']"><button type="button" :aria-label="'下移排序 ' + (i+1)" :disabled="i+1 === sorted.length" @click="move(i,i+1)">↓</button></Tooltip>
      <button type="button" @click="removeSort(o.field)">移除排序</button>
    </div>
    <small v-for="error in errors" :key="error" role="alert" class="text-destructive">{{ error }}</small>
  </fieldset>
</template>
<style scoped>
select,input { color: inherit; background: hsl(var(--background)); border: 1px solid hsl(var(--border)); border-radius: 0.25rem; padding: 0.25rem 0.5rem; max-width: 100%; }
button { color: hsl(var(--primary)); }
button:disabled { opacity: .45; }
</style>
