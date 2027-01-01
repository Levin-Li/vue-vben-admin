import { flushPromises, mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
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
    expect(dialog!.textContent).toContain('25%透明');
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
