<script setup lang="ts">
import QueryDateRange from '@levin/admin-framework/framework-commons/shared/query-date-range.vue';
import { Popover } from 'ant-design-vue';
import { computed, nextTick, ref } from 'vue';
import { rangeShortcuts, type Period } from './report-presets';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ showTime: boolean; value?: [string,string]; period?: Period }>();
const emit = defineEmits<{ change: [value: unknown, period?: Period] }>();
const picker = ref<InstanceType<typeof QueryDateRange>>();
const menu = ref(false);
const selected = computed(() => {
  if (!props.value) return '快捷时间';
  return rangeShortcuts.find(({period}) => period.kind === props.period?.kind && period.n === props.period?.n)?.label ?? '自定义';
});
async function choose(period?: Period) {
  menu.value = false;
  if (period) picker.value?.selectPeriod(period);
  else {
    await nextTick();
    picker.value?.openCalendar();
  }
}
</script>

<template>
  <div class="report-date-range">
    <QueryDateRange ref="picker" v-bind="$attrs" :value="value" :show-time="showTime"
      @change="(dates, _labels, rule) => emit('change', dates, rule)" />
    <Popover v-model:open="menu" trigger="click" placement="bottomRight">
      <template #content>
        <div class="shortcut-grid" role="group" aria-label="快捷时间选项" @keydown.esc="menu=false">
          <button v-for="choice in rangeShortcuts" :key="choice.label" type="button"
            :aria-pressed="selected===choice.label" @click="choose(choice.period)">{{ choice.label }}</button>
          <button type="button" :aria-pressed="selected==='自定义'" @click="choose()">自定义</button>
        </div>
      </template>
      <button type="button" class="shortcut-toggle" :aria-expanded="menu" @keydown.esc="menu=false">
        {{selected}}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
      </button>
    </Popover>
  </div>
</template>
<style scoped>
.report-date-range {display:flex;align-items:stretch;gap:.375rem;min-width:0;max-width:100%}
.report-date-range :deep(.ant-picker) {flex:1;min-width:0!important}
.report-date-range :deep(.ant-picker-input input) {min-width:0!important}
.shortcut-toggle {display:inline-flex;align-items:center;justify-content:center;gap:.25rem;flex:none;min-width:6.25rem;padding:0 .5rem;background:hsl(var(--background));color:hsl(var(--foreground));border:1px solid hsl(var(--border));border-radius:.375rem}
.shortcut-toggle svg {width:1rem;height:1rem;fill:none;stroke:currentColor;stroke-width:1.5}
.shortcut-toggle:hover,.shortcut-toggle[aria-expanded=true] {border-color:hsl(var(--primary));color:hsl(var(--primary))}
.shortcut-grid {display:grid;grid-template-columns:repeat(3,1fr);gap:.25rem;width:min(18rem,80vw)}
.shortcut-grid button {padding:.375rem .125rem;border-radius:.375rem}
.shortcut-grid button:is(:hover,:focus-visible) {background:hsl(var(--primary)/.09);color:hsl(var(--primary))}
.shortcut-grid button[aria-pressed=true] {background:hsl(var(--primary));color:hsl(var(--primary-foreground))}
@media(max-width:34rem) {
  .report-date-range {flex-wrap:wrap}
  .report-date-range :deep(.ant-picker) {flex-basis:100%}
  .shortcut-toggle {min-height:2rem}
}
</style>
