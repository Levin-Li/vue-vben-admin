import { createApp, h, reactive } from 'vue';
import { createPinia } from 'pinia';

import '@vben/runtime/styles';
import ReportChart from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-chart.vue';
import WorkflowGraph from '../../../../../packages/business/bpm-designer/src/workflow-graph-canvas.vue';
import ScaleControl from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';

const nodes = reactive([
  { id: 'a', name: '开始', x: 60, y: 100 },
  { id: 'b', name: '处理', x: 380, y: 100 },
]);
createApp({
  render: () =>
    h('main', [
      h(ScaleControl, { userId: 'graphics' }),
      h(ReportChart, {
        type: 'BAR',
        columns: ['类别', '总数'],
        rows: [
          ['甲', 2],
          ['乙', 3],
        ],
      }),
      h(WorkflowGraph, {
        nodes,
        onMoveNode(id: string, x: number, y: number) {
          Object.assign(nodes.find((node) => node.id === id)!, { x, y });
        },
        edges: [{ id: 'edge', source: 'a', target: 'b' }],
      }),
    ]),
})
  .use(createPinia())
  .mount('#app');
