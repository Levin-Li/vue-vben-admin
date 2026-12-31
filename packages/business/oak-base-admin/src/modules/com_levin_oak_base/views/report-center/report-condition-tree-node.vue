<script setup lang="ts">
import { Tooltip } from 'ant-design-vue';
import type { ConditionNode, ConditionRow } from './report-condition-tree';
import ReportComparison from './report-comparison.vue';
import { computed, ref } from 'vue';
import { Dropdown, Menu, MenuItem } from 'ant-design-vue';
import { queryMenuPopupContainer } from './report-query-validation';
defineOptions({ name: 'ReportConditionTreeNode' });
const props = defineProps<{ node: ConditionNode; root?: boolean; disabled?: boolean; summary: (row: ConditionRow) => string; comparison?:(row:ConditionRow)=>{left:string;operator:string;right:string}|undefined }>();
const emit = defineEmits<{ change: []; add: [string, boolean]; remove: [string, boolean]; edit: [ConditionRow] }>();
const parts=computed(()=>props.node.kind==='condition'?props.comparison?.(props.node.row):undefined);
const collapsed = ref(false);
const adding = ref(false);
const removing = ref(false);
function toggleLogic() { if (!props.disabled && props.node.kind === 'group') { props.node.logic = props.node.logic === 'AND' ? 'OR' : 'AND'; emit('change'); } }
function addCondition(group: boolean) { adding.value = false; collapsed.value=false; emit('add', props.node.id, group); }
function removeGroup(keepChildren: boolean) { removing.value = false; emit('remove', props.node.id, keepChildren); }
function negate() { if (!props.disabled) { props.node.not = !props.node.not; emit('change'); } }
</script>

<template>
  <section v-if="node.kind === 'group'" class="condition-node" :class="node.logic === 'OR' ? 'or-group' : 'and-group'">
    <div class="condition-group-header">
      <button type="button" class="negate-button" :class="{selected:node.not}" :disabled="disabled" :aria-pressed="node.not" aria-label="条件组取反" @click="negate">{{ node.not ? '✓ ' : '' }}取反</button>
      <Tooltip title="展开或收起条件组" :trigger="['hover','focus']"><button type="button" class="collapse-button" :aria-expanded="!collapsed" aria-label="展开或收起条件组" @click="collapsed = !collapsed">{{ collapsed ? '▸' : '▾' }}</button></Tooltip>
      <button type="button" class="logic-toggle" :disabled="disabled" aria-label="切换条件组逻辑" @click="toggleLogic">{{ node.logic === 'AND' ? '全部满足' : '任一满足' }}</button>
      <Dropdown v-if="!disabled" v-model:open="adding" :trigger="['hover']" :get-popup-container="queryMenuPopupContainer" destroy-popup-on-hide>
        <button type="button" class="node-action" @click="adding=true" :aria-expanded="adding" aria-haspopup="menu">＋ 添加</button>
        <template #overlay><Menu :selectable="false"><MenuItem key="condition" @click="addCondition(false)">添加单个条件</MenuItem><MenuItem key="group" @click="addCondition(true)">添加条件组</MenuItem></Menu></template>
      </Dropdown>
      <Dropdown v-if="!root && !disabled" v-model:open="removing" :trigger="['hover']" :get-popup-container="queryMenuPopupContainer" destroy-popup-on-hide>
        <button type="button" class="node-action delete-menu" @click="removing=true" :aria-expanded="removing" aria-haspopup="menu" aria-label="删除条件组">删除</button>
        <template #overlay><Menu :selectable="false"><MenuItem key="all" @click="removeGroup(false)">删除整组</MenuItem><MenuItem key="self" @click="removeGroup(true)">仅删除此组<small class="menu-caption">子项向上挂载</small></MenuItem></Menu></template>
      </Dropdown>
    </div>
    <ul v-if="!collapsed" class="condition-children"><li v-for="child in node.children" :key="child.id"><ReportConditionTreeNode :node="child" :disabled="disabled" :summary="summary" :comparison="comparison" @change="emit('change')" @add="(id,group)=>emit('add',id,group)" @remove="(id,keep)=>emit('remove',id,keep)" @edit="row=>emit('edit',row)" /></li><li v-if="!node.children.length"><span class="empty-node">尚无条件</span></li></ul>
  </section>
  <div v-else class="condition-leaf">
    <button type="button" class="negate-button" :class="{selected:node.not}" :disabled="disabled" :aria-pressed="node.not" aria-label="单条条件取反" @click="negate">{{ node.not ? '✓ ' : '' }}取反</button>
    <button type="button" class="condition-sentence" :disabled="disabled" @click="emit('edit',node.row)"><ReportComparison v-if="parts" v-bind="parts"/><template v-else>{{ summary(node.row) }}</template></button>
    <button v-if="!disabled" type="button" class="leaf-edit" aria-label="编辑条件" @click="emit('edit',node.row)">编辑</button>
    <Tooltip v-if="!disabled" title="删除单条条件" :trigger="['hover','focus']"><button  type="button" class="leaf-remove" aria-label="删除单条条件" @click="emit('remove',node.id,false)">×</button></Tooltip>
  </div>
