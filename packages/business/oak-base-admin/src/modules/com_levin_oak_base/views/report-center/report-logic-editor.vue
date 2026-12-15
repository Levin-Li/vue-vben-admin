<script setup lang="ts">
import { computed, ref } from 'vue';
import { groupItems,logicText } from './report-formula';
const props=defineProps<{ rows:{groupPath?:string;context?:string}[]; any:boolean; disabled?:boolean }>();
const from=ref(0), to=ref(1), error=ref('');
const items=computed(()=>props.rows.filter(r=>!r.context));
function group(mode:'A'|'O') {
  if(props.disabled) return;
  error.value=groupItems(items.value,from.value,to.value,mode)?'':'请选择同一层的连续两条或更多条件，最多嵌套六层';
}
function clear() {
  if(props.disabled) return;
  for(const row of props.rows) delete row.groupPath;
  error.value='';
}
</script>
<template>
  <fieldset v-if="items.length>1" :disabled="disabled" class="grid gap-2 rounded border p-2">
    <div>当前组合　<strong>{{ logicText(items,any) }}</strong></div>
    <div class="flex flex-wrap items-center gap-2">
      <span>将第</span>
      <select v-model="from" aria-label="组合起点"><option v-for="(_,i) in items" :value="i" :key="i">{{ i+1 }}</option></select>至
      <select v-model="to" aria-label="组合终点"><option v-for="(_,i) in items" :value="i" :key="i">{{ i+1 }}</option></select>条
      <button type="button" class="text-primary" @click="group('A')">合为一组（且）</button>
      <button type="button" class="text-primary" @click="group('O')">合为一组（或）</button>
      <button type="button" @click="clear">清除分组</button>
    </div>
    <small class="text-muted-foreground">按条件顺序编号，先选外层，再选内层。身份条件独立生效，不参与编号。</small>
    <span v-if="error" role="alert">{{ error }}</span>
  </fieldset>
</template>
<style scoped>select { background: hsl(var(--background)); color: inherit; border: 1px solid hsl(var(--border)); padding: 3px 6px; }</style>
