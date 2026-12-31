<script setup lang="ts">
import type { ReportFormula } from '../../api/report-definition-management-service';
import type { ExpressionField, ExpressionVariable } from './report-query-expression';
import { computed, inject, ref, watch } from 'vue';
import { Button, Modal, Tooltip } from 'ant-design-vue';
import { expressionFunctions, expressionPreview, expressionTitle } from './report-query-expression';
import {reportQueryVariablesEditorKey} from './report-query-validation';
import ReportQueryCase from './report-query-case.vue';
import ReportQueryValuePicker from './report-query-value-picker.vue';
const props=defineProps<{expanded?:boolean;expectedType?:string;fields:ExpressionField[];variables?:ExpressionVariable[];disabled?:boolean;depth?:number;choices?:Array<{label:string;value:string}>}>();
const value=defineModel<ReportFormula>({required:true});
const editing=ref(false);
const editVariables=inject(reportQueryVariablesEditorKey,undefined);
watch(()=>props.variables?.map(variable=>variable.id+':'+variable.type+':'+!!variable.page).join('|'),()=>{
  if(value.value.op!=='PARAM')return;
  const selected=props.variables?.find(variable=>variable.page&&(variable.id===value.value.name||!value.value.name));
  if(!selected)return;
  value.value.name=selected.id;
  if(selected.type.endsWith('_RANGE')){const endpoint=value.value.value?.endsWith(':END')?'END':'START';value.value.value=selected.type+':'+endpoint;}else value.value.value=selected.type;
},{flush:'sync'});
let snapshot:ReportFormula|undefined;
const args=computed(()=>value.value.args??[]);
const kind=computed(()=>['FIELD','TEXT','NUMBER','NULL','DATE','DATETIME','BOOLEAN','ENV','PARAM','CASE','LIST','BASE'].includes(value.value.op)?value.value.op:'FUNCTION');
const kinds={FIELD:'字段',TEXT:'文本值',NUMBER:'数值',NULL:'空值',DATE:'日期',DATETIME:'日期时间',BOOLEAN:'是 / 否',ENV:'预设变量',PARAM:'页面变量',CASE:'分支值',FUNCTION:'函数',LIST:'集合'};
function choose(op:string){
  const previous=JSON.parse(JSON.stringify(value.value)) as ReportFormula;
  const previousArgs=expressionFunctions[previous.op]?previous.args??[]:[previous];
  if(op==='FUNCTION')op='SUM';
  if(op==='FIELD')value.value={op,name:props.fields[0]?.key??''};
  else if(op==='CASE'){const original=previous.op==='NULL'?{op:'FIELD',name:props.fields[0]?.key??''}:previous;value.value={op,name:'分支值',args:[{op:'NOT_NULL',args:[JSON.parse(JSON.stringify(original))]},original,{op:'NULL'}]};}
  else if(op==='ENV'||op==='PARAM'){const variable=props.variables?.find(v=>!!v.page===(op==='PARAM'));value.value={op,name:variable?.id??'',...(op==='PARAM'&&variable?{value:variable.type.endsWith('_RANGE')?variable.type+':START':variable.type}:{})};}
  else if(op==='NULL')value.value={op};
  else if(op==='LIST')value.value={op,args:[{op:'TEXT',value:''}]};
  else if(expressionFunctions[op]){
    const arity=['CURRENT_DATE','CURRENT_TIMESTAMP'].includes(op)?0:op==='SUBSTR'?3:['ADD','SUB','MUL','DIV','CONCAT','NULLIF','COALESCE','DAYS','ROUND','WEIGHTED_AVG','PERCENTILE'].includes(op)?2:1;
    const dateFunction=['YEAR','MONTH','DAY','HOUR','MINUTE','SECOND','DAYS'].includes(op);
    if(dateFunction&&!['DATE','DATETIME'].includes(previous.op)&&!(previous.op==='FIELD'&&['DATE','DATETIME'].includes(props.fields.find(field=>field.key===previous.name)?.type??''))){const field=props.fields.find(field=>['HOUR','MINUTE','SECOND'].includes(op)?field.type==='DATETIME':['DATE','DATETIME'].includes(field.type));previousArgs[0]=field?{op:'FIELD',name:field.key}:{op:'DATE',value:new Date().toISOString().slice(0,10)};}
    value.value={op,args:Array.from({length:arity},(_,index)=>previousArgs[index]??(index===0?{op:'FIELD',name:props.fields[0]?.key??''}:op==='CONCAT'?{op:'TEXT',value:''}:op==='DAYS'?JSON.parse(JSON.stringify(previousArgs[0]??{op:'FIELD',name:props.fields[0]?.key??''})):{op:'NUMBER',value:index===2?'10':['ADD','SUB','NULLIF','COALESCE'].includes(op)?'0':op==='ROUND'?'2':'1'}))};
  }else value.value={op,value:op==='BOOLEAN'?'true':op==='NUMBER'?'0':''};
}

