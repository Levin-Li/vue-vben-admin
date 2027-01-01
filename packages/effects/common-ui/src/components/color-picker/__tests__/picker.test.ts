import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import {
  GradientPicker,
  ColorPicker,
  colorGradientImage,
  type GradientPreset,
} from '@vben/common-ui/color-picker';

const preset: GradientPreset = {
  name: '测试渐变',
  colors: [
    { color: '#112233', weight: 1 },
    { color: '#abcdef', weight: 1 },
  ],
  angle: 135,
  transparency: 25,
};

it('公共入口可独立于偏好打开，草稿取消不修改调用方', async () => {
  const wrapper = mount(GradientPicker, {
    props: { modelValue: preset, presets: [preset] },
    attachTo: document.body,
  });
  try {
    await wrapper.get('button[aria-label="选择渐变"]').trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toContain('占比');
    expect(dialog!.textContent).not.toContain('权重');
    expect(dialog!.textContent).toContain('透明度 25%');
    expect(
      dialog!
        .querySelector('[role="slider"][aria-label="渐变角度"]')
        ?.getAttribute('role'),
    ).toBe('slider');
    expect(preset.colors.every((item) => item.weight === 1)).toBe(true);
    const cancel = [...dialog!.querySelectorAll('button')].find(
      (button) => button.textContent?.replace(/\s/g, '') === '取消',
    );
    cancel?.click();
    await flushPromises();
    expect(wrapper.emitted('confirm')).toBeUndefined();
    expect(colorGradientImage(preset)).toContain('135deg');
  } finally {
    wrapper.unmount();
  }
});

it('单色公共组件提供确认事件与独立透明度', async () => {
  const wrapper = mount(ColorPicker, {
    props: { modelValue: '#123456', transparency: 20 },
    attachTo: document.body,
  });
  try {
    await wrapper.get('button[aria-label="选择单色"]').trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(
      dialog!.querySelector('[role="slider"][aria-label="单色透明度"]'),
    ).not.toBeNull();
    const confirm = [...dialog!.querySelectorAll('button')].find(
      (button) => button.textContent?.replace(/\s/g, '') === '确定',
    );
    confirm?.click();
    await flushPromises();
    expect(wrapper.emitted('confirm')?.[0]).toEqual(['#123456', 20]);
  } finally {
    wrapper.unmount();
  }
});

it('修改占比与添加颜色只在确定后返回，删除全部列表可确认', async () => {
  const wrapper = mount(GradientPicker, {
    props: { modelValue: preset, presets: [preset] },
    attachTo: document.body,
  });
  try {
    await wrapper.get('button[aria-label="选择渐变"]').trigger('click');
    await flushPromises();
    let dialog = document.body.querySelector('[role="dialog"]')!;
    const weightInput = dialog.querySelector<HTMLInputElement>(
      'input[aria-label="第1个颜色占比"]',
    )!;
    weightInput.value = '2';
    weightInput.dispatchEvent(new Event('input', { bubbles: true }));
    weightInput.dispatchEvent(new Event('change', { bubbles: true }));
    const add = [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === '＋ 添加颜色',
    )!;
    add.click();
    await flushPromises();
    expect(preset.colors).toHaveLength(2);
    expect(preset.colors[0]!.weight).toBe(1);
    const confirm = [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent?.replace(/\s/g, '') === '确定',
    )!;
    confirm.click();
    await flushPromises();
    const result = wrapper.emitted('confirm')?.[0]?.[0] as {
      value: GradientPreset;
      presets: GradientPreset[];
    };
    expect(result.value.colors).toHaveLength(3);
    expect(result.value.colors[0]!.weight).toBe(2);
    result.value.colors[0]!.color = '#ffffff';
    expect(preset.colors[0]!.color).toBe('#112233');
    await wrapper.get('button[aria-label="选择渐变"]').trigger('click');
    await flushPromises();
    dialog = document.body.querySelector('[role="dialog"]')!;
    dialog
      .querySelector<HTMLButtonElement>('button[aria-label="删除测试渐变"]')!
      .click();
    await flushPromises();
    const emptyConfirm = [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent?.replace(/\s/g, '') === '确定',
    )!;
    expect(emptyConfirm.disabled).toBe(false);
    emptyConfirm.click();
    await flushPromises();
    expect(wrapper.emitted('confirm')?.at(-1)?.[0]).toEqual({
      value: undefined,
      presets: [],
    });
  } finally {
    wrapper.unmount();
  }
});

