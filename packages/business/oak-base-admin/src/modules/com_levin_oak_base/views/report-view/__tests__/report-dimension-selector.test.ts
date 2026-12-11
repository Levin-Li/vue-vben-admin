import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent } from 'vue';
import ReportDimensionSelector from '../report-dimension-selector.vue';

const PopoverStub = defineComponent({
  name: 'APopover', props: { open: Boolean, trigger: Array, placement: String }, emits: ['update:open'],
  template: `<div class="popover-stub" @mouseenter="$emit('update:open', true)" @focusin="$emit('update:open', true)" @click.self="$emit('update:open', true)"><slot/><div v-if="open"><slot name="content"/></div></div>`,
});
const option = (index: number) => ({ id: `d${index}`, title: `维度${index}` });
const mountSelector = (count: number, selected: string[] = ['d1'], multiple = true) => mount(ReportDimensionSelector, {
  props: { options: Array.from({ length: count }, (_, index) => option(index + 1)), selected, multiple, controlId: 'chart-more' },
  global: { stubs: { APopover: PopoverStub } },
});

describe('运行时维度选择', () => {
  it.each([0, 1, 2])('%i 个候选直接展示，不展示更多', (count) => {
    const wrapper = mountSelector(count, count ? ['d1'] : []);
    expect(wrapper.findAll('button')).toHaveLength(count);
    expect(wrapper.find('button[aria-label="更多维度"]').exists()).toBe(false);
  });
  it.each([3, 4, 64])('%i 个候选在更多弹层完整展示，已选独立显示', async (count) => {
    const wrapper = mountSelector(count, ['d1', `d${count}`]);
    expect(wrapper.findAll('.dimension-selector > button').map((item) => item.text())).toEqual(['维度1 ×', `维度${count} ×`]);
    expect(wrapper.get('button[aria-label="更多维度"]').attributes('aria-expanded')).toBe('false');
    expect(wrapper.findComponent(PopoverStub).props('trigger')).toEqual(['hover', 'focus', 'click']);
    await wrapper.get('.popover-stub').trigger('mouseenter');
    const choices = wrapper.get('#chart-more').findAll('button');
    expect(choices).toHaveLength(count);
    expect(choices[0]!.attributes('aria-pressed')).toBe('true');
    await choices[1]!.trigger('click');
    expect(wrapper.emitted('change')?.at(-1)?.[0]).toEqual(['d1', `d${count}`, 'd2']);
  });
  it('焦点可展开且单选、Escape 生效', async () => {
    const wrapper = mountSelector(3, ['d1'], false);
    await wrapper.get('button[aria-label="更多维度"]').trigger('focusin');
    expect(wrapper.find('#chart-more').exists()).toBe(true);
    await wrapper.get('#chart-more').findAll('button')[1]!.trigger('click');
    expect(wrapper.emitted('change')?.at(-1)?.[0]).toEqual(['d2']);
    await wrapper.get('.popover-stub').trigger('mouseenter');
    await wrapper.get('#chart-more').trigger('keydown.esc');
    expect(wrapper.find('#chart-more').exists()).toBe(false);
  });
  it('没有显式维度分类时直接展示候选，不显示分组标题', async () => {
    const wrapper = mountSelector(3);
    await wrapper.get('.popover-stub').trigger('mouseenter');
    expect(wrapper.find('.dimension-group-title').exists()).toBe(false);
    expect(wrapper.get('.dimension-grid').findAll('button')).toHaveLength(3);
    expect(wrapper.get('#chart-more').text()).not.toContain('未分类');
  });
});
