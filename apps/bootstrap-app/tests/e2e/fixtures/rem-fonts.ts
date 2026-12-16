import { createApp, h, reactive } from 'vue';
import { updatePreferences } from '@vben-core/foundation/preferences';
import { createPinia } from 'pinia';

import '@vben/runtime/styles';
import Scale from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import Tree from '../../../../../packages/business/bpm-designer/third-party/lowflow-design/src/views/flowDesign/index.vue';
import Graph from '../../../../../packages/business/bpm-designer/src/workflow-graph-canvas.vue';
import PreviewCard from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-design-preview-card.vue';
import RuntimeCard from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-runtime-card.vue';
import Editor from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-decoration-editor.vue';
import Decoration from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-decoration.vue';
import Resize from '../../../../../packages/effects/common-ui/src/components/resize/resize.vue';
import Ellipsis from '../../../../../packages/effects/common-ui/src/components/ellipsis-text/ellipsis-text.vue';
import type { ReportDecoration } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/report-definition-management-service';

const decoration = reactive<ReportDecoration>({
  direction: 'HORIZONTAL',
  align: 'START',
  gap: 8,
  items: [
    { type: 'TEXT', value: '默认文字' },
    { type: 'TEXT', value: '相对文字', fontScale: 1.125 },
    { type: 'ICON', value: 'star' },
  ],
});
const chart = {
  id: 'chart',
  title: '统计标题',
  type: 'TABLE' as const,
  titleFontScale: 1.25,
  dataset: 'data',
  bindings: {},
  position: { x: 0, y: 0, width: 6, height: 3 },
};
createApp({
  render: () =>
    h('main', { style: 'padding:1rem' }, [
      h(Scale, { userId: 'rem-fonts' }),
      h(
        'button',
        {
          onClick: () =>
            updatePreferences({
              theme: { fontSize: 18, remGrowthPercent: 50, remMaxPx: 0 },
            }),
        },
        '调整基础字号与增长比例',
      ),
      h(
        'button',
        { onClick: () => updatePreferences({ theme: { remMaxPx: 24 } }) },
        '设置上限',
      ),
      h(Decoration, { decoration }),
      h(Ellipsis, { id: 'tip' }, () => '默认提示'),
      h(Ellipsis, { id: 'fixed-tip', tooltipFontSize: 17 }, () => '固定提示'),
      h('div', { style: 'height:16rem' }, [
        h(Tree, { process: { id: 'a', name: '树节点', type: 'start' } }),
      ]),
      h(Graph, {
        nodes: [{ id: 'a', name: '固定坐标', x: 40, y: 40 }],
        edges: [],
      }),
      h(PreviewCard, {
        component: chart,
        catalog: { sources: [], relations: [] },
      }),
      h(RuntimeCard, {
        component: { ...chart, columns: [] },
        localValues: {},
        layout: 'GRID',
        missingRequired: false,
        exportEnabled: false,
      }),
      h(Editor, { value: decoration }),
      h('div', { style: 'position:relative;height:12rem' }, [
        h(Resize, {
          isActive: true,
          preventActiveBehavior: true,
          w: 120,
          h: 80,
          x: 12,
          y: 12,
        }),
      ]),
    ]),
})
  .use(createPinia())
  .mount('#app');
