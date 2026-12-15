<script setup lang="ts">
import type { ReportDataset,ReportJoinRule,ReportSourceCatalog } from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { joinModes,modeOf,roleName,roles,switchMode } from './report-join-rules';
import { operators,valueOptions } from './report-operators';
import { syncScopeConditions } from './report-scope-conditions';
const props=defineProps<{dataset:ReportDataset;catalog:ReportSourceCatalog;disabled?:boolean}>();
const source=(id:string)=>props.catalog.sources.find(s=>s.id===id);
const edges=computed(()=>props.dataset.relations.flatMap(id=>props.catalog.relations.find(r=>r.id===id)??[]));
const choices=computed(()=>props.catalog.relations.filter(edge=>!props.dataset.relations.includes(edge.id) &&
  (props.dataset.root===edge.leftSource||edges.value.some(e=>e.rightSource===edge.leftSource)) &&
  edge.rightSource!==props.dataset.root && roles(props.dataset,props.catalog,edge.rightSource).length &&
  !edges.value.some(e=>e.leftSource===edge.rightSource)));
const fields=(sourceId:string)=>source(sourceId)?.fields.filter(f=>f.type!=='ORGANIZATION')??[];
function rule(id:string) {
  const rules=props.dataset.joinRules??={};
  return rules[id]??={mode:'JOIN'};
}
function add(id:string) {
  if(props.disabled||props.dataset.relations.length>=7||!choices.value.some(e=>e.id===id))return;
  props.dataset.relations.push(id);
  (props.dataset.leftRelations??=[]).push(id);
  switchMode(props.dataset,props.catalog,id,'JOIN');
  syncScopeConditions(props.dataset,props.catalog);
}
function addCondition(id:string,sourceId:string){
  const field=fields(sourceId)[0];
  if(props.disabled||!field)return;
  (rule(id).conditions??=[]).push({name:field.id,operator:'EQ',literal:''});
}
function title(id:string,text:string) {
  if(text.trim())rule(id).title=text;
  else delete rule(id).title;
}
</script>
<template>
  <fieldset v-if="edges.length" class="mt-3 grid gap-2" :disabled="disabled">
    <div v-for="(edge,index) in edges" :key="edge.id" class="grid gap-2 rounded border p-3">
      <div class="flex flex-wrap items-center gap-2">
        <strong>{{source(edge.leftSource)?.title}} → {{source(edge.rightSource)?.title}}</strong>
        <input :aria-label="'关联角色 '+(index+1)" :placeholder="roleName(dataset,catalog,edge.id)" maxlength="64"
          :value="dataset.joinRules?.[edge.id]?.title" @input="e=>title(edge.id,(e.target as HTMLInputElement).value)" />
        <select :value="modeOf(dataset,edge.id)" :aria-label="'关联处理 '+(index+1)"
          @change="e=>switchMode(dataset,catalog,edge.id,(e.target as HTMLSelectElement).value as ReportJoinRule['mode'])">
          <option v-for="(name,key) in joinModes" :key="key" :value="key">{{name}}</option>
        </select>
        <button type="button" class="text-primary" :disabled="!fields(edge.rightSource).length || (dataset.joinRules?.[edge.id]?.conditions?.length??0)>=16"
          @click="addCondition(edge.id,edge.rightSource)">＋ 匹配条件</button>
      </div>
      <small class="text-muted-foreground">{{modeOf(dataset,edge.id)==='SUMMARY'?'先按关联键汇总，再对每个主记录的结果进行统计。在字段与统计中选择预聚合方式。':
        modeOf(dataset,edge.id)==='JOIN'?'全部条件在关联时生效。左连接保留没有匹配记录的主表行。':'只检查是否存在符合全部条件的记录，不展开右表字段。'}}</small>
      <div v-for="(test,k) in dataset.joinRules?.[edge.id]?.conditions" :key="k" class="flex flex-wrap items-center gap-2">
        <select v-model="test.name" aria-label="匹配字段" @change="test.operator='EQ';test.literal=''">
          <option v-for="f in fields(edge.rightSource)" :key="f.id" :value="f.id">{{f.title}}</option>
        </select>
        <select v-model="test.operator" aria-label="匹配操作符">
          <option v-for="op in operators(fields(edge.rightSource).find(f=>f.id===test.name)?.type).filter(o=>!['ONE_OF','NOT_IN','IS_NULL','NOT_NULL'].includes(o.value))" :key="op.value" :value="op.value">{{op.label}}</option>
        </select>
        <select v-if="valueOptions(fields(edge.rightSource).find(f=>f.id===test.name))" aria-label="匹配选项" v-model="test.literal">
          <option v-for="o in valueOptions(fields(edge.rightSource).find(f=>f.id===test.name))" :key="o.value" :value="o.value">{{o.label}}</option>
        </select>
        <input v-else aria-label="匹配值" maxlength="256" v-model="test.literal" placeholder="输入固定值" />
        <button type="button" @click="rule(edge.id).conditions?.splice(k,1)">移除匹配条件</button>
      </div>
    </div>
    <select v-if="choices.length" aria-label="添加同一对象的其他角色" value="" @change="e=>add((e.target as HTMLSelectElement).value)">
      <option value="">＋ 添加同一对象的其他角色</option>
      <option v-for="edge in choices" :key="edge.id" :value="edge.id">{{source(edge.leftSource)?.title}} → {{roleName(dataset,catalog,edge.id)}}</option>
    </select>
  </fieldset>
</template>
<style scoped>select,input{color:inherit;background:hsl(var(--background));border:1px solid hsl(var(--border));border-radius:4px;padding:4px 8px;max-width:100%}</style>
