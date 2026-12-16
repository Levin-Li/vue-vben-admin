<script setup lang="ts">
import type { ReportDatasetField,ReportFormula,ReportSource } from '../../api/report-definition-management-service';
import { computed,ref,nextTick } from 'vue';
import { formulaText,parseFormula } from './report-formula-input';
import { functions,aggregates,formulaInfo } from './report-formula';
import ReportFormulaNode from './report-formula-node.vue';
const props=defineProps<{ field:ReportDatasetField; source?:ReportSource; choices?:ReportSource['fields']; disabled?:boolean; scalarOnly?:boolean }>();
const emit=defineEmits<{changed:[]}>();
const draft=ref<ReportFormula>();
const fields=computed(()=>props.choices??props.source?.fields??[]);
const typing=ref(false), sourceText=ref(''),search=ref('');
const input=ref<HTMLTextAreaElement>();
const matching=computed(()=>Object.entries(functions).filter(([op,label])=>!['BASE','FIELD','TEXT','NUMBER'].includes(op)
  && !(props.scalarOnly && aggregates.includes(op)) && (op+label).toLowerCase().includes(search.value.trim().toLowerCase())));
const parsed=computed(()=>{
  try {return {node:typing.value ? parseFormula(sourceText.value,fields.value) : draft.value};}
  catch(e){return {error:(e as Error).message};}
});
function toggleMode(){
  if(!typing.value){sourceText.value=formulaText(draft.value!);typing.value=true;}
  else if(parsed.value.node){draft.value=parsed.value.node;typing.value=false;}
}
function insert(value:string){
  const target=input.value;
  if(!target)return;
  const start=target.selectionStart,end=target.selectionEnd;
  sourceText.value=sourceText.value.slice(0,start)+value+sourceText.value.slice(end);
  const next=start+value.length-(value.endsWith('()')?1:0);
  void nextTick(()=>{target.focus();target.setSelectionRange(next,next);});
}
const info=computed(()=>{
  if(draft.value && parsed.value.error)return {error:parsed.value.error};
  const expression=draft.value?parsed.value.node:props.field.formula;
  if (!expression) return;
  try {
    const type=fields.value.find(f=>f.id===props.field.name)?.type;
    if(!type) throw new Error('当前字段不可用');
    const result=formulaInfo(expression,fields.value,type);
    if(props.scalarOnly && result.aggregate)throw new Error('该关联列只支持逐行计算');
    return result;
  } catch(e) {return {error:(e as Error).message};}
});
function edit(){
  typing.value=false; search.value='';
  draft.value=props.field.formula ? JSON.parse(JSON.stringify(props.field.formula)) : {op:'BASE'};
}
function remove(){
  if(props.disabled)return;
  delete props.field.formula;
  delete props.field.formulaType;
  if(props.field.aggregation==='CALC') props.field.aggregation='NONE';
  draft.value=undefined;
  emit('changed');
}
function apply(){
  const value=info.value;
  if(props.disabled || !draft.value || !parsed.value.node || !value || !('type' in value) || (props.scalarOnly && value.aggregate)) return;
  props.field.formula=parsed.value.node;
  props.field.formulaType=value.type==='STRING'?'STRING':'DECIMAL';
  if(value.aggregate) props.field.aggregation='CALC';
  else if(props.field.aggregation==='CALC' || (value.type==='STRING' && ['SUM','AVG'].includes(props.field.aggregation))) props.field.aggregation='NONE';
  delete props.field.grain;
  delete props.field.grainParameter;
  if(value.type==='STRING' && !['COUNT','UNIQUE'].includes(props.field.aggregation)) {delete props.field.display;delete props.field.unit;}
  draft.value=undefined;
  emit('changed');
}
</script>
<template>
  <fieldset class="grid w-full gap-2 rounded border p-2" :disabled="disabled">
    <div class="flex flex-wrap gap-3">
      <button class="text-primary" type="button" @click="edit">{{ field.formula ? '编辑公式' : '＋ 添加公式' }}</button>
      <span v-if="info && 'label' in info">{{ info.label }}</span>
      <span v-if="info && 'error' in info" role="alert">{{ info.error }}</span>
      <button v-if="field.formula" type="button" @click="remove">移除公式</button>
    </div>
    <template v-if="draft">
      <small>当前值取当前列的原值或条件计算结果。每层表示一对括号。除数为零返回空，截取从 1 开始，日期差按第一个日期减第二个日期计算。</small>
      <button class="text-primary justify-self-start" type="button" @click="toggleMode">{{ typing?'切换为可视化编辑':'直接输入公式' }}</button>
      <div v-if="typing" class="grid gap-2">
        <textarea ref="input" v-model="sourceText" aria-label="公式文本" rows="3" maxlength="4096" class="bg-background rounded border p-2 font-mono" />
        <small>@ 表示当前值。字段用方括号，文本用双引号。示例 ROUND((@ - 10) / 2, 2)</small>
        <div class="flex flex-wrap gap-2">
          <select aria-label="插入字段" class="bg-background rounded border" @change="e=>{const el=e.target as HTMLSelectElement;if(el.value)insert('['+el.value+']');el.value='';}">
            <option value="">插入字段</option><option v-for="f in fields" :key="f.id" :value="f.id">{{f.title}}</option>
          </select>
          <input v-model="search" type="search" aria-label="搜索函数" placeholder="搜索函数名称" class="bg-background rounded border p-1" />
        </div>
        <div class="flex max-h-28 flex-wrap gap-2 overflow-auto">
          <button v-for="[key,title] in matching" :key="key" type="button" class="text-primary" @click="insert(key+'()')">{{title}} · {{key}}</button>
        </div>
      </div>
      <ReportFormulaNode v-else v-model="draft" :fields="fields" :depth="0" :scalar-only="scalarOnly" />
      <div class="flex gap-3"><button type="button" class="text-primary" :disabled="!info || 'error' in info" @click="apply">应用公式</button>
        <button type="button" @click="draft=undefined;typing=false">取消公式编辑</button></div>
    </template>
  </fieldset>
</template>
