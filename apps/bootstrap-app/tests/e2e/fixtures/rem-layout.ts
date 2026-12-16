import { createApp, h } from 'vue';
import { createPinia } from 'pinia';
import { updatePreferences } from '@vben-core/foundation/preferences';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import Scale from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import Surface from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-surface.vue';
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
  fill = false,
  bounded = false,
) {
  return h(RuntimeCard, {
    layout,
    bounded,
    style: layout === 'CANVAS' ? { height: '320px' } : undefined,
    localValues: {},
    missingRequired: false,
    exportEnabled: false,
    componentState:
      type === 'PIE'
        ? {
            ...state,
            result: {
              hasMore: false,
              rows: rows.map((row) => [...row, Number(row[1]) * 2]),
            },
          }
        : state,
    component: {
      ...component,
      columns: type === 'PIE' ? [...columns, '销售数量'] : columns,
      type,
      title: { BAR: '成交笔数', LINE: '增长趋势', PIE: '区域占比' }[type],
      heightMode: fill ? 'FILL' : height && layout === 'GRID' ? 'REM' : 'AUTO',
      heightRem: layout === 'GRID' ? height : undefined,
      position: { ...component.position, height: height ?? 4 },
    },
  });
}
function nested(height?: number, mixed = false) {
  const item = { ...component, id: 'fill', heightMode: 'FILL' as const };
  const sibling = {
    ...component,
    id: 'sibling',
    heightMode: 'REM' as const,
    heightRem: 16,
  };
  return h(
    Surface,
    {
      components: mixed ? [item, sibling] : [item],
      layout: 'GRID',
      layoutRows: [
        {
          type: 'VERTICAL',
          id: 'outer',
          height,
          gap: mixed ? 16 : 0,
          children: [
            ...(mixed
              ? [{ type: 'CHART' as const, componentId: 'sibling' }]
              : []),
            {
              type: 'HORIZONTAL',
              id: 'inner',
              children: [{ type: 'CHART', componentId: 'fill' }],
            },
          ],
        },
      ],
    },
    {
      default: ({
        bounded,
        componentId,
      }: {
        bounded: boolean;
        componentId: string;
      }) =>
        componentId === 'sibling'
          ? card('BAR', 16)
          : card('LINE', undefined, 'GRID', true, bounded),
    },
  );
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
          h('section', { id: 'fixed' }, [card('LINE', 24.5)]),
          h('section', { id: 'maximum' }, [card('PIE', 38)]),
          h('section', { id: 'fill' }, [nested(544)]),
          h('section', { id: 'fallback' }, [nested()]),
          h('section', { id: 'fullpreview' }, [
            h(Preview, {
              component: {
                ...component,
                type: 'LINE',
                heightMode: 'REM',
                heightRem: 24.5,
              },
              catalog,
              dataset,
              full: true,
            }),
          ]),
          h('section', { id: 'minimum' }, [card('BAR', 10)]),
          h('section', { id: 'preview' }, [
            h(Preview, { component, dataset, catalog }),
          ]),
          h('section', { id: 'standalone' }, [
            h(Chart, { columns, rows, type: 'LINE' }),
          ]),
          h('section', { id: 'mixed' }, [nested(800, true)]),
          h('section', { id: 'canvas', style: 'height:320px' }, [
            card('BAR', 320, 'CANVAS'),
          ]),
        ],
      ),
    ]),
})
  .use(createPinia())
  .mount('#app');