it('主题材质可以只读预览，但拒绝资源 URL 和可注入声明', async () => {
  const { safeGradientPreview } =
    await import('@vben-core/foundation/shared/color-gradient');
  expect(
    safeGradientPreview(
      'radial-gradient(red, blue), linear-gradient(90deg, white, black)',
    ),
  ).toContain('radial-gradient');
  for (const value of [
    'linear-gradient(red,blue),url(https://invalid.test/a)',
    'linear-gradient(red,blue),paint(worklet)',
    'linear-gradient(var(--unsafe),blue)',
    'linear-gradient(red,blue);color:red',
  ])
    expect(safeGradientPreview(value)).toBeUndefined();
  const wrapper = mount(GradientPicker, {
    props: { previewImage: 'linear-gradient(red, blue)' },
    attachTo: document.body,
  });
  try {
    expect(wrapper.emitted('confirm')).toBeUndefined();
    await wrapper.get('button[aria-label="选择渐变"]').trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector('[role="dialog"]')!;
    const confirm = [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent?.replace(/\s/g, '') === '确定',
    )!;
    confirm.click();
    await flushPromises();
    const result = wrapper.emitted('confirm')?.[0]?.[0] as {
      value: GradientPreset;
    };
    expect(result.value.colors).toHaveLength(3);
    expect(JSON.stringify(result.value)).not.toContain('gradient(');
  } finally {
    wrapper.unmount();
  }
});

it('允许单色时删除至一个颜色，自动收起占比和角度并保留透明度', async () => {
  const wrapper = mount(GradientPicker, {
    props: { allowSingle: true, modelValue: preset },
    attachTo: document.body,
  });
  try {
    await wrapper.get('button[aria-label="选择渐变"]').trigger('click');
    await flushPromises();
    const dialog = document.body.querySelector('[role="dialog"]')!;
    const remove = () =>
      dialog
        .querySelector<HTMLButtonElement>('[aria-label="删除第2个颜色"]')!
        .click();
    remove();
    await flushPromises();
    expect(dialog.textContent).not.toContain('占比');
    expect(dialog.textContent).not.toContain('恢复等分');
    expect(dialog.querySelector('[aria-label="渐变角度"]')).toBeNull();
    expect(dialog.querySelector('[aria-label="渐变透明度"]')).not.toBeNull();
    const buttons = () => [...dialog.querySelectorAll('button')];
    buttons()
      .find((button) => button.textContent?.includes('添加颜色'))!
      .click();
    await flushPromises();
    expect(dialog.querySelector('[aria-label="渐变角度"]')).not.toBeNull();
    remove();
    await flushPromises();
    buttons()
      .find((button) => button.textContent?.replace(/\s/g, '') === '确定')!
      .click();
    await flushPromises();
    expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toMatchObject({
      colors: [preset.colors[0]],
      transparency: 25,
    });
    expect(preset.colors).toHaveLength(2);
  } finally {
    wrapper.unmount();
  }
});

it.each([
  [100, 0, 100],
  [50, 20, 60],
  [99, 0, 99],
  [0, 0, 0],
])(
  '单色的内部透明度 %s 与外部 %s 统一回填为 %s',
  async (stop, overall, expected) => {
    const input = {
      ...preset,
      transparency: overall,
      colors: [{ color: '#123456', weight: 1, transparency: stop }],
    };
    const wrapper = mount(GradientPicker, {
      props: { allowSingle: true, modelValue: input },
      attachTo: document.body,
    });
    try {
      await wrapper.get('button[aria-label="选择渐变"]').trigger('click');
      await flushPromises();
      const dialog = document.body.querySelector('[role="dialog"]')!;
      expect(
        dialog
          .querySelector('[aria-label="渐变透明度"]')
          ?.getAttribute('aria-valuenow'),
      ).toBe(String(expected));
      expect(
        dialog.querySelector('.gradient-card-alpha')?.textContent?.trim(),
      ).toBe(
        expected === 100
          ? '透明'
          : expected === 0
            ? '不透明'
            : '透明度 ' + expected + '%',
      );
      expect(input.colors[0]?.transparency).toBe(stop);
      expect(input.transparency).toBe(overall);
    } finally {
      wrapper.unmount();
    }
  },
);

