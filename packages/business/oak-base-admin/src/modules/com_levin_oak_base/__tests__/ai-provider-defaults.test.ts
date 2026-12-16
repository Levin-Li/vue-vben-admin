import { flushPromises, mount } from '@vue/test-utils';

import { expect, it, vi } from 'vitest';

import ModelConfiguration from '../components/ai-model-configuration.vue';

const list = vi.hoisted(() => vi.fn());
vi.mock('../api/ai-model-configuration-service', () => ({
  aiModelConfigurationService: {
    list,
    providers: async () => [
      'openai',
      'deepseek',
      'kimi',
      'glm',
      'minimax',
      'other',
    ],
    scopes: async () => ['personal', 'tenant'],
  },
}));

it('回显已保存模型，切换时清空密钥并为新范围预填默认值', async () => {
  list
    .mockResolvedValueOnce([
      {
        providerCode: 'openai',
        baseUrl: 'https://example.test/v1',
        models: { custom: 'saved-model' },
        defaultModel: 'custom',
      },
    ])
    .mockResolvedValueOnce([]);
  const wrapper = mount(ModelConfiguration);
  await flushPromises();
  const url = () =>
    wrapper.get<HTMLInputElement>('input[type=url]').element.value;
  const model = () =>
    wrapper.get<HTMLInputElement>('input[placeholder="供应商模型 ID"]').element
      .value;
  const [scope, provider] = wrapper.findAll('select');
  if (!scope || !provider) throw new Error('未显示范围或供应商控件');
  expect(url()).toBe('https://example.test/v1');
  expect(model()).toBe('saved-model');
  await wrapper.get('input[type=password]').setValue('fixture');
  await provider.setValue('deepseek');
  expect(
    wrapper.get<HTMLInputElement>('input[type=password]').element.value,
  ).toBe('');
  expect(model()).toBe('deepseek-flash');
  await provider.setValue('other');
  expect(url()).toBe('');
  expect(model()).toBe('');
  await provider.setValue('openai');
  expect(model()).toBe('saved-model');
  await scope.setValue('tenant');
  await flushPromises();
  expect(url()).toBe('https://api.openai.com/v1');
  expect(model()).toBe('gpt-6.3-astra');
  wrapper.unmount();
});

it('切换供应商时废弃旧目录，不覆盖手动模型或保存密钥', async () => {
  list.mockResolvedValue([]);
  let finish: (response: Response) => void = () => {};
  const request = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal('fetch', request);
  const wrapper = mount(ModelConfiguration);
  try {
    await flushPromises();
    const button = wrapper
      .findAll('button')
      .find((item) => item.text() === '获取模型');
    const provider = wrapper.findAll('select')[1];
    if (!button || !provider) throw new Error('缺少目录控件');
    await wrapper.get('input[type=password]').setValue('fixture');
    expect(request).not.toHaveBeenCalled();
    await button.trigger('click');
    expect(request).toHaveBeenCalledTimes(1);
    await provider.setValue('kimi');
    finish(Response.json({ data: [{ id: 'late-model' }] }));
    await flushPromises();
    expect(wrapper.text()).not.toContain('已获取');
    expect(
      wrapper.get<HTMLInputElement>('input[placeholder="供应商模型 ID"]')
        .element.value,
    ).toBe('kimi-k3.1-pro');
    expect(
      wrapper.get<HTMLInputElement>('input[type=password]').element.value,
    ).toBe('');
  } finally {
    wrapper.unmount();
    vi.unstubAllGlobals();
  }
});
