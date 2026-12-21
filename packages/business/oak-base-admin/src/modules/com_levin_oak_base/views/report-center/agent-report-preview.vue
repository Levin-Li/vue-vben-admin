<script setup lang="ts">
import type { AgentReportPreview } from '../../agent-report-preview';

import { nextTick, onMounted, ref } from 'vue';

import { runVirtualCursor } from '@levin/admin-framework';

import ReportDesignPreviewCard from './report-design-preview-card.vue';

const props = defineProps<{ plan: AgentReportPreview }>();
const name = ref<HTMLInputElement>();
const width = ref<HTMLInputElement>();
const preview = ref<HTMLButtonElement>();
const title = ref('');
const size = ref(50);
const ready = ref(false);
onMounted(async () => {
  const plan = props.plan;
  try {
    await nextTick();
    await runVirtualCursor(plan.signal, [
      { action: 'input', target: name.value!, value: plan.name },
      { action: 'expand', target: width.value! },
      { action: 'click', target: preview.value! },
    ]);
    if (!ready.value || title.value !== plan.name)
      throw new Error('设计预览未完成');
    await nextTick();
    const area = preview.value?.closest<HTMLElement>('[data-agent-scroll]');
    if (area && area.scrollHeight > area.clientHeight)
      area.scrollTo({ top: preview.value?.offsetTop ?? 0, behavior: 'smooth' });
    plan.signal.throwIfAborted();
    plan.done();
  } catch (error) {
    plan.fail(error);
  }
});
</script>
<template>
  <section
    data-agent-scroll
    class="agent-design bg-card"
    aria-label="AI 报表设计"
  >
    <strong>AI 报表设计 · 未保存</strong>
    <label>报表名称<input ref="name" v-model="title" readonly /></label>
    <div class="slider">
      <label for="agent-report-width">预览宽度</label>
      <input
        id="agent-report-width"
        ref="width"
        v-model.number="size"
        type="range"
        min="50"
        max="100"
      />
    </div>
    <button
      ref="preview"
      type="button"
      class="bg-primary text-primary-foreground"
      @click="ready = title === plan.name"
    >
      预览设计
    </button>
    <div v-if="ready" :style="{ width: `${size}%` }">
      <details v-if="plan.changes?.length"><summary>查看 {{plan.changes.length}} 项变更</summary>
        <ol><li v-for="(change,i) in plan.changes" :key="i">{{change}}</li></ol>
      </details>
      <h3>{{ title }} · 示例数据</h3>
      <div v-for="c in plan.design.components" :key="c.id" class="sample">
        <ReportDesignPreviewCard
          v-if="c.type !== 'DECORATION'"
          :catalog="plan.catalogFor?.(c.dataset)??plan.catalog"
          :component="c"
          :dataset="plan.design.datasets.find((d) => d.id === c.dataset)"
        />
      </div>
    </div>
  </section>
</template>
<style scoped>
.agent-design {
  position: fixed;
  inset: 12% 1rem auto auto;
  width: min(
    36rem,
    calc(var(--admin-interface-viewport-width, 100vw) * 0.55 - 3rem)
  );
  max-height: 70vh;
  overflow: auto;
  z-index: 1001;
  padding: 1.25rem;
  border: 1px solid hsl(var(--border));
  border-radius: 0.75rem;
  box-shadow: 0 0.75rem 2rem #0002;
  display: grid;
  gap: 0.8rem;
}
label,
.slider {
  display: flex;
  align-items: center;
  gap: 1rem;
}
input {
  flex: 1;
  min-width: 0;
  border: 1px solid hsl(var(--border));
  background: transparent;
  padding: 0.4rem;
  accent-color: hsl(var(--primary));
}
button {
  padding: 0.45rem;
  border-radius: 0.4rem;
}
.sample {
  height: 19rem;
  padding-block: 0.75rem;
}
@media (max-width: 46rem) {
  .agent-design {
    top: 1rem;
    width: calc(100vw - 2rem);
    max-height: calc(54dvh - 2rem);
  }
}
</style>

<style>
/* 仅在设计预览存在期间临时并排显示，不覆盖持久化的浮窗坐标。 */
body:has(.agent-design) .agent-floating-window:has(.agent-panel) {
  left: 1rem !important;
}

body:has(.agent-design) .agent-floating-window .agent-panel {
  max-width: calc(var(--admin-interface-viewport-width, 100vw) * 0.45);
}

@media (max-width: 46rem) {
  body:has(.agent-design) .agent-floating-window:has(.agent-panel) {
    top: auto !important;
    bottom: 1rem;
  }

  body:has(.agent-design) .agent-floating-window .agent-panel {
    max-width: calc(100vw - 2rem);
    max-height: 44dvh;
  }
}
</style>
