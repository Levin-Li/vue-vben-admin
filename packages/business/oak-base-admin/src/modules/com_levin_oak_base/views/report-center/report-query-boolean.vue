<script setup lang="ts">
import type { ReportFormula } from '../../api/report-definition-management-service';
import type { ConditionRow } from './report-condition-tree';
import type { ExpressionCondition, ExpressionField, ExpressionVariable } from './report-query-expression';
import { computed, ref, watch, toRaw } from 'vue';
import { Modal, message } from 'ant-design-vue';
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import ReportConditionTreeEditor from './report-condition-tree-editor.vue';
import ReportQueryValue from './report-query-value.vue';
import { conditionExpressionFromRows, conditionRowsFromExpression, expressionOperators, expressionTitle, queryExpressionInfo } from './report-query-expression';
const props=defineProps<{fields:ExpressionField[];variables?:ExpressionVariable[];disabled?:boolean;depth?:number;scope?:string}>();
const expression=defineModel<ReportFormula>({required:true});
const rows=ref<ExpressionCondition[]>(conditionRowsFromExpression(expression.value));
const editing=ref<ReportFormula>();
let target:ExpressionCondition|undefined;
let targetIndex=-1;
let rollback:(()=>void)|undefined;
const choices=computed(()=>editing.value?.args?.[0]?.op==='FIELD'?props.fields.find(field=>field.key===editing.value?.args?.[0]?.name)?.choices:undefined);
const operators=Object.fromEntries(Object.entries(expressionOperators).filter(([op])=>op!=='IN'));
const leftType=computed(()=>{try{return editing.value?.args?.[0]?queryExpressionInfo(editing.value.args[0],props.fields,props.variables).type:undefined;}catch{return undefined;}});
function emptyOperand(type=leftType.value):ReportFormula {
  const op = type==='DECIMAL'?'NUMBER':type==='DATE'?'DATE':type==='DATETIME'?'DATETIME':type==='BOOLEAN'?'BOOLEAN':'TEXT';
  return {op,value:op==='BOOLEAN'?'true':''};
}
// 切换字段或切换区间时只初始化未填写的端点，不改写已有日期精度。
watch(leftType, type=>{
  if (!editing.value?.args || !type) return;
  editing.value.args = editing.value.args.map((arg,index)=>index>0&&['TEXT','NUMBER','DATE','DATETIME'].includes(arg.op)&&!arg.value
    ? emptyOperand(type) : arg);
});
function setComparisonValue(index:number, value:ReportFormula){
  const args=editing.value?.args;
  if(!args)return;
  const old=args[index];
  if(args.length===3 && value.op==='PARAM' && value.value?.endsWith('_RANGE:START')){
    const other=args[index===1?2:1]!;
    const paired=old?.op==='PARAM' && old.name===other.name && other.op==='PARAM'
      && other.value?.endsWith(index===1?':END':':START');
    const blank=['TEXT','NUMBER','DATE','DATETIME'].includes(other.op)&&!other.value;
    if(blank||paired||other.op==='NULL'){
      args[1]={...value};
      args[2]={...value,value:value.value.replace(/:START$/,':END')};
      return;
    }
    if(index===2)value={...value,value:value.value.replace(/:START$/,':END')};
  }
  args[index]=value;
}
const readable=computed(()=>editing.value?expressionTitle(editing.value,props.fields,props.variables):'');
let updating=false;
let emittedExpression:string|undefined;
watch(expression,()=>{
  // v-model 回写在父组件下一次渲染才到达；自身回声不能重建正在编辑的叶子。
  if(updating||JSON.stringify(expression.value)===emittedExpression)return;
  rows.value=conditionRowsFromExpression(expression.value);editing.value=undefined;target=undefined;rollback=undefined;
},{deep:true,flush:'sync'});
function changed(){updating=true;const next=conditionExpressionFromRows(rows.value);emittedExpression=JSON.stringify(next);expression.value=next;updating=false;}
function comparison(row:ConditionRow){
  const node=(row as ExpressionCondition).condition;
  const operator=expressionOperators[node.op];
  if(!operator||!node.args?.[0])return;
  const titles=node.args.map(arg=>expressionTitle(arg,props.fields,props.variables));
  return {left:titles[0]!,operator,right:titles.slice(1).join(' 至 ')};
}
function create():ExpressionCondition {const row:ExpressionCondition={groupPath:undefined,condition:{op:'EQ',args:[{op:'FIELD',name:props.fields[0]?.key??''},{op:'TEXT',value:''}]}};return row;}
function edit(row:ConditionRow,undo?:(()=>void)){rollback=undo;target=row as ExpressionCondition;targetIndex=rows.value.findIndex(item=>toRaw(item)===toRaw(target));editing.value=JSON.parse(JSON.stringify(target.condition));}
function setOperator(op:string){
  const previous=editing.value?.args??[];
  const length=['IS_NULL','NOT_NULL'].includes(op)?1:['BETWEEN','NOT_BETWEEN'].includes(op)?3:2;
  const list=['IN','ONE_OF','NOT_IN'].includes(op);
  const args=Array.from({length},(_,i)=>previous[i]??emptyOperand());
  if(list && args[1]?.op!=='LIST')args[1]={op:'LIST',args:[emptyOperand()]};
  if(!list && args[1]?.op==='LIST')args[1]=emptyOperand();
  editing.value={op,args};
  if(length===3 && previous.length!==3 && args[1]?.op==='PARAM' && args[1].value?.includes('_RANGE:')){
    setComparisonValue(1,{...args[1],value:args[1].value.replace(/:END$/,':START')});
  }
}
function cancel(){editing.value=undefined;rollback?.();rollback=undefined;target=undefined;}
function save(){try{if(editing.value){const info=queryExpressionInfo(editing.value,props.fields,props.variables);if(info.type!=='BOOLEAN')throw new Error('请检查比较条件');if(choices.value?.length&&editing.value.args?.[1]?.op==='TEXT'&&!choices.value.some(choice=>choice.value===editing.value!.args![1]!.value))throw new Error('请选择有效枚举值');}}catch(error){message.warning((error as Error).message);return;}if(targetIndex>=0&&rows.value[targetIndex]&&editing.value){rows.value[targetIndex]!.condition=editing.value;}else if(target&&editing.value)target.condition=editing.value;editing.value=undefined;rollback=undefined;changed();}
</script>
<template>
  <ReportConditionTreeEditor :activation="variables??[]" :rows="rows" :comparison="comparison" :create="create" :summary="row=>expressionTitle((row as ExpressionCondition).condition,fields,variables)" :disabled="disabled" :scope="scope" @change="changed" @edit="edit" />
  <Modal :open="!!editing" title="编辑条件" :width="designModalWidth('88rem')" :get-container="false" ok-text="完成" cancel-text="取消" @ok="save" @cancel="cancel">
    <div v-if="editing" class="query-comparison">
      <section class="comparison-panel"><h3>比较对象</h3><ReportQueryValue v-model="editing.args![0]!" expanded :fields="fields" :variables="variables" :depth="depth" /></section>
      <section class="comparison-panel comparison-operators"><h3>比较方式</h3><div role="group" aria-label="比较方式"><button v-for="(title,op) in operators" :key="op" type="button" :aria-pressed="editing.op===op" @click="setOperator(op)">{{title}}</button></div></section>
      <section class="comparison-panel"><h3>比较值</h3><small class="date-hint" v-if="leftType==='DATETIME' && editing.args!.length>1">只选日期按整天比较，填写时间则精确到所选时刻。</small><template v-if="editing.args!.length>1"><div class="comparison-operand" v-for="(_,index) in editing.args!.slice(1)" :key="index"><strong v-if="editing.args!.length===3">{{index===0?'范围开始':'范围结束'}}</strong><ReportQueryValue  :model-value="editing.args![index+1]!" @update:model-value="value=>setComparisonValue(index+1,value)" expanded :fields="fields" :variables="variables" :depth="depth" :choices="choices" :expected-type="leftType" /></div></template><p v-else class="text-muted-foreground text-sm">此比较不需要填写值</p></section>
      <div class="comparison-preview"><strong>条件预览</strong><span>{{readable}}</span></div>
    </div>
  </Modal>
