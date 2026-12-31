<script setup lang="ts">
import { Tooltip } from 'ant-design-vue';
import type { ReportComponent, ReportSourceCatalog } from '../../api/report-definition-management-service';
import type { QuickChart } from './report-quick-chart';
import ReportExpressionEditor from './report-expression-editor.vue';
import ReportObjectPicker from './report-object-picker.vue';
import { manyValues, noValue, operators } from './report-operators';
import { businessBranch, businessField } from './report-business-fields';
import { computed, ref, watch } from 'vue';
import { Input, Select } from 'ant-design-vue';
import { filterCatalogOption } from './report-projection';
import { emptyQuickChart, quickOperation } from './report-quick-chart';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const props = defineProps<{ type: ReportComponent['type']; catalog: ReportSourceCatalog; disabled?: boolean }>();
const draft = defineModel<QuickChart>({ required: true });
const source = computed(() => props.catalog.sources.find(item => item.id === draft.value.source));
const search = ref('');
const fieldTypes = { BOOLEAN:'是非', DATE:'日期', DATETIME:'日期时间', DECIMAL:'数值', INTEGER:'整数', ENUM:'选项', ORGANIZATION:'组织', STRING:'文本' };
const expanded = ref<string[]>([]);
watch(() => draft.value.source, () => { expanded.value = []; search.value = ""; });
const branches = computed(() => {
  const nodes: NonNullable<ReturnType<typeof businessBranch>>[] = [];
  function visit(path: string) {
    const branch = businessBranch(props.catalog, draft.value.source, path);
    if (!branch) return;
    nodes.push(branch);
    if (!path || expanded.value.includes(path)) branch.children.forEach(visit);
  }
  visit('');
  return nodes;
});
// 仅搜索当前树已加载的一层及已展开的路径，避免递归枚举整个关系图。
const matches = computed(() => {
  const term = search.value.trim();
  if (!term) return branches.value;
  return branches.value.map(b => ({
    ...b, fields: b.fields.filter(f => filterCatalogOption(term, { label:f.label, value:f.key })),
  })).filter(b => b.fields.length);
});
const chosen = computed(() => {
  const d = draft.value;
  return [...(operation.value === 'NONE' ? d.columns : [d.metric, ...(props.type === 'METRIC' ? [] : [d.group])]), d.filter, ...(d.starts ?? []).map(s => s.key)]
    .flatMap(key => businessField(props.catalog, d.source, key) ?? []);
});
const used = computed(() => [...new Map(chosen.value.flatMap(f => f.edges.map(e => [e.id, e] as const))).values()]);
const fields = computed(() => [...new Map([...branches.value.flatMap(b =>
  !b.path || expanded.value.includes(b.path) ? b.fields : []), ...chosen.value].map(f => [f.key, f])).values()]);
