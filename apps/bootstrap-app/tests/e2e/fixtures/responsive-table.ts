import { createApp, h } from 'vue';
import { createPinia } from 'pinia';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import View from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-runtime-view.vue';
import type { ReportRuntimePage } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-runtime';
import Scale from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
const columns = Array.from({ length: 10 }, (_, i) => '列' + (i + 1));
const page: ReportRuntimePage = {
  title: '表格',
  layout: 'GRID',
  background: {},
  parameters: columns.map((_, i) => ({
    key: 'filter' + i,
    title: '条件' + i,
    type: 'DATE',
    required: false,
  })),
  components: [
    {
      type: 'TABLE',
      id: 'table',
      columns,
      title: '宽表',
      heightMode: 'REM',
      heightRem: 33,
      position: { x: 0, y: 0, width: 12, height: 4 },
    },
  ],
  layoutRows: [
    {
      type: 'HORIZONTAL',
      id: 'row',
      layoutMode: 'AUTO',
      children: [{ type: 'CHART', componentId: 'table' }],
    },
  ],
};
const query = async () => ({
  rows: Array.from({ length: 60 }, (_, i) => columns.map((c) => c + '-' + i)),
  hasMore: false,
});
createApp({
  render: () =>
    h('main', [
      h(Scale, { userId: 'table' }),
      h(View, { page, query, contextKey: 'table' }),
    ]),
})
  .use(createPinia())
  .mount('#app');
