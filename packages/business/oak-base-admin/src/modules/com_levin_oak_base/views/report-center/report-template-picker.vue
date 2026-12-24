<script setup lang="ts">
import type {
  ReportPageDesign,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';

import { computed, ref, watch } from 'vue';
import { Button, Empty, Input, Modal, Select, message } from 'ant-design-vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';
import { planReport } from '../../report-plan';
import { reportTemplateDirectory } from '../../report-templates';
import { filterCatalogOption } from './report-projection';

const props = defineProps<{
  catalog: ReportSourceCatalog;
  disabled?: boolean;
}>();
const design = defineModel<ReportPageDesign>({ required: true });
const viewport = useSelectViewport();
const open = ref(false);
const keyword = ref('');
const page = ref(1);
const source = ref<string>();
const options = computed(() =>
  props.catalog.sources.map(({ id, title }) => ({ label: title, value: id })),
);
watch([source, keyword], () => {
  page.value = 1;
});
const results = computed(() => {
  if (
    !open.value ||
    (source.value && !options.value.some((item) => item.value === source.value))
  )
    return [];
  return reportTemplateDirectory(props.catalog, {
    keyword: keyword.value,
    source: source.value,
    page: page.value,
    pageSize: 6,
  });
});
const chartNames = {
  TABLE: '表格',
  BAR: '柱状图',
  LINE: '折线图',
  METRIC: '指标卡',
};
function append(item: (typeof results.value)[number]) {
  if (props.disabled || !results.value.includes(item)) return;
  try {
    const current = design.value;
    const { design: next } = planReport(
      {
        ...(item.accessSummary ? { accessSummary:item.accessSummary } : {
        source: item.source,
        fields: item.fields,
        chart: item.chart,
        title: item.title, }),
      },
      props.catalog,
      {
        reportId: 'local',
        definitionVersion: 1,
        optimisticLock: 0,
        name: current.title || item.title,
        draft: JSON.parse(JSON.stringify(current)),
      },
    );
    design.value = next;
    open.value = false;
  } catch (error) {
    message.warning(error instanceof Error ? error.message : '无法添加模板');
  }
}
</script>

<template>
  <Button
    size="small"
    :disabled="disabled || !options.length"
    @click="open = true"
    >指标模板</Button
  >
  <Modal
    v-model:open="open"
    title="从指标或样表创建图表"
    width="min(44rem, 94vw)"
    :footer="null"
  >
    <div class="space-y-3">
      <Select
        v-bind="viewport.select"
        v-model:value="source"
        class="w-full"
        show-search
        allow-clear
        :options="options"
        :filter-option="filterCatalogOption"
        placeholder="全部授权数据源"
        aria-label="模板数据源"
      />
      <Input
        v-model:value="keyword"
        :maxlength="100"
        allow-clear
        aria-label="指标或样表标题"
        placeholder="搜索金额 趋势，或输入列名，如日期，金额"
      />
      <p class="text-muted-foreground text-sm">
        样表只填表头，用逗号分隔。匹配到唯一字段后按原列顺序创建明细表。添加前请核对指标口径。
      </p>
      <div
        v-for="item in results"
        :key="item.source + ':' + item.fields"
        class="flex items-center gap-3 border-b py-2"
      >
        <div class="min-w-0 flex-1 break-words">
          <strong>{{ item.title }}</strong>
          <p class="text-muted-foreground text-sm">
            {{ options.find((s) => s.value === item.source)?.label }} ·
            {{ chartNames[item.chart] }} · {{ item.fields }}
          </p>
        </div>
        <Button size="small" :disabled="disabled" @click="append(item)"
          >添加到草稿</Button
        >
      </div>
      <Empty
        v-if="!results.length"
        description="未找到匹配模板，请核对数据源或输入实际字段标题"
      />
      <div class="flex items-center justify-end gap-2">
        <Button :disabled="page === 1" @click="page--">上一页</Button>
        <span>第 {{ page }} 页</span>
        <Button :disabled="results.length < 6" @click="page++">下一页</Button>
      </div>
    </div>
  </Modal>
</template>
