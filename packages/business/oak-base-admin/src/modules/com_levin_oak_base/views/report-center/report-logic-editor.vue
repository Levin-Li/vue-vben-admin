<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import ReportConditionTreeEditor from './report-condition-tree-editor.vue';
import type { ConditionRow } from './report-condition-tree';
import { operators } from './report-operators';
import { periods } from './report-formula';
interface LegacyRow extends ConditionRow {context?:string;parameter?:string;operator?:string;literal?:string;name?:string;fieldId?:string;period?:string;compareField?:string}
const props=defineProps<{append?:()=>void;labels?:string[];rows:LegacyRow[];any:boolean;disabled?:boolean}>();
// 历史未分组的身份条件保持独立相与，不能被编辑业务组的或与取反改变。
const editable=ref<LegacyRow[]>(props.rows.filter(row=>!row.context||!!row.groupPath));
let syncing=false;
watch(()=>[props.rows,props.rows.length] as const,()=>{if(!syncing)editable.value=props.rows.filter(row=>!row.context||!!row.groupPath);},{flush:'sync'});
const items=computed(()=>editable.value);
const labels=computed(()=>new Map(items.value.map((row,index)=>[row,props.labels?.[index]??row.name??row.fieldId??'条件'])));
function create(){if(!props.append||props.disabled)return undefined;const previous=props.rows.length;syncing=true;try{props.append();return props.rows.splice(previous)[0];}finally{syncing=false;}}
function summary(raw:ConditionRow){const row=raw as LegacyRow;const operator=operators('DECIMAL').concat(operators('STRING')).find(op=>op.value===row.operator)?.label??row.operator;return [labels.value.get(row),row.period?'':operator,row.period?periods[row.period]:row.context??row.literal??(row.parameter?`参数「${row.parameter}」`:row.compareField)].filter(Boolean).join(' ');}
function changed(){const independent=props.rows.filter(row=>row.context&&!row.groupPath);syncing=true;try{props.rows.splice(0,props.rows.length,...independent,...editable.value);}finally{syncing=false;}}
</script>
<template><ReportConditionTreeEditor :rows="editable" :create="create" :summary="summary" :any="any" :disabled="disabled||!append&&rows.length===0" @change="changed"/></template>
