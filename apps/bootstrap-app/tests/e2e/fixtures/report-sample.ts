import { createApp, h, ref } from 'vue';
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
const design = newReportDesign('本地示例');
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
      h(Editor, { ref: editor, modelValue: design, catalog }),
    ]),
})
  .use(createPinia())
  .mount('#app');
