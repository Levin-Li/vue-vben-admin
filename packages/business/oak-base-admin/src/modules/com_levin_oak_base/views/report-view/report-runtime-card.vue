<script setup lang="ts">
import type { ReportComponentState, ReportRuntimePage } from './report-runtime';
import { computed, h, ref } from 'vue';
import { Card, CardContent, CardHeader, CardTitle } from '@vben-core/ui/shadcn';
import { effectiveSpacing, reportSpacing } from '../report-center/report-spacing';
import { UserOrgSelector } from '@levin/admin-framework';
import { DatePicker, Input, Select, Spin, Table, Tooltip } from 'ant-design-vue';
import { reportBackground } from './report-background';
import ReportChart from './report-chart.vue';
import ReportDecoration from './report-decoration.vue';
import { formatReportNumber } from './report-number-format';

type Component = ReportRuntimePage['components'][number];
const props = defineProps<{ component: Component; componentState?: ReportComponentState; localValues: Record<string, string>; layout: 'GRID' | 'CANVAS'; missingRequired: boolean; exportEnabled: boolean; spacingDefaults?: Component['spacing'] }>();
const emit = defineEmits<{ refresh: [string]; export: [Component]; localChange: [string, string] }>();
const openData = ref<boolean>();
const isDataOpen = computed(() => openData.value ?? Boolean(props.component.showTable));
const result = computed(() => props.componentState?.result);
const metric = computed(() => formatReportNumber(result.value?.rows[0]?.[0], props.component.formats?.[0]));
const columns = computed(() => props.component.columns.map((title, index) => ({
  title, dataIndex: `c${index}`, key: `c${index}`,
  customRender: ({ text }: { text: unknown }) => {
    const display = formatReportNumber(text, props.component.formats?.[index]);
    return display.hint ? h(Tooltip, { title: display.hint }, () => h('span', display.text)) : display.text;
  },
})));
const rows = computed(() => (result.value?.rows || []).map((row, index) => ({
  key: index, ...Object.fromEntries(row.map((value, column) => [`c${column}`, value ?? '—'])),
})));
const chartHeight = computed(() => {
  if (props.layout === 'GRID' && props.component.heightMode !== 'FIXED') return '16.25rem';
  const total = props.layout === 'GRID' ? props.component.position.height * 52 - 12 : props.component.position.height;
  return `${Math.max(120, Math.min(360, total - 100))}px`;
});
// 固定高度在嵌套布局和历史网格中使用相同行高，内容超出时在卡片内滚动。
const fixedHeight = computed(() => props.layout === 'GRID' && props.component.heightMode === 'FIXED'
  ? `${Math.max(40, props.component.position.height * 52 - 12)}px` : undefined);
function rangeValue(key: string): [string, string] | undefined {
  const values = props.localValues[key]?.split('/');
  return values?.length === 2 && values[0] && values[1] ? [values[0], values[1]] : undefined;
}
</script>

