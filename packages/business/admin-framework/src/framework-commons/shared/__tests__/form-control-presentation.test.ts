import { mount } from '@vue/test-utils';
import { AutoComplete, Cascader, Select, TreeSelect } from 'ant-design-vue';
import { expect, it, vi } from 'vitest';
import {
  installChoiceDefaults,
  observeFormControlPresentation,
} from '../form-control-presentation';

it('已知本地选项默认可搜索，逐项任一方式命中；显式远程过滤优先', () => {
  installChoiceDefaults();
  const view = mount(Select, {
    props: { options: [{ label: '用户管理', value: 'user' }] },
  });
  expect(view.props('showSearch')).toBe(true);
  const filter = view.props('filterOption') as Function;
  for (const text of ['户管', 'yonghu', 'YHGL', 'huguan', 'HG'])
    expect(filter(text, { label: '用户管理', value: 'u' })).toBe(true);
  expect(filter('不存在', { label: '用户管理' })).toBe(false);
  const remote = mount(Select, {
    props: { filterOption: false, showSearch: true },
  });
  expect(remote.props('filterOption')).toBe(false);
  const tree = mount(TreeSelect);
  expect(
    (tree.props('filterTreeNode') as Function)('yh', { title: '用户管理' }),
  ).toBe(true);
  const cascade = mount(Cascader);
  expect(
    (cascade.props('showSearch') as any).filter('yhgl', [
      { label: '用户管理' },
    ]),
  ).toBe(true);
  const complete = mount(AutoComplete);
  expect(
    (complete.props('filterOption') as Function)('yh', { label: '用户管理' }),
  ).toBe(true);
  for (const item of [view, remote, tree, cascade, complete]) item.unmount();
});

it('初次测量最小宽度，输入后不重算，显式展示设置变化才解锁并释放监听', async () => {
  const measureText = vi.fn((text: string) => ({ width: text.length * 14 }));
  const context = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ measureText } as any);
  document.body.innerHTML =
    '<div class="ant-form-item" aria-label="名称"><input class="ant-input" placeholder="输入完整名称"></div>';
  document.documentElement.style.fontSize = '16px';
  const stop = observeFormControlPresentation();
  try {
    const input = document.querySelector<HTMLInputElement>('input')!;
    await vi.waitFor(() =>
      expect(
        input.style.getPropertyValue('--levin-control-content-min'),
      ).toBeTruthy(),
    );
    const before = input.style.getPropertyValue('--levin-control-content-min');
    input.placeholder = '短';
    input.value = '一个非常长的新值';
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(input.style.getPropertyValue('--levin-control-content-min')).toBe(
      before,
    );
    window.dispatchEvent(new Event('levin:form-presentation-reset'));
    await vi.waitFor(() =>
      expect(
        input.style.getPropertyValue('--levin-control-content-min'),
      ).not.toBe(before),
    );
  } finally {
    stop();
    context.mockRestore();
    document.body.innerHTML = '';
  }
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
});

it.each([
  ['普通下拉', 'ant-select', 'ant-select-dropdown', 'listbox', 1, 400, 1200, 400],
  ['自动完成', 'ant-select ant-select-auto-complete', 'ant-select-dropdown', 'listbox', 1, 360, 1200, 360],
  ['树选择', 'ant-select ant-tree-select', 'ant-select-dropdown', 'tree', 1, 400, 1200, 400],
  ['级联', 'ant-select ant-cascader', 'ant-cascader-dropdown', 'menu', 1, 400, 1200, 400],
  ['两倍缩放', 'ant-select', 'ant-select-dropdown', 'listbox', 2, 600, 1200, 300],
  ['窄视口优先', 'ant-select', 'ant-select-dropdown', 'listbox', 1, 400, 320, 304],
  ['宽控件超过50rem', 'ant-select', 'ant-select-dropdown', 'listbox', 1, 900, 1200, 900],
])('%s浮层保持触发框最小宽度并遵守缩放和视口', async (_, triggerClass, popupClass, role, zoom, triggerWidth, viewport, expected) => {
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: (text: string) => ({ width: text.length * 14 }) } as any);
  const previousZoom = document.documentElement.style.zoom;
  const previousFont = document.documentElement.style.fontSize;
  const viewportMock = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(Number(viewport));
  document.documentElement.style.fontSize = '16px';
  document.documentElement.style.zoom = String(zoom);
  document.body.innerHTML = `<div class="ant-select"><input aria-expanded="true" aria-controls="unrelated"></div><div class="${triggerClass}"><input aria-expanded="true" aria-controls="test-choices"></div><div class="${popupClass}"><div id="test-choices" role="${role}"><span class="ant-select-item-option-content">短</span></div></div>`;
  const trigger = document.querySelectorAll<HTMLElement>('.ant-select')[1]!;
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({ width: Number(triggerWidth), left: 20, bottom: 100, top: 64 } as DOMRect);
  const popup = document.querySelector<HTMLElement>(`.${String(popupClass).split(' ')[0]}`)!;
  Object.defineProperty(popup, 'offsetWidth', { configurable: true, value: 100 });
  const stop = observeFormControlPresentation();
  try {
    await vi.waitFor(() => expect(popup.style.width).toBe(`${expected}px`));
    expect(popup.style.minWidth).toBe(`${expected}px`);
    // 异步长选项返回后允许扩张，但仍不超出上限。
    popup.querySelector('span')!.textContent = '长'.repeat(100);
    await vi.waitFor(() => expect(Number.parseFloat(popup.style.width)).toBe(Math.min(Math.max(800, Number(triggerWidth) / Number(zoom)), Number(viewport) / Number(zoom) - 16)));
  } finally {
    stop();
    context.mockRestore();
    viewportMock.mockRestore();
    document.documentElement.style.zoom = previousZoom;
    document.documentElement.style.fontSize = previousFont;
    document.body.innerHTML = '';
  }
});

it('没有可关联输入框时保留组件测得的下限，空态和短选项都不能改写成 2rem',async()=>{
  document.body.innerHTML='<div class="ant-select-dropdown" style="min-width: 524px"><div class="ant-select-item-empty">暂无数据</div></div>';
  const popup=document.querySelector<HTMLElement>('.ant-select-dropdown')!;
  Object.defineProperty(popup,'offsetWidth',{value:524});
  const stop=observeFormControlPresentation();
  try{
    await new Promise(requestAnimationFrame);
    expect(popup.style.minWidth).toBe('524px');
    popup.innerHTML='<span class="ant-select-item-option-content">短</span>';
    await new Promise(requestAnimationFrame);
    expect(popup.style.minWidth).toBe('524px');
  } finally { stop(); document.body.innerHTML=''; }
});
