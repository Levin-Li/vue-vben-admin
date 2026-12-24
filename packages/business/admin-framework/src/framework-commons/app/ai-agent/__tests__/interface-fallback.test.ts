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

it('原生日期和树节点按可见名称操作，日期回读', async () => {
  const { ui, button, hit } = setup();
  button.outerHTML =
    '<input aria-label="日期" type="date"><div role="treeitem" aria-label="北区"></div>';
  const input = document.querySelector('input[type=date]') as HTMLInputElement;
  hit.mockReturnValue(input);
  const field = ui.inspect().controls[0]!;
  expect(field.label).toBe('日期');
  await ui.act(String(field.id), '2026-12-24');
  expect(input.value).toBe('2026-12-24');
  const tree = document.querySelector('[role=treeitem]') as HTMLElement;
  hit.mockReturnValue(tree);
  const click = vi.fn();
  tree.onclick = click;
  const node = ui.inspect().controls[0]!;
  await ui.act(String(node.id));
  expect(click).toHaveBeenCalledOnce();
});

it('虚拟列表只滚动一屏，滚动后原引用失效', async () => {
  const confirm = vi.fn(async () => true);
  const { ui, button, hit } = setup(confirm);
  button.outerHTML = '<div class="rc-virtual-list-holder"></div>';
  const el = document.querySelector('.rc-virtual-list-holder') as HTMLElement;
  Object.defineProperties(el, {
    scrollHeight: { value: 800 },
    clientHeight: { value: 100 },
  });
  hit.mockReturnValue(el);
  const id = String(ui.inspect().controls[0]!.id);
  await ui.act(id, '下');
  expect(el.scrollTop).toBe(80);
  expect(confirm).not.toHaveBeenCalled();
  await expect(ui.act(id, '下')).rejects.toThrow();
});

it('同名 DOM 控件跨页也不能凭顺序选取', () => {
  const { ui, button, hit } = setup();
  const nodes = Array.from({ length: 33 }, (_, i) => {
    const el = document.createElement('button');
    el.setAttribute('aria-label', i % 32 ? '记录' + i : '删除');
    el.getBoundingClientRect = () => new DOMRect(0, i * 10, 10, 10);
    return el;
  });
  button.parentElement!.replaceChildren(...nodes);
  hit.mockImplementation((_x, y) => nodes[Math.floor(y / 10)]!);
  expect(ui.inspect().controls.some((c) => c.label === '删除')).toBe(false);
  expect(ui.inspect(32).controls).toEqual([]);
});

it('拖拽重验双方并遵循目标是否接受 drop', async () => {
  const { ui, button, hit } = setup();
  button.outerHTML =
    '<div draggable="true" aria-label="甲"></div><div draggable="true" aria-label="乙"></div>';
  const [start, end] = [
    ...document.querySelectorAll<HTMLElement>('[draggable]'),
  ];
  end!.getBoundingClientRect = () => new DOMRect(120, 10, 50, 50);
  hit.mockImplementation((x) => (x > 100 ? end! : start!));
  const drop = vi.fn();
  end!.addEventListener('dragover', (event) => event.preventDefault());
  end!.addEventListener('drop', drop);
  const pair = ui.inspect().controls;
  expect(pair).toHaveLength(2);
  await ui.act(String(pair[0]!.id), String(pair[1]!.id));
  expect(drop).toHaveBeenCalledOnce();
});

it('只读表单标签和可操作引用分开，敏感标签与实际值不进入观察', () => {
  const { ui, button, hit } = setup();
  button.parentElement!.innerHTML =
    '<div role="dialog"><div class="ant-form-item-label"><label>名称</label></div><input disabled value="原始数据"><div class="ant-form-item-label"><label>登录密码</label></div></div>';
  const labels = document.querySelectorAll('.ant-form-item-label');
  hit.mockReturnValue(labels[0]!);
  const data = ui.inspect();
  expect(data.fields).toEqual(['名称']);
  expect(data.controls).toEqual([]);
  expect(JSON.stringify(data)).not.toMatch(/登录密码|原始数据/);
});

it('助手仅遮住标签中心时读取仍可命中的部分，完全遮挡则隐藏', () => {
  const { ui, button, hit } = setup();
  button.parentElement!.innerHTML =
    '<div role="dialog"><div class="ant-form-item-label"><label>名称</label></div></div><div class="agent-panel"></div>';
  const panel = document.querySelector('.agent-panel')!,
    field = document.querySelector('.ant-form-item-label')!;
  hit.mockImplementation((x) => (x > 40 ? field : panel));
  expect(ui.inspect().fields).toEqual(['名称']);
  hit.mockReturnValue(panel);
  expect(ui.inspect().fields).toEqual([]);
});

it('弹窗中只读取可见复选项文本和状态，不读取原始值', () => {
  const { ui, button, hit } = setup();
  button.parentElement!.innerHTML =
    '<div role="dialog"><label><input type="checkbox" value="hidden-id">查看订单</label><label><input type="checkbox">登录密码</label></div>';
  const input = document.querySelector('input')!;
  hit.mockReturnValue(input);
  expect(ui.inspect().choices).toEqual([{ label: '查看订单', checked: false }]);
  input.checked = true;
  const after = ui.inspect();
  expect(after.choices).toEqual([{ label: '查看订单', checked: true }]);
  expect(JSON.stringify(after)).not.toContain('hidden-id');
});
