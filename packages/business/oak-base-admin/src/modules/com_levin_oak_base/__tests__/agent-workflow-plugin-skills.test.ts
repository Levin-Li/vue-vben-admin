import { beforeEach, describe, expect, it, vi } from 'vitest';
import { workflowPluginSkills } from '../agent-workflow-plugin-skills';

const api = vi.hoisted(() => ({
  actor: 'u',
  allowed: true,
  field: true,
  create: vi.fn(),
  retrieve: vi.fn(),
  version: vi.fn(),
  list: vi.fn(),
}));
vi.mock(
  '@levin/admin-framework',
  () =>
    import('../../../../../admin-framework/src/framework-commons/app/ai-agent/skills'),
);
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({ userInfo: { id: api.actor, tenantId: 't' } }),
}));
vi.mock('@levin/admin-framework/framework-commons/permission', () => ({
  usePermission: () => ({
    forMethod: async () => ({
      canWriteField: () => api.field,
      getAllowedValues: () => undefined,
    }),
  }),
}));
vi.mock('../agent-business-common', () => ({
  agentBusinessScope: () => ({ tenantId: 't', orgId: 'o' }),
  agentGenericRequest: (data: unknown) => data,
  agentPermission: () => api.allowed,
  agentServiceBindings: () => [],
}));
vi.mock('../api/workflow-notification-route-service', () => ({
  workflowNotificationRouteService: {
    create: api.create,
    retrieve: api.retrieve,
    buildRequestPath: () => 'create',
  },
}));
vi.mock('../api/workflow-definition-version-service', () => ({
  workflowDefinitionVersionService: { list: api.list, retrieve: api.version },
}));
const [catalog, create] = workflowPluginSkills;
const args = {
  versionId: 'v1',
  nodeKey: 'review',
  eventName: 'TaskProcessed',
  action: 'approve',
  order: 'Email,Sms',
  retries: 1,
  onFailure: 'Stop',
  smsProviders: 'Sms4J,Wlwx',
};
const version = {
  id: 'v1',
  lifecycle: 'Published',
  lowflowDefinition: {
    processKey: 'leave',
    schemaVersion: 5,
    nodes: [
      {
        id: 'review',
        name: '审核',
        type: 'userTask',
        notifications: [
          { event: 'NodeEntered', channels: ['Email'], content: 'secret' },
        ],
      },
    ],
  },
};
describe('工作流插件编排', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.actor = 'u';
    api.field = true;
    api.allowed = true;
    api.version.mockResolvedValue(version);
    api.list.mockResolvedValue({
      items: [version, { id: 'v2', lifecycle: 'Draft' }],
    });
    api.create.mockResolvedValue('r');
    api.retrieve.mockImplementation(async () => ({
      ...api.create.mock.calls[0]?.[0],
      id: 'r',
    }));
  });
  it('仅返回已发布版本和可选节点，排除通知正文', async () => {
    expect(
      (await catalog!.execute!({ definitionId: 'definition' }, false)).count,
    ).toBe(1);
    const output = await catalog!.execute!({ versionId: 'v1' }, false);
    expect(JSON.stringify(output)).not.toContain('secret');
    expect(output.data).toMatchObject([{ id: 'review', name: '审核' }]);
  });
  it('确认后新增停用规则并复查范围与计划', async () => {
    const preview = await create!.preview!(args);
    expect(api.create).not.toHaveBeenCalled();
    expect(preview.description).toContain('邮件 → 短信');
    await expect(preview.execute()).resolves.toContain('停用');
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({
        enable: false,
        tenantId: 't',
        orgId: 'o',
        nodeKey: 'review',
        workflowDefinitionVersionId: 'v1',
        processKey: 'leave',
        eventName: 'TaskProcessed',
        matchCondition: { action: 'approve' },
        targetConfig: {
          plan: {
            channels: ['Email', 'Sms'],
            retries: 1,
            onFailure: 'Stop',
            smsProviders: ['Sms4J', 'Wlwx'],
          },
        },
      }),
    );
    await expect(preview.execute()).rejects.toThrow('重复提交');
    expect(api.create).toHaveBeenCalledTimes(1);
    api.retrieve.mockResolvedValueOnce({
      ...api.create.mock.calls[0]?.[0],
      id: 'r',
      tenantId: 'changed',
    });
    expect(await preview.recheck()).toBe(false);
  });
  it.each([
    { nodeKey: 'missing' },
    { eventName: 'NodeEntered', action: undefined },
    { retries: 0 },
    { retries: 3 },
    { order: 'Email,Email' },
    { smsProviders: 'other' },
    { onFailure: 'retry' },
    { action: 'malformed' },
    { tenantId: 'other' },
    { url: 'https://untrusted.invalid' },
  ])('拒绝非法或越权参数 %s', async (change) => {
    await expect(create!.preview!({ ...args, ...change })).rejects.toThrow();
    expect(api.create).not.toHaveBeenCalled();
  });
  it('撤权、身份变化、字段受限和版本失效都不能写入', async () => {
    const pending = await create!.preview!(args);
    api.actor = 'someone';
    await expect(pending.execute()).rejects.toThrow();
    api.actor = 'u';
    api.allowed = false;
    await expect(pending.execute()).rejects.toThrow();
    api.allowed = true;
    api.field = false;
    await expect(pending.execute()).rejects.toThrow();
    api.field = true;
    api.version.mockResolvedValue({ ...version, lifecycle: 'Retired' });
    await expect(pending.execute()).rejects.toThrow();
    expect(api.create).not.toHaveBeenCalled();
  });
});
