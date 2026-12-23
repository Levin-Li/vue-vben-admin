import { beforeEach, expect, it, vi } from 'vitest';
import {
  aiModelConfigurationService as service,
  providerDirectory,
} from '../api/ai-model-configuration-service';

const settings = vi.hoisted(() => ({
  list: vi.fn(),
  retrieve: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}));
vi.mock('../api/user-personal-setting-service', () => ({
  userPersonalSettingService: settings,
}));
function row(id: string, actor: object) {
  const item = {
    configId: id,
    name: id,
    baseUrl: 'https://example.test',
    enabled: true,
    providerCode: 'openai',
    timeoutSeconds: 10,
    models: { test: 'model' },
    defaultModel: 'test',
  };
  return {
    id,
    editable: true,
    ...actor,
    optimisticLock: 2,
    valueContent: JSON.stringify({
      version: 3,
      defaultConfigId: id,
      configs: { [id]: item },
    }),
  };
}
const items = [
  row('my', { ownerId: 'user' }),
  row('org', { orgId: 'o' }),
  row('tenant', { tenantId: 't' }),
  row('platform', {}),
];
beforeEach(() => {
  vi.clearAllMocks();
  settings.update.mockReset();
  settings.list.mockResolvedValue({
    items,
    writableScopes: ['PERSONAL'],
    publicScope: 'PERSONAL',
  });
});
it('按编码取四级目录，个人优先，再次查询列表只取所选模型', async () => {
  const data = await service.list();
  expect(settings.list).toHaveBeenCalledWith(
    { code: 'web-agent.model-config', pageIndex: 1, pageSize: 4 },
    expect.objectContaining({ __sensitiveResponse: true }),
  );
  expect(data.defaultConfigId).toBe('my');
  expect(data.settings.map((i) => i.scope)).toEqual([
    'PERSONAL',
    'ORGANIZATION',
    'TENANT',
    'PLATFORM',
  ]);
  expect(settings.retrieve).not.toHaveBeenCalled();
  const doc = JSON.parse(items[1]!.valueContent);
  doc.configs.org.apiKey = 'fixture';
  settings.list
    .mockResolvedValueOnce({ items, writableScopes: ['PERSONAL'] })
    .mockResolvedValueOnce({
      items: [{ id: 'org', valueContent: JSON.stringify(doc) }],
    });
  const directory = await providerDirectory(undefined, true, 'org');
  expect(settings.retrieve).not.toHaveBeenCalled();
  expect(settings.list).toHaveBeenLastCalledWith(
    {
      code: 'web-agent.model-config',
      id: 'org',
      configId: 'org',
      pageIndex: 1,
      pageSize: 1,
    },
    expect.objectContaining({ __sensitiveResponse: true }),
  );
  expect(directory.map((item) => item.apiKey)).toEqual([
    undefined,
    'fixture',
    undefined,
    undefined,
  ]);
});
it('只更新本人文档，保留版本校验，禁止改写上层公有配置', async () => {
  const data = await service.list();
  await expect(service.change(data, 'TENANT', 'tenant')).rejects.toThrow(
    '无权',
  );
  await service.change(data, 'PERSONAL', 'my');
  const [payload] = settings.update.mock.calls[0]!;
  expect(payload).toMatchObject({ id: 'my', optimisticLock: 2 });
  expect(JSON.parse(payload.valueContent)).toEqual({ configs: {}, version: 3 });
});
it('无配置时根据服务端可写范围创建，不提交身份字段', async () => {
  settings.list.mockResolvedValue({
    items: [],
    writableScopes: ['TENANT'],
    publicScope: 'TENANT',
  });
  const data = await service.list();
  await service.change(data, 'TENANT', {
    ...JSON.parse(items[0]!.valueContent).configs.my,
    configId: undefined,
    makeDefault: true,
    apiKey: 'fixture',
  });
  const [payload, opts] = settings.create.mock.calls[0]!;
  expect(opts.params).toBeUndefined();
  expect(JSON.parse(payload.valueContent).scope).toBe('TENANT');
  expect(payload.privateOwned).toBe(false);
  expect(payload).not.toHaveProperty('ownerId');
  expect(JSON.parse(payload.valueContent).defaultConfigId).toBe('new');
});

