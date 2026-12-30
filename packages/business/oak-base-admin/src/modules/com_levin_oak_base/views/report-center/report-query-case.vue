<script setup lang="ts">
import type { ReportFormula } from '../../api/report-definition-management-service';
import type { ExpressionField,ExpressionVariable } from './report-query-expression';
import { computed } from 'vue';
import { Button } from 'ant-design-vue';
import ReportQueryBoolean from './report-query-boolean.vue';
import ReportQueryValue from './report-query-value.vue';
const props=defineProps<{fields:ExpressionField[];variables?:ExpressionVariable[];disabled?:boolean;depth?:number}>();
const value=defineModel<ReportFormula>({required:true});
const args=computed(()=>value.value.args??[]);
function add(){if(props.disabled||args.value.length>=129)return;value.value.args!.splice(args.value.length-1,0,{op:'NOT_NULL',args:[{op:'FIELD',name:props.fields[0]?.key??''}]},{op:'NULL'});}
</script>
<template>
  <div class="query-case-editor">
    <label>短名称 <input :value="value.name??''" :disabled="disabled" maxlength="64" aria-label="分支短名称" placeholder="分支值" @input="event=>{const name=(event.target as HTMLInputElement).value;if(name.trim())value.name=name;else delete value.name;}"/></label>
    <section v-for="index in Math.floor(args.length/2)" :key="index" class="case-arm">
      <header><strong>当</strong><button type="button" :disabled="disabled||args.length<=3" @click="value.args!.splice((index-1)*2,2)">删除此分支</button></header>
      <ReportQueryBoolean v-model="value.args![(index-1)*2]!" :fields="fields" :variables="variables" :disabled="disabled" :depth="(depth??0)+1"/>
      <label>返回 <ReportQueryValue v-model="value.args![(index-1)*2+1]!" :fields="fields" :variables="variables" :disabled="disabled" :depth="(depth??0)+1"/></label>
    </section>
    <Button size="small" :disabled="disabled||args.length>=129" @click="add">＋ 添加分支</Button>
    <label>否则返回 <ReportQueryValue v-model="value.args![args.length-1]!" :fields="fields" :variables="variables" :disabled="disabled" :depth="(depth??0)+1"/></label>
  </div>
</template>
<style scoped>
.query-case-editor{display:grid;gap:1rem}.query-case-editor label{display:flex;align-items:center;gap:.75rem;flex-wrap:wrap}.case-arm{display:grid;gap:.75rem;padding:.75rem;border:1px solid hsl(var(--border));border-left:.2rem solid hsl(var(--primary));border-radius:.5rem}.case-arm header{display:flex;justify-content:space-between}.case-arm header button{color:hsl(var(--destructive));font-size:.8rem}.case-arm header button:disabled{color:hsl(var(--muted-foreground))}input{background:hsl(var(--background));border:1px solid hsl(var(--border));padding:.35rem .5rem;border-radius:.35rem}
</style>
