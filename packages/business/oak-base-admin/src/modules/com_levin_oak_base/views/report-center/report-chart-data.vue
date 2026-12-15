<script setup lang="ts">
import type { ReportComponent, ReportSourceCatalog } from '../../api/report-definition-management-service';
import type { QuickChart } from './report-quick-chart';
import { computed } from 'vue';
import { Input, Select } from 'ant-design-vue';
import { filterCatalogOption } from './report-projection';
import { emptyQuickChart, quickOperation } from './report-quick-chart';

const props = defineProps<{ type: ReportComponent['type']; catalog: ReportSourceCatalog; disabled?: boolean }>();
const draft = defineModel<QuickChart>({ required: true });
const source = computed(() => props.catalog.sources.find(item => item.id === draft.value.source));
const fields = computed(() => source.value?.fields ?? []);
const options = computed(() => fields.value.map(item => ({ value: item.id, label: item.title })));
const operations = computed(() => [
  ...(props.type === 'TABLE' ? [{ label: '显示明细', value: 'NONE' }] : []),
  { label: '计数', value: 'COUNT' }, { label: '求和', value: 'SUM' }, { label: '平均值', value: 'AVG' },
  { label: '最小值', value: 'MIN' }, { label: '最大值', value: 'MAX' },
]);
const operation = computed(() => quickOperation(props.type, draft.value));
const metrics = computed(() => options.value.filter((_, i) => operation.value === 'COUNT'
  || ['INTEGER', 'DECIMAL'].includes(fields.value[i]!.type)));
const group = computed(() => fields.value.find(item => item.id === draft.value.group));
const condition = computed(() => fields.value.find(item => item.id === draft.value.filter));
const choices = computed(() => condition.value?.type === 'BOOLEAN'
  ? [{ label: '是', value: 'true' }, { label: '否', value: 'false' }] : condition.value?.type === 'ENUM' ? condition.value.choices : undefined);
function chooseSource(id: string) {
  const next = emptyQuickChart(id);
  if (props.catalog.sources.find(item => item.id === id)?.fields.some(item => item.id === 'id')) next.metric = 'id';
  draft.value = next;
}
function changeOperation(value: QuickChart['operation']) {
  draft.value.operation = value;
  if (value === 'COUNT' && fields.value.some(item => item.id === 'id')) draft.value.metric = 'id';
  else if (!metrics.value.some(item => item.value === draft.value.metric)) draft.value.metric = '';
}
</script>
<template>
  <section class="grid grid-cols-1 gap-3 rounded-lg border p-3 sm:grid-cols-2" data-report-quick-chart>
    <label class="grid gap-1">看什么数据
      <Select aria-label="图表业务来源" placeholder="搜索业务名称或拼音" :disabled="disabled" show-search :filter-option="filterCatalogOption"
        :value="draft.source || undefined" :options="catalog.sources.filter(s => s.fields.length).map(s => ({ label: s.title, value: s.id }))" @change="value => chooseSource(String(value))" />
    </label>
    <template v-if="source">
      <label class="grid gap-1">统计方式
        <Select aria-label="统计方式" :disabled="disabled" :value="operation" :options="operations" @change="value => changeOperation(value as QuickChart['operation'])" />
      </label>
      <label v-if="operation === 'NONE'" class="grid gap-1 sm:col-span-2">显示哪些字段
        <Select aria-label="明细展示字段" mode="multiple" allow-clear show-search :filter-option="filterCatalogOption" :disabled="disabled"
          placeholder="按需要的列顺序选择" :value="draft.columns" :options="options" @change="value => draft.columns = value as string[]" />
      </label>
      <template v-else>
        <label v-if="type !== 'METRIC'" class="grid gap-1">按什么分组
          <Select aria-label="按什么分组" show-search :filter-option="filterCatalogOption" :disabled="disabled" :allow-clear="type === 'TABLE'"
            :placeholder="type === 'TABLE' ? '不分组，统计全部' : '选择分类或日期'" :options="options" :value="draft.group || undefined"
            @change="value => { draft.group = String(value ?? ''); delete draft.grain; }" />
        </label>
        <label class="grid gap-1">统计字段
          <Select aria-label="统计字段" show-search :filter-option="filterCatalogOption" :disabled="disabled" :options="metrics" :value="draft.metric || undefined"
            placeholder="选择统计字段" @change="value => draft.metric = String(value)" />
          <small v-if="operation === 'COUNT'" class="text-muted-foreground">只统计该字段有值的记录。统计总条数时请选择记录标识。</small>
        </label>
        <label v-if="type !== 'METRIC' && group && ['DATE', 'DATETIME'].includes(group.type)" class="grid gap-1">时间分组
          <Select aria-label="时间分组" allow-clear :disabled="disabled" placeholder="按原时间" :value="draft.grain" :options="[{label:'按天',value:'DAY'},{label:'按月',value:'MONTH'}]"
            @change="value => draft.grain = value as QuickChart['grain']" />
        </label>
      </template>
      <label class="grid gap-1">筛选哪些记录（可选）
        <Select aria-label="图表筛选字段" allow-clear show-search :filter-option="filterCatalogOption" :disabled="disabled"
          placeholder="选择字段，按相等条件筛选" :value="draft.filter || undefined"
          :options="options.filter((_,i) => fields[i]?.type !== 'ORGANIZATION')" @change="value => { draft.filter = String(value ?? ''); draft.literal = ''; }" />
      </label>
      <label v-if="condition" class="grid gap-1">等于
        <Select v-if="choices" aria-label="图表筛选值" :disabled="disabled" :options="choices" :value="draft.literal || undefined" @change="value => draft.literal = String(value)" />
        <Input v-else v-model:value="draft.literal" aria-label="图表筛选值" :disabled="disabled" :maxlength="256"
          :placeholder="condition.type === 'DATE' ? 'YYYY-MM-DD' : condition.type === 'DATETIME' ? 'YYYY-MM-DDTHH:mm:ss' : '输入筛选值'" />
      </label>
    </template>
    <p class="text-muted-foreground sm:col-span-2">点击“完成”后可预览示例，点击“保存设计”后可查看实际数据。多表关联、外部数据源和更多筛选条件请用高级编辑。</p>
  </section>
</template>
