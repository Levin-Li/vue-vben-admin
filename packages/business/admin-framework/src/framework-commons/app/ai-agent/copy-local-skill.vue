<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';

import { localSkillText } from './local-skill';

const props = defineProps<{ effort?: string; model?: string }>();
const copied = ref(false);
const manual = ref('');
const field = ref<HTMLTextAreaElement>();
let timer: ReturnType<typeof setTimeout> | undefined;
let generation = 0;
function reset() {
  generation++;
  clearTimeout(timer);
  manual.value = '';
  copied.value = false;
}
watch(() => [props.model, props.effort], reset);
onBeforeUnmount(reset);
async function copy() {
  reset();
  const current = generation;
  const text = localSkillText(
    window.location.origin,
    props.model,
    props.effort,
  );
  try {
    await navigator.clipboard.writeText(text);
    if (current !== generation) return;
    copied.value = true;
    timer = setTimeout(reset, 2500);
  } catch {
    if (current !== generation) return;
    manual.value = text;
    await nextTick();
    field.value?.focus();
    field.value?.select();
  }
}
</script>
<template>
  <button
    type="button"
    class="copy-skill"
    aria-label="复制连接说明"
    title="复制后发给本机 Codex，它会帮你启动服务"
    @click="copy"
  >
    <IconifyIcon
      :icon="copied ? 'lucide:check' : 'lucide:copy'"
      aria-hidden="true"
    />
    <span aria-live="polite">{{ copied ? '已复制' : '复制连接说明' }}</span>
  </button>
  <div v-if="manual" class="manual-copy">
    剪贴板不可用，请按 Ctrl+C 或 ⌘C 复制。
    <button type="button" class="text-primary" @click="reset">收起</button>
    <textarea
      ref="field"
      readonly
      aria-label="连接说明内容"
      :value="manual"
      rows="3"
      @focus="field?.select()"
    ></textarea>
  </div>
</template>
<style scoped>
.copy-skill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  white-space: nowrap;
  min-height: 1.75rem;
  padding: 0 0.375rem;
  color: hsl(var(--primary));
  background: hsl(var(--primary) / 8%);
  border-radius: 0.375rem;
}
.copy-skill:hover {
  background: hsl(var(--primary) / 15%);
}
.manual-copy {
  flex-basis: 100%;
  min-width: 0;
}
.manual-copy textarea {
  width: 100%;
  background: hsl(var(--background));
  resize: none;
}
</style>
