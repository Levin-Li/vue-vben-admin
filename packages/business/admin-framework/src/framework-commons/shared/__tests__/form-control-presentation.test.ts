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
