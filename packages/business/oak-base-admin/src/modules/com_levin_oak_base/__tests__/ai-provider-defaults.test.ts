import { flushPromises, mount } from '@vue/test-utils';
import { it, vi, expect } from 'vitest';
import ModelConfiguration from '../components/ai-model-configuration.vue';
const api = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('../api/ai-model-configuration-service', () => ({
  aiModelConfigurationService: api,
}));
vi.mock('../api/ai-browser-agent-service', () => ({
  configuredModels: vi.fn(),
  checkAgentModel: vi.fn(),
}));
const first = {
  configId: 'web-1',
  name: '主账号',
  providerCode: 'openai',
  enabled: true,
  baseUrl: 'https://api.openai.com/v1',
  models: { custom: 'saved-model' },
  defaultModel: 'custom',
  timeoutSeconds: 60,
};
const second = {
  ...first,
  configId: 'web-2',
  name: '备用',
  models: { custom: 'second-model' },
};
const data = {
  settings: [first, second],
  version: 4,
  defaultConfigId: first.configId,
};
async function setup() {
  api.list.mockResolvedValue(data);
  const w = mount(ModelConfiguration);
  await flushPromises();
  return w;
}
it('同厂商配置独立，切换和另存均不回填密钥', async () => {
  const w = await setup();
  expect(w.findAll('.account')).toHaveLength(2);
  await w.findAll('.account')[1]!.trigger('click');
  expect(w.get<HTMLInputElement>('[aria-label="模型 ID"]').element.value).toBe(
    'second-model',
  );
  await w
    .findAll('button')
    .find((b) => b.text() === '另存为新配置')!
    .trigger('click');
  const key = w.get<HTMLInputElement>('input[type=password]');
  expect(key.element.value).toBe('');
  await key.setValue('test-secret');
  await w.get('select').setValue('deepseek');
  expect(key.element.value).toBe('');
  expect(w.get<HTMLInputElement>('input[type=url]').element.value).toBe(
    'https://api.deepseek.com',
  );
  w.unmount();
});
it('更新当前账号保留密钥并使用整条设置版本，地址变化禁止沿用', async () => {
  const w = await setup();
  api.save.mockResolvedValue({ ...data, saved: first });
  await w.get('form').trigger('submit');
  await flushPromises();
  expect(api.save).toHaveBeenCalledWith(
    expect.objectContaining({
      configId: 'web-1',
      expectedVersion: 4,
      apiKey: undefined,
    }),
    expect.anything(),
  );
  await w.get('input[type=url]').setValue('https://other.test');
  await w.get('form').trigger('submit');
  expect(api.save).toHaveBeenCalledTimes(1);
  expect(w.text()).toContain('请输入当前配置的密钥');
  w.unmount();
});
