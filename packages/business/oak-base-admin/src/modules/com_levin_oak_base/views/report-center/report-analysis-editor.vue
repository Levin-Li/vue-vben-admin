<script setup lang="ts">
import type { ReportAnalysis, ReportDataset, ReportDatasetField, ReportPageDesign, ReportSourceCatalog } from '../../api/report-definition-management-service';
import { computed } from 'vue';
import { allGroups, analysisNames, analysisTitle, ranked, periodCompare, partitions, calendarAnalysis, groupedAnalysis } from './report-analysis';
import { ensureFieldIds,renewFieldId } from './report-projection';
const props=defineProps<{dataset:ReportDataset;field:ReportDatasetField;design:ReportPageDesign;catalog:ReportSourceCatalog;disabled?:boolean}>();
const dims=computed(()=>props.dataset.fields.filter(f=>f.aggregation==='NONE'));
const calculated=computed(()=>dims.value.some(f=>f.formula||f.branches||f.coalesce));
const available=computed(()=>Object.entries(analysisNames).filter(([kind])=>
  kind===props.field.analysis?.kind || (!calculated.value || allGroups(kind)) &&
  (!groupedAnalysis(kind)||!props.dataset.dataSourceId) &&
  (kind!=='CLOSING_BALANCE'||props.field.aggregation==='SUM') &&
  (kind!=='GROUP_TOTAL'||props.field.aggregation!=='UNIQUE') &&
  (!(periodCompare(kind)||calendarAnalysis(kind)) || dims.value.some(f=>f.grain && (kind!=='YOY'||f.grain!=='WEEK')))));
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
  if(!partitions(kind))item.orderId=dims.value.find(f=>f.grain && !(kind==='YOY'&&f.grain==='WEEK'))?.fieldId??dims.value[0]?.fieldId;
  else item.partitionIds=[];
  if(kind==='MOVING_AVG'||kind==='MOVING_SUM')item.span=3;
  if(kind==='TOP_N')item.span=10;
  if(kind==='PERCENTILE')item.span=50;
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
      <label v-else-if="partitions(field.analysis.kind)">分别计算
        <select multiple v-model="field.analysis.partitionIds" @change="renewFieldId(design,dataset,field)" aria-label="分析分区"><option v-for="d in dims" :key="d.fieldId" :value="d.fieldId">{{title(d)}}</option></select> 不选表示全部分组
      </label>
      <label v-else>排序字段
        <select v-model="field.analysis.orderId" @change="renewFieldId(design,dataset,field)" aria-label="分析排序字段">
          <option v-for="d in dims" :key="d.fieldId" :value="d.fieldId" :disabled="(periodCompare(field.analysis.kind)||calendarAnalysis(field.analysis.kind))&&(!d.grain || field.analysis.kind==='YOY' && d.grain==='WEEK')">{{title(d)}}</option>
        </select>
      </label>
      <label v-if="field.analysis.kind==='MOVING_AVG'||field.analysis.kind==='MOVING_SUM'">最近 <input type="number" v-model.number="field.analysis.span" @change="renewFieldId(design,dataset,field)" min="1" max="365" class="w-20" /> 行（含当前行）</label>
      <label v-if="field.analysis.kind==='TOP_N'">每组前 <input type="number" aria-label="每组前几条" min="1" max="100" class="w-20" v-model.number="field.analysis.span" @change="renewFieldId(design,dataset,field)" /> 条</label>
      <label v-if="field.analysis.kind==='PERCENTILE'">百分位数 <input type="number" aria-label="百分位数" min="0" max="100" class="w-20" v-model.number="field.analysis.span" @change="renewFieldId(design,dataset,field)" />，50 对应中位数</label>
      <small v-if="field.analysis.kind==='ABC'">按贡献从大到小，依据本项之前的累计占比分为 A（小于 80%）、B（小于 95%）、C。相同贡献同类，负数不可用。</small>
      <small v-if="field.analysis.kind==='CLOSING_BALANCE'">每期净变化额逐期累计，首期须包含期初额，缺期结转上期余额。</small>
      <small v-if="calendarAnalysis(field.analysis.kind)">各组从首个到最后一个已有日期补齐，按日期升序展示。其他未设补期的指标留空。</small>
      <small v-if="field.analysis.kind==='GROUP_TOTAL'">每行展示分区合计。平均值按原始总额和笔数重算，最小和最大值分别取分区极值。</small>
      <small v-if="groupedAnalysis(field.analysis.kind)">先按条件汇总，再按分组结果计算并分页。补期前后最多 5000 组。</small>
      <small v-if="field.analysis.kind==='RUNNING_SHARE'">按排序字段升序累计，除以同组全部金额或数量。合计为零时留空。</small>
      <small v-if="field.analysis.kind==='MOVING_SUM'">按已有行求和，缺少的月份不占行。</small>
      <small class="w-full text-muted-foreground">先筛选统计结果，再计算排名、排序和选取前几条。{{periodCompare(field.analysis.kind)?'缺少可比较的时期或增长率分母为零时显示空值。':''}}</small>
    </template>
  </fieldset>
</template>
<style scoped>fieldset select,fieldset input {background:hsl(var(--background));color:inherit;border:1px solid hsl(var(--border));border-radius:0.25rem;padding:0.25rem 0.5rem;}</style>
