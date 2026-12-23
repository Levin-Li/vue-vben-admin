import { flushPromises, mount } from '@vue/test-utils';
import { it, vi, expect } from 'vitest';
import { AutoComplete, Select } from 'ant-design-vue';
import { configuredModels } from '../api/ai-browser-agent-service';
import ModelConfiguration from '../components/ai-model-configuration.vue';
const api = vi.hoisted(() => ({
  list: vi.fn(),
  change: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('../api/ai-model-configuration-service', () => ({
  aiModelConfigurationService: api,
  scopeNames: {
    PERSONAL: '私有',
    ORGANIZATION: '组织公有',
    TENANT: '租户公有',
    PLATFORM: '平台公有',
  },
}));
vi.mock('../api/ai-browser-agent-service', () => ({
  configuredModels: vi.fn(),
  checkAgentModel: vi.fn(),
}));
const first = {
  scope: 'PERSONAL',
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
  groups: [
    {
      scope: 'PERSONAL',
      document: { version: 4, defaultConfigId: first.configId },
    },
  ],
  writableScopes: ['PERSONAL'],
  publicScope: 'TENANT',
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
  expect(
    w.get<HTMLInputElement>('.ant-select-auto-complete input').element.value,
  ).toBe('second-model');
  await w
    .findAll('button')
    .find((b) => b.text() === '另存为新配置')!
    .trigger('click');
  const key = w.get<HTMLInputElement>('input[type=password]');
  expect(key.element.value).toBe('');
  await key.setValue('test-secret');
  const vendor = w.getComponent(Select);
  vendor.vm.$emit('update:value', 'deepseek');
  vendor.vm.$emit('change', 'deepseek');
  await flushPromises();
  expect(key.element.value).toBe('');
  expect(w.get<HTMLInputElement>('input[type=url]').element.value).toBe(
    'https://api.deepseek.com',
  );
  w.unmount();
});
it('更新当前账号保留密钥并使用整条设置版本，地址变化禁止沿用', async () => {
  const w = await setup();
  api.change.mockResolvedValue({ ...data, saved: first });
  await w.get('form').trigger('submit');
  await flushPromises();
  expect(api.change).toHaveBeenCalledWith(
    expect.objectContaining({ groups: data.groups }),
    'PERSONAL',
    expect.objectContaining({
      configId: 'web-1',
      apiKey: undefined,
    }),
    expect.anything(),
  );
  await w.get('input[type=url]').setValue('https://other.test');
  await w.get('form').trigger('submit');
  expect(api.change).toHaveBeenCalledTimes(1);
  expect(w.text()).toContain('请输入当前配置的密钥');
  w.unmount();
});

it('新增默认私有，普通用户不能选择公有', async () => {
  const w = await setup();
  await w
    .findAll('button')
    .find((b) => b.text().includes('新增配置'))!
    .trigger('click');
  const choices = w.findAll<HTMLInputElement>('input[name="ownership"]');
  expect(choices).toHaveLength(1);
  expect(choices[0]!.element.checked).toBe(true);
  w.unmount();
});

it('仅提供授权范围，提示密钥使用范围', async () => {
  api.list.mockResolvedValue({
    ...data,
    settings: [],
    writableScopes: ['PERSONAL', 'ORGANIZATION', 'TENANT'],
  });
  const w = mount(ModelConfiguration);
  await flushPromises();
  const choices = w.findAll<HTMLInputElement>('input[name="ownership"]');
  expect(choices.map((item) => item.element.value)).toEqual([
    'PERSONAL',
    'ORGANIZATION',
    'TENANT',
  ]);
  await choices[2]!.setValue();
  expect(w.text()).toContain('租户公有');
  expect(w.text()).toContain('从浏览器取得密钥');
  w.unmount();
});

it('全部组织访问权可单独提供租户公有，不展示当前组织或平台选项', async () => {
  api.list.mockResolvedValue({
    ...data,
    settings: [],
    publicScope: 'ORGANIZATION',
    writableScopes: ['PERSONAL', 'TENANT'],
  });
  const w = mount(ModelConfiguration);
  await flushPromises();
  const choices = w.findAll<HTMLInputElement>('input[name="ownership"]');
  expect(choices.map((item) => item.element.value)).toEqual([
    'PERSONAL',
    'TENANT',
  ]);
  expect(w.text()).not.toContain('组织公有');
  expect(w.text()).not.toContain('平台公有');
  w.unmount();
});

it('已选值不筛掉候选，搜索后重新展开恢复全部模型并允许自定义 ID', async () => {
  const w = await setup();
  const model = w.getComponent(AutoComplete);
  const options = () => model.props('options')!.map((item) => item.value);
  const all = options();
  expect(all.length).toBeGreaterThan(1);
  model.vm.$emit('search', 'NANO');
  await flushPromises();
  expect(options()).toEqual(['gpt-5-nano']);
  model.vm.$emit('blur');
  await flushPromises();
  expect(options()).toEqual(all);
  model.vm.$emit('update:value', 'custom-model-2');
  await w.get('form').trigger('submit');
  await flushPromises();
  expect(api.change.mock.lastCall?.[2].models).toEqual({
    custom: 'custom-model-2',
  });
  w.unmount();
});

it.each([
  { bizError: true, msg: 'AI 模型密钥保护未配置' },
  { response: { data: { msg: 'AI 模型密钥保护未配置' } } },
])('保存时识别业务响应并隐藏异常详情 %#', async (cause) => {
  const w = await setup();
  api.change.mockRejectedValueOnce({ ...cause, detailMsg: 'sensitive-detail' });
  await w.get('form').trigger('submit');
  await flushPromises();
  expect(w.text()).toContain('AI 模型密钥保护未配置');
  expect(w.text()).not.toContain('sensitive-detail');
  expect(w.text()).not.toContain('检查配置和网络');
  w.unmount();
});

it('密钥保护未配置时保留输入并仅展示安全提示', async () => {
  const w = await setup();
  api.change.mockRejectedValueOnce(
    Object.assign(new Error('AI 模型密钥保护未配置'), {
      response: {
        data: { msg: 'AI 模型密钥保护未配置', detailMsg: 'sensitive-detail' },
      },
    }),
  );
  await w.get('input[placeholder="例如：日常助手"]').setValue('保留编辑');
  await w.get('form').trigger('submit');
  await flushPromises();
  expect(w.text()).toContain('AI 模型密钥保护未配置');
  expect(w.text()).not.toContain('sensitive-detail');
  expect(
    w.get<HTMLInputElement>('input[placeholder="例如：日常助手"]').element
      .value,
  ).toBe('保留编辑');
  api.change.mockRejectedValueOnce(new Error('sensitive-detail'));
  await w.get('form').trigger('submit');
  await flushPromises();
  expect(w.text()).not.toContain('sensitive-detail');
  w.unmount();
});

it('重新编辑自动名称时跟随模型 ID，自定义名称和默认行保持正确', async () => {
  const account = {
    ...first,
    models: { 自定义: 'first-id', 'old-id': 'old-id' },
    defaultModel: 'old-id',
  };
  api.list.mockResolvedValueOnce({ ...data, settings: [account] });
  api.change.mockResolvedValueOnce({ ...data, saved: account });
  const w = mount(ModelConfiguration);
  await flushPromises();
  const edits = w.findAllComponents(AutoComplete);
  edits[0]!.vm.$emit('update:value', 'changed-id');
  edits[1]!.vm.$emit('update:value', 'new-id');
  await w.get('form').trigger('submit');
  await flushPromises();
  expect(api.change.mock.lastCall?.[2]).toMatchObject({
    models: { 自定义: 'changed-id', 'new-id': 'new-id' },
    defaultModel: 'new-id',
  });
  w.unmount();
});

it('自动目录失败不覆盖保存结果', async () => {
  vi.useFakeTimers();
  const w = await setup();
  try {
    vi.mocked(configuredModels).mockRejectedValueOnce(new Error('offline'));
    api.change.mockResolvedValueOnce({ ...data, saved: second });
    await w.get('form').trigger('submit');
    await flushPromises();
    await vi.advanceTimersByTimeAsync(800);
    expect(configuredModels).toHaveBeenCalled();
    expect(w.text()).toContain('配置已保存');
  } finally {
    w.unmount();
    vi.useRealTimers();
  }
});

it.each([false, true])(
  '平台公有模型可使用，维护权限为 %s',
  async (editable) => {
    api.list.mockResolvedValueOnce({
      ...data,
      settings: [{ ...first, scope: 'PLATFORM' }],
      groups: [{ ...data.groups[0], scope: 'PLATFORM' }],
      writableScopes: editable ? ['PERSONAL', 'PLATFORM'] : ['PERSONAL'],
    });
    const w = mount(ModelConfiguration);
    await flushPromises();
    expect(w.text()).toContain('平台公有');
    expect(w.text()).toContain('检测兼容性');
    expect(w.get<HTMLInputElement>('input[type=url]').element.disabled).toBe(
      !editable,
    );
    expect(w.text().includes('平台公有 · 只读')).toBe(!editable);
    w.unmount();
  },
);
