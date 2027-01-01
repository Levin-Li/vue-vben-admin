<script setup lang="ts">
import OutputPosition from '../query-config/output-position.vue';
import type { DataModelOperationDefinition, DataModelOperationParameter, ModelSort } from '../../api/data-model-service';
import { computed } from 'vue';
import { Select } from 'ant-design-vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';
import QuerySort from '../query-config/query-sort.vue';

// 标准查询仅编辑明细列；聚合与汇总后筛选由报表负责。
const props = defineProps<{ operation: DataModelOperationDefinition; fields: DataModelOperationParameter[] }>();
const viewport = useSelectViewport();
const options = computed(() => props.fields.map(field => ({label: field.title, value: field.name})));
const selected = computed(() => props.operation.responseFields.map(name => props.fields.find(f=>f.name===name)));
const sortable = computed(() => selected.value.flatMap((field,index) => {
  if (!field || ['JSON','TEXT'].includes(field.type)) return [];
  const saved = props.operation.defaultSort?.find(item => item.name === field.name);
  return [{index, label:field.title, field:{...saved,name:field.name} as ModelSort}];
}));

// 删列同步移除其默认排序，不把界面未显示的条目带入请求。
function update(names: string[]) {
  props.operation.responseFields = names;
  props.operation.defaultSort = props.operation.defaultSort?.filter(item => names.includes(item.name));
}
function move(index: number, by: number) {
  const names = [...props.operation.responseFields];
  names.splice(index+by,0,names.splice(index,1)[0]!);
  update(names);
}
function storeSort() {
  props.operation.defaultSort = sortable.value.map(item=>item.field)
    .filter(item=>item.sort)
    .sort((a,b)=>(a.sortPriority??0)-(b.sortPriority??0));
}
</script>
<template>
  <section class="col-span-full grid gap-3">
    <strong>输出字段</strong>
    <Select v-bind="viewport.select" aria-label="输出字段" mode="multiple" show-search option-filter-prop="label"
      :value="operation.responseFields" :options="options" @change="value=>update(value as string[])" />
    <details>
      <summary>调整显示顺序（{{ selected.length }} 列）</summary>
      <div v-for="(field,i) of selected" :key="operation.responseFields[i]" class="flex gap-3">
        <span class="flex-1">{{ field?.title || '字段不可用' }}</span>
        <OutputPosition :index="i" :count="selected.length" @move="step=>move(i,step)"/>
      </div>
    </details>
    <QuerySort :options="sortable" @change="storeSort"/>
  </section>
</template>
