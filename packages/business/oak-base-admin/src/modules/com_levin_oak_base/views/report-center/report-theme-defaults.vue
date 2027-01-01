<script setup lang="ts">
import type { ReportPageDesign } from '../../api/report-definition-management-service';
import { computed, ref } from 'vue';
import { Modal } from 'ant-design-vue';
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import {
  officialThemes,
  themeColors,
  defaultTheme,
} from '../report-view/visuals/official-themes';
import { useChartTheme, chartPalette } from '../report-view/visuals/theme';
import ReportThemeSettings from './report-theme-settings.vue';

const props = defineProps<{ design: ReportPageDesign; disabled?: boolean }>();
const emit = defineEmits<{ editing: [value: boolean] }>();
const draft = ref<ReportPageDesign>();
const active = computed(
  () => props.design.styleDefaults?.chartTheme ?? defaultTheme,
);
const legacy = useChartTheme(() => props.design.styleDefaults?.chartColor);
const colors = computed(() =>
  props.design.styleDefaults?.chartColor &&
  !props.design.styleDefaults?.chartTheme
    ? chartPalette(legacy.value).map((v) => v.color)
    : themeColors(active.value),
);
const label = computed(() =>
  props.design.styleDefaults?.chartColor &&
  !props.design.styleDefaults?.chartTheme
    ? '原主题色'
    : active.value.name || officialThemes[active.value.preset].name,
);

function open() {
  if (props.disabled) return;
  // 只编辑默认样式的副本，取消不触发报表脏状态，不改任何单图覆盖。
  draft.value = {
    ...props.design,
    styleDefaults: JSON.parse(JSON.stringify(props.design.styleDefaults ?? {})),
  };
  emit('editing', true);
}
function close(apply = false) {
  if (apply && !props.disabled && draft.value?.styleDefaults?.chartTheme) {
    const settings = (props.design.styleDefaults ??= {});
    settings.chartTheme = draft.value.styleDefaults.chartTheme;
    delete settings.chartColor;
  }
  draft.value = undefined;
  emit('editing', false);
}
</script>
<template>
  <button
    type="button"
    class="open-theme"
    aria-label="设置报表图表主题"
    :disabled="disabled"
    @click="open"
  >
    <span>图表主题</span
    ><span class="chip-strip"
      ><i
        v-for="(c, i) in colors.slice(0, 7)"
        :key="i"
        :style="{ background: c }"
    /></span>
    <span>{{ label }}</span
    ><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="m4 6 4 4 4-4"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      />
    </svg>
  </button>
  <Modal
    v-if="draft"
    open
    title="图表主题 · 整张报表"
    :width="designModalWidth('72rem')"
    :get-container="false"
    ok-text="应用主题"
    cancel-text="取消"
    :mask-closable="false"
    @ok="close(true)"
    @cancel="close()"
  >
    <div class="report-theme-panel">
      <p>本报表的图表默认使用同一套主题。已单独设置的图表保留自己的外观。</p>
      <ReportThemeSettings :design="draft" :disabled="disabled" />
    </div>
  </Modal>
</template>
<style scoped>
.open-theme {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  max-width: 100%;
  border: 1px solid hsl(var(--border));
  padding: 0.3125rem 0.625rem;
  border-radius: 0.375rem;
  color: hsl(var(--foreground));
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
  background: hsl(var(--background));
}
.open-theme:hover {
  border-color: hsl(var(--primary));
}
.open-theme svg {
  width: 0.875rem;
  height: 0.875rem;
}
.chip-strip {
  display: inline-flex;
  gap: 0.125rem;
}
.chip-strip i {
  width: 0.875rem;
  height: 0.875rem;
  border-radius: 0.1875rem;
}
.report-theme-panel {
  container-type: inline-size;
  max-height: clamp(10rem, calc(100dvh - 13rem), 58rem);
  overflow: auto;
  padding: 0.25rem 0.5rem 0.25rem 0;
  --chart-control-height: 2.25rem;
}
.report-theme-panel p {
  font-size: 0.8125rem;
  color: hsl(var(--muted-foreground));
  margin-bottom: 1rem;
}
</style>
