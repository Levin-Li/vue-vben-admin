<script setup lang="ts">
import type { ReportAnalysis, ReportDataset, ReportDatasetField, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { analysisNames, analysisTitle, ranked, periodCompare } from './report-analysis';
import { ensureFieldIds,renewFieldId } from './report-projection';
const props=defineProps<{dataset:ReportDataset;field:ReportDatasetField;design:ReportPageDesign;catalog:ReportSourceCatalog;disabled?:boolean}>();
const dims=computed(()=>props.dataset.fields.filter(f=>f.aggregation==='NONE'));
const title=(f:ReportDatasetField)=>f.title||props.catalog.sources.find(s=>s.id===f.source)?.fields.find(x=>x.id===f.name)?.title||'维度不可用';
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
        <option v-for="(label,key) in analysisNames" :key="key" :value="key">{{label}}</option>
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
      <label v-if="ranked(field.analysis.kind)||field.analysis.kind==='SHARE'">分区
        <select multiple v-model="field.analysis.partitionIds" @change="renewFieldId(design,dataset,field)" aria-label="分析分区"><option v-for="d in dims" :key="d.fieldId" :value="d.fieldId">{{title(d)}}</option></select> 不选表示全部分组
      </label>
      <label v-else>排序维度
        <select v-model="field.analysis.orderId" @change="renewFieldId(design,dataset,field)" aria-label="分析排序维度">
          <option v-for="d in dims" :key="d.fieldId" :value="d.fieldId" :disabled="periodCompare(field.analysis.kind)&&(!d.grain || field.analysis.kind==='YOY' && d.grain==='WEEK')">{{title(d)}}</option>
        </select>
      </label>
      <label v-if="field.analysis.kind==='MOVING_AVG'">最近 <input type="number" v-model.number="field.analysis.span" @change="renewFieldId(design,dataset,field)" min="1" max="365" class="w-20" /> 行（含当前行）</label>
      <small class="w-full text-muted-foreground">先执行统计后筛选，再分析、排序和限榜。{{periodCompare(field.analysis.kind)?'请选择按年、季、月或日分组的时间列。缺少对比期或增长率分母为零时显示空值。':'有序分析按排序维度升序，其他维度分别计算。'}}</small>
    </template>
  </fieldset>
</template>
<style scoped>fieldset select,fieldset input {background:hsl(var(--background));color:inherit;border:1px solid hsl(var(--border));border-radius:4px;padding:4px 8px;}</style>
