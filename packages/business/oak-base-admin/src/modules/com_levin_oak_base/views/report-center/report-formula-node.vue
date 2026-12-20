<script setup lang="ts">
import type { ReportFormula, ReportSourceField } from '../../api/report-definition-management-service';
import { aggregates,functions } from './report-formula';
const props=defineProps<{ fields: ReportSourceField[]; depth:number; scalarOnly?:boolean }>();
const node=defineModel<ReportFormula>({required:true});
function change(op:string) {
  if (op==='BASE') node.value={op};
  else if (op==='FIELD') node.value={op,name:props.fields[0]?.id};
  else if (op==='NUMBER' || op==='TEXT') node.value={op,value:op==='NUMBER'?'0':''};
  else {
    const args:ReportFormula[]=[{op:'BASE'}];
    if(!aggregates.includes(op) && op!=='ABS') args.push(op==='CONCAT'?{op:'TEXT',value:''}:op==='DAYS'?{op:'FIELD',name:props.fields[0]?.id}:{op:'NUMBER',value:op==='ROUND'?'2':'1'});
    // 分位和权重提供可继续调整的默认值。
    if(op==='PERCENTILE')args.push({op:'NUMBER',value:'0.95'});
    if(op==='WEIGHTED_AVG')args.push({op:'FIELD',name:props.fields.find(f=>['INTEGER','DECIMAL'].includes(f.type))?.id});
    if(op==='SUBSTR') args.push({op:'NUMBER',value:'5'});
    node.value={op,args};
  }
}
</script>
<template>
  <div class="grid gap-1">
    <div class="flex flex-wrap gap-2">
      <select :value="node.op" aria-label="公式操作" @change="e=>change((e.target as HTMLSelectElement).value)">
        <option v-for="(title,op) in functions" :key="op" :value="op"
          :disabled="(depth>=8 && !['BASE','FIELD','TEXT','NUMBER'].includes(op)) || (scalarOnly && aggregates.includes(op))">{{ title }}</option>
      </select>
      <select v-if="node.op==='FIELD'" v-model="node.name" aria-label="公式字段">
        <option v-for="field in fields" :key="field.id" :value="field.id">{{ field.title }}</option>
      </select>
      <input v-if="node.op==='NUMBER'||node.op==='TEXT'" v-model="node.value" aria-label="公式常量" maxlength="256" />
    </div>
    <div v-for="(_,i) in node.args" :key="i" class="ml-2 flex flex-wrap items-start gap-2 border-l pl-3">
      <span class="text-muted-foreground pt-1">{{ node.op==='PERCENTILE'?['数值','分位点（0 至 1）'][i]:node.op==='WEIGHTED_AVG'?['数值','权重字段'][i]:node.op==='SUBSTR' ? ['文本','起点','长度'][i] : node.op==='ROUND' ? ['数值','小数位'][i] : '参数 '+(i+1) }}</span>
      <input v-if="i>0 && ['ROUND','SUBSTR'].includes(node.op)" v-model="node.args![i]!.value" aria-label="函数整数参数" maxlength="7" />
      <ReportFormulaNode v-else-if="depth<8" v-model="node.args![i]!" :fields="fields" :depth="depth+1" :scalar-only="scalarOnly || aggregates.includes(node.op)" />
    </div>
  </div>
</template>
<style scoped>select,input { color: inherit; background: hsl(var(--background)); border: 1px solid hsl(var(--border)); border-radius:0.25rem; padding:0.25rem 0.5rem; max-width:100%; }</style>
