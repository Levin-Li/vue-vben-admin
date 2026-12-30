<script setup lang="ts">
import type { ReportFormula } from '../../api/report-definition-management-service';
import type { ConditionRow } from './report-condition-tree';
import type { ExpressionCondition, ExpressionField, ExpressionVariable } from './report-query-expression';
import { computed, ref, watch } from 'vue';
import { Modal, message } from 'ant-design-vue';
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
let updating=false;
let emittedExpression:string|undefined;
watch(expression,()=>{
  // v-model 回写在父组件下一次渲染才到达；自身回声不能重建正在编辑的叶子。
  if(updating||JSON.stringify(expression.value)===emittedExpression)return;
  rows.value=conditionRowsFromExpression(expression.value);editing.value=undefined;target=undefined;rollback=undefined;
},{deep:true,flush:'sync'});
function changed(){updating=true;const next=conditionExpressionFromRows(rows.value);emittedExpression=JSON.stringify(next);expression.value=next;updating=false;}
function create():ExpressionCondition {const row:ExpressionCondition={groupPath:undefined,condition:{op:'EQ',args:[{op:'FIELD',name:props.fields[0]?.key??''},{op:'TEXT',value:''}]}};return row;}
function edit(row:ConditionRow,undo?:(()=>void)){rollback=undo;target=row as ExpressionCondition;targetIndex=rows.value.indexOf(target);editing.value=JSON.parse(JSON.stringify(target.condition));}
function setOperator(op:string){const previous=editing.value?.args??[];const length=['IS_NULL','NOT_NULL'].includes(op)?1:['BETWEEN','NOT_BETWEEN'].includes(op)?3:2;editing.value={op,args:Array.from({length},(_,index)=>previous[index]??{op:'TEXT',value:''})};if(['IN','ONE_OF','NOT_IN'].includes(op)&&editing.value.args?.[1]?.op!=='LIST')editing.value.args![1]={op:'LIST',args:[{op:'TEXT',value:''}]};}
function cancel(){editing.value=undefined;rollback?.();rollback=undefined;target=undefined;}
function save(){try{if(editing.value){const info=queryExpressionInfo(editing.value,props.fields,props.variables);if(info.type!=='BOOLEAN')throw new Error('请检查比较条件');if(choices.value?.length&&editing.value.args?.[1]?.op==='TEXT'&&!choices.value.some(choice=>choice.value===editing.value!.args![1]!.value))throw new Error('请选择有效枚举值');}}catch(error){message.warning((error as Error).message);return;}if(targetIndex>=0&&rows.value[targetIndex]&&editing.value){rows.value=rows.value.map((row,index)=>index===targetIndex?{...row,condition:editing.value!}:row);}else if(target&&editing.value)target.condition=editing.value;editing.value=undefined;rollback=undefined;changed();}
</script>
<template>
  <ReportConditionTreeEditor :rows="rows" :create="create" :summary="row=>expressionTitle((row as ExpressionCondition).condition,fields,variables)" :disabled="disabled" :scope="scope" @change="changed" @edit="edit" />
  <Modal :open="!!editing" title="编辑条件" width="52rem" :get-container="false" ok-text="完成" cancel-text="取消" @ok="save" @cancel="cancel">
    <div v-if="editing" class="query-comparison">
      <label>比较对象 <ReportQueryValue v-model="editing.args![0]!" :fields="fields" :variables="variables" :depth="depth" /></label>
      <label>比较方式 <select :value="editing.op" aria-label="比较方式" @change="setOperator(($event.target as HTMLSelectElement).value)"><option v-for="(title,op) in Object.fromEntries(Object.entries(expressionOperators).filter(([op])=>op!=='IN'))" :key="op" :value="op">{{title}}</option></select></label>
      <label v-for="(_,index) in (editing.args??[]).slice(1)" :key="index">{{editing.args?.length===3?(index===0?'范围开始':'范围结束'):'比较值'}}<ReportQueryValue v-model="editing.args![index+1]!" :fields="fields" :variables="variables" :depth="depth" :choices="choices" /></label>
    </div>
  </Modal>
</template>
<style scoped>
.query-comparison{display:grid;gap:1rem}.query-comparison label{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap}select{border:1px solid hsl(var(--border));background:hsl(var(--background));padding:.35rem .5rem;border-radius:.35rem}
</style>
