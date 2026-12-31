<script setup lang="ts">
import {ref,watch,onBeforeUnmount} from 'vue';
import {Button,Modal} from 'ant-design-vue';
import {simulationPlan} from './report-simulation';
import type {ReportDataset,ReportSourceCatalog} from '../../api/report-definition-management-service';
import type {ExpressionVariable} from './report-query-expression';
const props=defineProps<{dataset:ReportDataset;catalog:ReportSourceCatalog;variables:ExpressionVariable[];disabled?:boolean}>();
const open=ref(false),busy=ref(false),sql=ref(''),error=ref(''),rows=ref<unknown[][]>([]);
let worker:Worker|undefined,timer:number|undefined;
// 关闭后清除数据和执行环境，避免后到结果覆盖新设计。
function release(){
  worker?.terminate();worker=undefined;window.clearTimeout(timer);busy.value=false;
}
function close(){release();open.value=false;rows.value=[];sql.value='';error.value=''}
watch(()=>props.dataset,close,{deep:true});
onBeforeUnmount(release);
function run(){
  close();open.value=true;
  try{
    const plan=simulationPlan(props.dataset,props.catalog,props.variables);
    sql.value=plan.sql;busy.value=true;
    const task=new Worker(new URL('./report-simulation.worker.ts',import.meta.url),{type:'module'});
    worker=task;
    task.onmessage=({data})=>{
      if(worker!==task)return;
      if(data.error){
        const prefix=plan.sql.slice(0,data.position-1).split('\n');
        error.value=(data.position?'第 '+prefix.length+' 行，第 '+(prefix.at(-1)!.length+1)+' 列 · ':'')+data.error;
      }else rows.value=data.rows;
      release();
    };
    task.onerror=()=>{error.value='模拟引擎加载失败，请重试';release()};
    timer=window.setTimeout(()=>{error.value='模拟超时，请检查连接条件';release()},30000);
    task.postMessage(plan);
  }catch(e){error.value=(e as Error).message;release()}
}
</script>
<template>
  <Button :disabled="disabled" @click="run">模拟执行 SQL</Button>
  <!-- 与数据集使用同一弹窗容器，防止应用缩放层遮住结果。 -->
  <Modal :get-container="false" :open="open" title="SQL 模拟 · 本地虚构数据" width="56rem" :footer="null" :z-index="1400" @cancel="close">
    <p v-if="busy">正在本地执行…</p>
    <p v-else-if="error" role="alert" class="text-destructive">{{error}}</p>
    <template v-else>
      <p>执行成功 · {{rows.length}} 条</p>
      <div class="overflow-auto"><table><thead><tr><th v-for="(f,i) in dataset.fields" :key="i">{{f.title||catalog.sources.find(s=>s.id===f.source)?.fields.find(c=>c.id===f.name)?.title||f.name}}</th></tr></thead>
        <tbody><tr v-for="(row,i) in rows" :key="i"><td v-for="(v,j) in row" :key="j">{{v??'NULL'}}</td></tr></tbody>
      </table></div>
    </template>
    <details v-if="sql" :open="!!error"><summary>模拟 SQL</summary><pre>{{sql}}</pre></details>
  </Modal>
</template>
<style scoped>
table{margin:1rem 0;width:100%}th,td{padding:.5rem .75rem;border:1px solid hsl(var(--border));text-align:left;white-space:nowrap}th{background:hsl(var(--muted))}pre{white-space:pre-wrap;overflow-wrap:anywhere}summary{cursor:pointer;margin-block:.75rem}
</style>
