<script setup lang="ts">
import type { SharedDatasetSummary } from '../../api/report-shared-dataset-service';

import { IconifyIcon } from '@vben/runtime/icons';
import { Tooltip } from 'ant-design-vue';

import ReportDatabaseIcon from '../report-center/report-database-icon.vue';

defineProps<{
  disabled: boolean;
  failed: boolean;
  items: SharedDatasetSummary[];
  loading: boolean;
  page: number;
  total: number;
}>();
defineEmits<{
  page: [page: number];
  select: [id: string, reference: boolean];
}>();

// 同一行的两种操作都指向当前条目，提示直接说明谁能维护定义。
// 提示挂在当前弹层内、滚动区外，避免滚动容器裁切；焦点与悬停共用文字。
const tooltipContainer = (node: HTMLElement) => node.closest<HTMLElement>('.ant-popover') ?? node.ownerDocument.body;
const actions = [
  {
    label: '引用',
    reference: true,
    icon: 'lucide:link-2',
    hint: '由外部统一管理和修改，本报表内只读。',
  },
  {
    label: '复制',
    reference: false,
    icon: 'lucide:copy',
    hint: '复制到本报表后可独立修改，不影响原公共数据集。',
  },
];
</script>

<template>
  <section class="shared-options" aria-label="公共数据集" :aria-busy="loading">
    <header>公共数据集</header>
    <p v-if="loading" role="status">正在加载公共数据集…</p>
    <p v-else-if="failed" role="status">
      加载失败
      <button type="button" :disabled="disabled" @click="$emit('page', page)">重试</button>
    </p>
    <p v-else-if="!items.length" role="status">暂无可用的已发布数据集</p>
    <template v-else>
      <ul :key="page">
        <li v-for="item in items" :key="item.id">
          <ReportDatabaseIcon :type="item.databaseType" />
          <span class="shared-name">{{ item.name }}</span>
          <Tooltip v-for="action in actions" :key="action.label" :title="action.hint"
            :trigger="['hover', 'focus']" :mouse-enter-delay="0.15" :get-popup-container="tooltipContainer">
            <button class="dataset-action" type="button" :disabled="disabled" :aria-label="action.label + ' ' + item.name"
              @click="$emit('select', item.id, action.reference)">
              <IconifyIcon :icon="action.icon" aria-hidden="true" />
              {{ action.label }}
            </button>
          </Tooltip>
        </li>
      </ul>
      <footer v-if="total > 20">
        <button type="button" :disabled="disabled || page <= 1" @click="$emit('page', page - 1)">上一页</button>
        <span>{{ page }} / {{ Math.ceil(total / 20) }}</span>
        <button type="button" :disabled="disabled || page * 20 >= total" @click="$emit('page', page + 1)">下一页</button>
      </footer>
    </template>
  </section>
</template>

<style scoped>
/* 限制弹层高度，长名称换行，操作列始终可见。 */
.shared-options { width: min(25rem, calc(100vw - 4rem)); border-top: 1px solid hsl(var(--border)); }
header, p { color: hsl(var(--muted-foreground)); padding: .5rem .625rem; font-size: .8125rem; }
header { font-weight: 600; }
ul { max-height: min(18rem, 42vh); overflow-y: auto; margin: 0; padding: 0; }
li, footer, button, .shared-options .dataset-action { display: flex; align-items: center; gap: .375rem; }
li { padding: .25rem .375rem .25rem .625rem; border-radius: .375rem; }
li:hover, li:focus-within { background: hsl(var(--muted) / .6); }
.shared-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
button { flex: none; color: hsl(var(--primary)); border-radius: .25rem; padding: .3125rem .375rem; }
button:hover:not(:disabled), button:focus-visible { background: hsl(var(--primary) / .1); }
button:disabled { opacity: .45; cursor: not-allowed; }
footer { justify-content: flex-end; margin-top: .25rem; font-size: .8125rem; }
</style>
