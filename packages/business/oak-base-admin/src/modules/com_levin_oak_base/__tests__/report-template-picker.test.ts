import { mount, flushPromises } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';

import ReportTemplatePicker from '../views/report-center/report-template-picker.vue';
import { newReportDesign } from '../views/report-center/report-design';

vi.mock(
  '@levin/admin-framework/framework-commons/shared/select-viewport',
  () => ({ useSelectViewport: () => ({ select: {} }) }),
);
vi.mock('ant-design-vue', async (original) => ({
  ...(await original<typeof import('ant-design-vue')>()),
  Modal: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
}));

it('按授权样表追加组件并保留原图，关闭后无隐式保存', async () => {
  const modelValue = newReportDesign('示例');
  const catalog = {
    sources: [
      {
        id: 'orders',
        title: '订单',
        fields: [
          { id: 'id', title: '编号', type: 'STRING' as const },
          { id: 'amount', title: '金额', type: 'DECIMAL' as const },
        ],
      },
    ],
    relations: [],
  };
  const wrapper = mount(ReportTemplatePicker, {
    props: { modelValue, catalog },
    global: { stubs: { Select: true } },
  });
  await wrapper.get('button').trigger('click');
  await wrapper
    .get('input[aria-label="指标或样表标题"]')
    .setValue('编号，金额');
  await flushPromises();
  const apply = wrapper
    .findAll('button')
    .find((b) => b.text().includes('添加到草稿'))!;
  await apply.trigger('click');
  const next = wrapper.emitted(
    'update:modelValue',
  )![0]![0] as typeof modelValue;
  expect(modelValue.components).toHaveLength(0);
  expect(next.datasets[0]?.fields.map((f) => f.name)).toEqual(['id', 'amount']);
  await wrapper.setProps({ modelValue: next });
  await wrapper.get('button').trigger('click');
  await wrapper.get('input[aria-label="指标或样表标题"]').setValue('合计');
  await flushPromises();
  await wrapper
    .findAll('button')
    .find((b) => b.text().includes('添加到草稿'))!
    .trigger('click');
  const revised = wrapper.emitted(
    'update:modelValue',
  )![1]![0] as typeof modelValue;
  expect(revised.components).toHaveLength(2);
  expect(revised.components[0]).toEqual(next.components[0]);
  wrapper.unmount();
});
