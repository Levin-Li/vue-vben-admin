<script setup lang="ts">
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { computed, ref, watch } from 'vue';
import { matchesPinyinFuzzySearch } from '@levin/admin-framework';
import { Alert, Button, Modal, Select, message } from 'ant-design-vue';
import type { ReportDataset } from '../../api/report-definition-management-service';
import type { ReportExternalMetadata } from '../../api/report-data-source-service';
import { externalCatalog } from './report-external-catalog';
import { addExternalRelation, replaceExternalKeys } from './report-external-relation';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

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
const repeat=ref(false);
const strategy=ref<'JOIN'|'SUMMARY'|'EXISTS'|'NOT_EXISTS'>('JOIN');
const tableOptions = (connected: boolean) => props.metadata.tables.filter((table) => connected?included.value.has(table.id):(repeat.value?included.value.has(table.id)&&table.id!==props.dataset.root&&table.id!==leftSource.value:!included.value.has(table.id)))
  .map((table) => ({ value: table.id, label: `${table.name}${table.description ? `（${table.description}）` : ''}` }));
// 已有汇总指标时仅允许右表使用服务端明确标记的字段。
const aggregated = computed(() => props.dataset.fields.some((field) => field.aggregation !== 'NONE'));
function fieldOptions(source?: string, right = false, direct=true) {
  const table = props.metadata.tables.find((item) => item.id === source);
  if (!table) return [];
  return table.fields.map((field) => ({
    value: field.id,
    disabled: direct && right && aggregated.value && field.id !== table.aggregateJoinFieldId,
    label: field.name + (field.description ? `（${field.description}）` : '')
      + (right && field.id === table.aggregateJoinFieldId ? ' · 关联汇总键' : ''),
  }));
}

const edits = ref<ReportDataset['externalRelations']>();
const tableFor = (id: string) => props.metadata.tables.find((table) => table.id === id);
const editable = computed(() => !props.disabled && !props.dataset.sharedDatasetId
  && props.dataset.dataSourceId === props.metadata.dataSourceId
  && !!props.dataset.externalRelations?.length && props.dataset.externalRelations.every((edge) =>
    tableFor(edge.leftSource) && tableFor(edge.rightSource)));
// 仅编辑期间跟踪原关联和目录，防止旧弹窗覆盖后来切换的数据集。
watch(() => edits.value ? [props.metadata, editable.value, props.dataset.externalRelations,
  props.dataset.relations, props.dataset.leftRelations, props.dataset.root, aggregated.value] : null,
  (current, previous) => { if (current && previous) edits.value = undefined; }, { deep: true });
watch(() => props.dataset, () => { edits.value = undefined; });

function startEdit() {
  if (!editable.value) return;
  // 已失效的字段留空，避免将内部标识当作选项展示。
  edits.value = props.dataset.externalRelations?.map((edge) => ({
    ...edge,
    leftField: fieldOptions(edge.leftSource).some((field) => field.value === edge.leftField) ? edge.leftField : '',
    rightField: fieldOptions(edge.rightSource, true).some((field) => !field.disabled && field.value === edge.rightField) ? edge.rightField : '',
  }));
}
function applyEdit() {
  if (!editable.value || !edits.value) return;
  try {
    replaceExternalKeys(props.dataset, props.metadata, edits.value);
    edits.value = undefined;
  } catch {
    message.warning(aggregated.value
      ? '请检查每组字段类型是否相同，并为右表选择关联汇总键'
      : '请为每条关联选择类型相同的左右字段，并检查关联路径');
  }
}
function filterField(input: string, option?: { label?: unknown }) {
  return matchesPinyinFuzzySearch(input, String(option?.label ?? ''));
}