<template>
  <Card class="report-card" :class="[`report-tone-${(component.tone || 'NEUTRAL').toLowerCase()}`, { 'report-card-auto': layout === 'GRID' && component.heightMode !== 'FIXED' }]" :style="{ ...reportBackground(component.background, true), ...reportSpacing(effectiveSpacing(spacingDefaults, component.spacing)), height: fixedHeight, '--report-title-size': `${component.titleSize || 16}px` }">
    <CardHeader v-if="component.type !== 'DECORATION'" class="report-card-header" :style="effectiveSpacing(spacingDefaults, component.spacing)?.padding ? { padding: 0 } : undefined">
      <CardTitle class="report-card-title">{{ component.title }}</CardTitle>
      <div v-if="component.localParameters?.length" class="report-local-parameters" aria-label="图表筛选条件">
        <label v-for="parameter in component.localParameters" :key="parameter.key"><span>{{ parameter.title || parameter.key }}{{ parameter.required ? ' *' : '' }}</span>
          <UserOrgSelector v-if="parameter.type === 'ORGANIZATION'" :model-value="localValues[parameter.key] || undefined" :selectable-types="['org']" :max-select-count="1" value-mode="id" @update:model-value="(value: unknown) => emit('localChange', parameter.key, typeof value === 'string' ? value : '')" />
          <Select v-else-if="parameter.type === 'ENUM' || parameter.type === 'TIME_GRAIN' || parameter.type === 'BOOLEAN'" :value="localValues[parameter.key] || (parameter.type === 'TIME_GRAIN' ? 'DAY' : '')" :options="parameter.type === 'BOOLEAN' ? [{ label: '全部', value: '' }, { label: '是', value: 'true' }, { label: '否', value: 'false' }] : parameter.type === 'ENUM' ? [{ label: '全部', value: '' }, ...(parameter.choices || [])] : parameter.choices || []" :aria-label="parameter.title || parameter.key" @change="(value) => emit('localChange', parameter.key, String(value))" />
          <DatePicker.RangePicker v-else-if="parameter.type === 'DATE_RANGE' || parameter.type === 'DATETIME_RANGE'" :value="rangeValue(parameter.key)" :show-time="parameter.type === 'DATETIME_RANGE'" :value-format="parameter.type === 'DATE_RANGE' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm:ss'" :aria-label="parameter.title || parameter.key" @change="(value) => emit('localChange', parameter.key, Array.isArray(value) && value.length === 2 && value.every((item) => typeof item === 'string' && item) ? `${value[0]}/${value[1]}` : '')" />
          <DatePicker v-else-if="parameter.type === 'DATE' || parameter.type === 'DATETIME'" :value="localValues[parameter.key] || undefined" :show-time="parameter.type === 'DATETIME'" :value-format="parameter.type === 'DATE' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm:ss'" :aria-label="parameter.title || parameter.key" @change="(value) => emit('localChange', parameter.key, typeof value === 'string' ? value : '')" />
          <Input v-else :type="parameter.type === 'NUMBER' ? 'number' : 'text'" :value="localValues[parameter.key] || ''" :maxlength="256" :aria-label="parameter.title || parameter.key" @change="emit('localChange', parameter.key, ($event.target as HTMLInputElement).value)" />
        </label>
      </div>
    <div class="report-card-actions">
      <button v-if="component.type !== 'TABLE' && component.type !== 'METRIC'" type="button" class="report-icon-button" :title="isDataOpen ? '收起数据' : '查看数据'" :aria-label="`${isDataOpen ? '收起' : '查看'}${component.title}数据`" :aria-expanded="isDataOpen" :disabled="!result" @click="openData = !isDataOpen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM4 10h16M10 10v9" /></svg></button>
      <button type="button" class="report-icon-button" title="刷新" :aria-label="`刷新${component.title}`" :disabled="missingRequired || componentState?.loading" @click="emit('refresh', component.id)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5.6 9a7 7 0 0 1 11.7-2L20 12M4 12l2.7 5A7 7 0 0 0 18.4 15" /></svg></button>
      <button v-if="exportEnabled" type="button" class="report-icon-button" title="导出" :aria-label="`导出${component.title}`" :disabled="missingRequired || componentState?.missingRequired" @click="emit('export', component)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 17v3h14v-3" /></svg></button>
    </div>
    </CardHeader>
    <CardContent :style="effectiveSpacing(spacingDefaults, component.spacing)?.padding ? { padding: 0 } : undefined">
    <ReportDecoration v-if="component.type === 'DECORATION'" :decoration="component.decoration" />
    <Spin v-else :spinning="componentState?.loading || false">
      <div v-if="componentState?.versionMismatch" role="alert" class="text-destructive p-3">报表已更新，请重新打开报表。</div>
      <div v-else-if="componentState?.error" role="alert" class="text-destructive p-3">报表加载失败或无权访问</div>
      <div v-else-if="componentState?.missingRequired" role="status" class="text-muted-foreground p-3">请选择该图表的必填条件</div>
      <template v-else-if="result">
        <div v-if="component.type === 'METRIC'" class="report-metric"><Tooltip v-if="metric.hint" :title="metric.hint"><span>{{ metric.text }}</span></Tooltip><span v-else>{{ metric.text }}</span></div>
        <template v-else>
          <ReportChart v-if="component.type === 'BAR' || component.type === 'LINE' || component.type === 'PIE'" :type="component.type" :columns="component.columns" :formats="component.formats" :rows="result.rows" :height="chartHeight" />
          <div v-if="component.type !== 'TABLE' && isDataOpen" class="report-data-details"><Table :columns="columns" :data-source="rows" :pagination="false" size="small" :scroll="{ x: true }" /></div>
          <Table v-if="component.type === 'TABLE'" :columns="columns" :data-source="rows" :pagination="false" size="small" :scroll="{ x: true }" />
        </template>
        <div v-if="result.hasMore" class="report-hint">结果已按配置限制显示数量</div>
      </template>
    </Spin>
    </CardContent>
  </Card>
</template>

<style scoped>
.report-card { position: relative; min-width: 0; overflow: auto; }
.report-card-auto { overflow: visible; }
.report-card-header { display: flex; flex-flow: row wrap; align-items: center; gap: 0.625rem; }
.report-card-title { border-left: 4px solid #7064f5; padding-left: 0.75rem; color: #6258eb; font-size: var(--report-title-size, 1rem); }
.report-local-parameters { display: flex; flex: 1 1 auto; flex-wrap: wrap; align-items: center; gap: 0.5rem; min-width: 0; }
.report-local-parameters label { display: flex; flex-wrap: wrap; align-items: center; gap: 0.375rem; font-size: 0.75rem; }
.report-local-parameters :deep(.ant-select), .report-local-parameters :deep(.ant-picker), .report-local-parameters :deep(input) { min-width: 7.5rem; }
.report-card-actions { display: flex; gap: 0.25rem; margin-left: auto; }
.report-icon-button { display: grid; place-items: center; width: 1.75rem; height: 1.75rem; border: 0; border-radius: 0.25rem; background: transparent; color: #6258eb; cursor: pointer; opacity: 0; }
.report-card:hover .report-icon-button, .report-card:focus-within .report-icon-button, .report-icon-button[aria-expanded='true'] { opacity: 1; }
@media (hover: none) { .report-icon-button { opacity: 1; } }
.report-icon-button:hover, .report-icon-button:focus-visible, .report-icon-button[aria-expanded='true'] { background: rgb(98 88 235 / 12%); }
.report-icon-button:disabled { opacity: .45; cursor: default; }
.report-icon-button svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.report-tone-lavender { background: linear-gradient(115deg, #eef5ff 0%, #fff 55%, #f5efff 100%); border-color: #d7d0ff; }
.report-tone-rose { background: linear-gradient(115deg, #fff1f1 0%, #fff 64%, #f9f5ff 100%); border-color: #f2dfe5; }
.report-tone-amber { background: linear-gradient(115deg, #fff7e6 0%, #fff 65%, #f6fbfb 100%); border-color: #f4dfb7; }
:global(.dark) .report-tone-lavender, :global(.dark) .report-tone-rose, :global(.dark) .report-tone-amber { background: hsl(var(--card)); border-color: hsl(var(--border)); }
:global(.dark) .report-card-title { color: #b5acff; }
.report-metric { font-size: 2.25rem; font-weight: 600; letter-spacing: -0.03em; }
.report-data-details, .report-hint { margin-top: 0.5rem; }
.report-hint { color: hsl(var(--muted-foreground)); font-size: 0.75rem; }
</style>
