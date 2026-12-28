<script setup lang="ts">
import { computed, ref } from 'vue';
import { operators } from './report-operators';
import { groupItems,logicText,periods } from './report-formula';
const props=defineProps<{ append?:()=>void; labels?:string[]; rows:{groupPath?:string;context?:string}[]; any:boolean; disabled?:boolean }>();
const from=ref(0), to=ref(1), error=ref('');
const items=computed(()=>props.rows.filter(r=>!r.context||!!r.groupPath));
function group(mode:'A'|'O') {
  if(props.disabled) return;
  if(from.value>=to.value || to.value>=items.value.length){
    error.value='请选择有效范围，组合终点应在起点之后';
    return;
  }
  error.value=groupItems(items.value,from.value,to.value,mode)?'':'请选择同一层的连续两条或更多条件，最多嵌套六层';
}
const dragging=ref<number>();
const tree=computed(()=>{
  const result:{path:string; depth:number; index:number; text:string}[]=[];
  let previous:string[]=[];
  items.value.forEach((row,i)=>{
    const parts=row.groupPath?.split('/')??[];
    parts.forEach((part,depth)=>{
      const path=parts.slice(0,depth+1).join('/');
      if(previous.slice(0,depth+1).join('/')!==path) result.push({depth,index:-1,path,text:part.startsWith('N')?'排除全部满足的记录':part.startsWith('A')?'全部满足':'任一满足'});
    });
    const item=row as {operator?:string;literal?:string;name?:string;fieldId?:string;period?:string;compareField?:string};
    const op=operators('DECIMAL').concat(operators('STRING')).find(o=>o.value===item.operator)?.label;
    const value=item.period?periods[item.period]:item.literal??item.compareField;
    result.push({depth:parts.length,index:i,path:row.groupPath??'',text:'条件 '+(i+1)+' · '+[props.labels?.[i]??item.name??item.fieldId,item.period?'':op,value].filter(Boolean).join(' ')});
    previous=parts;
  });
  return result;
});
function drop(path:string,index=-1) {
  const start=dragging.value;
  dragging.value=undefined;
  if(start==null || props.disabled || start===index)return;
  const row=items.value[start];
  if(!row)return;
  const target=index<0 ? items.value.filter(item=>!path || item.groupPath===path || item.groupPath?.startsWith(path+'/')).at(-1) : items.value[index];
  if(path)row.groupPath=path;else delete row.groupPath;
  if(target && target!==row) {
    const list=props.rows;
    list.splice(list.indexOf(row),1);
    list.splice(list.indexOf(target)+(index<0?1:0),0,row);
  }
}
function insert(parent:string,mode='') {
  if(!props.append || props.disabled)return;
  const paths=items.value.flatMap(row=>row.groupPath?.split('/')??[]);
  let n=1;
  while(paths.includes(mode+n))n++;
  const path=[parent,mode?mode+n:''].filter(Boolean).join('/');
  if(path.split('/').length>6){error.value='最多嵌套六层';return;}
  const last=items.value.filter(r=>r.groupPath===parent||r.groupPath?.startsWith(parent+'/')).at(-1);
  const list=props.rows;
  const at=last?list.indexOf(last)+1:list.length;
  const start=list.length;
  props.append();
  if(mode)props.append();
  const added=list.splice(start);
  if(added.length!==(mode?2:1)){error.value='无法继续添加，请检查条件数量和可选字段';return;}
  for(const row of added)row.groupPath=path;
  list.splice(at,0,...added);
  error.value='';
}
function clear() {
  if(props.disabled) return;
  for(const row of props.rows) delete row.groupPath;
  error.value='';
}
</script>
<template>
  <fieldset v-if="append || items.length>1" :disabled="disabled" class="grid gap-2 rounded border p-2">
    <div v-if="append" class="flex flex-wrap gap-3">
      <button type="button" class="text-primary" @click="insert('','A')">＋ 添加条件组（全部满足）</button>
      <button type="button" class="text-primary" @click="insert('','O')">＋ 添加条件组（任一满足）</button>
      <button type="button" @click="insert('','N')">＋ 排除一组（全部满足）</button>
    </div>
    <div v-if="items.length">当前组合　<strong>{{ logicText(items,any) }}</strong></div>
    <div class="grid gap-1" role="tree" aria-label="条件分组树">
      <div class="bg-muted rounded p-1" @dragover.prevent @drop.stop.prevent="drop('')">{{ any?'任一满足':'全部满足' }} · 拖到此处移至顶层</div>
      <div v-for="(node,n) in tree" :key="n" :style="{marginInlineStart:`${node.depth + 1}rem`}" role="treeitem" :aria-level="node.depth+1"
        class="hover:bg-muted rounded border-l px-2 py-1" :class="node.index<0?'font-semibold':'cursor-move'"
        :draggable="!disabled && node.index>=0" @dragstart.stop="dragging=node.index" @dragend="dragging=undefined"
        @dragover.prevent @drop.stop.prevent="drop(node.path,node.index)">{{node.index<0?'▾':'⠿'}} {{node.text}}
        <span v-if="append && node.index<0" class="text-primary inline-flex flex-wrap gap-3 px-3">
          <button type="button" @click="insert(node.path)">＋ 条件</button>
          <button type="button" @click="insert(node.path,'A')">＋ 全部满足</button>
          <button type="button" @click="insert(node.path,'O')">＋ 任一满足</button>
        </span>
      </div>
    </div>
    <details v-if="items.length>1"><summary>调整已有条件的分组</summary><div class="flex flex-wrap items-center gap-2">
      <span>将第</span>
      <select v-model="from" aria-label="组合起点"><option v-for="(_,i) in items" :value="i" :key="i">{{ i+1 }}{{ labels?.[i] ? ' · ' + labels[i] : '' }}</option></select>至
      <select v-model="to" aria-label="组合终点"><option v-for="(_,i) in items" :value="i" :key="i">{{ i+1 }}{{ labels?.[i] ? ' · ' + labels[i] : '' }}</option></select>条
      <button type="button" class="text-primary" @click="group('A')">合为一组（且）</button>
      <button type="button" class="text-primary" @click="group('O')">合为一组（或）</button>
      <button type="button" @click="clear">清除分组</button>
    </div>
    <small class="text-muted-foreground">按条件顺序编号，先选外层，再选内层。未入组的身份条件独立生效。选择“任一满足”子组后可在组内设置组织或人员变量。</small></details>
    <span v-if="error" role="alert">{{ error }}</span>
  </fieldset>
</template>
<style scoped>select { background: hsl(var(--background)); color: inherit; border: 1px solid hsl(var(--border)); padding: 0.1875rem 0.375rem; }</style>