it('个人设置统一处理传输，创建和修改不额外加密 API Key', async () => {
  const state = await service.list();
  const input = {
    ...JSON.parse(items[0]!.valueContent).configs.my,
    apiKey: 'fixture-api-value',
    makeDefault: true,
  };
  await service.change(state, 'PERSONAL', input);
  const [payload] = settings.update.mock.calls[0]!;
  expect(JSON.parse(payload.valueContent).configs.my.apiKey).toBe(input.apiKey);
  await service.change({ ...state, groups: [] }, 'PERSONAL', {
    ...input,
    configId: undefined,
  });
  const [created] = settings.create.mock.calls[0]!;
  expect(JSON.parse(created.valueContent).configs.new.apiKey).toBe(
    input.apiKey,
  );
});

it('删除默认账号时切换到剩余账号，删空后复用同一条个人设置', async () => {
  const personal = row('deepseek', { ownerId: 'user' });
  const doc = JSON.parse(personal.valueContent);
  doc.configs.deepseek.providerCode = 'deepseek';
  doc.configs.qwen = {
    ...doc.configs.deepseek,
    configId: 'qwen',
    providerCode: 'qwen',
    name: '千问',
  };
  personal.valueContent = JSON.stringify(doc);
  settings.list.mockResolvedValue({
    items: [personal],
    writableScopes: ['PERSONAL'],
    publicScope: 'PERSONAL',
  });
  settings.update.mockImplementation(async (payload) => {
    expect(payload.id).toBe(personal.id);
    expect(payload.optimisticLock).toBe(personal.optimisticLock);
    personal.valueContent = payload.valueContent;
    personal.optimisticLock++;
  });
  const after = await service.change(
    await service.list(),
    'PERSONAL',
    'deepseek',
  );
  expect(after.defaultConfigId).toBe('qwen');
  expect(JSON.parse(personal.valueContent)).toEqual({
    configs: { qwen: doc.configs.qwen },
    defaultConfigId: 'qwen',
    version: doc.version,
  });

  const empty = await service.change(after, 'PERSONAL', 'qwen');
  expect(empty.settings).toEqual([]);
  expect(JSON.parse(personal.valueContent)).toEqual({
    configs: {},
    version: doc.version,
  });
  await service.change(empty, 'PERSONAL', {
    ...doc.configs.deepseek,
    configId: undefined,
    makeDefault: true,
    apiKey: 'fixture-recreated',
  });
  const rebuilt = JSON.parse(personal.valueContent);
  expect(Object.keys(rebuilt.configs)).toEqual(['new']);
  expect(rebuilt.defaultConfigId).toBe('new');
  expect(settings.create).not.toHaveBeenCalled();
  expect(settings.update).toHaveBeenCalledTimes(3);
});

it('即使范围可写也不能修改只读行', async () => {
  settings.list.mockResolvedValueOnce({
    items: [row('platform', { editable: false })],
    writableScopes: ['PLATFORM'],
  });
  const state = await service.list();
  expect(state.writableScopes).toEqual([]);
  await expect(service.change(state, 'PLATFORM', 'platform')).rejects.toThrow(
    '无权',
  );
  expect(settings.update).not.toHaveBeenCalled();
});

it('选中模型被撤权后不回退，也不读取详情', async () => {
  settings.list
    .mockResolvedValueOnce({ items, writableScopes: ['PERSONAL'] })
    .mockResolvedValueOnce({ items: [] });
  await expect(providerDirectory(undefined, true, 'platform')).rejects.toThrow(
    '配置已变化',
  );
  expect(settings.retrieve).not.toHaveBeenCalled();
});
