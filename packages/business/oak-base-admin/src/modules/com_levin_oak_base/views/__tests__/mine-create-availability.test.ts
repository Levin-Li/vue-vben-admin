import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { useMineCreateAvailability } from '../use-mine-create-availability';

const state = vi.hoisted(() => ({
  userInfo: { id: 'u1', orgId: 'o1', tenantId: 't1' },
}));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => state }));

describe('新增我的入口资格', () => {
  it('查询失败时不显示入口', async () => {
    const Component = defineComponent({
      setup() {
        const result = useMineCreateAvailability(
          () => true,
          () => Promise.reject(new Error('查询失败')),
        );
        return () => h('span', String(result.available.value));
      },
    });
    const wrapper = mount(Component);
    await flushPromises();
    expect(wrapper.text()).toBe('false');
    wrapper.unmount();
  });
  it('仅成功且有权限时显示，并忽略身份变化前的迟到响应', async () => {
    const allowed = ref(true);
    let finish!: (value: boolean) => void;
    const query = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue(false);
    const Component = defineComponent({
      setup() {
        const result = useMineCreateAvailability(() => allowed.value, query);
        return () => h('span', String(result.available.value));
      },
    });
    const wrapper = mount(Component);
    expect(wrapper.text()).toBe('false');
    allowed.value = false;
    await flushPromises();
    finish(true);
    await flushPromises();
    expect(wrapper.text()).toBe('false');
    allowed.value = true;
    await flushPromises();
    expect(wrapper.text()).toBe('false');
    query.mockResolvedValueOnce(true);
    allowed.value = false;
    await flushPromises();
    allowed.value = true;
    await flushPromises();
    expect(wrapper.text()).toBe('true');
    wrapper.unmount();
  });
});

it('缺少本人所属租户或组织时不请求建档资格', async () => {
  const previous = state.userInfo;
  const query = vi.fn(async () => true);
  try {
    state.userInfo = { id: 'platform', tenantId: '', orgId: '' };
    const wrapper = mount(
      defineComponent({
        setup() {
          const result = useMineCreateAvailability(() => true, query);
          return () => h('span', String(result.available.value));
        },
      }),
    );
    await flushPromises();
    expect(query).not.toHaveBeenCalled();
    expect(wrapper.text()).toBe('false');
    wrapper.unmount();
  } finally {
    state.userInfo = previous;
  }
});