const options = computed(() => fields.value.map(item => ({ value: item.key, label: item.label })));
function toggle(path: string) {
  expanded.value = expanded.value.includes(path) ? expanded.value.filter(p => p !== path) : [...expanded.value, path];
}
function chooseFilter(key: string) {
  Object.assign(draft.value, { filter: key, literal: '', operator: 'EQ', literals: [] });
}
function addStart(key: string) {
  const starts = draft.value.starts ??= [];
  if (!starts.some(s => s.key === key)) starts.push({ key, value: '' });
}
function useField(key: string, action: 'column' | 'filter' | 'group' | 'COUNT' | 'SUM') {
  const d = draft.value;
  if (action === 'filter') { chooseFilter(key); }
  else if (action === 'column') {
    d.operation = 'NONE';
    d.columns = d.columns.includes(key) ? d.columns.filter(c => c !== key) : [...d.columns, key];
  } else if (action === 'group') {
    if (d.operation === 'NONE') d.operation = 'COUNT';
    d.group = key;
    delete d.grain;
  } else { d.operation = action; d.metric = key; }
}
const dragging=ref('');
const targets=computed(()=>[
  ...(props.type==='TABLE'?[{key:'column',label:'展示'}]:[]),
  ...(props.type!=='METRIC'?[{key:'group',label:'分组'}]:[]),
  {key:'metric',label:'统计'},{key:'filter',label:'筛选'},{key:'sort',label:'排序'},
]);
function drop(action:string){
  const field=dragging.value && businessField(props.catalog, draft.value.source, dragging.value);
  dragging.value='';
  if(props.disabled || !field)return;
  if(action==='sort') {draft.value.sortKey=field.key;draft.value.direction='DESC';}
  else if(action==='metric')useField(field.key,['DECIMAL','INTEGER'].includes(field.type)?'SUM':'COUNT');
  else if(action==='column' && !draft.value.columns.includes(field.key))useField(field.key,'column');
  else if(action==='filter' && field.type!=='ORGANIZATION')useField(field.key,'filter');
  else if(action==='group')useField(field.key,'group');
}
function retain(id: string) {
  const required = draft.value.required ?? [];
  draft.value.required = required.includes(id) ? required.filter(r => r !== id) : [...required, id];
}
function name(id: string) { return props.catalog.sources.find(s => s.id === id)?.title; }
const operations = computed(() => [
  ...(props.type === 'TABLE' ? [{ label: '显示明细', value: 'NONE' }] : []),
  { label: '计数', value: 'COUNT' }, ...(draft.value.source === 'dailyAccess' ? [] : [{label:'去重计数', value:'UNIQUE'}]), { label: '求和', value: 'SUM' }, { label: '平均值', value: 'AVG' },
  { label: '最小值', value: 'MIN' }, { label: '最大值', value: 'MAX' },
]);
const operation = computed(() => quickOperation(props.type, draft.value));
const selectedMetric = computed(() => businessField(props.catalog,draft.value.source,draft.value.metric));
watch([selectedMetric,operation],([field,op])=>{
  if(!field || op==='NONE'){delete draft.value.metricRule;return;}
  const old=draft.value.metricRule;
  if(old && old.source===field.source && old.name===field.id)old.aggregation=op;
  else draft.value.metricRule={source:field.source,name:field.id,aggregation:op};
},{immediate:true});
const metrics = computed(() => options.value.filter((_, i) => ['COUNT','UNIQUE'].includes(operation.value)
  || ['INTEGER', 'DECIMAL'].includes(fields.value[i]!.type)));
const group = computed(() => fields.value.find(item => item.key === draft.value.group));
const condition = computed(() => fields.value.find(item => item.key === draft.value.filter));
const choices = computed(() => condition.value?.type === 'BOOLEAN'
  ? [{ label: '是', value: 'true' }, { label: '否', value: 'false' }] : condition.value?.type === 'ENUM' ? condition.value.choices : undefined);
