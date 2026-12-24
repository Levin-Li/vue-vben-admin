import { afterEach, expect, it, vi } from 'vitest';
import { interfaceSession } from '../interface-fallback';
import type { Navigation } from '../page';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
function setup(confirm = async () => true) {
  document.body.innerHTML =
    '<main><button>登记</button><button disabled>撤销</button><input type=password aria-label="登录"><input aria-label="密钥"><div hidden><button>隐藏</button></div></main>';
  const button = document.querySelector('button')!;
  const click = vi.fn();
  button.onclick = click;
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({
    visibility: 'visible',
    display: 'block',
    pointerEvents: 'auto',
    opacity: '1',
  } as CSSStyleDeclaration);
  const box = new DOMRect(4, 4, 50, 50);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(box);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    box,
  ] as unknown as DOMRectList);
  const hit = vi.spyOn(document, 'elementFromPoint').mockReturnValue(button);
  const nav = {
    path: '/demo',
    viewKey: '1',
    captureSessionGuard: () => async () => {},
  } as Navigation;
  const ui = interfaceSession({
    confirm,
    navigate: () => nav,
    ready: async () => true,
  });
  const { controls } = ui.inspect();
  expect(controls.map((c) => c.label)).toEqual(['登记']);
  return { ui, button, click, hit, nav };
}
it('仅当前可用目标可以执行一次', async () => {
  const { ui, click } = setup();
  await ui.act('ui1');
  expect(click).toHaveBeenCalledTimes(1);
  await expect(ui.act('ui1')).rejects.toThrow();
});
it('取消不触发控件', async () => {
  const { ui, click } = setup(async () => false);
  expect(await ui.act('ui1')).toContain('取消');
  expect(click).not.toHaveBeenCalled();
});
it.each(['切页', '遮挡', '禁用', '重绘'])(
  '确认期间发生%s时丢弃原目标',
  async (mode) => {
    const { ui, button, hit, click, nav } = setup(async () => {
      if (mode === '切页') nav.path = '/other';
      if (mode === '遮挡') hit.mockReturnValue(document.body);
      if (mode === '禁用') button.disabled = true;
      if (mode === '重绘') button.replaceWith(button.cloneNode(true));
      return true;
    });
    await expect(ui.act('ui1')).rejects.toThrow(/变化/);
    expect(click).not.toHaveBeenCalled();
  },
);
