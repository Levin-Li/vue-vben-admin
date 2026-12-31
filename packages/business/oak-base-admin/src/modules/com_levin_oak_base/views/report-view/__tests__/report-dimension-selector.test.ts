import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent } from 'vue';
import ReportDimensionSelector from '../report-dimension-selector.vue';

const PopoverStub = defineComponent({
  name: 'APopover',
  props: { open: Boolean, trigger: Array, placement: String },
  emits: ['update:open'],
  template:
    '<div class="popover-stub"><div @click="$emit(\'update:open\',true)"><slot/></div><div v-if="open"><slot name="content"/></div></div>',
});
const option = (index: number) => ({ id: 'd' + index, title: '维度' + index });
const mountSelector = (
  count: number,
  selected: string[] = ['d1'],
  multiple = true,
) =>
  mount(ReportDimensionSelector, {
    props: {
      options: Array.from({ length: count }, (_, index) => option(index + 1)),
      selected,
      multiple,
      controlId: 'chart-more',
    },
    global: { stubs: { APopover: PopoverStub } },
  });
describe('运行时维度选择', () => {
  it.each([0, 1])('%i 个候选隐藏选择器', (count) => {
    expect(mountSelector(count).find('button').exists()).toBe(false);
  });
  it.each([2, 3, 64])(
    '%i 个候选按选择顺序提交，仅应用后触发查询',
    async (count) => {
      const wrapper = mountSelector(count);
      await wrapper.get('.dimension-more').trigger('click');
      const inputs = wrapper.findAll('input');
      expect(inputs).toHaveLength(count);
      expect(inputs[0]!.attributes('disabled')).toBeDefined();
      await inputs[1]!.setValue(true);
      await wrapper.findAll('.handle')[1]!.trigger('keydown.up');
      expect(wrapper.emitted('change')).toBeUndefined();
      await wrapper.findAll('footer button')[1]!.trigger('click');
      expect(wrapper.emitted('change')).toEqual([[['d2', 'd1']]]);
    },
  );
  it('单选取消和退出都不提交更改', async () => {
    const wrapper = mountSelector(3, ['d1'], false);
    await wrapper.get('.dimension-more').trigger('click');
    await wrapper.findAll('input')[1]!.setValue(true);
    await wrapper.findAll('footer button')[0]!.trigger('click');
    await wrapper.get('.dimension-more').trigger('click');
    expect((wrapper.get('input').element as HTMLInputElement).checked).toBe(
      true,
    );
    await wrapper.get('#chart-more').trigger('keydown.esc');
    expect(wrapper.emitted('change')).toBeUndefined();
  });
});
