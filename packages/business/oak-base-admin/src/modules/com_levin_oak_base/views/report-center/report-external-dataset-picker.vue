<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Button, Modal, Select, message } from 'ant-design-vue';
import type { ReportDesignDataSource } from '../../api/report-definition-management-service';
import type { ReportDatabaseType, ReportExternalMetadata } from '../../api/report-data-source-service';
import QuickCreate from '../report-data-source/quick-create.vue';
import { reportExternalDesignProvider } from './report-external-provider';
import type { ReportExternalSourceProvider } from './report-external-provider';

const props = defineProps<{ open: boolean; allowCreate: boolean; contextKey: string; supportedTypes: ReportDatabaseType[]; provider?: ReportExternalSourceProvider;
  queueMetadata?: (read: () => Promise<void>) => Promise<void> }>();
const emit = defineEmits<{ cancel: []; select: [ReportExternalMetadata, string] }>();
const sources = ref<ReportDesignDataSource[]>([]); const selected = ref<string>(); const metadata = ref<ReportExternalMetadata>();
const root = ref<string>(); const loading = ref(false); const creating = ref(false); let generation = 0;
let createSession: { serial: number; context: string; provider: typeof props.provider; types: string } | undefined;
function supportedSource(item: ReportDesignDataSource): boolean {
  // 后端数据库枚举可能序列化为名称-描述；仅兼容已验证的 PostgreSQL 表示。
  const type = (item.databaseType as string | undefined) === 'PostgreSQL-PostgreSQL' ? 'PostgreSQL' : item.databaseType;
  return !!type && props.supportedTypes.includes(type);
}
const sourceOptions = computed(() => sources.value.map((item) => ({
  value: item.id, label: supportedSource(item) ? item.name : `${item.name}（暂不支持）`, disabled: !supportedSource(item),
})));
const tableOptions = computed(() => (metadata.value?.tables || []).map((item) => ({ value: item.id, label: `${item.name}${item.description ? `（${item.description}）` : ''}` })));
async function loadSources() {
  const serial = ++generation; loading.value = true;
  try { const result = await (props.provider || reportExternalDesignProvider).list(); if (serial === generation && props.open) sources.value = result; }
  catch { if (serial === generation) message.error('无法读取数据源'); } finally { if (serial === generation) loading.value = false; }
}
async function selectSource(id: string) {
  if (!sources.value.some((source) => source.id === id && supportedSource(source))) {
    message.warning('该数据源当前不可用于数据集'); return;
  }
  const serial = ++generation; selected.value = id; root.value = undefined; metadata.value = undefined; loading.value = true;
  const current = () => serial === generation && props.open && selected.value === id;
  const read = async () => {
    if (!current()) return;
    const result = await (props.provider || reportExternalDesignProvider).metadata(id);
    if (!current()) return;
    if (result.dataSourceId !== id || !Array.isArray(result.tables)) throw new Error('目录不匹配');
    metadata.value = result;
  };
  try { await (props.queueMetadata ? props.queueMetadata(read) : read()); }
  catch { if (current()) message.error('无法读取数据源的表和字段'); }
  finally { if (serial === generation) loading.value = false; }
}
onBeforeUnmount(() => { generation++; createSession = undefined; });
function openCreate() {
  if (!props.open || !props.allowCreate) return;
  createSession = { serial: generation, context: props.contextKey, provider: props.provider, types: props.supportedTypes.join('|') };
  creating.value = true;
}
async function created(id: string) {
  const session = createSession;
  if (!session || session.serial !== generation || !props.open || !props.allowCreate || session.context !== props.contextKey
      || session.provider !== props.provider || session.types !== props.supportedTypes.join('|')) return;
  createSession = undefined;
  creating.value = false;
  const context = props.contextKey;
  const provider = props.provider;
  const types = props.supportedTypes.join('|');
  const refresh = loadSources();
  const serial = generation;
  await refresh;
  if (serial !== generation || !props.open || !props.allowCreate || props.contextKey !== context
      || props.provider !== provider || props.supportedTypes.join('|') !== types) return;
  const source = sources.value.find((item) => item.id === id);
  if (!source) { message.warning('数据源已添加，但当前报表无法访问该数据源。'); return; }
  if (supportedSource(source)) await selectSource(id);
  else message.info('数据源已添加；当前暂不支持将该数据库用于数据集。');
}
function close() { generation++; createSession = undefined; creating.value = false; emit('cancel'); }
function confirm() {
  if (!props.open || loading.value || !metadata.value || metadata.value.dataSourceId !== selected.value || !root.value || !metadata.value.tables.some((table) => table.id === root.value)) { message.warning('请选择数据源和主表'); return; }
  emit('select', metadata.value, root.value);
}
watch([() => props.open, () => props.contextKey, () => props.supportedTypes.join('|'), () => props.provider, () => props.allowCreate], ([open]) => { generation++; createSession = undefined; sources.value = []; selected.value = undefined; metadata.value = undefined; root.value = undefined; creating.value = false; if (open) void loadSources(); }, { immediate: true, flush: 'sync' });
</script>
<template>
  <Modal :open="open" title="选择外部数据源" :confirm-loading="loading" ok-text="使用" cancel-text="取消" @ok="confirm" @cancel="close">
    <div class="space-y-3">
      <div class="flex items-center gap-2"><span>数据源</span><Select :value="selected" :loading="loading" class="flex-1" aria-label="外部数据源" :options="sourceOptions" placeholder="请选择数据源" @change="(value) => selectSource(String(value))" /><Button v-if="allowCreate" @click="openCreate">新增数据源</Button></div>
      <div class="flex items-center gap-2"><span>主表</span><Select v-model:value="root" :disabled="!metadata" class="flex-1" aria-label="外部主表" :options="tableOptions" placeholder="请选择主表" /></div>
    </div>
    <QuickCreate :open="creating" :allowed-types="supportedTypes" :context-key="contextKey" @cancel="createSession = undefined; creating = false" @created="created" />
  </Modal>
</template>