function chooseSource(id: string) {
  const next = emptyQuickChart(id);
  if (props.catalog.sources.find(item => item.id === id)?.fields.some(item => item.id === 'id')) next.metric = 'id';
  draft.value = next;
}
function changeOperation(value: QuickChart['operation']) {
  draft.value.operation = value;
  if (value === 'COUNT' && fields.value.some(item => item.key === 'id')) draft.value.metric = 'id';
  else if (!metrics.value.some(item => item.value === draft.value.metric)) draft.value.metric = '';
}
</script>
<template>
  <section class="grid grid-cols-1 gap-3 rounded-lg border p-3 sm:grid-cols-2" data-report-quick-chart>
    <ReportObjectPicker :sources="catalog.sources" :value="draft.source" :disabled="disabled" @change="chooseSource" />
    <template v-if="source">
      <fieldset :disabled="disabled" class="max-h-64 overflow-auto rounded border p-2 sm:col-span-2">
        <legend>选择字段 · 展开关联对象可使用更多字段</legend>
        <input type="search" v-model="search" aria-label="搜索字段和关联对象" placeholder="搜索当前及关联字段、拼音或标识" class="bg-background w-full rounded border px-2 py-1" />
        <small v-if="!matches.length" role="status">未找到字段。清空搜索后展开上一级关联，可查找更深层字段。</small>
        <section v-for="b in matches" :key="b.path" :style="{ paddingInlineStart: `${b.edges.length * 0.75}rem` }">
          <button v-if="b.path" type="button" class="text-primary py-1" :aria-expanded="!!search.trim() || expanded.includes(b.path)" :disabled="!!search.trim()" @click="toggle(b.path)">
            {{ search.trim() || expanded.includes(b.path) ? '▾' : '▸' }} {{ b.title }} · {{ b.edges.at(-1)?.multipliesLeft ? '可能有多条明细' : '关联信息' }}
          </button>
          <template v-if="search.trim() || !b.path || expanded.includes(b.path)">
            <div v-if="b.edges.at(-1)?.multipliesLeft" class="text-muted-foreground text-xs">
              展开后每条明细占一行。可按明细编号计数，或点“筛选”限定记录。
            </div>
            <div v-for="f in b.fields" :key="f.key" class="hover:bg-muted flex flex-wrap items-center gap-3 py-1">
              <Tooltip :title="f.description || f.title" :trigger="['hover','focus']"><span class="mr-auto cursor-grab" :draggable="!disabled"  @dragstart.stop="dragging=f.key" @dragend="dragging=''">⠿ <span>{{ f.title }}</span> <small class="text-muted-foreground">{{ fieldTypes[f.type] }}</small></span></Tooltip>
              <button v-if="type === 'TABLE'" type="button" @click="useField(f.key, 'column')">{{ operation === 'NONE' && draft.columns.includes(f.key) ? '移除列' : '显示明细' }}</button>
              <button v-if="type !== 'METRIC'" type="button" @click="useField(f.key, 'group')">分组</button>
              <button v-if="['DECIMAL','INTEGER'].includes(f.type)" type="button" @click="useField(f.key, 'SUM')">求和</button>
              <button type="button" @click="useField(f.key, 'COUNT')">{{ f.id === 'id' ? '统计条数' : '计数' }}</button>
              <button v-if="['DATE','DATETIME'].includes(f.type)" type="button"
                :disabled="draft.starts?.some(s => s.key === f.key)" @click="addStart(f.key)">设置起始时间</button>
              <button v-if="f.type !== 'ORGANIZATION'" type="button" @click="useField(f.key, 'filter')">筛选</button>
            </div>
          </template>
        </section>
      </fieldset>
      <div class="flex flex-wrap gap-2 sm:col-span-2">
        <div v-for="item in targets" :key="item.key" class="flex-1 rounded border border-dashed px-2 py-3 text-center"
          :class="dragging?'border-primary text-primary':'text-muted-foreground'" :data-field-target="item.key"
          @dragover.prevent @drop.prevent.stop="drop(item.key)">拖到此处{{item.label}}</div>
      </div>
      <div v-if="draft.sortKey" class="flex gap-2 sm:col-span-2">
        排序 · {{ businessField(catalog, draft.source, draft.sortKey)?.label }}
        <select v-model="draft.direction" aria-label="快捷排序方向" :disabled="disabled" class="bg-background rounded border">
          <option value="ASC">升序</option><option value="DESC">降序</option>
        </select><button type="button" :disabled="disabled" @click="delete draft.sortKey">清除排序</button>
      </div>
      <div v-if="used.length" class="grid gap-1 sm:col-span-2">
        <label v-for="edge in used" :key="edge.id">
          <input type="checkbox" :disabled="disabled" :checked="!draft.required?.includes(edge.id)" @change="retain(edge.id)" />
          保留没有{{ name(edge.rightSource) }}的{{ name(edge.leftSource) }}
        </label>
        <small v-if="condition?.edges.length && draft.operator !== 'IS_NULL' || draft.starts?.some(s => s.key.includes('/'))">按关联字段筛选时，没有匹配记录的行也会被筛掉。</small>
      </div>
      <label class="grid gap-1">统计方式
        <Select v-bind="selectViewport.select" aria-label="统计方式" :disabled="disabled" :value="operation" :options="operations" @change="value => changeOperation(value as QuickChart['operation'])" />
      </label>
      <label v-if="operation === 'NONE'" class="grid gap-1 sm:col-span-2">显示哪些字段
        <Select v-bind="selectViewport.select" aria-label="明细展示字段" mode="multiple" allow-clear show-search :filter-option="filterCatalogOption" :disabled="disabled"
          placeholder="按需要的列顺序选择" :value="draft.columns" :options="options" @change="value => draft.columns = value as string[]" />
      </label>
      <template v-else>
        <label v-if="type !== 'METRIC'" class="grid gap-1">按什么分组
          <Select v-bind="selectViewport.select" aria-label="按什么分组" show-search :filter-option="filterCatalogOption" :disabled="disabled" :allow-clear="type === 'TABLE'"
            placeholder="请选择分组字段" :options="options" :value="draft.group || undefined"
            @change="value => { draft.group = String(value ?? ''); delete draft.grain; }" />
        </label>
        <label class="grid gap-1">统计字段
          <Select v-bind="selectViewport.select" aria-label="统计字段" show-search :filter-option="filterCatalogOption" :disabled="disabled" :options="metrics" :value="draft.metric || undefined"
            placeholder="选择统计字段" @change="value => draft.metric = String(value)" />
          <small v-if="!metrics.length" role="status">当前字段不适合这种统计方式，请展开关联选择数值字段或改用计数。</small>
          <small v-else-if="operation === 'UNIQUE'" class="text-muted-foreground">相同的非空值只计算一次。统计关联后的主表人数时请选择主表人员标识。</small>
          <small v-else-if="operation === 'COUNT'" class="text-muted-foreground">只统计该字段有值的记录。统计总条数时请选择记录标识。</small>
        </label>
        <div v-if="draft.metricRule" class="sm:col-span-2">
          <ReportExpressionEditor simple-only :disabled="disabled" :field="draft.metricRule"
            :source="catalog.sources.find(item=>item.id===draft.metricRule?.source)" />
        </div>
        <label v-if="type !== 'METRIC' && group && ['DATE', 'DATETIME'].includes(group.type)" class="grid gap-1">时间分组
          <Select v-bind="selectViewport.select" aria-label="时间分组" allow-clear :disabled="disabled" placeholder="按原时间" :value="draft.grain" :options="[{label:'按天',value:'DAY'},{label:'按月',value:'MONTH'},{label:'按周（周一开始）',value:'WEEK'},{label:'按季',value:'QUARTER'},{label:'按年',value:'YEAR'}]"
            @change="value => draft.grain = value as QuickChart['grain']" />
        </label>
      </template>
      <div v-for="(start,i) in draft.starts" :key="start.key" class="flex flex-wrap items-center gap-2 sm:col-span-2">
        <label>{{ fields.find(f => f.key === start.key)?.label }} · 起始时间
          <input v-model="start.value" :disabled="disabled" class="bg-background rounded border p-1" aria-label="默认起始时间"
            :type="fields.find(f => f.key === start.key)?.type === 'DATE' ? 'date' : 'datetime-local'" step="1" />
        </label>
        <small>含起点，查看时可调，留空不限</small>
        <button type="button" :disabled="disabled" @click="draft.starts?.splice(i,1)">移除起点</button>
      </div>
      <label class="grid gap-1">筛选哪些记录（可选）
        <Select v-bind="selectViewport.select" aria-label="图表筛选字段" allow-clear show-search :filter-option="filterCatalogOption" :disabled="disabled"
          placeholder="选择字段" :value="draft.filter || undefined"
          :options="options.filter((_,i) => fields[i]?.type !== 'ORGANIZATION')" @change="value => chooseFilter(String(value ?? ''))" />
      </label>
      <label v-if="condition" class="grid gap-1">比较方式
        <Select v-bind="selectViewport.select" aria-label="图表筛选操作符" :disabled="disabled" :options="operators(condition.type)" :value="draft.operator ?? 'EQ'"
          @change="value => { draft.operator = value as QuickChart['operator']; draft.literal = ''; draft.literals = []; }" />
      </label>
      <label v-if="condition && manyValues(draft.operator)" class="grid gap-1 sm:col-span-2">匹配值
        <Select v-bind="selectViewport.select" v-model:value="draft.literals" :disabled="disabled" aria-label="图表多选值" :mode="choices ? 'multiple' : 'tags'" :options="choices" placeholder="逐项选择或输入后按回车" />
      </label>
      <label v-else-if="condition && !noValue(draft.operator)" class="grid gap-1">筛选值
        <Select v-bind="selectViewport.select" v-if="choices" aria-label="图表筛选值" :disabled="disabled" :options="choices" :value="draft.literal || undefined" @change="value => draft.literal = String(value)" />
        <Input v-else v-model:value="draft.literal" aria-label="图表筛选值" :disabled="disabled" :maxlength="256"
          :placeholder="condition.type === 'DATE' ? 'YYYY-MM-DD' : condition.type === 'DATETIME' ? 'YYYY-MM-DDTHH:mm:ss' : '输入筛选值'" />
      </label>
    </template>
    <p class="text-muted-foreground sm:col-span-2">点“完成”返回画布，有预览权限时点“预览当前设计”核对真实数据。如需设置多个判断结果、取第一个非空值、使用外部数据或组合更多筛选，请用高级编辑。</p>
  </section>
</template>
