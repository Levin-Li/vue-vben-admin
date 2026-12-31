import { flushPromises, shallowMount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { dataModelService } from '../../../api/data-model-service';
import ModelQueryEditor from '../model-query-editor.vue';

it('首次进入独立查询时先填充受权模型，再向父表单提交草稿', async () => {
  const catalog = vi.spyOn(dataModelService, 'querySources').mockResolvedValue({
    root: 'dmOrders',
    relations: [],
    sources: [
      {
        id: 'dmOrders',
        title: '订单',
        modelKey: 'orders',
        modelVersion: 3,
        fields: [],
      },
    ],
  });
  try {
    const wrapper = shallowMount(ModelQueryEditor, {
      props: {
        modelKey: 'orders',
        modelValue: undefined,
        'onUpdate:modelValue': vi.fn(),
      },
    });
    await flushPromises();
    expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toMatchObject({
      dataset: {
        root: 'dmOrders',
        modelSources: [{ id: 'dmOrders', key: 'orders', version: 3 }],
      },
      parameters: [],
    });
    expect(wrapper.find('a-alert-stub,alert-stub').exists()).toBe(false);
    wrapper.unmount();
  } finally {
    catalog.mockRestore();
  }
});
