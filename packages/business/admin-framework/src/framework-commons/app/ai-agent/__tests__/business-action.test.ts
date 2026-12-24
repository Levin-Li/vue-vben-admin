import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick, ref, withDirectives } from 'vue';
import { expect, it, vi } from 'vitest';
import { Button } from 'ant-design-vue';
import {
  createBusinessAction,
  registerBusinessButtons,
} from '../../../shared/business-action';
import { operationSession } from '../../../shared/page-operations';

it('专用按钮共用原始点击、行对象与禁用状态，撤权和卸载后不可执行', async () => {
  const click = vi.fn(),
    disabled = ref(false),
    version = ref(1);
  const businessAction = createBusinessAction(() => route.path);
  const Page = defineComponent({
    setup: () => () =>
      withDirectives(
        h(
          Button,
          { key: version.value, disabled: disabled.value, onClick: click },
          () => '提交订单',
        ),
        [[businessAction]],
      ),
  });
  const route = { path: '/orders' };
  const wrapper = mount(Page, { attachTo: document.body });
  const off = registerBusinessButtons(() => route.path);
  const session = operationSession(
    () => ({ ...route, captureSessionGuard: () => async () => {} }),
    async () => true,
  );
  try {
    const button = wrapper.get('button');
    (button.element as HTMLButtonElement).style.visibility = 'visible';
    vi.spyOn(button.element, 'getClientRects').mockReturnValue([
      { width: 20 },
    ] as unknown as DOMRectList);
    await button.trigger('click');
    expect(click).toHaveBeenCalledOnce();
    const id = session.inspect().actions[0]!.id;
    await session.execute(id);
    expect(click).toHaveBeenCalledTimes(2);
    const stale = session.inspect().actions[0]!.id;
    version.value++;
    await nextTick();
    await expect(session.execute(stale)).rejects.toThrow();
    const replaced = wrapper.get('button').element as HTMLButtonElement;
    replaced.style.visibility = 'visible';
    vi.spyOn(replaced, 'getClientRects').mockReturnValue([
      { width: 20 },
    ] as unknown as DOMRectList);
    const revoked = session.inspect().actions[0]!.id;
    disabled.value = true;
    await nextTick();
    await expect(session.execute(revoked)).rejects.toThrow();
    expect(click).toHaveBeenCalledTimes(2);
    expect(session.inspect().actions).toHaveLength(0);
  } finally {
    wrapper.unmount();
    off();
    vi.restoreAllMocks();
  }
  expect(session.inspect().actions).toHaveLength(0);
});