</template>
<style scoped>
.query-comparison{display:grid;grid-template-columns:minmax(0,1fr) minmax(12rem,.6fr) minmax(0,1fr);gap:.75rem}.comparison-panel{min-width:0;border:1px solid hsl(var(--border));border-radius:.625rem;padding:1rem}.comparison-panel h3{font-size:1rem;font-weight:600;margin-bottom:1rem}.date-hint{display:block;margin-block:-.25rem .75rem;color:hsl(var(--muted-foreground));font-size:.8125rem}.comparison-operand{display:grid;gap:.5rem;margin-bottom:.75rem}.comparison-operators>div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem;max-height:min(30rem,50vh);overflow:auto;padding:.125rem}.comparison-operators button{border:1px solid hsl(var(--border));border-radius:.4rem;padding:.55rem .4rem;background:hsl(var(--background));font-size:.8rem;white-space:normal}.comparison-operators button[aria-pressed="true"]{background:hsl(var(--primary));color:hsl(var(--primary-foreground));border-color:hsl(var(--primary))}.comparison-preview{grid-column:1/-1;display:flex;gap:1rem;align-items:center;border-radius:.5rem;background:hsl(var(--primary)/.07);padding:.8rem 1rem;overflow-wrap:anywhere;flex-wrap:wrap}.comparison-preview strong{font-size:.8rem;color:hsl(var(--primary))}.comparison-preview span{font-weight:600}@media(max-width:65rem){.query-comparison{grid-template-columns:minmax(0,1fr)}.comparison-operators>div{grid-template-columns:repeat(auto-fit,minmax(6rem,1fr))}.comparison-preview{grid-column:1}}
</style>
