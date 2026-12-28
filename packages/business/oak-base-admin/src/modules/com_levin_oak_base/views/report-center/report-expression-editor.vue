<script setup lang="ts">
import type { ReportCaseResult, ReportDatasetField, ReportDatasetFilter, ReportSource } from '../../api/report-definition-management-service';
import { computed, ref, watch } from 'vue';
import { Select } from 'ant-design-vue';
import ReportLogicEditor from './report-logic-editor.vue';
import { periods, specialOperand } from './report-formula';
import { manyValues, noValue, operators, validFixed, valueOptions } from './report-operators';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const props = defineProps<{ field: ReportDatasetField; source?: ReportSource; simpleOnly?: boolean; disabled?: boolean }>();
const fields = computed(() => props.source?.fields ?? []);
const metadata = (name: string) => fields.value.find(f => f.id === name);
const base = computed(() => metadata(props.field.name));
const candidates = computed(() => fields.value.filter(f => f.type === base.value?.type && !['ENUM','ORGANIZATION'].includes(f.type)));
const free = computed(() => candidates.value.filter(f => !props.field.coalesce?.includes(f.id)));
const resultOptions = computed(() => [
  { value: 'FIELD', label: '原字段值' }, { value: 'NULL', label: '空值' },
  ...(!['ENUM','ORGANIZATION'].includes(base.value?.type ?? '') ? [{ value: 'VALUE', label: '固定值' }] : []),
]);
// 保存时复用单条判断规则，切换编辑方式不改已有报表的含义。
const detailed = ref(false);
watch(() => props.field, () => { detailed.value = false; });
const metric = computed(() => !!props.field.reduce || !['NONE','CALC'].includes(props.field.aggregation));
const simple = computed(() => {
  const f=props.field;
  return metric.value && !detailed.value && !f.formula && !f.coalesce && f.branches?.length===1
    && f.branches[0]?.result.mode==='FIELD' && f.otherwise?.mode==='NULL';
});
function toggleCondition(enabled:boolean) {
  if(props.disabled)return;
  if(enabled){detailed.value=false; addBranch();}
  else if(simple.value)reset();
}
function condition(): ReportDatasetFilter {
  return { source: props.field.source, name: props.field.name, operator: 'NOT_NULL' };
}
function addBranch() {
  (props.field.branches ??= []).push({ match: 'ALL', conditions: [condition()], result: { mode: 'FIELD' } });
  props.field.otherwise ??= { mode: 'NULL' };
}
function reset() {
  detailed.value=false;
  delete props.field.branches;
  delete props.field.otherwise;
  delete props.field.coalesce;
}
function comparable(name:string) {
  return fields.value.filter(f=>f.id!==name && f.type===metadata(name)?.type);
}
function issue(test:ReportDatasetFilter) {
  const field=metadata(test.name);
  if(!field)return '字段不可用，请重新选择';
  if(test.compareField!=null)return specialOperand(test,fields.value) && test.compareField!==test.name ? '' : '请选择另一个同类型字段';
  if(test.period)return specialOperand(test,fields.value) ? '' : '请检查日期范围和最近天数';
  if(validFixed(field,test,false,true))return '';
  if(manyValues(test.operator))return '请填写 1 至 100 个有效且不重复的值';
  return ({INTEGER:'请输入整数',DECIMAL:'请输入数字',DATE:'请填写日期，如 2026-01-01',DATETIME:'请填写日期和时间'} as Record<string,string>)[field.type] ?? '请检查比较值和操作符';
}
function setOperator(test: ReportDatasetFilter, op: ReportDatasetFilter['operator']) {
  delete test.compareField; delete test.period; delete test.days;
  test.operator = op;
  delete test.literal; delete test.literals;
  if (manyValues(op)) test.literals = [];
  else if (!noValue(op)) test.literal = '';
}
function setMode(result: ReportCaseResult) {
  if (result.mode === 'VALUE') result.value = '';
  else delete result.value;
}
function move<T>(list: T[], index: number, delta: number) {
  list.splice(index + delta, 0, list.splice(index, 1)[0]!);
}
</script>
<template>
  <label v-if="base && metric && !field.formula && !field.coalesce && (!field.branches || simple)" class="flex items-center gap-2">
    <input type="checkbox" aria-label="仅统计满足条件的记录" :checked="!!simple" :disabled="disabled"
      @change="toggleCondition(($event.target as HTMLInputElement).checked)" />
    仅统计满足条件的记录
  </label>
  <details v-if="base && (!simpleOnly || simple)" :open="!!simple" class="w-full rounded border px-3 py-1" data-expression>
    <summary class="text-primary cursor-pointer">{{ simple ? '统计条件' : field.branches ? '条件判断 · ' + field.branches.length + ' 条' : field.coalesce ? '取第一个非空值 · ' + field.coalesce.length + ' 个字段' : '更多计算方式' }}</summary>
    <fieldset :disabled="disabled" class="grid gap-2 py-2">
      <div v-if="!simple" class="flex flex-wrap gap-3">
        <button type="button" v-if="!field.branches && !field.coalesce" @click="detailed=true; addBranch()">添加条件判断</button>
        <button type="button" v-if="!field.branches && !field.coalesce && candidates.length > 1" @click="field.coalesce = [field.name]">取第一个非空值</button>
        <button v-if="field.branches || field.coalesce" type="button" @click="reset">恢复原字段值</button>
      </div>
      <template v-if="field.coalesce">
        <small>从上往下取第一个非空值，空字符串也算有值。全部为空则返回空。</small>
        <div v-for="(key,i) in field.coalesce" :key="key" class="flex items-center gap-2">
          <span>{{ i + 1 }}. {{ metadata(key)?.title ?? '字段已不可用' }}</span>
          <button type="button" :disabled="!i" @click="move(field.coalesce!, i, -1)">上移</button>
          <button type="button" :disabled="i + 1 === field.coalesce.length" @click="move(field.coalesce!, i, 1)">下移</button>
          <button type="button" v-if="key !== field.name" @click="field.coalesce!.splice(i,1)">移除候选</button>
        </div>
        <select v-if="free.length && field.coalesce.length < 16" aria-label="添加候选字段" value=""
          @change="event => { const input = event.target as HTMLSelectElement; if (input.value) field.coalesce?.push(input.value); input.value = ''; }">
          <option value="">添加同类型字段</option><option v-for="f in free" :key="f.id" :value="f.id">{{ f.title }}</option>
        </select>
      </template>
      <template v-if="field.branches && field.otherwise">
        <small v-if="simple">只影响当前统计指标。不满足条件的记录不计入笔数和平均值。</small>
        <small v-else>按顺序取第一个命中的结果，再分组或统计。条件和候选字段取自当前业务对象。空值不参与计数和平均。</small>
        <div v-for="(branch,i) in field.branches" :key="i" class="grid gap-2 rounded border p-2">
          <div class="flex flex-wrap items-center gap-2">当
            <select aria-label="匹配方式" v-model="branch.match"><option value="ALL">全部满足</option><option value="ANY">任一满足</option></select>
            <button v-if="!simple" type="button" :disabled="!i" @click="move(field.branches!,i,-1)">上移</button>
            <button v-if="!simple" type="button" :disabled="i + 1 === field.branches.length" @click="move(field.branches!,i,1)">下移</button>
            <button type="button" v-if="field.branches.length > 1" @click="field.branches!.splice(i,1)">移除分支</button>
          </div>
          <ReportLogicEditor :append="()=>{if(branch.conditions.length<8)branch.conditions.push(condition())}" :rows="branch.conditions" :labels="branch.conditions.map(f=>metadata(f.name)?.title??'失效字段')" :any="branch.match==='ANY'" :disabled="disabled" />
          <div v-for="(test,k) in branch.conditions" :key="k" class="flex flex-wrap items-center gap-2">
            <span>{{ k+1 }}</span><select aria-label="分支条件字段" v-model="test.name" @change="setOperator(test,'NOT_NULL')">
              <option v-for="f in fields" :key="f.id" :value="f.id">{{ f.title }}</option>
            </select>
            <select aria-label="分支操作符" :value="test.operator" @change="event => setOperator(test,(event.target as HTMLSelectElement).value as ReportDatasetFilter['operator'])">
              <option v-for="o in operators(metadata(test.name)?.type)" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
            <Select v-bind="selectViewport.select" v-if="manyValues(test.operator)" :disabled="disabled" class="min-w-44" aria-label="分支多选值" :mode="valueOptions(metadata(test.name)) ? 'multiple' : 'tags'"
              :options="valueOptions(metadata(test.name))" v-model:value="test.literals" placeholder="输入后按回车" />
            <template v-else-if="!noValue(test.operator)">
              <select v-if="!['ORGANIZATION','ENUM'].includes(metadata(test.name)?.type??'') && ['EQ','NE','GE','GT','LT','LE'].includes(test.operator)"
                aria-label="分支值来源" :value="test.period?'PERIOD':test.compareField!=null?'FIELD':'FIXED'"
                @change="e=>{ const mode=(e.target as HTMLSelectElement).value; setOperator(test,test.operator); if(mode!=='FIXED')delete test.literal; if(mode==='FIELD')test.compareField=''; if(mode==='PERIOD')test.period='TODAY'; }">
                <option value="FIXED">固定值</option><option value="FIELD" :disabled="!comparable(test.name).length">另一个字段{{ comparable(test.name).length ? "" : "（无同类型字段）" }}</option>
                <option v-if="test.operator==='EQ' && ['DATE','DATETIME'].includes(metadata(test.name)?.type??'')" value="PERIOD">动态日期</option>
              </select>
              <select v-if="test.compareField!=null" v-model="test.compareField" aria-label="分支比较字段"><option v-for="f in comparable(test.name)" :key="f.id" :value="f.id">{{f.title}}</option></select>
              <template v-else-if="test.period"><select v-model="test.period" aria-label="分支动态日期" @change="['RECENT','COMPLETE'].includes(test.period??'')?test.days=7:delete test.days"><option v-for="(title,key) in periods" :key="key" :value="key">{{title}}</option></select>
                <input v-if="['RECENT','COMPLETE'].includes(test.period??'')" aria-label="分支最近天数" v-model.number="test.days" type="number" min="1" max="36500" />
              </template>
              <select v-else-if="valueOptions(metadata(test.name))" aria-label="分支选项" v-model="test.literal">
                <option v-for="o in valueOptions(metadata(test.name))" :value="o.value" :key="o.value">{{ o.label }}</option>
              </select>
              <input v-else v-model="test.literal" aria-label="分支比较值" maxlength="256" placeholder="比较值" />
            </template>
            <small v-if="issue(test)" role="alert" class="text-destructive"><template v-if="!simple">分支 {{ i+1 }} · </template>条件 {{ k+1 }}　{{ issue(test) }}</small>
            <button type="button" v-if="branch.conditions.length > 1" @click="branch.conditions.splice(k,1)">移除条件</button>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" v-if="branch.conditions.length < 8" @click="branch.conditions.push(condition())">＋ 条件</button>
            <button v-if="simple && !simpleOnly" type="button" @click="detailed=true">设置不同的返回值</button>
            <template v-if="!simple">
            则返回
            <select aria-label="分支结果" v-model="branch.result.mode" @change="setMode(branch.result)"><option v-for="o in resultOptions" :value="o.value" :key="o.value">{{ o.label }}</option></select>
            <input v-if="branch.result.mode === 'VALUE'" v-model="branch.result.value" aria-label="分支固定值" maxlength="256" placeholder="与原字段类型一致" />
            </template>
          </div>
        </div>
        <div v-if="!simple" class="flex flex-wrap items-center gap-2">
          <button type="button" v-if="field.branches.length < 12" @click="addBranch">＋ 分支</button>
          否则
          <select aria-label="否则返回" v-model="field.otherwise.mode" @change="setMode(field.otherwise!)"><option v-for="o in resultOptions" :value="o.value" :key="o.value">{{ o.label }}</option></select>
          <input v-if="field.otherwise.mode === 'VALUE'" v-model="field.otherwise.value" aria-label="否则固定值" maxlength="256" placeholder="与原字段类型一致" />
        </div>
      </template>
    </fieldset>
  </details>
</template>
<style scoped>
select,input { color: inherit; background: hsl(var(--background)); border: 1px solid hsl(var(--border)); border-radius: 0.25rem; padding: 0.25rem 0.5rem; }
button { color: hsl(var(--primary)); }
button:disabled { opacity: .45; }
</style>