function add() {
  try { addExternalRelation(props.dataset, props.metadata, leftSource.value || '', leftField.value || '', rightSource.value || '', rightField.value || '', mode.value === 'LEFT', repeat.value,strategy.value);
    leftSource.value = undefined; leftField.value = undefined; rightSource.value = undefined; rightField.value = undefined; }
  catch { message.warning('请选择同一数据源中类型相同的关联字段'); }
}
</script>
<template>
  <div class="flex flex-wrap items-center gap-2">
    <Alert v-if="!resolved" type="warning" show-icon message="表或字段已变化，请重新检查关联。" />
    <Button v-if="editable" @click="startEdit">修改关联字段</Button>
    <Modal :open="!!edits" title="修改关联字段" :width="designModalWidth('38.75rem')" ok-text="应用修改" cancel-text="取消"
      :mask-closable="false" :destroy-on-close="true" @ok="applyEdit" @cancel="edits = undefined">
      <p>只更换连接字段，保留原有连接方式、统计、筛选和下级关联。</p>
      <p v-if="aggregated">汇总时右表只能选择标有“关联汇总键”的字段。</p>
      <div v-for="(edge, index) in edits" :key="edge.id" class="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="flex min-w-0 flex-col gap-1">
          <span>{{ index + 1 }}. {{ tableFor(edge.leftSource)?.name }}（左表）</span>
          <Select v-bind="selectViewport.select" :value="edge.leftField || undefined" :aria-label="`关联 ${index + 1} 左字段`" show-search
            :filter-option="filterField" placeholder="请选择左表字段" :options="fieldOptions(edge.leftSource)"
            @change="(value) => edge.leftField = String(value)" />
        </label>
        <label class="flex min-w-0 flex-col gap-1">
          <span>{{ tableFor(edge.rightSource)?.name }}（右表）</span>
          <Select v-bind="selectViewport.select" :value="edge.rightField || undefined" :aria-label="`关联 ${index + 1} 右字段`" show-search
            :filter-option="filterField" placeholder="请选择右表字段" :options="fieldOptions(edge.rightSource, true)"
            @change="(value) => edge.rightField = String(value)" />
        </label>
      </div>
    </Modal>
    <span v-if="aggregated" class="text-muted-foreground">汇总主表字段时，关联明细时需选择右表的关联汇总键。多条明细可先汇总再关联。</span>
    <label v-if="dataset.relations.length"><input type="checkbox" v-model="repeat" :disabled="disabled" @change="rightSource=undefined;rightField=undefined"/> 同表另一角色</label>
    <select v-model="strategy" aria-label="新关联处理" :disabled="disabled" class="bg-background rounded border p-1" @change="rightField=undefined">
      <option value="JOIN">关联明细</option><option value="SUMMARY">先汇总再关联</option>
      <option value="EXISTS">存在符合条件的记录</option><option value="NOT_EXISTS">不存在符合条件的记录</option>
    </select>
    <Select v-bind="selectViewport.select" show-search :filter-option="filterField" v-model:value="leftSource" :disabled="disabled || !resolved" aria-label="关联左表" class="w-40" placeholder="已连接表" :options="tableOptions(true)" @change="leftField = undefined" />
    <Select v-bind="selectViewport.select" show-search :filter-option="filterField" v-model:value="leftField" :disabled="disabled || !resolved || !leftSource" aria-label="关联左字段" class="w-40" placeholder="关联字段" :options="fieldOptions(leftSource)" />
    <Select v-bind="selectViewport.select" show-search :filter-option="filterField" v-model:value="rightSource" :disabled="disabled || !resolved" aria-label="关联右表" class="w-40" placeholder="待连接表" :options="tableOptions(false)" @change="rightField = undefined" />
    <Select v-bind="selectViewport.select" show-search :filter-option="filterField" v-model:value="rightField" :disabled="disabled || !resolved || !rightSource" aria-label="关联右字段" class="w-40" placeholder="关联字段" :options="fieldOptions(rightSource, true, strategy==='JOIN')" />
    <Select v-bind="selectViewport.select" v-model:value="mode" :disabled="disabled || !resolved" aria-label="关联方式" class="w-56" :options="[{ value: 'INNER', label: '只保留有关联数据的记录' }, { value: 'LEFT', label: '保留没有关联数据的记录' }]" />
    <Button :disabled="disabled || !resolved" @click="add">添加关联</Button>
  </div>
</template>
