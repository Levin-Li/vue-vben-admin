<script setup lang="ts">
import ReportDatabaseIcon from './report-database-icon.vue';
import {externalLabel} from './report-source-label';
import { externalDesignType } from './report-source-kind';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { matchesPinyinFuzzySearch } from '@levin/admin-framework';
import { Button, Modal, Select, message } from 'ant-design-vue';
import type { ReportDesignDataSource } from '../../api/report-definition-management-service';
import type { ReportDatabaseType, ReportExternalMetadata } from '../../api/report-data-source-service';
import QuickCreate from '../report-data-source/quick-create.vue';
import { reportExternalDesignProvider } from './report-external-provider';
import type { ReportExternalSourceProvider } from './report-external-provider';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const props = defineProps<{ open: boolean; allowCreate: boolean; contextKey: string; supportedTypes: ReportDatabaseType[]; provider?: ReportExternalSourceProvider;
  currentSourceId?: string; currentRoot?: string;
  queueMetadata?: (read: () => Promise<void>) => Promise<void> }>();
const emit = defineEmits<{ cancel: []; select: [ReportExternalMetadata, string] }>();
const sources = ref<ReportDesignDataSource[]>([]); const selected = ref<string>(); const metadata = ref<ReportExternalMetadata>();
const root = ref<string>(); const loading = ref(false); const creating = ref(false); let generation = 0;
let createSession: { serial: number; context: string; provider: typeof props.provider; types: string } | undefined;
function supportedSource(item: ReportDesignDataSource): boolean {
  // 后端数据库枚举可能序列化为名称-描述；仅兼容已验证的 PostgreSQL 表示。
  const type = externalDesignType(item.databaseType) as ReportDatabaseType;
  return !!type && props.supportedTypes.includes(type);
}
const sourceOptions = computed(() => sources.value.map((item) => ({
  value: item.id, label: supportedSource(item) ? item.name : `${item.name}（暂不支持）`, disabled: !supportedSource(item),
})));
const tableOptions = computed(() => (metadata.value?.tables || []).map((item) => ({ value: item.id, label: externalLabel(item) })));
const retry = ref<'sources' | 'empty' | 'tables'>();
const notice = ref('');
function matchLabel(input: string, option?: { label?: unknown }) {
  return matchesPinyinFuzzySearch(input, String(option?.label ?? ''));
}
function resetSources() {
  sources.value = [];
  selected.value = undefined;
  metadata.value = undefined;
  root.value = undefined;
  retry.value = undefined;
  notice.value = '';
}
async function loadSources(restore = true) {
  const serial = ++generation;
  resetSources();
  loading.value = true;
  try {
    const result = await (props.provider || reportExternalDesignProvider).list();
    if (serial !== generation || !props.open) return;
    if (!Array.isArray(result)) throw new Error('来源目录不可用');
    sources.value = result;
    if (!result.some(supportedSource)) {
      notice.value = '暂无可用的外部数据源，请检查启用状态和访问权限。';
      retry.value = 'empty';
    } else if (restore && props.currentSourceId) {
      // 旧草稿仅用于定位，不得用失效的来源标识发起目录请求。
      const current = result.find((item) => item.id === props.currentSourceId && supportedSource(item));
      if (current) await selectSource(current.id);
      else notice.value = '原数据源已不可用，请重新选择。';
    }
  } catch {
    if (serial === generation && props.open) {
      retry.value = 'sources';
      message.error('无法读取数据源');
    }
  } finally { if (serial === generation) loading.value = false; }
}
function retryLoad() {
  if (!props.open || loading.value || creating.value) return;
  if (retry.value === 'sources' || retry.value === 'empty') void loadSources();
  else if (retry.value === 'tables' && selected.value) void selectSource(selected.value);
}
async function selectSource(id: string) {
  if (!sources.value.some((source) => source.id === id && supportedSource(source))) {
    message.warning('该数据源当前不可用于数据集'); return;
  }
  retry.value = undefined;
  notice.value = '';
  const serial = ++generation; selected.value = id; root.value = undefined; metadata.value = undefined; loading.value = true;
  const current = () => serial === generation && props.open && selected.value === id;
  const read = async () => {
    if (!current()) return;
    const result = await (props.provider || reportExternalDesignProvider).metadata(id);
    if (!current()) return;
    if (result.dataSourceId !== id || !Array.isArray(result.tables)) throw new Error('目录不匹配');
    if (!result.tables.length) {
      notice.value = '暂无可用的表，请检查默认模式和数据库读取权限。';
      retry.value = 'tables';
      return;
    }
    metadata.value = result;
    if (id === props.currentSourceId && props.currentRoot) {
      if (result.tables.some((table) => table.id === props.currentRoot)) root.value = props.currentRoot;
      else notice.value = '原主表已不可用，请重新选择。';
    }
  };
  try { await (props.queueMetadata ? props.queueMetadata(read) : read()); }
  catch {
    if (current()) {
      retry.value = 'tables';
      notice.value = '无法读取库表模型。新建或修改连接后请等待同步成功，仍不可用时请在数据源管理中检查同步状态和权限。';
    }
  }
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
  const refresh = loadSources(false);
  const serial = generation;
  await refresh;
  if (retry.value === 'sources' || serial !== generation || !props.open || !props.allowCreate || props.contextKey !== context
      || props.provider !== provider || props.supportedTypes.join('|') !== types) return;
  const source = sources.value.find((item) => item.id === id);
  if (!source) { message.warning('数据源已添加，但当前报表无法访问该数据源。'); return; }
  if (supportedSource(source)) await selectSource(id);
  else message.info('数据源已添加；当前暂不支持将该数据库用于数据集。');
}
function close() { generation++; createSession = undefined; creating.value = false; emit('cancel'); }
function confirm() {
  if (!props.open || loading.value || creating.value || retry.value || !metadata.value || metadata.value.dataSourceId !== selected.value || !root.value || !metadata.value.tables.some((table) => table.id === root.value)) { message.warning('请选择数据源和主表'); return; }
  emit('select', metadata.value, root.value);
}
// 父组件打开选择器时会同时传入来源、主表。合并同轮变更，避免按中间状态重复读取。
watch([() => props.open, () => props.currentSourceId, () => props.currentRoot, () => props.contextKey,
  () => props.supportedTypes.join('|'), () => props.provider, () => props.allowCreate], ([open]) => {
  generation++;
  createSession = undefined;
  creating.value = false;
  if (open) void loadSources();
  else resetSources();
}, { immediate: true });
</script>
<template>
  <Modal width="32.5rem" :open="open" title="选择外部数据源" :confirm-loading="loading" :ok-button-props="{ disabled: !metadata || !root || loading || creating }" ok-text="使用" cancel-text="取消" @ok="confirm" @cancel="close">
    <div class="space-y-3">
      <div class="flex items-center gap-2">
        <span>数据源</span>
        <Select v-bind="selectViewport.select" :value="selected" :loading="loading" class="min-w-0 flex-1" aria-label="外部数据源"
          show-search :filter-option="matchLabel" :options="sourceOptions" placeholder="搜索并选择数据源"
          @change="(value) => selectSource(String(value))">
          <template #option="{value,label}"><span class="inline-flex items-center gap-2"><ReportDatabaseIcon :type="sources.find(s=>s.id===value)?.databaseType"/>{{label}}</span></template>
        </Select>
        <Button v-if="allowCreate" @click="openCreate">新增数据源</Button>
      </div>
      <div class="flex items-center gap-2">
        <span>主表</span>
        <Select v-bind="selectViewport.select" v-model:value="root" :disabled="!metadata" class="min-w-0 flex-1" aria-label="外部主表"
          show-search :filter-option="matchLabel" :options="tableOptions" placeholder="搜索表名或描述" />
      </div>
      <p v-if="notice && !root" role="status" class="text-muted-foreground">{{ notice }}</p>
      <p v-else-if="metadata && selected === currentSourceId && root === currentRoot" class="text-muted-foreground">来源和主表未变，点击“使用”将刷新目录并保留已有配置。</p>
      <Button v-if="retry" type="link" :disabled="loading || creating" @click="retryLoad">
        {{ retry === 'empty' ? '刷新来源列表' : retry === 'sources' ? '重新读取数据源' : '重新读取表和字段' }}
      </Button>
    </div>
    <QuickCreate :open="creating" :allowed-types="supportedTypes" :context-key="contextKey" @cancel="createSession = undefined; creating = false" @created="created" />
  </Modal>
</template>
