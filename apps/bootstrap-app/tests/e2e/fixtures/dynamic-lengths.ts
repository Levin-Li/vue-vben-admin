import { createApp, h } from 'vue';
import { createPinia } from 'pinia';

import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import Avatar from '../../../../../packages/@core/ui/src/vendor/shadcn/components/avatar/avatar.vue';
import Group from '../../../../../packages/@core/ui/src/vendor/shadcn/components/button/button-group.vue';
import Panel from '../../../../../packages/business/admin-framework/src/framework-commons/shared/draggable-floating-panel.vue';
import Cron from '../../../../../packages/business/admin-framework/src/framework-commons/shared/cron-expression-field.vue';
import { resolveActionButtonStyle } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/crud-action-display';
import Scale from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import Decoration from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-view/report-decoration.vue';
import { reportSpacing } from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/report-center/report-spacing';

createApp({
  render: () =>
    h('main', { style: 'margin:4rem' }, [
      h(Scale, { userId: 'geometry' }),
      h(
        'div',
        {
          'data-measure': 'spacing',
          style: reportSpacing({
            radius: 8,
            padding: { left: 16, right: 16, top: 12, bottom: 12 },
          }),
        },
        [
          h(Decoration, {
            decoration: {
              direction: 'HORIZONTAL',
              gap: 12,
              align: 'CENTER',
              items: [
                { type: 'TEXT', value: '尺寸对照', fontScale: 1.25 },
                { type: 'TEXT', value: '账单', fontScale: 1 },
                {type:'IMAGE',size:96,value:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='},
              ],
            },
          }),
          h(Avatar, { size: 40, alt: '演示' }),
          h(
            Group,
            { gap: 10 },
            { default: () => [h('button', '一'), h('button', '二')] },
          ),
          h(
            'button',
            {
              'data-measure': 'button',
              style: resolveActionButtonStyle({ width: 120 }),
            },
            '操作',
          ),
          h(Cron, { modelValue: '0 0 0 * * ?' }),
        ],
      ),
      h(
        Panel,
        { name: '移动', persist: false, top: 100, left: 600 },
        {
          default: () => h('div', { style: 'padding:1rem' }, '可拖动面板'),
        },
      ),
    ]),
})
  .use(createPinia())
  .mount('#app');
