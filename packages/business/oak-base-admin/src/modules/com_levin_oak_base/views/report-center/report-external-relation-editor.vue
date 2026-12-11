<script setup lang="ts">
import { computed, ref } from 'vue';
import { Alert, Button, Select, message } from 'ant-design-vue';
import type { ReportDataset } from '../../api/report-definition-management-service';
import type { ReportExternalMetadata } from '../../api/report-data-source-service';
import { externalCatalog } from './report-external-catalog';
import { addExternalRelation } from './report-external-relation';

const props = defineProps<{ dataset: ReportDataset; metadata: ReportExternalMetadata; disabled?: boolean }>();
const leftSource = ref<string>(); const leftField = ref<string>(); const rightSource = ref<string>(); const rightField = ref<string>(); const mode = ref('INNER');
const resolved = computed(() => {
  try { return externalCatalog(props.metadata, props.dataset); } catch { return undefined; }
});
const included = computed(() => {
  const ids = new Set([props.dataset.root]);
  for (const id of props.dataset.relations) { const relation = resolved.value?.relations.find((item) => item.id === id); if (relation && ids.has(relation.leftSource)) ids.add(relation.rightSource); }
  return ids;
});
const tableOptions = (connected: boolean) => props.metadata.tables.filter((table) => included.value.has(table.id) === connected)
  .map((table) => ({ value: table.id, label: `${table.name}${table.description ? `（${table.description}）` : ''}` }));
const fieldOptions = (source?: string) => (props.metadata.tables.find((table) => table.id === source)?.fields || [])
  .map((field) => ({ value: field.id, label: `${field.name}${field.description ? `（${field.description}）` : ''}` }));
function add() {
  try { addExternalRelation(props.dataset, props.metadata, leftSource.value || '', leftField.value || '', rightSource.value || '', rightField.value || '', mode.value === 'LEFT');
    leftSource.value = undefined; leftField.value = undefined; rightSource.value = undefined; rightField.value = undefined; }
  catch { message.warning('请选择同一数据源中类型相同的关联字段'); }
}
</script>
<template>
  <div class="flex flex-wrap items-center gap-2">
    <Alert v-if="!resolved" type="warning" show-icon message="表或字段已变化，请重新检查关联。" />
    <Select v-model:value="leftSource" :disabled="disabled || !resolved" aria-label="关联左表" class="w-40" placeholder="已连接表" :options="tableOptions(true)" @change="leftField = undefined" />
    <Select v-model:value="leftField" :disabled="disabled || !resolved || !leftSource" aria-label="关联左字段" class="w-40" placeholder="关联字段" :options="fieldOptions(leftSource)" />
    <Select v-model:value="rightSource" :disabled="disabled || !resolved" aria-label="关联右表" class="w-40" placeholder="待连接表" :options="tableOptions(false)" @change="rightField = undefined" />
    <Select v-model:value="rightField" :disabled="disabled || !resolved || !rightSource" aria-label="关联右字段" class="w-40" placeholder="关联字段" :options="fieldOptions(rightSource)" />
    <Select v-model:value="mode" :disabled="disabled || !resolved" aria-label="关联方式" class="w-28" :options="[{ value: 'INNER', label: '内连接' }, { value: 'LEFT', label: '左连接' }]" />
    <Button :disabled="disabled || !resolved" @click="add">添加关联</Button>
  </div>
</template>