</template>

<style scoped>
/* 所有条件场景共用同一节点和取反样式，分组仅有并且或两种。 */
.condition-group-header,.condition-leaf { display:flex;align-items:center;gap:.5rem;min-height:2.5rem; }
.condition-group-header { border-radius:.375rem;background:hsl(var(--primary)/.06);padding:.25rem .5rem; }
.negate-button { border:1px solid hsl(var(--border));border-radius:.375rem;padding:.25rem .5rem;background:hsl(var(--background));font-size:.75rem;white-space:nowrap; }
.negate-button.selected { border-color:hsl(var(--destructive)/.55);background:hsl(var(--destructive)/.08);color:hsl(var(--destructive));font-weight:600; }
.collapse-button,.node-action,.leaf-edit,.leaf-remove { border:0;background:transparent;padding:.25rem .375rem;font-size:.75rem;cursor:pointer; }
.collapse-button { font-size:.9375rem; }
.logic-toggle { border:0;border-radius:.25rem;padding:.25rem .5rem;background:hsl(var(--primary)/.12);color:hsl(var(--primary));font-weight:600; }
.node-action,.leaf-edit { color:hsl(var(--primary)); }
.delete-menu { margin-left:auto; }
.menu-caption { display:block;margin-top:.125rem;font-size:.6875rem;color:hsl(var(--muted-foreground)); }
/* 每层分支明显缩进，末尾连接线止于最后一个子节点。 */
.condition-children { position:relative;list-style:none;margin:.75rem 0 0 1.25rem;padding:0; }
.condition-children::before { position:absolute;content:'';top:-.75rem;height:.75rem;border-left:2px solid hsl(var(--muted-foreground)/.35); }
.condition-children>li { position:relative;padding:0 0 .75rem 2rem; }
.condition-children>li::before { position:absolute;content:'';left:0;top:0;bottom:0;border-left:2px solid hsl(var(--muted-foreground)/.35); }
.condition-children>li::after { position:absolute;content:'';left:0;top:1.25rem;width:2rem;border-top:2px solid hsl(var(--muted-foreground)/.35); }
.condition-children>li:last-child { padding-bottom:0; }
.condition-children>li:last-child::before { height:1.25rem;bottom:auto; }
.condition-leaf { padding:.25rem;min-width:24rem;border-radius:.375rem; }
.condition-leaf:hover { background:hsl(var(--primary)/.04); }
.condition-sentence { border:0;background:transparent;text-align:left;line-height:1.6;flex:1;padding:.25rem;cursor:pointer; }
.leaf-edit,.leaf-remove { opacity:0; }
.condition-leaf:hover .leaf-edit,.condition-leaf:hover .leaf-remove,.condition-leaf:focus-within .leaf-edit,.condition-leaf:focus-within .leaf-remove { opacity:1; }
.leaf-remove { color:hsl(var(--muted-foreground));font-size:1rem; }
.empty-node { min-height:2.5rem;display:flex;align-items:center;color:hsl(var(--muted-foreground));font-size:.75rem; }
button:disabled { cursor:default; }
</style>
