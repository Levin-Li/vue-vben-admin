<script setup lang="ts">
import type { ReportDataset } from '../../api/report-definition-management-service';

import { computed, inject } from 'vue';
import { IconifyIcon } from '@vben/runtime/icons';
import { Tooltip } from 'ant-design-vue';
import { datasetLinkKey } from './report-dataset-link';

const props = defineProps<{ dataset: ReportDataset }>();
const editor = inject(datasetLinkKey, undefined);
const readOnly = computed(() => editor?.readOnly(props.dataset));
const action = computed(() => readOnly.value ? '查看' : '编辑');
const source = computed(() => editor?.source(props.dataset));
const name = computed(() => props.dataset.title?.trim() || editor?.fallback(props.dataset));
</script>

<template>
  <Tooltip v-if="editor" :trigger="['hover', 'focus']">
    <template #title>
      <div>{{ name }}</div>
      <div v-if="source && name !== source">来源：{{ source }}</div>
      <div>点击{{ action }}数据集</div>
    </template>
    <button type="button" class="dataset-link" :aria-label="action + '数据集：' + name"
      @click.stop="editor.open(dataset.id)">
      <IconifyIcon icon="lucide:database" aria-hidden="true" />
      <span>{{ name }}</span>
      <IconifyIcon :icon="readOnly ? 'lucide:eye' : 'lucide:pencil'" aria-hidden="true" />
    </button>
  </Tooltip>
</template>

<style scoped>
.dataset-link {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: min(18rem, 100%);
  gap: 0.25rem;
  padding: 0.1875rem 0.5rem;
  border-radius: 0.375rem;
  font-size: 0.8125rem;
  line-height: 1.4;
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 9%);
  cursor: pointer;
}
.dataset-link > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dataset-link :deep(svg) { flex: none; }
.dataset-link:hover, .dataset-link:focus-visible { background: hsl(var(--primary) / 16%); }
.dataset-link:focus-visible { outline: 0.125rem solid hsl(var(--ring)); outline-offset: 0.125rem; }
</style>
