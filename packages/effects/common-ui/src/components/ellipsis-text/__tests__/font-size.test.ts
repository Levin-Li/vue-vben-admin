import { mount } from '@vue/test-utils';

import { expect, it, vi } from 'vitest';

import EllipsisText from '../ellipsis-text.vue';

vi.mock('@vben-core/ui/shadcn', () => ({
  VbenTooltip: {
    name: 'TooltipProbe',
    props: ['contentStyle'],
    template: '<div><slot name="trigger"/></div>',
  },
}));

it('默认提示字号与显式设计字号均按 16 个设计单位对应 1rem 换算', async () => {
  const wrapper = mount(EllipsisText, { slots: { default: '测试' } });
  const size = () =>
    wrapper.getComponent({ name: 'TooltipProbe' }).props('contentStyle')
      .fontSize;
  expect(size()).toBe('0.875rem');
  await wrapper.setProps({ tooltipFontSize: 16 });
  expect(size()).toBe('1rem');
  await wrapper.setProps({ tooltipFontSize: 17 });
  expect(size()).toBe('1.0625rem');
  wrapper.unmount();
});
