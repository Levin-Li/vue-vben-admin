<script setup lang="ts">
import type {ReportFormula} from '../../api/report-definition-management-service';
import type {ExpressionField,ExpressionVariable} from './report-query-expression';
import {computed,ref,watch} from 'vue';
import {filterCatalogOption} from './report-projection';
import {expressionFunctions,expressionTitle} from './report-query-expression';
const props=defineProps<{fields:ExpressionField[];variables?:ExpressionVariable[];kind:string;disabled?:boolean;expectedType?:string;choices?:Array<{label:string;value:string}>;canAddVariable?:boolean}>();
const value=defineModel<ReportFormula>({required:true});
const emit=defineEmits<{choose:[string];edit:[];'add-variable':[]}>();
const sectionFor=(kind:string)=>kind==='FIELD'?'FIELD':['ENV','PARAM'].includes(kind)?'VARIABLE':['CASE','FUNCTION'].includes(kind)?'EXPRESSION':'VALUE';
const section=ref(sectionFor(props.kind));const search=ref('');
watch(()=>props.kind,kind=>{section.value=sectionFor(kind);search.value='';});
const tabs={FIELD:'字段',VALUE:'固定值',VARIABLE:'变量',EXPRESSION:'分支与函数'};
const fixedTypes={TEXT:'文本',NUMBER:'数值',DATE:'日期',DATETIME:'日期时间',BOOLEAN:'是／否',NULL:'空值',LIST:'集合'};
const visibleFields=computed(()=>props.fields.filter(field=>(!field.hidden||field.key===value.value.name)&&filterCatalogOption(search.value,{label:field.title,value:field.key})));
const visibleVariables=computed(()=>(props.variables??[]).filter(variable=>filterCatalogOption(search.value,{label:variable.title,value:variable.id})));
const groups=[{title:'统计',keys:['SUM','AVG','COUNT','UNIQUE','MIN','MAX']},{title:'数值',keys:['ADD','SUB','MUL','DIV','ABS','ROUND']},{title:'日期',keys:['YEAR','MONTH','DAY','HOUR','MINUTE','SECOND','DAYS','CURRENT_DATE','CURRENT_TIMESTAMP']},{title:'字符串',keys:['CONCAT','SUBSTR','LENGTH','TRIM','UPPER','LOWER']},{title:'空值处理',keys:['COALESCE','NULLIF']},{title:'高级统计',keys:['MEDIAN','PERCENTILE','VAR_POP','STDDEV_POP','WEIGHTED_AVG']}];
function activate(key:string){section.value=key;search.value='';if(key==='VALUE'&&!Object.hasOwn(fixedTypes,props.kind)){const type=props.expectedType;emit('choose',type==='DECIMAL'?'NUMBER':type==='DATE'?'DATE':type==='DATETIME'?'DATETIME':type==='BOOLEAN'?'BOOLEAN':'TEXT');}}
function selectField(field:ExpressionField){if(!props.disabled)value.value={op:'FIELD',name:field.key};}
function selectVariable(variable:ExpressionVariable){if(props.disabled)return;value.value={op:variable.page?'PARAM':'ENV',name:variable.id,...(variable.page?{value:variable.type.endsWith('_RANGE')?variable.type+':START':variable.type}:{})};}
const selectedVariable=computed(()=>props.variables?.find(variable=>variable.page&&variable.id===value.value.name));
const functionMatches=(key:string)=>!!expressionFunctions[key]&&filterCatalogOption(search.value,{label:expressionFunctions[key]+(key==='COALESCE'?' IFNULL':''),value:key});
</script>
<template>
  <div class="value-picker">
    <div class="value-kind-tabs" role="group" aria-label="取值分类"><button v-for="(label,key) in tabs" :key="key" type="button" :disabled="disabled" :aria-pressed="section===key" @click="activate(key)">{{label}}</button></div>
    <input v-if="section!=='VALUE'" v-model="search" class="value-search" :disabled="disabled" :aria-label="section==='FIELD'?'搜索字段':section==='VARIABLE'?'搜索变量':'搜索函数'" :placeholder="section==='FIELD'?'搜索字段（支持拼音）':section==='VARIABLE'?'搜索变量（支持拼音）':'搜索函数（支持拼音）'"/>
    <div class="value-selection-scroll">
      <div v-if="section==='FIELD'" class="value-options" role="listbox" aria-label="可选字段"><button v-for="field in visibleFields" :key="field.key" type="button" role="option" :disabled="disabled" :aria-selected="kind==='FIELD'&&value.name===field.key" @click="selectField(field)">{{field.title}}<span v-if="kind==='FIELD'&&value.name===field.key">✓</span></button><span v-if="!visibleFields.length" class="value-empty">没有匹配字段</span></div>
      <template v-else-if="section==='VARIABLE'">
        <section v-for="page in [false,true]" :key="String(page)" class="variable-category"><h4 v-if="visibleVariables.some(variable=>!!variable.page===page)">{{page?'页面变量':'预设变量'}}</h4><div class="value-options" role="listbox" :aria-label="page?'页面变量':'预设变量'"><button v-for="variable in visibleVariables.filter(variable=>!!variable.page===page)" :key="variable.id" type="button" role="option" :disabled="disabled" :aria-selected="value.op===(page?'PARAM':'ENV')&&value.name===variable.id" @click="selectVariable(variable)">{{variable.title}}<span v-if="value.op===(page?'PARAM':'ENV')&&value.name===variable.id">✓</span></button></div></section>
        <p v-if="!visibleVariables.length" class="value-empty">没有匹配变量</p>
        <button v-if="canAddVariable" class="value-add-variable" type="button" :disabled="disabled" @click="emit('add-variable')">＋ 页面变量</button>
        <div v-if="value.op==='PARAM'&&selectedVariable?.type.endsWith('_RANGE')" class="value-kind-tabs" aria-label="范围变量端点"><button v-for="endpoint in ['START','END']" :key="endpoint" type="button" :disabled="disabled" :aria-pressed="value.value?.endsWith(':'+endpoint)" @click="value.value=selectedVariable!.type+':'+endpoint">{{endpoint==='START'?'范围开始':'范围结束'}}</button></div>
      </template>
      <div v-else-if="section==='VALUE'" class="value-fixed">
        <div class="value-kind-tabs" aria-label="固定值类型"><button v-for="(label,key) in fixedTypes" :key="key" type="button" :disabled="disabled" :aria-pressed="kind===key" @click="emit('choose',key)">{{label}}</button></div>
        <div v-if="kind==='TEXT'&&choices?.length" class="value-options" role="listbox" aria-label="枚举值"><button v-for="choice in choices" :key="choice.value" type="button" role="option" :disabled="disabled" :aria-selected="value.value===choice.value" @click="value.value=choice.value">{{choice.label}}</button></div>
        <input v-else-if="['TEXT','NUMBER','DATE','DATETIME'].includes(kind)" :value="value.value" :disabled="disabled" aria-label="取值内容" :type="kind==='DATE'?'date':kind==='DATETIME'?'datetime-local':kind==='NUMBER'?'number':'text'" step="any" maxlength="256" @input="value.value=($event.target as HTMLInputElement).value"/>
        <div v-else-if="kind==='BOOLEAN'" class="value-kind-tabs" aria-label="布尔值"><button v-for="option in ['true','false']" :key="option" type="button" :disabled="disabled" :aria-pressed="value.value===option" @click="value.value=option">{{option==='true'?'是':'否'}}</button></div>
        <button v-else-if="kind==='LIST'" type="button" class="value-expression-chip" :disabled="disabled" @click="emit('edit')">{{expressionTitle(value,fields,variables)}} · 编辑集合</button>
        <span v-else-if="kind==='NULL'" class="value-empty">空值</span>
      </div>
      <div v-else class="value-functions">
        <button type="button" class="value-expression-chip" :disabled="disabled" @click="emit('choose','CASE')">＋ {{kind==='CASE'?'编辑分支':'添加分支'}}</button>
        <section v-for="group in groups.filter(group=>group.keys.some(functionMatches))" :key="group.title"><h4>{{group.title}}</h4><div class="value-options"><button v-for="key in group.keys.filter(functionMatches)" :key="key" type="button" :disabled="disabled" :aria-pressed="value.op===key" @click="emit('choose',key)">{{expressionFunctions[key]}}<small v-if="key==='COALESCE'">IFNULL</small></button></div></section>
      </div>
    </div>
  </div>
