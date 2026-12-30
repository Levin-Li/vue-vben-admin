<script setup lang="ts">
import type { ConditionGroup, ConditionRow } from './report-condition-tree';
import { inject, onBeforeUnmount, ref, watch } from 'vue';
import { conditionGroup, conditionLeaf, findConditionGroup, readConditionTree, removeConditionNode, writeConditionTree } from './report-condition-tree';
import { reportQueryValidationKey, reportQueryDatasetScopeKey } from './report-query-validation';
import ReportConditionTreeNode from './report-condition-tree-node.vue';
const props = defineProps<{ rows: ConditionRow[]; any?: boolean; disabled?: boolean; scope?: string; create: () => ConditionRow | undefined; summary: (row: ConditionRow) => string }>();
const emit = defineEmits<{ edit: [ConditionRow, (()=>void)?]; change: [] }>();
const tree = ref<ConditionGroup>(readConditionTree(props.rows, props.any));
const error = ref('');
let syncing = false;
let creating = false;
watch(() => [props.rows, props.rows.length] as const, () => { if (!syncing && !creating) tree.value = readConditionTree(props.rows, props.any); }, {flush:'sync'});
function validate() {
  try { writeConditionTree(tree.value); error.value='';return undefined; }
  catch (issue) { error.value=(issue as Error).message;return error.value; }
}
function changed() {
  if(!tree.value.children.length)tree.value.not=false;
  if (props.disabled || validate()) return;
  syncing = true;
  props.rows.splice(0, props.rows.length, ...writeConditionTree(tree.value));
  syncing = false;
  emit('change');
}
function add(id: string, asGroup: boolean) {
  if (props.disabled) return;
  const snapshot=JSON.parse(JSON.stringify(props.rows)) as ConditionRow[];
  const parent = findConditionGroup(tree.value,id);
  creating=true;
  let row:ConditionRow|undefined;
  try {row=props.create();}finally {creating=false;}
  if (!parent || !row) return;
  const leaf = conditionLeaf(row);
  parent.children.push(asGroup ? conditionGroup([leaf]) : leaf);
  changed();
  const added=parent.children.at(-1)!;
  const selected=added.kind==='group'?added.children[0]!:added;
  emit('edit',selected.kind==='condition'?selected.row:row,()=>{if(props.disabled)return;syncing=true;props.rows.splice(0,props.rows.length,...snapshot);tree.value=readConditionTree(props.rows,props.any);syncing=false;error.value='';emit('change');});
}
function remove(id: string, keep: boolean) {
  if (props.disabled) return;
  removeConditionNode(tree.value,id,keep);changed();
}
const validations=inject(reportQueryValidationKey,undefined);
const validationId=Symbol('condition-tree');
const currentScope=inject(reportQueryDatasetScopeKey,undefined);
const scope=props.scope??currentScope?.value;
if(validations && scope)validations.set(validationId,{scope,validate});
onBeforeUnmount(()=>validations?.delete(validationId));
defineExpose({validate});
</script>
<template>
  <div class="condition-tree-scroll" data-condition-tree><ReportConditionTreeNode :node="tree" root :disabled="disabled" :summary="summary" @change="changed" @add="add" @remove="remove" @edit="row=>emit('edit',row)" /></div>
  <p v-if="error" role="alert" class="text-destructive text-sm">{{ error }}</p>
</template>
<style scoped>
.condition-tree-scroll { overflow-x:auto;min-width:0;padding:.25rem .125rem .75rem; }
</style>
