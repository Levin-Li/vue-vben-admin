<script setup lang="ts">
import { computed } from 'vue';
import type {
  ReportPageDesign,
  ReportComponent,
} from '../../api/report-definition-management-service';
import type { SeriesKind } from '../report-view/visuals/official-themes';
import {
  provideChartTheme,
  provideSurfaceDefaults,
} from '../report-view/visuals/theme-context';
import ReportDesignPreviewCard from './report-design-preview-card.vue';

const props = defineProps<{
  design: ReportPageDesign;
  selected?: SeriesKind;
}>();
// 复用正式图表和配色解析，预览只用固定演示数据，不访问报表数据集。
provideSurfaceDefaults(() => props.design.styleDefaults);
provideChartTheme(() => props.design.styleDefaults?.chartColor);
const catalog = { sources: [], relations: [] };
const names: Record<SeriesKind, string> = {
  bar: '季度销售额',
  line: '月度销售趋势',
  pie: '各地区销售占比',
  radar: '渠道表现',
  gauge: '目标完成率',
  scatter: '访问与成交',
  funnel: '转化漏斗',
  treemap: '区域销售结构',
  sunburst: '渠道与地区',
  graph: '合作关系',
  boxplot: '订单金额分布',
  sankey: '订单流向',
};
const samples = computed(() => {
  const keys: SeriesKind[] = props.selected
    ? [props.selected]
    : ['line', 'bar', 'pie', 'radar'];
  return keys.map((key): ReportComponent => {
    const item: ReportComponent = {
      id: key,
      title: names[key],
      dataset: '',
      bindings: {},
      position: { x: 0, y: 0, width: 6, height: 4 },
      type: 'BAR',
      tone: 'INHERIT',
      visual: { enabled: false },
    };
    switch (key) {
      case 'line':
        item.type = 'LINE';
        break;
      case 'pie':
        item.type = 'PIE';
        item.pieStyle = { type: 'ROSE', holePercent: 12 };
        break;
      case 'bar':
        break;
      case 'boxplot':
      case 'sankey':
      case 'graph':
      case 'sunburst':
        item.type = 'TABLE';
        item.visual = {
          enabled: false,
          kind: (
            {
              boxplot: 'BOX',
              sankey: 'SANKEY',
              graph: 'NETWORK',
              sunburst: 'SUNBURST',
            } as const
          )[key],
        };
        break;
      default:
        item.plotMode = (
          {
            radar: 'RADAR',
            gauge: 'GAUGE',
            scatter: 'SCATTER',
            funnel: 'FUNNEL',
            treemap: 'TREEMAP',
          } as const
        )[key];
    }
    return item;
  });
});
</script>
<template>
  <div class="samples" :class="{ 'one-plot': !!selected }">
    <ReportDesignPreviewCard
      v-for="item in samples"
      :key="item.id"
      :component="item"
      :catalog="catalog"
      theme-sample
    />
  </div>
</template>
<style scoped>
.samples {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.625rem;
}
.samples.one-plot {
  grid-template-columns: minmax(0, 1fr);
}
.samples :deep(.design-preview-card) {
  min-width: 0;
}
@container (max-width:56rem) {
  .samples {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