it('未传系统色时仍只提供固定色选项', async () => {
  const wrapper = mount(ColorPicker, { attachTo: document.body });
  try {
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(
      document.querySelector('button[aria-label="系统主题色"]'),
    ).toBeNull();
  } finally {
    wrapper.unmount();
  }
});

// 测试 DOM 会丢弃包含棋盘格的多层背景，直接核对写给各色块的 CSS。
function recordPreviews() {
  const writes = vi.spyOn(
    CSSStyleDeclaration.prototype,
    'backgroundImage',
    'set',
  );
  return {
    read(el: Element) {
      const index = writes.mock.contexts.lastIndexOf((el as HTMLElement).style);
      return writes.mock.calls[index]?.[0];
    },
    restore: () => writes.mockRestore(),
  };
}

it('单色跟随系统切换，保留动态标识、透明度并可改回固定色', async () => {
  const previews = recordPreviews();
  const wrapper = mount(ColorPicker, {
    props: { modelValue: '#112233', systemColor: '#445566', transparency: 20 },
    attachTo: document.body,
  });
  const confirm = async () => {
    const button = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ].find((el) => el.textContent?.replace(/\s/g, '') === '确定');
    button!.click();
    await flushPromises();
  };
  try {
    await wrapper.get('button').trigger('click');
    await flushPromises();
    const system = document.querySelector<HTMLButtonElement>(
      'button[aria-label="系统主题色"]',
    )!;
    system.click();
    await flushPromises();
    expect(system.getAttribute('aria-pressed')).toBe('true');
    const input = () =>
      document.querySelector<HTMLInputElement>(
        'input[type="color"][aria-label="选择单色"]',
      )!;
    expect(input().value).toBe('#445566');
    await wrapper.setProps({ systemColor: '#ff5500' });
    expect(input().value).toBe('#ff5500');
    await confirm();
    expect(wrapper.emitted('confirm')?.[0]).toEqual(['SYSTEM', 20]);
    await wrapper.setProps({ modelValue: 'SYSTEM' });
    expect(previews.read(wrapper.get('.color-swatch').element)).toContain(
      '255, 85, 0',
    );
    await wrapper.get('button').trigger('click');
    await flushPromises();
    input().value = '#abcdef';
    input().dispatchEvent(new Event('input', { bubbles: true }));
    await confirm();
    expect(wrapper.emitted('confirm')?.at(-1)).toEqual(['#abcdef', 20]);
  } finally {
    previews.restore();
    wrapper.unmount();
  }
});

it.each([true, false])(
  '渐变内部和外部预览响应系统色，确认不会固化节点值，单色模式 %s',
  async (allowSingle) => {
    const modelValue = {
      ...preset,
      colors: [
        { color: 'SYSTEM', weight: 1 },
        ...(allowSingle ? [] : [preset.colors[1]!]),
      ],
    };
    const previews = recordPreviews();
    const wrapper = mount(GradientPicker, {
      props: { allowSingle, modelValue, systemColor: '#112233' },
      attachTo: document.body,
    });
    try {
      await wrapper.get('button').trigger('click');
      await flushPromises();
      const dialog = document.body.querySelector('[role="dialog"]')!;
      const images = () => [
        previews.read(wrapper.get('.trigger-swatch').element),
        previews.read(dialog.querySelector('.gradient-card-select')!),
        previews.read(dialog.querySelector('.color-swatch')!),
      ];
      for (const css of images()) expect(css).toContain('17, 34, 51');
      for (const picker of wrapper.findAllComponents(ColorPicker))
        expect(picker.props('systemColor')).toBe('#112233');
      await wrapper.setProps({ systemColor: '#ff5500' });
      await flushPromises();
      for (const css of images()) expect(css).toContain('255, 85, 0');
      const button = [...dialog.querySelectorAll('button')].find(
        (el) => el.textContent?.replace(/\s/g, '') === '确定',
      )!;
      expect(button.disabled).toBe(false);
      button.click();
      await flushPromises();
      expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toEqual(
        modelValue,
      );
      expect(modelValue.colors[0]!.color).toBe('SYSTEM');
    } finally {
      previews.restore();
      wrapper.unmount();
    }
  },
);
