<script setup lang="ts">
import OutputPosition from '../query-config/output-position.vue';
import { Badge, Tooltip } from 'ant-design-vue';
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import type { ReportDataset, ReportDatasetField, ReportFormula, ReportParameter, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import type { ReportExternalMetadata } from '../../api/report-data-source-service';
import type { ExpressionField, ExpressionVariable } from './report-query-expression';
import { computed, inject, onBeforeUnmount, provide, ref, watch } from 'vue';
import { Button, Input, InputNumber, Modal, Select, Tag, message } from 'ant-design-vue';
import { datasetConditionFields, datasetFields } from './report-design';
import {filterCatalogOption} from './report-projection';
import { ensureFieldIds } from './report-projection';
import { uniqueQueryAliases } from './report-condition-tree';
import { expressionPreview, expressionTitle, queryExpressionInfo, expressionParameters, expressionFields } from './report-query-expression';
import { reportQueryValidationKey, reportQueryVariablesEditorKey, queryPopupContainer } from './report-query-validation';
import { resultType } from './report-result-rules';
import { canDisableScope, scopeComparison, syncScopeConditions } from './report-scope-conditions';
import {syncModelSources} from './report-dataset-catalog';
import {businessName,reportSourceAliasName,reportSourceLabel} from './report-source-label';
import ReportSimulation from './report-simulation.vue';
import ReportComparison from './report-comparison.vue';
import ReportQueryBoolean from './report-query-boolean.vue';
import ReportLogicEditor from './report-logic-editor.vue';
import ReportQueryCase from './report-query-case.vue';
import ReportQueryValue from './report-query-value.vue';
import ReportFilterManager from './report-filter-manager.vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';
import ReportHavingEditor from './report-having-editor.vue';
const props=defineProps<{dataset:ReportDataset;design:ReportPageDesign;catalog:ReportSourceCatalog;disabled?:boolean;standalone?:boolean;modelQuery?:boolean;external?:boolean;allowExternal?:boolean;metadata?:ReportExternalMetadata}>();
const emit=defineEmits<{'change-root':[string];'remove-relation':[string];'legacy-field':[];'change':[];'select-source':[]}>();
const selectViewport=useSelectViewport();
const tab=ref('输出字段');
const tabs=['输出字段','筛选条件','汇总后过滤条件','排序'];
const sqlOnly=computed(()=>!!props.external||!!props.dataset.modelSources?.length);
const readonly=computed(()=>!!props.disabled||!!props.dataset.sharedDatasetId);
type ScopeCondition=NonNullable<ReportDataset['scopeConditions']>[number];
// 只在编辑者明确操作时更新模型引用，数据集的字段和范围仍由保存端逐项校验。
const outdated = computed(() => !props.external && props.dataset.modelSources?.some(ref => {
  const source = props.catalog.sources.find(item => item.id === ref.id && item.modelKey === ref.key);
  return source?.modelVersion && source.modelVersion !== ref.version;
}));
function refreshSources() {
  if (readonly.value || !outdated.value) return;
  delete props.dataset.modelSources;
  syncModelSources(props.dataset,props.catalog);
  emit('change');
}
const activeScopes=computed(()=>props.dataset.scopeConditions?.filter(condition=>condition.enabled)??[]);
const removedScopes=computed(()=>props.dataset.scopeConditions?.filter(condition=>!condition.enabled)??[]);
function removeScope(condition:ScopeCondition,event:MouseEvent){event.preventDefault();if(readonly.value||!canDisableScope(condition.kind,props.catalog))return;condition.enabled=false;emit('change');}
function restoreScope(condition:ScopeCondition){if(readonly.value)return;condition.enabled=true;emit('change');}
const source=(id:string)=>props.catalog.sources.find(item=>item.id===id);
const edges=computed(()=>props.dataset.relations.map(id=>props.catalog.relations.find(edge=>edge.id===id)).filter(edge=>!!edge));
const alias=computed(()=>uniqueQueryAliases([{key:'root:'+props.dataset.root,name:reportSourceAliasName(source(props.dataset.root))??props.dataset.root},...edges.value.map(edge=>({key:edge.id,name:reportSourceAliasName(source(edge.rightSource))??edge.rightSource}))]));
type RelationCandidate={id:string;leftSource:string;rightSource:string;leftField:string;rightField:string;recommended:boolean};
const available=computed<RelationCandidate[]>(()=>{
  const connected=new Set([props.dataset.root,...edges.value.map(edge=>edge.rightSource)]);
  return props.catalog.sources.filter(source=>source.fields.length).map(target=>{
    const registered=props.catalog.relations.find(edge=>connected.has(edge.leftSource)&&edge.rightSource===target.id&&!props.dataset.relations.includes(edge.id));
    if(registered)return {...registered,recommended:true};
    const hint=props.catalog.relations.find(edge=>connected.has(edge.leftSource)&&edge.rightSource===target.id);
    const root=source(props.dataset.root);
    const right=target.fields.find(field=>root?.fields.some(left=>left.type===field.type))??target.fields[0]!;
    const left=root?.fields.find(field=>field.type===right.type)??root?.fields[0];
    return {id:'q'+crypto.randomUUID().replaceAll('-',''),leftSource:hint?.leftSource??props.dataset.root,rightSource:target.id,leftField:hint?.leftField??left?.id??'',rightField:hint?.rightField??right.id,recommended:false};
  }).sort((a,b)=>Number(b.recommended)-Number(a.recommended));
});
const creationOptions=ref<RelationCandidate[]>([]);const creatingRelation=ref(false);let creationSnapshot:ReportDataset|undefined;
const logWindow = computed(() => !props.external && props.dataset.root === 'accessLogs'
  ? props.dataset.filters.find(item => item.source === 'accessLogs' && item.name === 'createTime'
    && item.period === 'RECENT' && item.operator === 'EQ'
    && (!item.groupPath || (item.groupPath === 'A1' && props.dataset.filters.length === 1 && props.dataset.filterMatch !== 'ANY')))
  : undefined);
function setLogDays(days: number | string | null) {
  const window = logWindow.value;
  if (readonly.value || !window || !Number.isInteger(Number(days)) || Number(days)<1 || Number(days)>90) return;
  window.days = Number(days);
  delete window.groupPath;
}
const rawFields=computed(()=>datasetFields(props.dataset,props.catalog));
const fields=computed<ExpressionField[]>(()=>datasetConditionFields(props.dataset,props.catalog).flatMap(field=>{
  const paths=edges.value.filter(edge=>edge.rightSource===field.source);
  const roles=field.source===props.dataset.root?[undefined,...paths]:paths.length>1?paths:[undefined,...paths];
  return roles.map(role=>({hidden:!!role&&paths.length===1&&field.source!==props.dataset.root,key:(role?'via:'+role.id:field.source)+':'+field.id,title:(reportSourceLabel(source(field.source))||field.sourceTitle)+' / '+businessName(field.title,field.description)+(role?' · '+alias.value[role.id]:''),type:field.type,choices:field.choices,code:(role?alias.value[role.id]:alias.value['root:'+field.source]??alias.value[paths[0]?.id??'']??field.source)+'.'+field.id}));
}));
const direct=(source:string)=>source===props.dataset.root||edges.value.some(edge=>edge.rightSource===source&&(props.dataset.joinRules?.[edge.id]?.mode??'JOIN')==='JOIN');
const conditionFields=computed(()=>fields.value.filter(field=>field.key.startsWith('via:')?(props.dataset.joinRules?.[field.key.split(':')[1]!]?.mode??'JOIN')==='JOIN':direct(field.key.split(':')[0]!)));
const relationFields=computed(()=>{const index=props.dataset.relations.indexOf(editingRelation.value);const allowed=new Set(props.dataset.relations.slice(0,index+1));return conditionFields.value.filter(field=>field.key.startsWith('via:')?allowed.has(field.key.split(':')[1]!):field.key.split(':')[0]===props.dataset.root||edges.value.some(edge=>allowed.has(edge.id)&&edge.rightSource===field.key.split(':')[0]));});
const selectableFields=computed(()=>rawFields.value.filter(field=>direct(field.source)));
const outputFields=computed<ExpressionField[]>(()=>props.dataset.fields.filter(field=>!!field.fieldId).map(field=>({key:field.fieldId!,title:field.title||rawFields.value.find(f=>f.source===field.source&&f.id===field.name)?.title||field.name,type:resultType(field,props.catalog)??'STRING'})));
const variables=computed<ExpressionVariable[]>(()=>[...(props.catalog.filterVariables??[]).map(variable=>({id:variable.id,title:variable.title,type:['AUTHORIZED_ORG_IDS','AUTHORIZED_USER_IDS'].includes(variable.id)?'LIST:'+variable.type:variable.type})),...props.design.parameters.filter(parameter=>!parameter.owner||props.design.components.some(c=>c.id===parameter.owner&&c.dataset===props.dataset.id)&&props.design.components.every(c=>c.dataset!==props.dataset.id||c.id===parameter.owner)).map(parameter=>({id:parameter.key,title:parameter.title||parameter.key,type:parameter.type,page:true,local:!!parameter.owner}))]);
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
const previewDialect=ref(sqlOnly.value?'SQL':'JPQL');
watch(sqlOnly,only=>{if(only)previewDialect.value='SQL';});
const pageVariableCount = computed(() => props.design.parameters.filter(item => !item.owner).length);
const parameterEditing=ref(false);
let parameterSnapshot:ReportPageDesign|undefined;
provide(reportQueryVariablesEditorKey,openParameters);
const parameterDraft=ref<Array<ReportParameter&{locked?:boolean}>>([]);
const parameterTypes={TEXT:'文本',NUMBER:'数值',DATE:'日期',DATETIME:'日期时间',DATE_RANGE:'日期范围',DATETIME_RANGE:'日期时间范围',BOOLEAN:'是 / 否',ORGANIZATION:'组织',ENUM:'枚举',TIME_GRAIN:'时间粒度'};
function openParameters(){if(readonly.value)return;parameterSnapshot=JSON.parse(JSON.stringify(props.design));parameterDraft.value=JSON.parse(JSON.stringify(props.design.parameters.filter(parameter=>!parameter.owner))).map((parameter:ReportParameter)=>({...parameter,locked:expressionParameters(props.dataset).includes(parameter.key)}));parameterEditing.value=true;}
function addParameter(){let index=1;while(parameterDraft.value.some(parameter=>parameter.key===`parameter${index}`))index++;parameterDraft.value.push({key:`parameter${index}`,title:`parameter${index}`,type:'TEXT',required:false,requiredForAll:false});}
function saveParameters(){if(!props.standalone){parameterEditing.value=false;parameterSnapshot=undefined;return;}const names=new Set<string>();for(const parameter of parameterDraft.value){if(!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(parameter.key)||['userId','tenantId','authorizedOrgIds','isSuperAdmin','confidentialLevel'].includes(parameter.key)||names.has(parameter.key)){message.warning('参数标识须有效且不能重复');return;}names.add(parameter.key);parameter.title=props.modelQuery?parameter.title?.trim()||parameter.key:parameter.key;}props.design.parameters.splice(0,props.design.parameters.length,...parameterDraft.value.map(parameter=>({key:parameter.key,title:parameter.title,type:parameter.type,required:!!(props.modelQuery&&parameter.required)||parameter.type==='TIME_GRAIN',requiredForAll:false})));parameterEditing.value=false;parameterSnapshot=undefined;}
function cancelParameters(){if(!props.standalone&&parameterSnapshot){const design=props.design as unknown as Record<string,unknown>;for(const key of Object.keys(design))if(!Object.hasOwn(parameterSnapshot,key))delete design[key];Object.assign(props.design,parameterSnapshot);}parameterEditing.value=false;parameterSnapshot=undefined;}
function restoreDataset(snapshot:ReportDataset){const record=props.dataset as unknown as Record<string,unknown>;for(const key of Object.keys(record))if(!Object.hasOwn(snapshot,key))delete record[key];Object.assign(props.dataset,JSON.parse(JSON.stringify(snapshot)));}
function startRelation(){if(readonly.value||!available.value.length)return;creationSnapshot=JSON.parse(JSON.stringify(props.dataset));creationOptions.value=available.value;creatingRelation.value=true;selectRelation(creationOptions.value[0]!.id);}
function selectRelation(id:string){if(!creationSnapshot)return;restoreDataset(creationSnapshot);beginRelation(id,true);newRelation.value=id;}
function beginRelation(id:string,creating=false){
  if(readonly.value)return;
  const edge=creating?creationOptions.value.find(edge=>edge.id===id):props.catalog.relations.find(edge=>edge.id===id);
  if(!edge)return;
  if(!creating&&(props.dataset.joinRules?.[id]?.mode??'JOIN')!=='JOIN'){message.info('该关联的旧版配置已保留');return;}
  relationSnapshot=JSON.parse(JSON.stringify(creating?creationSnapshot:props.dataset));
  if(creating){
    const descriptor={id,leftSource:edge.leftSource,leftField:edge.leftField,rightSource:edge.rightSource,rightField:edge.rightField};
    if(props.external&&!props.catalog.relations.some(relation=>relation.id===id))(props.dataset.externalRelations??=[]).push(descriptor);
    if(!props.external&&!props.catalog.relations.some(relation=>relation.id===id))(props.dataset.queryRelations??=[]).push(descriptor);
    props.dataset.relations.push(id);(props.dataset.leftRelations??=[]).push(id);(props.dataset.joinRules??={})[id]={mode:'JOIN'};
    syncScopeConditions(props.dataset,props.catalog);syncModelSources(props.dataset,props.catalog);
  }
  const previous=props.dataset.joinRules?.[id]?.expression;
  relationExpression.value=previous?JSON.parse(JSON.stringify(previous)):{op:'AND',args:[{op:'EQ',args:[{op:'FIELD',name:creating&&!('recommended' in edge&&edge.recommended)?'':edge.leftSource+':'+edge.leftField},{op:'FIELD',name:creating&&!('recommended' in edge&&edge.recommended)?'':'via:'+id+':'+edge.rightField}]}]};
  relationLeft.value=props.dataset.leftRelations?.includes(id)??false;editingRelation.value=id;
}
function finishRelation(save:boolean){
  if(save){try{const info=queryExpressionInfo(relationExpression.value,relationFields.value,variables.value);if(info.type!=='BOOLEAN'||info.aggregate)throw new Error('连接条件必须是明细比较条件');}catch(error){message.warning((error as Error).message);return;}
    (props.dataset.joinRules??={})[editingRelation.value]={...props.dataset.joinRules?.[editingRelation.value],mode:'JOIN',expression:relationExpression.value};
    props.dataset.leftRelations=(props.dataset.leftRelations??[]).filter(id=>id!==editingRelation.value);if(relationLeft.value)props.dataset.leftRelations.push(editingRelation.value);
    emit('change');
  }else if(relationSnapshot)restoreDataset(relationSnapshot);
  editingRelation.value='';newRelation.value='';relationSnapshot=undefined;creationSnapshot=undefined;creatingRelation.value=false;creationOptions.value=[];
}
function addFields(){if(props.dataset.fields.length+selectedFields.value.length>64){message.warning('最多添加 64 个输出字段');return;}for(const key of selectedFields.value){const parts=key.split(':');const explicit=parts[0]==='via'?edges.value.find(edge=>edge.id===parts[1]):undefined;const source=explicit?.rightSource??parts[0];const name=explicit?parts[2]:parts[1];if(source&&name){const role=explicit??(source===props.dataset.root?undefined:edges.value.find(edge=>edge.rightSource===source&&(props.dataset.joinRules?.[edge.id]?.mode??'JOIN')==='JOIN'));props.dataset.fields.push({source,name,aggregation:'NONE',...(role?{via:role.id}:{})});}}ensureFieldIds(props.design,props.dataset);selectedFields.value=[];}
function editField(field?:ReportDatasetField){
  if(readonly.value)return;
  if(field&&(field.branches||field.coalesce||field.otherwise||field.reduce)){message.info('已保留旧版计算配置，当前仅供查看');return;}
  fieldCreating.value=!field;
  if(!field&&props.dataset.fields.length>=64){message.warning('最多添加 64 个输出字段');return;}
  if(!field){const anchor=selectableFields.value.find(candidate=>candidate.source===props.dataset.root);if(!anchor)return;field={source:anchor.source,name:anchor.id,aggregation:'NONE',title:'分支字段'};props.dataset.fields.push(field);ensureFieldIds(props.design,props.dataset);fieldExpression.value={op:'CASE',name:'分支字段',args:[{op:'IS_NULL',args:[{op:'FIELD',name:anchor.source+':'+anchor.id}]},{op:'NUMBER',value:'0'},{op:'NULL'}]};}
  else fieldExpression.value=JSON.parse(JSON.stringify(field.formula??{op:'FIELD',name:(field.via&&(field.source===props.dataset.root||edges.value.filter(edge=>edge.rightSource===field!.source).length>1)?'via:'+field.via:field.source)+':'+field.name}));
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
      field.source=selected.source;field.name=selected.id;if(role)field.via=role.id;else if(field.source===props.dataset.root)delete field.via;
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
function setAttributeGroups(field:ReportDatasetField,value:unknown){const groups=Array.isArray(value)?[...new Set(value.map(String).map(name=>name.trim()).filter(Boolean))]:[];if(groups.length>16||groups.some(name=>name.length>64)){message.warning('每个字段最多 16 个权限分组，组名最多 64 个字符');return;}if(groups.length)field.attributeGroups=groups;else delete field.attributeGroups;}
function aggregationChange(field:ReportDatasetField){
  if(field.aggregation!=='NONE'){delete field.grain;delete field.grainParameter;}else delete field.analysis;
  if(['COUNT','UNIQUE'].includes(field.aggregation)&&field.display==='MONEY'){delete field.display;delete field.unit;}emit('change');
}

function cancelField(){if(fieldCreating.value&&editingField.value){const index=props.dataset.fields.indexOf(editingField.value);if(index>=0)props.dataset.fields.splice(index,1);}editingField.value=undefined;fieldCreating.value=false;}
function removeField(index:number){const field=props.dataset.fields[index];if(!field)return;if(field.fieldId&&((props.dataset.havingExpression&&expressionFields(props.dataset.havingExpression).has(field.fieldId))||props.dataset.having?.some(condition=>condition.fieldId===field.fieldId))){message.warning('请先移除引用此字段的汇总后过滤条件');return;}props.dataset.fields.splice(index,1);for(const component of props.design.components.filter(c=>c.dataset===props.dataset.id)){if(component.selectedFields)component.selectedFields=component.selectedFields.filter(id=>id!==field.fieldId);}emit('change');}
function ensurePredicate(key:'whereExpression'|'havingExpression'){if(readonly.value)return;ensureFieldIds(props.design,props.dataset);props.dataset[key]??={op:'AND',args:[]};}
function validate(){try{for(const [key,choices] of [['whereExpression',conditionFields.value],['havingExpression',outputFields.value]] as const){const value=props.dataset[key];if(value&&(value.args?.length||!['AND','OR'].includes(value.op))){const info=queryExpressionInfo(value,choices,variables.value);if(info.type!=='BOOLEAN'||info.aggregate)throw new Error('请检查'+(key==='whereExpression'?'筛选条件':'汇总后过滤条件'));}}return undefined;}catch(error){return(error as Error).message;}}
defineExpose({validate});
const validators=inject(reportQueryValidationKey,undefined);const validationId=Symbol('dataset-expression');validators?.set(validationId,{scope:props.dataset.id,validate});onBeforeUnmount(()=>validators?.delete(validationId));
const objectAlias=(source:string,via?:string)=>alias.value[via??'']??alias.value['root:'+source]??alias.value[edges.value.find(edge=>edge.rightSource===source)?.id??'']??source;
const queryPreview=computed(()=>{const name=(id:string)=>source(id)?.entityName?.split('.').at(-1)??id;const list=props.dataset.fields.map(field=>field.formula?expressionPreview(field.formula,fields.value):`${field.aggregation==='NONE'?'':field.aggregation+'('}${objectAlias(field.source,field.via)}.${field.name}${field.aggregation==='NONE'?'':')'}`);const lines=[`SELECT ${list.join(',\n       ')||'…'}`,`FROM ${name(props.dataset.root)} ${alias.value['root:'+props.dataset.root]}`];for(const edge of edges.value)lines.push(`${props.dataset.leftRelations?.includes(edge.id)?'LEFT JOIN':'JOIN'} ${name(edge.rightSource)} ${alias.value[edge.id]} ON ${expressionPreview(props.dataset.joinRules?.[edge.id]?.expression??{op:'EQ',args:[{op:'FIELD',name:edge.leftSource+':'+edge.leftField},{op:'FIELD',name:edge.rightSource+':'+edge.rightField}]},fields.value)}`);if(props.dataset.whereExpression?.args?.length)lines.push('WHERE '+expressionPreview(props.dataset.whereExpression,fields.value));if(props.dataset.fields.some(field=>field.aggregation!=='NONE')){const groups=props.dataset.fields.filter(field=>field.aggregation==='NONE');if(groups.length)lines.push('GROUP BY '+groups.map(field=>field.formula?expressionPreview(field.formula,fields.value):`${objectAlias(field.source,field.via)}.${field.name}`).join(', '));}if(props.dataset.havingExpression?.args?.length)lines.push('HAVING '+expressionPreview(props.dataset.havingExpression,outputFields.value));const sorted=props.dataset.fields.filter(field=>field.sort).sort((a,b)=>(a.sortPriority??65)-(b.sortPriority??65));if(sorted.length)lines.push('ORDER BY '+sorted.map(field=>(field.formula?expressionPreview(field.formula,fields.value):field.aggregation==='NONE'?objectAlias(field.source,field.via)+'.'+field.name:field.aggregation+'('+objectAlias(field.source,field.via)+'.'+field.name+')')+' '+field.sort+(field.nulls?' NULLS '+field.nulls:'')).join(', '));if(props.dataset.limit)lines.push(previewDialect.value==='SQL'?'FETCH FIRST '+props.dataset.limit+' ROWS ONLY':'-- setMaxResults('+props.dataset.limit+')');return lines.join('\n');});
</script>
<template>
  <div class="query-dataset" data-query-dataset>
    <div class="query-header"><Input v-if="!modelQuery" :value="dataset.title??undefined" @update:value="value=>{if(String(value).trim())dataset.title=String(value);else delete dataset.title}" :disabled="readonly" aria-label="数据集名称" placeholder="数据集名称" :maxlength="128"/><Input v-if="!modelQuery" :value="dataset.remark??undefined" @update:value="value=>{if(String(value).trim())dataset.remark=String(value);else delete dataset.remark}" :disabled="readonly" aria-label="数据集备注" placeholder="备注（可选）" :maxlength="256"/>
      <Button v-if="standalone" size="small" :disabled="readonly" @click="openParameters">查询参数</Button>
      <Badge v-else class="page-variable-badge" :count="pageVariableCount" show-zero>
        <Button :disabled="readonly" @click="openParameters">页面变量</Button>
      </Badge>
      <Tag v-if="dataset.sharedDatasetId">公共引用 · 只读</Tag></div>
    <div v-if="outdated">模型已更新，请刷新后核对输出字段、条件和排序。<Button :disabled="readonly" @click="refreshSources">更新模型版本</Button></div>
    <section class="query-source-region" aria-label="对象关系">
    <div class="query-objects"><label>业务对象 <Select v-bind="selectViewport.select" :get-popup-container="queryPopupContainer" :value="dataset.root" :disabled="readonly||modelQuery" aria-label="业务对象" :options="catalog.sources.map(item=>({value:item.id,label:reportSourceLabel(item)}))" show-search :filter-option="(input,option)=>filterCatalogOption(input,option)" @change="value=>emit('change-root',String(value))"/><code aria-label="业务对象别名">{{alias['root:'+dataset.root]}}</code></label><Button v-if="allowExternal" :disabled="readonly" @click="emit('select-source')">切换数据源</Button><Button :disabled="readonly||!available.length||dataset.relations.length>=7" @click="startRelation">＋ 添加关联对象</Button></div>
    <label v-if="logWindow" class="inline-flex items-center gap-2">创建时间 · 最近
      <InputNumber :value="logWindow.days" @update:value="setLogDays" :disabled="readonly" :min="1" :max="90" :precision="0" aria-label="访问日志天数" /> 天（含今天）
    </label>
    <div class="related-objects"><article v-for="edge in edges" :key="edge.id"><span>{{dataset.leftRelations?.includes(edge.id)?'左连接':'内连接'}}</span><strong>{{reportSourceLabel(source(edge.rightSource))}}</strong><code>{{alias[edge.id]}}</code><Button size="small" :disabled="readonly" @click="beginRelation(edge.id)">编辑连接条件</Button><Button size="small" danger :disabled="readonly" @click="emit('remove-relation',edge.id)">移除</Button></article></div>
    </section>
    <nav aria-label="数据集配置"><button v-for="name in tabs" :key="name" type="button" :aria-current="tab===name?'page':undefined" @click="tab=name;if(name==='筛选条件')ensurePredicate('whereExpression');if(name==='汇总后过滤条件')ensurePredicate('havingExpression')">{{name}}</button></nav>
    <section v-show="tab==='输出字段'">
      <div class="query-fields-add"><Select v-bind="selectViewport.select" :get-popup-container="queryPopupContainer" v-model:value="selectedFields" :max-tag-count="5" mode="multiple" show-search :filter-option="filterCatalogOption" aria-label="选择输出字段" placeholder="选择字段" :disabled="readonly" :options="conditionFields.filter(field=>!field.hidden).map(field=>({value:field.key,label:field.title}))"/><Button :disabled="readonly||!selectedFields.length" @click="addFields">添加字段</Button><Button :disabled="readonly||!rawFields.length||dataset.fields.length>=64" @click="editField()">＋ 分支字段</Button></div>
      <div class="query-field-head"><span>字段 / 表达式</span><span>显示名称</span><span>统计方式</span><span v-if="!modelQuery">权限分组</span><span>操作</span></div>
      <div v-for="(field,index) in dataset.fields" :key="field.fieldId??index" class="query-field-row">
        <div><Tooltip :title="field.formula?expressionPreview(field.formula,fields):undefined" :trigger="['hover','focus']"><Button class="query-field-name" size="small" :disabled="readonly" :aria-label="field.formula?expressionPreview(field.formula,fields):undefined" @click="editField(field)">{{field.branches?'已有分支':field.coalesce?'取首个非空值':field.formula?expressionTitle(field.formula,fields,variables):rawFields.find(item=>item.source===field.source&&item.id===field.name)?.title||field.name}}<span v-if="field.formula"> · 编辑</span></Button></Tooltip><select v-if="edges.filter(edge=>edge.rightSource===field.source).length>1" v-model="field.via" :disabled="readonly" aria-label="输出字段关联角色"><option v-for="edge in edges.filter(edge=>edge.rightSource===field.source)" :key="edge.id" :value="edge.id">{{alias[edge.id]}}</option></select></div>
        <Input :value="field.title??undefined" @update:value="value=>{if(String(value).trim())field.title=String(value);else delete field.title}" :disabled="readonly" aria-label="输出字段名称" :maxlength="128" placeholder="显示名称"/>
        <select v-model="field.aggregation" :disabled="readonly||field.aggregation==='CALC'" aria-label="统计方式" @change="aggregationChange(field)"><option value="NONE">分组 / 明细</option><option value="COUNT">计数</option><option value="UNIQUE">去重计数</option><option v-for="(title,key) in {SUM:'求和',AVG:'平均值',MIN:'最小值',MAX:'最大值'}" :key="key" :value="key">{{title}}</option><option v-if="field.aggregation==='CALC'" value="CALC">表达式统计</option></select>
        <Select v-if="!modelQuery" v-bind="selectViewport.select" :get-popup-container="queryPopupContainer" :value="field.attributeGroups" @update:value="value=>setAttributeGroups(field,value)" :max-tag-count="2" mode="tags" :disabled="readonly" aria-label="权限分组" placeholder="未分组" :options="[...new Set(dataset.fields.flatMap(item=>item.attributeGroups??[]))].map(value=>({value,label:value}))"/>
        <div><OutputPosition :index="index" :count="dataset.fields.length" :disabled="readonly" @move="step=>dataset.fields.splice(index+step,0,dataset.fields.splice(index,1)[0]!)"/><button type="button" :disabled="readonly" @click="removeField(index)">删除</button></div>
      </div>
    </section>
    <section v-show="tab==='筛选条件'">
      <div v-if="dataset.scopeConditions?.length" class="query-fixed" aria-label="固定过滤条件"><strong>固定过滤条件</strong><Tag v-for="condition in activeScopes" :key="condition.source+condition.kind" :closable="!readonly&&canDisableScope(condition.kind,catalog)" @close="event=>removeScope(condition,event)">{{readonly||!canDisableScope(condition.kind,catalog)?'🔒 ':''}}<ReportComparison v-bind="scopeComparison(source(condition.source)?.title||condition.source,condition.kind)"/></Tag><details v-if="removedScopes.length" class="query-removed-scopes"><summary>恢复条件（{{removedScopes.length}}）</summary><div class="flex flex-wrap gap-2 pt-2"><Button v-for="condition in removedScopes" :key="condition.source+condition.kind" size="small" :disabled="readonly" @click="restoreScope(condition)">恢复 <ReportComparison v-bind="scopeComparison(source(condition.source)?.title||condition.source,condition.kind)"/></Button></div></details></div>
      <ReportQueryBoolean v-if="dataset.whereExpression" v-model="dataset.whereExpression" :fields="conditionFields" :variables="variables" :disabled="readonly" :scope="dataset.id"/>
      <div v-if="dataset.filters.length && !(logWindow && dataset.filters.length===1)" class="grid gap-2"><div class="flex items-center justify-between"><strong class="text-sm">已有筛选条件</strong><Tag>旧版条件 · 只读</Tag></div><ReportLogicEditor :rows="dataset.filters" :any="dataset.filterMatch==='ANY'" :labels="dataset.filters.map(row=>(source(row.source)?.title??row.source)+' / '+(source(row.source)?.fields.find(field=>field.id===row.name)?.title??row.name))" disabled/><Tag v-for="(row,index) in dataset.filters.filter(row=>row.context&&!row.groupPath)" :key="index">{{row.name}} · {{variables.find(variable=>variable.id===row.context)?.title??row.context}}</Tag></div><slot name="legacy-filters" />
    </section>
    <section v-show="tab==='汇总后过滤条件'"><ReportQueryBoolean v-if="dataset.havingExpression" v-model="dataset.havingExpression" :fields="outputFields" :variables="variables" :disabled="readonly" :scope="dataset.id"/><div v-if="dataset.having?.length" class="grid gap-2"><div class="flex items-center justify-between"><strong class="text-sm">已有汇总后过滤条件</strong><Tag>旧版条件 · 只读</Tag></div><ReportLogicEditor :rows="dataset.having" :any="dataset.havingMatch==='ANY'" :labels="dataset.having.map(row=>outputFields.find(field=>field.key===row.fieldId)?.title??row.fieldId)" disabled/></div><slot name="legacy-having" /></section>
    <section v-show="tab==='排序'"><ReportHavingEditor :dataset="dataset" :design="design" :catalog="catalog" :disabled="readonly" sort-only/></section>
    <footer><div class="flex flex-wrap items-center gap-3"><label>记录数输出限制 <InputNumber :value="dataset.limit" @change="value=>{if(value==null||value==='')delete dataset.limit;else dataset.limit=Number(value)}" :disabled="readonly" :min="1" :max="2147483646" :precision="0" placeholder="无限制" aria-label="记录数输出限制"/></label><ReportSimulation :dataset="dataset" :catalog="catalog" :variables="variables" :disabled="disabled"/></div><details class="query-structure"><summary>结构预览 <span class="query-language" role="group" aria-label="预览查询语言" @click.stop @keydown.stop><button v-for="language in ['JPQL','SQL']" :key="language" type="button" :aria-pressed="previewDialect===language" :disabled="sqlOnly&&language==='JPQL'" @click.prevent="previewDialect=language">{{language}}</button></span></summary><p class="text-muted-foreground text-xs">{{previewDialect}} 结构示意；固定权限范围与绑定参数由服务端加入。</p><pre>{{queryPreview}}</pre></details></footer>
    <Modal :open="parameterEditing" :title="standalone?'查询参数':'页面变量'" :z-index="1300" :width="standalone ? '42rem' : designModalWidth('52rem')" :get-container="false" ok-text="完成" cancel-text="取消" @ok="saveParameters" @cancel="cancelParameters">
      <ReportFilterManager v-if="!standalone&&parameterEditing" :design="design" :catalog="catalog" :disabled="readonly"/>
      <div v-else-if="standalone" class="grid gap-3"><div v-for="(parameter,index) in parameterDraft" :key="index" class="flex gap-2"><input v-model="parameter.key" :disabled="parameter.locked" aria-label="参数标识" maxlength="64"/><input v-if="modelQuery" v-model="parameter.title" placeholder="参数名称" aria-label="参数名称" maxlength="80"/><label v-if="modelQuery"><input type="checkbox" v-model="parameter.required"/>必填</label><select v-model="parameter.type" :disabled="parameter.locked" aria-label="参数类型"><option v-for="(label,type) in parameterTypes" :key="type" :value="type">{{label}}</option></select><button type="button" :disabled="parameter.locked" @click="parameterDraft.splice(index,1)">删除</button></div><Button size="small" :disabled="parameterDraft.length>=32" @click="addParameter">＋ 添加参数</Button><small v-if="!modelQuery" class="text-muted-foreground">参数类型随表达式保存；引用报表设置标题、必填和默认值。</small></div>
    </Modal>
    <Modal :open="!!editingRelation" :title="creatingRelation?'添加关联对象':'编辑连接条件'" width="68rem" :get-container="false" ok-text="完成" cancel-text="取消" @ok="finishRelation(true)" @cancel="finishRelation(false)"><div class="grid gap-4"><label v-if="creatingRelation">关联对象 <Select v-bind="selectViewport.select" :get-popup-container="queryPopupContainer" :value="newRelation" show-search :filter-option="filterCatalogOption" aria-label="关联对象" class="w-full" :options="creationOptions.map(edge=>({value:edge.id,label:reportSourceLabel(source(edge.rightSource))+(edge.recommended?' · 推荐关联':'' )}))" @change="value=>selectRelation(String(value))"/></label><label>关联方式 <select :value="relationLeft?'LEFT':'INNER'" aria-label="关联方式" @change="relationLeft=($event.target as HTMLSelectElement).value==='LEFT'"><option value="LEFT">左连接</option><option value="INNER">内连接</option></select></label><ReportQueryBoolean v-if="editingRelation" v-model="relationExpression" :fields="relationFields" :variables="variables" :scope="dataset.id" /></div></Modal>
    <Modal :open="!!editingField" title="编辑字段表达式" width="58rem" :get-container="false" ok-text="完成" cancel-text="取消" @ok="saveField" @cancel="cancelField"><div v-if="editingField" class="grid gap-3"><Button v-if="fieldExpression.op==='CASE'" size="small" @click="inlineCase=!inlineCase">{{inlineCase?'组合函数':'直接编辑分支'}}</Button><ReportQueryCase v-if="fieldExpression.op==='CASE'&&inlineCase" v-model="fieldExpression" :fields="conditionFields" :variables="variables"/><ReportQueryValue v-else v-model="fieldExpression" :fields="conditionFields" :variables="variables"/></div></Modal>
  </div>
</template>
<style scoped>
.query-header .page-variable-badge { display: inline-flex; align-self: stretch; margin-inline-end: 0.75rem; }
.page-variable-badge :deep(.ant-btn) { height: auto; align-self: stretch; }
.page-variable-badge :deep(.ant-badge-count) { pointer-events: none; }
.query-structure summary{cursor:pointer}.query-language{display:inline-flex;gap:.25rem;vertical-align:middle;margin-inline-start:.75rem}.query-language button{border:1px solid hsl(var(--border));border-radius:.375rem;padding:.2rem .65rem;font-size:.75rem;background:hsl(var(--background))}.query-language button[aria-pressed="true"]{background:hsl(var(--primary));border-color:hsl(var(--primary));color:hsl(var(--primary-foreground))}.query-language button:disabled{opacity:.45;cursor:not-allowed}.query-dataset{display:grid;gap:1.25rem}.query-header,.query-objects,.query-fields-add{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap}.query-header>*{max-width:20rem}.query-objects label,.query-dataset footer label{display:flex;align-items:center;gap:.75rem}.query-objects :deep(.ant-select){min-width:16rem}.query-source-region{min-width:0;padding:1rem;border:1px solid hsl(var(--border));border-radius:.625rem;background:hsl(var(--muted)/.18);display:grid;gap:1rem}.related-objects{display:grid;justify-items:start;gap:.5rem;margin-inline-start:1.5rem;padding-inline-start:1.25rem;border-inline-start:2px solid hsl(var(--border))}.related-objects:empty{display:none}.related-objects article{position:relative;max-width:100%;flex-wrap:wrap;background:hsl(var(--background));display:flex;align-items:center;gap:.6rem;padding:.6rem .75rem;border:1px solid hsl(var(--border));border-radius:.5rem}.related-objects article::before{content:"";position:absolute;inset-inline-start:-1.25rem;top:1.1rem;width:1.25rem;border-top:2px solid hsl(var(--border))}.related-objects span{font-size:.75rem;color:hsl(var(--muted-foreground))}code{background:hsl(var(--muted));padding:.2rem .5rem;border-radius:.25rem;color:hsl(var(--primary))}nav{display:flex;border-bottom:1px solid hsl(var(--border));gap:1.5rem}nav button{padding:.5rem 0;border-bottom:.15rem solid transparent}nav button[aria-current]{color:hsl(var(--primary));border-color:hsl(var(--primary))}.query-fields-add{margin-bottom:.75rem}.query-fields-add :deep(.ant-select){flex:1;min-width:14rem}.query-field-row,.query-field-head{display:grid;grid-template-columns:minmax(10rem,1.3fr) minmax(8rem,1fr) 9rem minmax(10rem,1fr) 6rem;gap:.5rem;padding:.6rem 0;align-items:center}.query-field-head{font-size:.8rem;color:hsl(var(--muted-foreground))}.query-field-name{background:hsl(var(--primary)/.08);border-color:hsl(var(--primary)/.2);color:hsl(var(--foreground));height:auto;max-width:100%;white-space:normal;text-align:start;padding:.25rem .5rem;line-height:1.5;font-weight:600}.query-field-name:hover{background:hsl(var(--primary)/.14);border-color:hsl(var(--primary)/.35)}.query-removed-scopes{font-size:.75rem;max-width:100%}.query-removed-scopes summary{cursor:pointer;color:hsl(var(--primary))}.query-field-row{border-top:1px solid hsl(var(--border))}.query-field-row button{margin-right:.35rem}.query-fixed{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;padding:.75rem;background:hsl(var(--muted)/.5);border-radius:.5rem;margin-bottom:1rem}.query-dataset footer{border-top:1px solid hsl(var(--border));padding-top:1rem;display:grid;gap:1rem}select{background:hsl(var(--background));border:1px solid hsl(var(--border));padding:.35rem .5rem;border-radius:.35rem}pre{white-space:pre-wrap;font-size:.8rem;margin-top:.75rem}@media(max-width:60rem){.query-field-row,.query-field-head{grid-template-columns:1fr 1fr}.query-field-head{display:none}}
</style>
