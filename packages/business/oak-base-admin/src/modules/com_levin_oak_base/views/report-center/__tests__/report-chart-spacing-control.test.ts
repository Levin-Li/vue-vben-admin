import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { describe, expect, it } from 'vitest';
import ChartSpacingControl from '../report-chart-spacing-control.vue';

const Popover = defineComponent({ setup(_props, { slots }) { return () => h('div', [slots.default?.(), slots.content?.()]); } });
const InputNumber = defineComponent({
  props: ['value', 'disabled'], emits: ['change'],
  setup(props, { attrs, emit }) { return () => h('input', { ...attrs, value: props.value, disabled: props.disabled,
    onInput: (event: Event) => emit('change', Number((event.target as HTMLInputElement).value)) }); },
});
const stubs = { APopover: Popover, ATooltip: Popover, AInputNumber: InputNumber,
  AButton: { template: '<button :disabled="$attrs.disabled"><slot /></button>' }, IconifyIcon: true };

describe('图表内边距设置', () => {
  it('显示单项覆盖、全局默认和旧报表默认，并逐项提交有效值', async () => {
    const wrapper = mount(ChartSpacingControl, { props: { value: { padding: { left: 7 }, radius: 9 },
      defaults: { padding: { top: 3, right: 4 }, radius: 5 } }, global: { stubs } });
    for (const [label, expected] of [['上', '3'], ['右', '4'], ['下', '24'], ['左', '7']]) {
      expect((wrapper.get(`[aria-label="图表${label}内边距"]`).element as HTMLInputElement).value).toBe(String(Number(expected) / 16));
    }
    expect((wrapper.get('[aria-label="图表圆角"]').element as HTMLInputElement).value).toBe('0.5625');
    for (const [label, key] of [['上', 'top'], ['右', 'right'], ['下', 'bottom'], ['左', 'left']]) {
      await wrapper.get(`[aria-label="图表${label}内边距"]`).setValue('1');
      expect(wrapper.emitted('change')).toContainEqual([key, 16]);
    }
    await wrapper.get('[aria-label="图表圆角"]').setValue('1.125');
    expect(wrapper.emitted('change')).toContainEqual(['radius', 18]);
    await wrapper.get('[aria-label="图表圆角"]').setValue('4.0625');
    expect(wrapper.emitted('change')).not.toContainEqual(['radius', 65]);
    wrapper.unmount();
  });
  it('只读模式禁用设置入口与输入', () => {
    const wrapper = mount(ChartSpacingControl, { props: { disabled: true }, global: { stubs } });
    expect(wrapper.get('[aria-label="图表内边距设置"]').attributes('disabled')).toBeDefined();
    expect(wrapper.findAll('input')).toHaveLength(5);
    for (const input of wrapper.findAll('input')) expect(input.attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });
});
