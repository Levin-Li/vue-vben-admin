<script setup lang="ts">
import type { ReportDatasetField,ReportFormula,ReportSource } from '../../api/report-definition-management-service';
import { computed,ref } from 'vue';
import { formulaInfo } from './report-formula';
import ReportFormulaNode from './report-formula-node.vue';
const props=defineProps<{ field:ReportDatasetField; source?:ReportSource; disabled?:boolean; scalarOnly?:boolean }>();
const emit=defineEmits<{changed:[]}>();
const draft=ref<ReportFormula>();
const fields=computed(()=>props.source?.fields??[]);
const info=computed(()=>{
  const expression=draft.value??props.field.formula;
  if (!expression) return;
  try {
    const type=fields.value.find(f=>f.id===props.field.name)?.type;
    if(!type) throw new Error('当前字段不可用');
    return formulaInfo(expression,fields.value,type);
  } catch(e) {return {error:(e as Error).message};}
});
function edit(){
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
  if(props.disabled || !draft.value || !value || !('type' in value)) return;
  props.field.formula=draft.value;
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
      <ReportFormulaNode v-model="draft" :fields="fields" :depth="0" :scalar-only="scalarOnly" />
      <div class="flex gap-3"><button type="button" class="text-primary" :disabled="!info || 'error' in info" @click="apply">应用公式</button>
        <button type="button" @click="draft=undefined">取消公式编辑</button></div>
    </template>
  </fieldset>
</template>
