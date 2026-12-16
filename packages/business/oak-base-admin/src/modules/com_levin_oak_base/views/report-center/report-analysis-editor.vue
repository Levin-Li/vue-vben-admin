<script setup lang="ts">
import type { ReportAnalysis, ReportDataset, ReportDatasetField, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { allGroups, analysisNames, analysisTitle, ranked, periodCompare } from './report-analysis';
import { ensureFieldIds,renewFieldId } from './report-projection';
const props=defineProps<{dataset:ReportDataset;field:ReportDatasetField;design:ReportPageDesign;catalog:ReportSourceCatalog;disabled?:boolean}>();
const dims=computed(()=>props.dataset.fields.filter(f=>f.aggregation==='NONE'));
const calculated=computed(()=>dims.value.some(f=>f.formula||f.branches||f.coalesce));
const available=computed(()=>Object.entries(analysisNames).filter(([kind])=>
  kind===props.field.analysis?.kind || (!calculated.value || allGroups(kind)) &&
  (!periodCompare(kind) || dims.value.some(f=>f.grain && (kind!=='YOY'||f.grain!=='WEEK')))));
const title=(f:ReportDatasetField)=>f.title||props.catalog.sources.find(s=>s.id===f.source)?.fields.find(x=>x.id===f.name)?.title||'分组字段不可用';
function choose(raw:string){
  if(props.disabled)return;
  ensureFieldIds(props.design,props.dataset);
  renewFieldId(props.design,props.dataset,props.field);
  if(!raw){delete props.field.analysis;return;}
  const kind=raw as ReportAnalysis['kind'];
  const item:ReportAnalysis={kind};
  if(ranked(kind))item.direction='DESC';
  if(periodCompare(kind))item.mode='GROWTH';
  if(!ranked(kind)&&kind!=='SHARE')item.orderId=dims.value.find(f=>f.grain && !(kind==='YOY'&&f.grain==='WEEK'))?.fieldId??dims.value[0]?.fieldId;
  else item.partitionIds=[];
  if(kind==='MOVING_AVG')item.span=3;
  props.field.analysis=item;
}
function copy(){
  if(props.disabled || props.dataset.fields.length>=64)return;
  ensureFieldIds(props.design,props.dataset);
  const field:ReportDatasetField=JSON.parse(JSON.stringify(props.field));
  delete field.sort;delete field.sortPriority;delete field.nulls;
  renewFieldId(props.design,props.dataset,field);
  props.dataset.fields.push(field);
}
</script>
<template>
  <fieldset :disabled="disabled" class="flex w-full flex-wrap items-center gap-2 rounded border p-2">
    <label>统计分析
      <select aria-label="统计分析" :value="field.analysis?.kind??''" @change="e=>choose((e.target as HTMLSelectElement).value)">
        <option value="">原指标</option>
        <option v-for="[key,label] in available" :key="key" :value="key">{{label}}</option>
      </select>
    </label>
    <button type="button" class="text-primary" :disabled="dataset.fields.length>=64" @click="copy">复制指标</button>
    <template v-if="field.analysis">
      <strong>{{analysisTitle(field.analysis)}}</strong>
      <label v-if="periodCompare(field.analysis.kind)">结果
        <select v-model="field.analysis.mode" @change="renewFieldId(design,dataset,field)" aria-label="周期比较结果"><option value="VALUE">对比期值</option><option value="DIFF">差额</option><option value="GROWTH">增长率（%）</option></select>
      </label>
      <label v-if="ranked(field.analysis.kind)">排名方向
        <select v-model="field.analysis.direction" @change="renewFieldId(design,dataset,field)" aria-label="排名方向"><option value="DESC">从高到低</option><option value="ASC">从低到高</option></select>
      </label>
      <small v-if="calculated && allGroups(field.analysis.kind) && !field.analysis.partitionIds?.length">按全部分组计算</small>
      <label v-else-if="ranked(field.analysis.kind)||field.analysis.kind==='SHARE'">分别计算
        <select multiple v-model="field.analysis.partitionIds" @change="renewFieldId(design,dataset,field)" aria-label="分析分区"><option v-for="d in dims" :key="d.fieldId" :value="d.fieldId">{{title(d)}}</option></select> 不选表示全部分组
      </label>
      <label v-else>排序字段
        <select v-model="field.analysis.orderId" @change="renewFieldId(design,dataset,field)" aria-label="分析排序字段">
          <option v-for="d in dims" :key="d.fieldId" :value="d.fieldId" :disabled="periodCompare(field.analysis.kind)&&(!d.grain || field.analysis.kind==='YOY' && d.grain==='WEEK')">{{title(d)}}</option>
        </select>
      </label>
      <label v-if="field.analysis.kind==='MOVING_AVG'">最近 <input type="number" v-model.number="field.analysis.span" @change="renewFieldId(design,dataset,field)" min="1" max="365" class="w-20" /> 行（含当前行）</label>
      <small class="w-full text-muted-foreground">先筛选统计结果，再计算排名、排序和选取前几条。{{periodCompare(field.analysis.kind)?'缺少可比较的时期或增长率分母为零时显示空值。':''}}</small>
    </template>
  </fieldset>
</template>
<style scoped>fieldset select,fieldset input {background:hsl(var(--background));color:inherit;border:1px solid hsl(var(--border));border-radius:0.25rem;padding:0.25rem 0.5rem;}</style>
