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

it('外壳禁用鼠标但内容可交互的弹窗必须拦截旧页面按钮', async () => {
  const click = vi.fn(),
    path = '/page';
  const directive = createBusinessAction(() => path);
  const wrapper = mount(
    defineComponent({
      setup: () => () =>
        withDirectives(h('button', { onClick: click }, '后台按钮'), [
          [directive],
        ]),
    }),
    { attachTo: document.body },
  );
  const off = registerBusinessButtons(() => path);
  const session = operationSession(
    () => ({ path, captureSessionGuard: () => async () => {} }),
    async () => true,
  );
  const dialog = document.createElement('div');
  dialog.className = 'ant-modal';
  dialog.style.pointerEvents = 'none';
  dialog.innerHTML =
    '<div class="ant-modal-content" style="pointer-events:auto">普通表单</div>';
  try {
    for (const el of [wrapper.element as HTMLElement, dialog]) {
      el.style.visibility = 'visible';
      vi.spyOn(el, 'getClientRects').mockReturnValue([
        { width: 30 },
      ] as unknown as DOMRectList);
    }
    const old = session.inspect().actions[0]!.id;
    document.body.append(dialog);
    await expect(session.execute(old)).rejects.toThrow();
    expect(session.inspect().actions).toEqual([]);
    expect(click).not.toHaveBeenCalled();
  } finally {
    off();
    wrapper.unmount();
    dialog.remove();
    vi.restoreAllMocks();
  }
});
