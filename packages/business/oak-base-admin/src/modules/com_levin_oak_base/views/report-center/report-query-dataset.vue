<script setup lang="ts">
import type { ReportDataset, ReportDatasetField, ReportFormula, ReportParameter, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import type { ReportExternalMetadata } from '../../api/report-data-source-service';
import type { ExpressionField, ExpressionVariable } from './report-query-expression';
import { computed, inject, onBeforeUnmount, provide, ref, watch } from 'vue';
import { Button, Input, InputNumber, Modal, Select, Tag, message } from 'ant-design-vue';
import { datasetConditionFields, datasetFields } from './report-design';
import { ensureFieldIds } from './report-projection';
import { uniqueQueryAliases } from './report-condition-tree';
import { expressionPreview, expressionTitle, queryExpressionInfo, expressionParameters, expressionFields } from './report-query-expression';
import { reportQueryValidationKey, reportQueryVariablesEditorKey, queryPopupContainer } from './report-query-validation';
import { resultType } from './report-result-rules';
import { scopeNames, syncScopeConditions } from './report-scope-conditions';
import ReportQueryBoolean from './report-query-boolean.vue';
import ReportLogicEditor from './report-logic-editor.vue';
import ReportQueryCase from './report-query-case.vue';
import ReportQueryValue from './report-query-value.vue';
import ReportFilterManager from './report-filter-manager.vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';
import ReportHavingEditor from './report-having-editor.vue';
const props=defineProps<{dataset:ReportDataset;design:ReportPageDesign;catalog:ReportSourceCatalog;disabled?:boolean;standalone?:boolean;external?:boolean;allowExternal?:boolean;metadata?:ReportExternalMetadata}>();
const emit=defineEmits<{'change-root':[string];'remove-relation':[string];'legacy-field':[];'change':[];'select-source':[]}>();
const selectViewport=useSelectViewport();
const tab=ref('输出字段');
const tabs=['输出字段','筛选条件','汇总后过滤条件','排序'];
const readonly=computed(()=>!!props.disabled||!!props.dataset.sharedDatasetId);
const source=(id:string)=>props.catalog.sources.find(item=>item.id===id);
const edges=computed(()=>props.dataset.relations.map(id=>props.catalog.relations.find(edge=>edge.id===id)).filter(edge=>!!edge));
const alias=computed(()=>uniqueQueryAliases([{key:'root:'+props.dataset.root,name:source(props.dataset.root)?.entityName?.split('.').at(-1)??(props.external?source(props.dataset.root)?.title:undefined)??props.dataset.root},...edges.value.map(edge=>({key:edge.id,name:source(edge.rightSource)?.entityName?.split('.').at(-1)??(props.external?source(edge.rightSource)?.title:undefined)??edge.rightSource}))]));
const available=computed(()=>{
  const included=new Set([props.dataset.root,...edges.value.map(edge=>edge.rightSource)]);
  if(!props.external)return props.catalog.relations.filter(edge=>included.has(edge.leftSource)&&edge.rightSource!==props.dataset.root&&!props.dataset.relations.includes(edge.id));
  const root=source(props.dataset.root);if(!root)return [];
  return props.catalog.sources.filter(target=>target.id!==props.dataset.root).flatMap(target=>{
    const proven=props.metadata?.tables.find(table=>table.id===target.id)?.aggregateJoinFieldId;
    const right=target.fields.find(field=>field.id===proven&&root.fields.some(left=>left.type===field.type))??target.fields.find(field=>root.fields.some(left=>left.type===field.type));
    const left=right&&root.fields.find(field=>field.type===right.type);if(!left||!right)return [];
    let number=1;const targetIndex=props.catalog.sources.indexOf(target)+1;while(props.dataset.relations.includes(`join${number}_${targetIndex}`))number++;
    return [{id:`join${number}_${targetIndex}`,leftSource:root.id,leftField:left.id,rightSource:target.id,rightField:right.id,multipliesLeft:proven!==right.id}];
  }).filter(edge=>!props.dataset.relations.includes(edge.id));
});
const rawFields=computed(()=>datasetFields(props.dataset,props.catalog));
const fields=computed<ExpressionField[]>(()=>datasetConditionFields(props.dataset,props.catalog).flatMap(field=>{
  const paths=edges.value.filter(edge=>edge.rightSource===field.source);
  const roles=paths.length>1?paths:[undefined,...paths];
  return roles.map(role=>({hidden:!!role&&paths.length===1,key:(role?'via:'+role.id:field.source)+':'+field.id,title:field.sourceTitle+' / '+field.title+(role?' · '+alias.value[role.id]:''),type:field.type,choices:field.choices,code:(role?alias.value[role.id]:alias.value['root:'+field.source]??alias.value[paths[0]?.id??'']??field.source)+'.'+field.id}));
}));
const direct=(source:string)=>source===props.dataset.root||edges.value.some(edge=>edge.rightSource===source&&(props.dataset.joinRules?.[edge.id]?.mode??'JOIN')==='JOIN');
const conditionFields=computed(()=>fields.value.filter(field=>field.key.startsWith('via:')?(props.dataset.joinRules?.[field.key.split(':')[1]!]?.mode??'JOIN')==='JOIN':direct(field.key.split(':')[0]!)));
const relationFields=computed(()=>{const index=props.dataset.relations.indexOf(editingRelation.value);const allowed=new Set(props.dataset.relations.slice(0,index+1));return conditionFields.value.filter(field=>field.key.startsWith('via:')?allowed.has(field.key.split(':')[1]!):field.key.split(':')[0]===props.dataset.root||edges.value.some(edge=>allowed.has(edge.id)&&edge.rightSource===field.key.split(':')[0]));});
const selectableFields=computed(()=>rawFields.value.filter(field=>direct(field.source)));
const outputFields=computed<ExpressionField[]>(()=>props.dataset.fields.filter(field=>!!field.fieldId).map(field=>({key:field.fieldId!,title:field.title||rawFields.value.find(f=>f.source===field.source&&f.id===field.name)?.title||field.name,type:resultType(field,props.catalog)??'STRING'})));
const variables=computed<ExpressionVariable[]>(()=>[...(props.catalog.filterVariables??[]).map(variable=>({id:variable.id,title:variable.title,type:['AUTHORIZED_ORG_IDS','AUTHORIZED_USER_IDS'].includes(variable.id)?'LIST:'+variable.type:variable.type})),...props.design.parameters.filter(parameter=>!parameter.owner).map(parameter=>({id:parameter.key,title:parameter.title||parameter.key,type:parameter.type,page:true}))]);
const newRelation=ref('');
const editingRelation=ref('');
const relationExpression=ref<ReportFormula>({op:'AND',args:[]});
const relationLeft=ref(true);
let relationSnapshot:ReportDataset|undefined;
const editingField=ref<ReportDatasetField>();
const fieldCreating=ref(false);
const inlineCase=ref(true);
const fieldExpression=ref<ReportFormula>({op:'FIELD',name:''});
const selectedFields=ref<string[]>([]);
const previewDialect=ref(props.external?'SQL':'JPQL');
watch(()=>props.external,external=>{if(external)previewDialect.value='SQL';});
const parameterEditing=ref(false);
let parameterSnapshot:ReportPageDesign|undefined;
provide(reportQueryVariablesEditorKey,openParameters);
const parameterDraft=ref<Array<ReportParameter&{locked?:boolean}>>([]);
const parameterTypes={TEXT:'文本',NUMBER:'数值',DATE:'日期',DATETIME:'日期时间',DATE_RANGE:'日期范围',DATETIME_RANGE:'日期时间范围',BOOLEAN:'是 / 否',ORGANIZATION:'组织',ENUM:'枚举',TIME_GRAIN:'时间粒度'};
function openParameters(){if(readonly.value)return;parameterSnapshot=JSON.parse(JSON.stringify(props.design));parameterDraft.value=JSON.parse(JSON.stringify(props.design.parameters.filter(parameter=>!parameter.owner))).map((parameter:ReportParameter)=>({...parameter,locked:expressionParameters(props.dataset).includes(parameter.key)}));parameterEditing.value=true;}
function addParameter(){let index=1;while(parameterDraft.value.some(parameter=>parameter.key===`parameter${index}`))index++;parameterDraft.value.push({key:`parameter${index}`,title:`parameter${index}`,type:'TEXT',required:false,requiredForAll:false});}
function saveParameters(){if(!props.standalone){parameterEditing.value=false;parameterSnapshot=undefined;return;}const names=new Set<string>();for(const parameter of parameterDraft.value){if(!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(parameter.key)||['userId','tenantId','authorizedOrgIds','isSuperAdmin','confidentialLevel'].includes(parameter.key)||names.has(parameter.key)){message.warning('参数标识须有效且不能重复');return;}names.add(parameter.key);parameter.title=parameter.key;}props.design.parameters.splice(0,props.design.parameters.length,...parameterDraft.value.map(parameter=>({key:parameter.key,title:parameter.key,type:parameter.type,required:parameter.type==='TIME_GRAIN',requiredForAll:false})));parameterEditing.value=false;parameterSnapshot=undefined;}
function cancelParameters(){if(!props.standalone&&parameterSnapshot){const design=props.design as unknown as Record<string,unknown>;for(const key of Object.keys(design))if(!Object.hasOwn(parameterSnapshot,key))delete design[key];Object.assign(props.design,parameterSnapshot);}parameterEditing.value=false;parameterSnapshot=undefined;}
function beginRelation(id:string,creating=false){
  const edge=props.catalog.relations.find(edge=>edge.id===id)??available.value.find(edge=>edge.id===id);if(!edge||readonly.value)return;
  if(!creating&&props.dataset.joinRules?.[id]?.mode&&props.dataset.joinRules[id]!.mode!=='JOIN'){emit('legacy-field');return;}
  relationSnapshot=JSON.parse(JSON.stringify(props.dataset));
  if(creating){if(props.external&&!props.catalog.relations.some(relation=>relation.id===id))(props.dataset.externalRelations??=[]).push({id,leftSource:edge.leftSource,leftField:edge.leftField,rightSource:edge.rightSource,rightField:edge.rightField});props.dataset.relations.push(id);(props.dataset.leftRelations??=[]).push(id);(props.dataset.joinRules??={})[id]={mode:'JOIN'};syncScopeConditions(props.dataset,props.catalog);}
  relationExpression.value=JSON.parse(JSON.stringify(props.dataset.joinRules?.[id]?.expression??{op:'EQ',args:[{op:'FIELD',name:edge.leftSource+':'+edge.leftField},{op:'FIELD',name:(edges.value.filter(item=>item.rightSource===edge.rightSource).length>1?'via:'+edge.id:edge.rightSource)+':'+edge.rightField}]}));
  if(creating&&props.external)relationExpression.value={op:'EQ',args:[{op:'FIELD',name:''},{op:'FIELD',name:''}]};
  relationLeft.value=props.dataset.leftRelations?.includes(id)??false;editingRelation.value=id;newRelation.value='';
}
function finishRelation(save:boolean){
  if(save){try{const info=queryExpressionInfo(relationExpression.value,relationFields.value,variables.value);if(info.type!=='BOOLEAN'||info.aggregate)throw new Error('连接条件必须是明细比较条件');}catch(error){message.warning((error as Error).message);return;}
    (props.dataset.joinRules??={})[editingRelation.value]={...props.dataset.joinRules?.[editingRelation.value],mode:'JOIN',expression:relationExpression.value};
    props.dataset.leftRelations=(props.dataset.leftRelations??[]).filter(id=>id!==editingRelation.value);if(relationLeft.value)props.dataset.leftRelations.push(editingRelation.value);
  }else if(relationSnapshot){const record=props.dataset as unknown as Record<string,unknown>;for(const key of Object.keys(record))if(!Object.hasOwn(relationSnapshot,key))delete record[key];Object.assign(props.dataset,relationSnapshot);}
  editingRelation.value='';relationSnapshot=undefined;
}
function addFields(){if(props.dataset.fields.length+selectedFields.value.length>64){message.warning('最多添加 64 个输出字段');return;}for(const key of selectedFields.value){const [source,name]=key.split(':');if(source&&name){const role=edges.value.find(edge=>edge.rightSource===source&&(props.dataset.joinRules?.[edge.id]?.mode??'JOIN')==='JOIN');props.dataset.fields.push({source,name,aggregation:'NONE',...(role?{via:role.id}:{})});}}ensureFieldIds(props.design,props.dataset);selectedFields.value=[];}
function editField(field?:ReportDatasetField){
  if(readonly.value)return;
  if(field&&(field.branches||field.coalesce||field.otherwise||field.reduce)){emit('legacy-field');return;}
  fieldCreating.value=!field;
  if(!field&&props.dataset.fields.length>=64){message.warning('最多添加 64 个输出字段');return;}
  if(!field){const anchor=selectableFields.value[0];if(!anchor)return;field={source:anchor.source,name:anchor.id,aggregation:'NONE',title:'分支字段'};props.dataset.fields.push(field);ensureFieldIds(props.design,props.dataset);fieldExpression.value={op:'CASE',name:'分支字段',args:[{op:'IS_NULL',args:[{op:'FIELD',name:anchor.source+':'+anchor.id}]},{op:'NUMBER',value:'0'},{op:'NULL'}]};}
  else fieldExpression.value=JSON.parse(JSON.stringify(field.formula??{op:'FIELD',name:(field.via&&edges.value.filter(edge=>edge.rightSource===field!.source).length>1?'via:'+field.via:field.source)+':'+field.name}));
  fieldExpression.value=normalizeFieldExpression(fieldExpression.value,field!);
  inlineCase.value=fieldExpression.value.op==='CASE';
  editingField.value=field;
}
function normalizeFieldExpression(node:ReportFormula,field:ReportDatasetField):ReportFormula{
  const prefix=field.via?'via:'+field.via:field.source;
  if(node.op==='BASE')return {op:'FIELD',name:prefix+':'+field.name};
  if(node.op==='FIELD'&&node.name&&!node.name.includes(':'))return {...node,name:prefix+':'+node.name};
  return {...node,...(node.args?{args:node.args.map(child=>normalizeFieldExpression(child,field))}:{})};
}
function saveField(){
  try{
    const info=queryExpressionInfo(fieldExpression.value,conditionFields.value,variables.value);
    if(info.type==='NULL'||info.type.startsWith('LIST:'))throw new Error('输出字段需要有类型的字段值');
    const field=editingField.value!;
    const previousName=field.formula?.op==='CASE'?field.formula.name:undefined;
    if(fieldExpression.value.op==='FIELD'){
      const key=fieldExpression.value.name??'';const parts=key.split(':');const prefix=parts[0]==='via'?parts[1]:parts[0];const name=parts.at(-1);
      const role=parts[0]==='via'?edges.value.find(edge=>edge.id===prefix):undefined;
      const selected=rawFields.value.find(meta=>meta.source===(role?.rightSource??prefix)&&meta.id===name);
      if(!selected)throw new Error('请选择有效字段');
      if(field.source!==selected.source||field.name!==selected.id){delete field.via;delete field.grain;delete field.grainParameter;delete field.analysis;delete field.reduce;}
      field.source=selected.source;field.name=selected.id;if(role)field.via=role.id;
      delete field.formula;delete field.formulaType;
    }else{
      if(fieldCreating.value||!field.title||field.title==='分支字段'||field.title===previousName)field.title=expressionTitle(fieldExpression.value,fields.value,variables.value).slice(0,128);
      field.formula=fieldExpression.value;field.formulaType=info.type as ReportDatasetField['formulaType'];
      field.aggregation=info.aggregate?'CALC':field.aggregation==='CALC'?'NONE':field.aggregation;
      delete field.grain;delete field.grainParameter;
    }
    if(!['DECIMAL','INTEGER'].includes(info.type)&&['SUM','AVG'].includes(field.aggregation)||info.type==='BOOLEAN'&&['MIN','MAX'].includes(field.aggregation))field.aggregation='NONE';
    if(field.aggregation==='NONE'||!['DECIMAL','INTEGER'].includes(info.type))delete field.analysis;
    if(!['DECIMAL','INTEGER'].includes(info.type)&&!['COUNT','UNIQUE'].includes(field.aggregation)){delete field.display;delete field.unit;}
    delete field.branches;delete field.otherwise;delete field.coalesce;
    editingField.value=undefined;fieldCreating.value=false;emit('change');
  }catch(error){message.warning((error as Error).message);}
}
function setAttributeGroups(field:ReportDatasetField,value:unknown){const groups=Array.isArray(value)?[...new Set(value.map(String).map(name=>name.trim()).filter(Boolean))]:[];if(groups.length>16||groups.some(name=>name.length>64)){message.warning('每个字段最多 16 个属性分组，组名最多 64 个字符');return;}if(groups.length)field.attributeGroups=groups;else delete field.attributeGroups;}
function aggregationChange(field:ReportDatasetField){
  if(field.aggregation!=='NONE'){delete field.grain;delete field.grainParameter;}else delete field.analysis;
  if(['COUNT','UNIQUE'].includes(field.aggregation)&&field.display==='MONEY'){delete field.display;delete field.unit;}emit('change');
}

function cancelField(){if(fieldCreating.value&&editingField.value){const index=props.dataset.fields.indexOf(editingField.value);if(index>=0)props.dataset.fields.splice(index,1);}editingField.value=undefined;fieldCreating.value=false;}
function removeField(index:number){const field=props.dataset.fields[index];if(!field)return;if(field.fieldId&&((props.dataset.havingExpression&&expressionFields(props.dataset.havingExpression).has(field.fieldId))||props.dataset.having?.some(condition=>condition.fieldId===field.fieldId))){message.warning('请先移除引用此字段的汇总后过滤条件');return;}props.dataset.fields.splice(index,1);for(const component of props.design.components.filter(c=>c.dataset===props.dataset.id)){if(component.selectedFields)component.selectedFields=component.selectedFields.filter(id=>id!==field.fieldId);}emit('change');}
function ensurePredicate(key:'whereExpression'|'havingExpression'){if(readonly.value)return;ensureFieldIds(props.design,props.dataset);props.dataset[key]??={op:'AND',args:[]};}
function validate(){try{for(const [key,choices] of [['whereExpression',conditionFields.value],['havingExpression',outputFields.value]] as const){const value=props.dataset[key];if(value&&(value.args?.length||!['AND','OR'].includes(value.op))){const info=queryExpressionInfo(value,choices,variables.value);if(info.type!=='BOOLEAN'||info.aggregate)throw new Error('请检查'+(key==='whereExpression'?'筛选条件':'汇总后过滤条件'));}}return undefined;}catch(error){return(error as Error).message;}}
const validators=inject(reportQueryValidationKey,undefined);const validationId=Symbol('dataset-expression');validators?.set(validationId,{scope:props.dataset.id,validate});onBeforeUnmount(()=>validators?.delete(validationId));
const objectAlias=(source:string,via?:string)=>alias.value[via??'']??alias.value['root:'+source]??alias.value[edges.value.find(edge=>edge.rightSource===source)?.id??'']??source;
const queryPreview=computed(()=>{const name=(id:string)=>source(id)?.entityName?.split('.').at(-1)??id;const list=props.dataset.fields.map(field=>field.formula?expressionPreview(field.formula,fields.value):`${field.aggregation==='NONE'?'':field.aggregation+'('}${objectAlias(field.source,field.via)}.${field.name}${field.aggregation==='NONE'?'':')'}`);const lines=[`SELECT ${list.join(',\n       ')||'…'}`,`FROM ${name(props.dataset.root)} ${alias.value['root:'+props.dataset.root]}`];for(const edge of edges.value)lines.push(`${props.dataset.leftRelations?.includes(edge.id)?'LEFT JOIN':'JOIN'} ${name(edge.rightSource)} ${alias.value[edge.id]} ON ${expressionPreview(props.dataset.joinRules?.[edge.id]?.expression??{op:'EQ',args:[{op:'FIELD',name:edge.leftSource+':'+edge.leftField},{op:'FIELD',name:edge.rightSource+':'+edge.rightField}]},fields.value)}`);if(props.dataset.whereExpression?.args?.length)lines.push('WHERE '+expressionPreview(props.dataset.whereExpression,fields.value));if(props.dataset.fields.some(field=>field.aggregation!=='NONE')){const groups=props.dataset.fields.filter(field=>field.aggregation==='NONE');if(groups.length)lines.push('GROUP BY '+groups.map(field=>field.formula?expressionPreview(field.formula,fields.value):`${objectAlias(field.source,field.via)}.${field.name}`).join(', '));}if(props.dataset.havingExpression?.args?.length)lines.push('HAVING '+expressionPreview(props.dataset.havingExpression,outputFields.value));const sorted=props.dataset.fields.filter(field=>field.sort).sort((a,b)=>(a.sortPriority??65)-(b.sortPriority??65));if(sorted.length)lines.push('ORDER BY '+sorted.map(field=>(field.formula?expressionPreview(field.formula,fields.value):field.aggregation==='NONE'?objectAlias(field.source,field.via)+'.'+field.name:field.aggregation+'('+objectAlias(field.source,field.via)+'.'+field.name+')')+' '+field.sort+(field.nulls?' NULLS '+field.nulls:'')).join(', '));if(props.dataset.limit)lines.push(previewDialect.value==='SQL'?'FETCH FIRST '+props.dataset.limit+' ROWS ONLY':'-- setMaxResults('+props.dataset.limit+')');return lines.join('\n');});
</script>
<template>
  <div class="query-dataset" data-query-dataset>
    <div class="query-header"><Input :value="dataset.title??undefined" @update:value="value=>{if(String(value).trim())dataset.title=String(value);else delete dataset.title}" :disabled="readonly" aria-label="数据集名称" placeholder="数据集名称" :maxlength="128"/><Input :value="dataset.remark??undefined" @update:value="value=>{if(String(value).trim())dataset.remark=String(value);else delete dataset.remark}" :disabled="readonly" aria-label="数据集备注" placeholder="备注（可选）" :maxlength="256"/><Button size="small" :disabled="readonly" @click="openParameters">{{standalone?'查询参数':'页面变量'}}</Button><Tag v-if="dataset.sharedDatasetId">公共引用 · 只读</Tag></div>
    <div class="query-objects"><label>主对象 <Select v-bind="selectViewport.select" :get-popup-container="queryPopupContainer" :value="dataset.root" :disabled="readonly" aria-label="主对象" :options="catalog.sources.map(item=>({value:item.id,label:item.title}))" @change="value=>emit('change-root',String(value))"/><code aria-label="主对象别名">{{alias['root:'+dataset.root]}}</code></label><Button v-if="allowExternal" :disabled="readonly" @click="emit('select-source')">切换数据源</Button><Button :disabled="readonly||!available.length||dataset.relations.length>=7" @click="newRelation=available[0]?.id??''">＋ 添加关联对象</Button></div>
    <div class="related-objects"><article v-for="edge in edges" :key="edge.id"><span>{{dataset.leftRelations?.includes(edge.id)?'左连接':'内连接'}}</span><strong>{{source(edge.rightSource)?.title}}</strong><code>{{alias[edge.id]}}</code><Button size="small" :disabled="readonly" @click="beginRelation(edge.id)">编辑连接条件</Button><Button size="small" danger :disabled="readonly" @click="emit('remove-relation',edge.id)">移除</Button></article></div>
    <nav aria-label="数据集配置"><button v-for="name in tabs" :key="name" type="button" :aria-current="tab===name?'page':undefined" @click="tab=name;if(name==='筛选条件')ensurePredicate('whereExpression');if(name==='汇总后过滤条件')ensurePredicate('havingExpression')">{{name}}</button></nav>
    <section v-show="tab==='输出字段'">
      <div class="query-fields-add"><Select v-bind="selectViewport.select" :get-popup-container="queryPopupContainer" v-model:value="selectedFields" :max-tag-count="5" mode="multiple" show-search aria-label="选择输出字段" placeholder="选择字段" :disabled="readonly" :options="selectableFields.map(field=>({value:field.source+':'+field.id,label:field.sourceTitle+' / '+field.title}))"/><Button :disabled="readonly||!selectedFields.length" @click="addFields">添加字段</Button><Button :disabled="readonly||!rawFields.length||dataset.fields.length>=64" @click="editField()">＋ 分支字段</Button></div>
      <div class="query-field-head"><span>字段 / 表达式</span><span>显示名称</span><span>统计方式</span><span>属性分组</span><span>操作</span></div>
      <div v-for="(field,index) in dataset.fields" :key="field.fieldId??index" class="query-field-row">
        <div><Button size="small" :disabled="readonly" :title="field.formula?expressionPreview(field.formula,fields):undefined" @click="editField(field)">{{field.branches?'已有分支':field.coalesce?'取首个非空值':field.formula?expressionTitle(field.formula,fields,variables):rawFields.find(item=>item.source===field.source&&item.id===field.name)?.title||field.name}}<span v-if="field.formula"> · 编辑</span></Button><select v-if="edges.filter(edge=>edge.rightSource===field.source).length>1" v-model="field.via" :disabled="readonly" aria-label="输出字段关联角色"><option v-for="edge in edges.filter(edge=>edge.rightSource===field.source)" :key="edge.id" :value="edge.id">{{alias[edge.id]}}</option></select></div>
        <Input :value="field.title??undefined" @update:value="value=>{if(String(value).trim())field.title=String(value);else delete field.title}" :disabled="readonly" aria-label="输出字段名称" :maxlength="128" placeholder="显示名称"/>
        <select v-model="field.aggregation" :disabled="readonly||field.aggregation==='CALC'" aria-label="统计方式" @change="aggregationChange(field)"><option value="NONE">分组 / 明细</option><option value="COUNT">计数</option><option value="UNIQUE">去重计数</option><option v-for="(title,key) in {SUM:'求和',AVG:'平均值',MIN:'最小值',MAX:'最大值'}" :key="key" :value="key">{{title}}</option><option v-if="field.aggregation==='CALC'" value="CALC">表达式统计</option></select>
        <Select v-bind="selectViewport.select" :get-popup-container="queryPopupContainer" :value="field.attributeGroups" @update:value="value=>setAttributeGroups(field,value)" :max-tag-count="2" mode="tags" :disabled="readonly" aria-label="属性分组" placeholder="未分组" :options="[...new Set(dataset.fields.flatMap(item=>item.attributeGroups??[]))].map(value=>({value,label:value}))"/>
        <div><button type="button" :disabled="readonly||index===0" aria-label="上移输出字段" @click="dataset.fields.splice(index-1,0,dataset.fields.splice(index,1)[0]!)">↑</button><button type="button" :disabled="readonly||index===dataset.fields.length-1" aria-label="下移输出字段" @click="dataset.fields.splice(index+1,0,dataset.fields.splice(index,1)[0]!)">↓</button><button type="button" :disabled="readonly" @click="removeField(index)">删除</button></div>
      </div>
    </section>
    <section v-show="tab==='筛选条件'">
      <div v-if="dataset.scopeConditions?.length" class="query-fixed"><strong>固定过滤条件</strong><Tag v-for="condition in dataset.scopeConditions" :key="condition.source+condition.kind">🔒 {{source(condition.source)?.title}} · {{scopeNames[condition.kind]}}{{condition.enabled?'':'（按已有授权关闭）'}}</Tag></div>
      <ReportQueryBoolean v-if="dataset.whereExpression" v-model="dataset.whereExpression" :fields="conditionFields" :variables="variables" :disabled="readonly" :scope="dataset.id"/>
      <div v-if="dataset.filters.length" class="grid gap-2"><div class="flex items-center justify-between"><strong class="text-sm">已有筛选条件</strong><Button size="small" :disabled="readonly" @click="emit('legacy-field')">编辑已有条件</Button></div><ReportLogicEditor :rows="dataset.filters" :any="dataset.filterMatch==='ANY'" :labels="dataset.filters.map(row=>(source(row.source)?.title??row.source)+' / '+(source(row.source)?.fields.find(field=>field.id===row.name)?.title??row.name))" disabled/><Tag v-for="(row,index) in dataset.filters.filter(row=>row.context&&!row.groupPath)" :key="index">{{row.name}} · {{variables.find(variable=>variable.id===row.context)?.title??row.context}}</Tag></div><slot name="legacy-filters" />
    </section>
    <section v-show="tab==='汇总后过滤条件'"><ReportQueryBoolean v-if="dataset.havingExpression" v-model="dataset.havingExpression" :fields="outputFields" :variables="variables" :disabled="readonly" :scope="dataset.id"/><div v-if="dataset.having?.length" class="grid gap-2"><div class="flex items-center justify-between"><strong class="text-sm">已有汇总后过滤条件</strong><Button size="small" :disabled="readonly" @click="emit('legacy-field')">编辑已有条件</Button></div><ReportLogicEditor :rows="dataset.having" :any="dataset.havingMatch==='ANY'" :labels="dataset.having.map(row=>outputFields.find(field=>field.key===row.fieldId)?.title??row.fieldId)" disabled/></div><slot name="legacy-having" /></section>
    <section v-show="tab==='排序'"><ReportHavingEditor :dataset="dataset" :design="design" :catalog="catalog" :disabled="readonly" sort-only/></section>
    <footer><label>记录数输出限制 <InputNumber :value="dataset.limit" @change="value=>{if(value==null||value==='')delete dataset.limit;else dataset.limit=Number(value)}" :disabled="readonly" :min="1" :max="2147483646" :precision="0" placeholder="无限制" aria-label="记录数输出限制"/></label><details><summary>结构预览</summary><label>查询语言 <select v-model="previewDialect" aria-label="预览查询语言"><option :disabled="external">JPQL</option><option>SQL</option></select></label><p class="text-muted-foreground text-xs">{{previewDialect}} 结构示意；固定权限范围与绑定参数由服务端加入。</p><pre>{{queryPreview}}</pre></details></footer>
    <Modal :open="parameterEditing" :title="standalone?'查询参数':'页面变量'" :z-index="1300" width="42rem" :get-container="false" ok-text="完成" cancel-text="取消" @ok="saveParameters" @cancel="cancelParameters">
      <ReportFilterManager v-if="!standalone&&parameterEditing" :design="design" :catalog="catalog" :disabled="readonly"/>
      <div v-else-if="standalone" class="grid gap-3"><div v-for="(parameter,index) in parameterDraft" :key="index" class="flex gap-2"><input v-model="parameter.key" :disabled="parameter.locked" aria-label="参数标识" maxlength="64"/><select v-model="parameter.type" :disabled="parameter.locked" aria-label="参数类型"><option v-for="(label,type) in parameterTypes" :key="type" :value="type">{{label}}</option></select><button type="button" :disabled="parameter.locked" @click="parameterDraft.splice(index,1)">删除</button></div><Button size="small" :disabled="parameterDraft.length>=32" @click="addParameter">＋ 添加参数</Button><small class="text-muted-foreground">参数类型随表达式保存；引用报表设置标题、必填和默认值。</small></div>
    </Modal>
    <Modal :open="!!newRelation" title="添加关联对象" width="36rem" :get-container="false" ok-text="配置连接条件" cancel-text="取消" @ok="beginRelation(newRelation,true)" @cancel="newRelation='' "><Select v-bind="selectViewport.select" :get-popup-container="queryPopupContainer" v-model:value="newRelation" aria-label="关联对象" class="w-full" :options="available.map(edge=>({value:edge.id,label:source(edge.rightSource)?.title+' · '+(source(edge.leftSource)?.title??'')}))"/></Modal>
    <Modal :open="!!editingRelation" title="编辑连接条件" width="60rem" :get-container="false" ok-text="完成" cancel-text="取消" @ok="finishRelation(true)" @cancel="finishRelation(false)"><label>关联方式 <select :value="relationLeft?'LEFT':'INNER'" aria-label="关联方式" @change="relationLeft=($event.target as HTMLSelectElement).value==='LEFT'"><option value="LEFT">左连接</option><option value="INNER">内连接</option></select></label><ReportQueryBoolean v-if="editingRelation" v-model="relationExpression" :fields="relationFields" :variables="variables" :scope="dataset.id" /></Modal>
    <Modal :open="!!editingField" title="编辑字段表达式" width="58rem" :get-container="false" ok-text="完成" cancel-text="取消" @ok="saveField" @cancel="cancelField"><div v-if="editingField" class="grid gap-3"><Button v-if="fieldExpression.op==='CASE'" size="small" @click="inlineCase=!inlineCase">{{inlineCase?'组合函数':'直接编辑分支'}}</Button><ReportQueryCase v-if="fieldExpression.op==='CASE'&&inlineCase" v-model="fieldExpression" :fields="conditionFields" :variables="variables"/><ReportQueryValue v-else v-model="fieldExpression" :fields="conditionFields" :variables="variables"/></div></Modal>
  </div>
</template>
<style scoped>
.query-dataset{display:grid;gap:1.25rem}.query-header,.query-objects,.query-fields-add{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap}.query-header>*{max-width:20rem}.query-objects label,.query-dataset footer label{display:flex;align-items:center;gap:.75rem}.query-objects :deep(.ant-select){min-width:16rem}.related-objects{display:flex;gap:.5rem;flex-wrap:wrap}.related-objects article{display:flex;align-items:center;gap:.6rem;padding:.6rem .75rem;border:1px solid hsl(var(--border));border-radius:.5rem}.related-objects span{font-size:.75rem;color:hsl(var(--muted-foreground))}code{background:hsl(var(--muted));padding:.2rem .5rem;border-radius:.25rem;color:hsl(var(--primary))}nav{display:flex;border-bottom:1px solid hsl(var(--border));gap:1.5rem}nav button{padding:.5rem 0;border-bottom:.15rem solid transparent}nav button[aria-current]{color:hsl(var(--primary));border-color:hsl(var(--primary))}.query-fields-add{margin-bottom:.75rem}.query-fields-add :deep(.ant-select){flex:1;min-width:14rem}.query-field-row,.query-field-head{display:grid;grid-template-columns:minmax(10rem,1.3fr) minmax(8rem,1fr) 9rem minmax(10rem,1fr) 6rem;gap:.5rem;padding:.6rem 0;align-items:center}.query-field-head{font-size:.8rem;color:hsl(var(--muted-foreground))}.query-field-row{border-top:1px solid hsl(var(--border))}.query-field-row button{margin-right:.35rem}.query-fixed{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;padding:.75rem;background:hsl(var(--muted)/.5);border-radius:.5rem;margin-bottom:1rem}.query-dataset footer{border-top:1px solid hsl(var(--border));padding-top:1rem;display:grid;gap:1rem}select{background:hsl(var(--background));border:1px solid hsl(var(--border));padding:.35rem .5rem;border-radius:.35rem}pre{white-space:pre-wrap;font-size:.8rem;margin-top:.75rem}@media(max-width:60rem){.query-field-row,.query-field-head{grid-template-columns:1fr 1fr}.query-field-head{display:none}}
</style>