function chooseExpanded(op:string){choose(op);if(op==='CASE'||!!expressionFunctions[op])open();}
function open(){snapshot=JSON.parse(JSON.stringify(value.value));editing.value=true;}
function close(save:boolean){if(!save&&snapshot)value.value=snapshot;editing.value=false;snapshot=undefined;}
</script>
<template>
  <div class="query-value" :class="{expanded}">
    <ReportQueryValuePicker v-if="expanded" v-model="value" :fields="fields" :variables="variables" :kind="kind" :choices="choices" :disabled="disabled" :expected-type="expectedType" :can-add-variable="!!editVariables" @choose="chooseExpanded" @edit="open" @add-variable="editVariables?.()"/>
    <template v-else>
    <select :value="kind" :disabled="disabled" aria-label="取值类型" @change="choose(($event.target as HTMLSelectElement).value)"><option v-for="(label,key) in kinds" :key="key" :value="key">{{label}}</option><option v-if="kind==='BASE'" value="BASE">原字段值</option></select>
    <select v-if="kind==='FIELD'" v-model="value.name" :disabled="disabled" aria-label="取值字段"><option value="" disabled>请选择字段</option><option v-for="field in fields.filter(field=>!field.hidden||field.key===value.name)" :key="field.key" :value="field.key">{{field.title}}</option></select>
    <template v-else-if="kind==='ENV'||kind==='PARAM'"><select :value="value.name" :disabled="disabled" aria-label="取值变量" @change="event=>{value.name=(event.target as HTMLSelectElement).value;const variable=variables?.find(v=>v.id===value.name&&!!v.page===(kind==='PARAM'));if(kind==='PARAM'&&variable)value.value=variable.type.endsWith('_RANGE')?variable.type+':START':variable.type;}"><option v-for="variable in (variables??[]).filter(v=>!!v.page===(kind==='PARAM'))" :key="variable.id" :value="variable.id">{{variable.title}}</option></select><select v-if="kind==='PARAM'&&variables?.find(v=>v.page&&v.id===value.name)?.type.endsWith('_RANGE')" v-model="value.value" :disabled="disabled" aria-label="范围变量端点"><option :value="variables?.find(v=>v.page&&v.id===value.name)?.type+':START'">范围开始</option><option :value="variables?.find(v=>v.page&&v.id===value.name)?.type+':END'">范围结束</option></select><Button v-if="kind==='PARAM'&&editVariables" size="small" :disabled="disabled" @click="editVariables">＋ 页面变量</Button></template>
    <select v-else-if="kind==='BOOLEAN'" v-model="value.value" :disabled="disabled" aria-label="布尔值"><option value="true">是</option><option value="false">否</option></select>
    <select v-else-if="kind==='TEXT'&&choices?.length" v-model="value.value" :disabled="disabled" aria-label="枚举值"><option value="" disabled>请选择</option><option v-for="choice in choices" :key="choice.value" :value="choice.value">{{choice.label}}</option></select>
    <input v-else-if="['TEXT','NUMBER','DATE','DATETIME'].includes(kind)" :value="value.value" @input="value.value=($event.target as HTMLInputElement).value" :disabled="disabled" aria-label="取值内容" :type="kind==='DATE'?'date':kind==='DATETIME'?'datetime-local':kind==='NUMBER'?'number':'text'" step="any" maxlength="256" />
    <template v-else-if="kind==='CASE'||kind==='FUNCTION'||kind==='LIST'"><Tooltip><template #title><pre>{{expressionPreview(value,fields)}}</pre></template><Button size="small" :disabled="disabled||(depth??0)>15" @click="open">{{expressionTitle(value,fields,variables)}} · 编辑</Button></Tooltip></template>
    </template>
    <Modal :open="editing" :title="kind==='CASE'?'编辑分支值':kind==='LIST'?'编辑集合':'编辑函数'" width="56rem" :get-container="false" ok-text="完成" cancel-text="取消" @ok="close(true)" @cancel="close(false)">
      <div v-if="editing" class="query-value-editor">
        <ReportQueryCase v-if="kind==='CASE'" v-model="value" :fields="fields" :variables="variables" :disabled="disabled" :depth="depth"/>
        <template v-else>
          <select v-if="kind==='FUNCTION'" :value="value.op" aria-label="函数" @change="choose(($event.target as HTMLSelectElement).value)"><option v-for="(title,op) in expressionFunctions" :key="op" :value="op">{{title}}</option></select>
          <div v-for="(_,index) in args" :key="index" class="value-argument"><span>{{kind==='LIST'?'值':'参数'}} {{index+1}}</span><ReportQueryValue v-model="value.args![index]!" :fields="fields" :variables="variables" :depth="(depth??0)+1" :choices="kind==='LIST'?choices:undefined"/><button v-if="kind==='LIST'" type="button" @click="value.args!.splice(index,1)">移除</button></div>
          <Button v-if="kind==='LIST'" size="small" @click="value.args!.push({op:'TEXT',value:''})">＋ 添加值</Button>
        </template>
        <details><summary>表达式预览</summary><pre>{{expressionPreview(value,fields)}}</pre></details>
      </div>
    </Modal>
  </div>
</template>
<style scoped>
.query-value{display:inline-flex;align-items:center;gap:.4rem;flex-wrap:wrap;min-width:0}.query-value.expanded{display:block;width:100%}.query-value-editor{display:grid;gap:1rem}.query-value-editor label,.value-argument{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap}.case-arm{border:1px solid hsl(var(--border));border-left:.2rem solid hsl(var(--primary));padding:.75rem;border-radius:.5rem;display:grid;gap:.75rem}.case-arm header{display:flex;justify-content:space-between}.case-arm button{color:hsl(var(--destructive))}select,input{background:hsl(var(--background));border:1px solid hsl(var(--border));border-radius:.35rem;padding:.35rem .5rem;max-width:24rem;min-width:5rem}pre{white-space:pre-wrap;max-width:48rem;font-size:.8rem}
</style>
