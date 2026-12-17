import { createApp, h, reactive, ref } from 'vue';
import { createPinia } from 'pinia';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import Editor from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-design-editor.vue';
import {
  newReportDesign,
  addComponent,
  addDataset,
} from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-design';
import Scale from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
const design = reactive(newReportDesign('本地示例'));
if (new URLSearchParams(location.search).has('canvas'))
  design.layout = 'CANVAS';
const dataset = addDataset(design, 'sample');
dataset.fields.push(
  {
    source: 'sample',
    fieldId: 'category',
    name: 'category',
    aggregation: 'NONE',
  },
  { source: 'sample', fieldId: 'count', name: 'count', aggregation: 'SUM' },
);
const chart = addComponent(design, dataset.id);
if (new URLSearchParams(location.search).has('height')) {
  chart.type = 'BAR';
  chart.heightMode = 'REM';
  chart.heightRem = 42.5;
}
if (new URLSearchParams(location.search).has('responsive')) {
  chart.type = 'BAR';
  for (const type of ['LINE', 'PIE', 'BAR'] as const)
    addComponent(design, dataset.id).type = type;
  design.layoutRows = [
    {
      id: 'demo',
      type: 'HORIZONTAL',
      layoutMode: 'AUTO',
      children: design.components.map((item) => ({
        type: 'CHART',
        componentId: item.id,
      })),
    },
  ];
}
if (new URLSearchParams(location.search).has('rules')) {
  chart.aspectRatio = 16 / 9;
  const row = design.layoutRows?.[0];
  if (row && row.type === 'HORIZONTAL')
    row.breakpoints = [
      { maxRem: 80, columns: 2 },
      { maxRem: 45, columns: 1 },
      { maxRem: 500, columns: 3 },
    ];
}
if (new URLSearchParams(location.search).has('mixed')) {
  chart.type = 'BAR';
  chart.heightMode = 'PERCENT';
  chart.heightPercent = 40;
  const second = addComponent(design, dataset.id);
  second.type = 'PIE';
  second.pieStyle = { type: 'DONUT', holePercent: 45 };
  second.heightMode = 'FILL';
  const third = addComponent(design, dataset.id);
  third.type = 'LINE';
  design.layoutRows = [
    {
      id: 'mixed',
      type: 'HORIZONTAL',
      layoutMode: 'WRAP',
      children: [
        {
          id: 'stack',
          type: 'VERTICAL',
          widthMode: 'REM',
          widthRem: 30,
          heightMode: 'REM',
          heightRem: 50,
          children: [
            { type: 'CHART', componentId: chart.id },
            { type: 'CHART', componentId: second.id },
          ],
        },
        { type: 'CHART', componentId: third.id, widthMode: 'FILL' },
      ],
    },
  ];
}
const editor = ref<InstanceType<typeof Editor>>();
const catalog: InstanceType<typeof Editor>['$props']['catalog'] = {
  sources: [
    {
      id: 'sample',
      title: '示例数据',
      fields: [
        { id: 'category', title: '分类', type: 'STRING' },
        { id: 'count', title: '数量', type: 'INTEGER' },
      ],
    },
  ],
  relations: [],
};
createApp({
  render: () =>
    h('main', [
      h(Scale, { userId: 'local-report' }),
      h(
        'button',
        { onClick: () => editor.value?.openDesignPreview() },
        '示例预览',
      ),
      h(
        'button',
        { onClick: () => editor.value?.openSimulator('fixture') },
        '模拟预览',
      ),
      h(Editor, { ref: editor, modelValue: design, catalog }),
    ]),
})
  .use(createPinia())
  .mount('#app');
