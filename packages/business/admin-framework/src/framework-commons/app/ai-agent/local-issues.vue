<script lang="ts" setup>
import type { LocalIssue } from './local-diagnostics';

import { nextTick, onBeforeUnmount, ref, watch } from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';

import { diagnosticText } from './local-diagnostics';

const props = defineProps<{
  address?: string;
  confirmation?: string;
  history?: { count: number; error: boolean; text: string; time: number }[];
  issues: LocalIssue[];
  retryAt: number;
  waiting: boolean;
}>();
const copied = ref(false);
const manual = ref('');
const field = ref<HTMLTextAreaElement>();
let timer: ReturnType<typeof setTimeout> | undefined;
const time = (value: number | string) =>
  new Date(value).toLocaleTimeString('zh-CN', { hour12: false });
function reset() {
  clearTimeout(timer);
  manual.value = '';
  copied.value = false;
}
watch(() => props.issues[0]?.key, reset);
onBeforeUnmount(reset);
async function copy() {
  reset();
  const text = diagnosticText(
    props.issues,
    window.location.origin,
    props.address,
  );
  try {
    await navigator.clipboard.writeText(text);
    copied.value = true;
    timer = setTimeout(reset, 2500);
  } catch {
    manual.value = text;
    await nextTick();
    field.value?.select();
  }
}
</script>
<template>
  <div v-if="history?.length" class="history">
    <div v-for="(item, i) in history" :key="i" :class="{ failure: item.error }">
      <time>{{ time(item.time) }}</time> {{ item.error ? '错误类型 · ' : ''
      }}{{ item.text }}
      <span v-if="item.count > 1">（连续 {{ item.count }} 次）</span>
    </div>
    <strong v-if="waiting">{{ confirmation }}</strong>
  </div>
  <article v-if="issues[0] && !waiting" class="issue">
    <p v-if="issues[0].key === 'pair'">需要继续时，请点“重新连接”。</p>
    <p v-else>
      可下载连接助手，或把连接说明发给本机
      Codex。仍连不上时，可复制错误信息发给它，或联系管理员。
    </p>
    <p v-if="retryAt && !waiting">将在 {{ time(retryAt) }} 自动再试。</p>
    <button type="button" aria-label="复制错误信息" @click="copy">
      <IconifyIcon
        :icon="copied ? 'lucide:check' : 'lucide:copy'"
        aria-hidden="true"
      />
      {{ copied ? '已复制' : '复制错误信息' }}
    </button>
    <template v-if="manual">
      <p>请按 Ctrl+C 或 ⌘C 复制。</p>
      <textarea
        ref="field"
        aria-label="错误信息"
        rows="4"
        readonly
        :value="manual"
        @focus="field?.select()"
      ></textarea>
    </template>
  </article>
</template>
<style scoped>
.issue {
  padding: 0.875rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.625rem;
  background: hsl(var(--muted) / 60%);
  font-size: 0.8125rem;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.issue button {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
}

.issue p {
  margin: 0.375rem 0;
}
.history {
  font-size: 0.8125rem;
  line-height: 1.8;
  overflow-wrap: anywhere;
  margin-bottom: 0.5rem;
}
.history time {
  color: hsl(var(--muted-foreground));
  margin-right: 0.5rem;
  font-variant-numeric: tabular-nums;
}
.history .failure {
  font-weight: 500;
}
.history strong {
  color: hsl(var(--primary));
}
.issue button {
  margin-top: 0.375rem;
  padding: 0.25rem 0.625rem;
  background: hsl(var(--primary) / 10%);
  color: hsl(var(--primary));
  border-radius: 0.375rem;
}
.issue textarea {
  width: 100%;
  background: hsl(var(--background));
}
</style>
