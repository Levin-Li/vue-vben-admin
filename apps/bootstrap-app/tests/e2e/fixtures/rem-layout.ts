import { createApp, h } from 'vue';
import { createPinia } from 'pinia';
import { updatePreferences } from '@vben-core/foundation/preferences';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import Scale from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import RuntimeCard from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-runtime-card.vue';
import Preview from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-design-preview-card.vue';
import Print from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-print-editor.vue';
import Chart from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-chart.vue';
import {
  addComponent,
  addDataset,
  newReportDesign,
} from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-design';

const design = newReportDesign('尺寸验收');
const dataset = addDataset(design, 'sample');
dataset.fields.push(
  { source: 'sample', fieldId: 'city', name: 'city', aggregation: 'NONE' },
  { source: 'sample', fieldId: 'count', name: 'count', aggregation: 'SUM' },
);
const component = addComponent(design, dataset.id);
component.type = 'BAR';
component.title = '成交笔数';
const catalog = {
  sources: [
    {
      id: 'sample',
      title: '示例',
      fields: [
        { id: 'city', title: '城市', type: 'STRING' as const },
        { id: 'count', title: '笔数', type: 'INTEGER' as const },
      ],
    },
  ],
  relations: [],
};
const columns = ['城市', '笔数'];
const rows = [
  ['杭州', 34],
  ['上海', 61],
  ['广州', 48],
  ['北京', 52],
];
const state = {
  error: false,
  loading: false,
  versionMismatch: false,
  result: { hasMore: false, rows },
};
function card(
  type: 'BAR' | 'LINE' | 'PIE',
  height?: number,
  layout: 'GRID' | 'CANVAS' = 'GRID',
) {
  return h(RuntimeCard, {
    layout,
    style: layout === 'CANVAS' ? { height: '320px' } : undefined,
    localValues: {},
    missingRequired: false,
    exportEnabled: false,
    componentState: state,
    component: {
      ...component,
      columns,
      type,
      title: { BAR: '成交笔数', LINE: '增长趋势', PIE: '区域占比' }[type],
      heightMode: height ? 'FIXED' : 'AUTO',
      position: { ...component.position, height: height ?? 4 },
    },
  });
}
createApp({
  render: () =>
    h('main', { style: 'padding:1rem' }, [
      h(
        'header',
        {
          style: 'display:flex;align-items:center;gap:1rem;margin-bottom:1rem',
        },
        [
          h(Scale, { userId: 'layout-check' }),
          h(Print, { design, catalogFor: () => catalog }),
          h(
            'button',
            {
              onClick: () =>
                updatePreferences({
                  theme: { fontSize: 18, remGrowthPercent: 50, remMaxPx: 0 },
                }),
            },
            '调整比例',
          ),
          h(
            'button',
            { onClick: () => updatePreferences({ theme: { remMaxPx: 24 } }) },
            '设置上限',
          ),
        ],
      ),
      h(
        'div',
        {
          style:
            'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0.75rem;align-items:start',
        },
        [
          h('section', { id: 'automatic' }, [card('BAR')]),
          h('section', { id: 'fixed' }, [card('LINE', 8)]),
          h('section', { id: 'maximum' }, [card('PIE', 12)]),
          h('section', { id: 'minimum' }, [card('BAR', 4)]),
          h('section', { id: 'preview' }, [
            h(Preview, { component, dataset, catalog }),
          ]),
          h('section', { id: 'standalone' }, [
            h(Chart, { columns, rows, type: 'LINE' }),
          ]),
          h('section', { id: 'canvas', style: 'height:320px' }, [
            card('BAR', 320, 'CANVAS'),
          ]),
        ],
      ),
    ]),
})
  .use(createPinia())
  .mount('#app');
