import './adaptive-setup';

import { createPinia } from 'pinia';
import { createApp, h } from 'vue';

import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import FlowDesign from '../../../../../packages/business/bpm-designer/third-party/lowflow-design/src/views/flowDesign/index.vue';
import WorkflowStart from '../../../../../packages/business/bpm-runtime-ui/src/workflow-start-workbench.vue';
import type { WorkflowRuntimeService } from '../../../../../packages/business/bpm-runtime-ui/src/workflow-runtime-service';

const service = {
  async manualStarts() {
    return {
      items: [
        {
          businessType: 'request',
          contractVersion: '2',
          purposeKey: 'review',
          purposeName: '资料审核',
          definitionName: '申请审核',
        },
      ],
      pageIndex: 1,
      hasMore: false,
    };
  },
  async businessRecords() {
    return {
      items: [
        {
          businessType: 'request',
          businessId: 'r1',
          businessTitle: '申请甲',
          tenantId: 't1',
          orgId: 'o1',
        },
      ],
      pageIndex: 1,
      hasMore: false,
    };
  },
} as unknown as WorkflowRuntimeService;
createApp({
  render: () =>
    h('main', [
      h('div', { style: 'height:32rem' }, [
        h(FlowDesign, {
          process: {
            id: 'start',
            type: 'start',
            name: '起点',
            next: { id: 'end', type: 'end', name: '终点' },
          },
        }),
      ]),
      h('div', { style: 'width:26rem' }, [
        h(WorkflowStart, {
          service,
          canReadCatalog: true,
          canReadRecords: true,
          canReadEligibility: false,
          canStart: true,
        }),
      ]),
    ]),
})
  .use(createPinia())
  .mount('#app');
