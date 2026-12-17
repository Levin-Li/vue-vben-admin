import { createApp, h, reactive } from 'vue';
import { createPinia } from 'pinia';

import '@vben/runtime/styles';
import ReportChart from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-chart.vue';
import WorkflowGraph from '../../../../../packages/business/bpm-designer/src/workflow-graph-canvas.vue';
import ScaleControl from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';

import echarts from '../../../../../packages/runtime/src/vendor/plugins/echarts/echarts';
const dense = location.search.includes('dense');
const denseRows = Array.from({ length: 150 }, (_, i) => ['类别' + i, i, 2 * i]);
function selection() {
  const el = document.querySelector<HTMLElement>('.report-plot');
  const chart = el && echarts.getInstanceByDom(el);
  if (!chart) return;
  chart.dispatchAction({ type: 'dataZoom', start: 30, end: 60 });
  chart.dispatchAction({ type: 'legendUnSelect', name: '总数' });
}
function readWindow() {
  const el = document.querySelector<HTMLElement>('.report-plot');
  const chart = el && echarts.getInstanceByDom(el);
  if (!chart) return;
  const opt = chart.getOption() as {
    dataZoom: { start: number; end: number }[];
    legend: { selected: Record<string, boolean> }[];
  };
  const zoom = opt.dataZoom[0]!;
  document.body.dataset.range = JSON.stringify([
    Math.round(zoom.start),
    Math.round(zoom.end),
    opt.legend[0]?.selected?.['总数'],
  ]);
}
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
        columns: dense ? ['类别', '总数', '金额'] : ['类别', '总数'],
        rows: dense
          ? denseRows
          : [
              ['甲', 2],
              ['乙', 3],
            ],
      }),
      dense ? h('button', { onClick: selection }, '选取区间') : null,
      dense ? h('button', { onClick: readWindow }, '读取区间') : null,
      h(WorkflowGraph, {
        nodes,
        onConnect(source: string, target: string) {
          document.body.dataset.connected = source + '-' + target;
        },
        onMoveNode(id: string, x: number, y: number) {
          Object.assign(nodes.find((node) => node.id === id)!, { x, y });
        },
        edges: [{ id: 'edge', source: 'a', target: 'b' }],
      }),
    ]),
})
  .use(createPinia())
  .mount('#app');
