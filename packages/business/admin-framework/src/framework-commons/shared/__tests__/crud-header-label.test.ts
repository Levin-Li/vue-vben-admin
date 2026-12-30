import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';

import CrudHeaderLabel from '../crud-header-label.vue';

it('每次悬停重新测量，只有截断或原名与标题不同时显示提示', async () => {
  const wrapper = mount(CrudHeaderLabel, {
    props: { label: '姓名', text: '姓名' },
    global: {
      stubs: { Tooltip: { props: ['open'], template: '<div :data-open="open"><slot /></div>' } },
    },
  });
  const label = wrapper.get('span');
  let width = 80;
  Object.defineProperties(label.element, {
    clientWidth: { get: () => width },
    scrollWidth: { value: 64 },
  });
  for (const size of [80, 32, 64]) {
    width = size;
    await label.trigger('mouseenter');
    expect(wrapper.attributes('data-open')).toBe(String(size < 64));
    expect(label.attributes('title')).toBeUndefined();
    await label.trigger('mouseleave');
    expect(wrapper.attributes('data-open')).toBe('false');
  }
  await wrapper.setProps({ text: '成员' });
  await label.trigger('mouseenter');
  expect(wrapper.attributes('data-open')).toBe('true');
  wrapper.unmount();
});