</template>
<style scoped>
.value-picker{display:grid;gap:.75rem;min-width:0}.value-kind-tabs{display:flex;gap:.25rem;flex-wrap:wrap}.value-kind-tabs button{padding:.4rem .6rem;border:1px solid hsl(var(--border));border-radius:.375rem;background:hsl(var(--background));font-size:.8rem}.value-kind-tabs button[aria-pressed="true"]{background:hsl(var(--primary));color:hsl(var(--primary-foreground));border-color:hsl(var(--primary))}.value-search,.value-fixed input{border:1px solid hsl(var(--border));border-radius:.4rem;padding:.5rem .65rem;min-width:0;width:100%;background:hsl(var(--background))}.value-selection-scroll{max-height:min(27rem,45vh);overflow:auto;min-height:8rem;padding:.125rem}.value-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr));gap:.5rem}.value-options button,.value-expression-chip{display:flex;justify-content:space-between;align-items:center;gap:.5rem;min-height:2.5rem;padding:.5rem .65rem;text-align:start;border:1px solid hsl(var(--border));border-radius:.4rem;background:hsl(var(--background));overflow-wrap:anywhere;font-size:.85rem;white-space:normal}.value-options button[aria-selected="true"],.value-options button[aria-pressed="true"],.value-expression-chip{background:hsl(var(--primary)/.08);border-color:hsl(var(--primary)/.45);color:hsl(var(--primary))}.variable-category,.value-functions>section{margin-bottom:.75rem}.value-functions h4,.variable-category h4{font-size:.75rem;color:hsl(var(--muted-foreground));margin-bottom:.5rem}.value-functions{display:grid;gap:.75rem}.value-fixed{display:grid;gap:.75rem}.value-empty{font-size:.8rem;color:hsl(var(--muted-foreground));padding:.5rem}.value-add-variable{color:hsl(var(--primary));font-size:.8rem;margin:.5rem 0}.value-options small{font-size:.65rem;color:hsl(var(--muted-foreground))}button:disabled{opacity:.5;cursor:not-allowed}
</style>
