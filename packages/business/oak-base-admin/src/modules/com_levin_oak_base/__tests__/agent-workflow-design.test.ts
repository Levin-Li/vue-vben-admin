import { beforeEach, describe, expect, it, vi } from 'vitest';
import { workflowDesignSkills } from '../agent-workflow-design';

const api = vi.hoisted(() => ({
  allowed: true,
  scope: 'a',
  createBound: vi.fn(),
  create: vi.fn(),
  retrieve: vi.fn(),
  list: vi.fn(),
  people: vi.fn(),
  businessObjects: vi.fn(),
}));
vi.mock(
  '@levin/admin-framework',
  () =>
    import('../../../../../admin-framework/src/framework-commons/app/ai-agent/skills'),
);
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 'me', platformUser: true } }),
}));
vi.mock('@levin/admin-framework/framework-commons/app/store', () => ({
  useAuthStore: () => ({ captureSessionGuard: () => async () => {} }),
}));
vi.mock('../agent-business-common', () => ({
  agentBusinessScope: () => ({ tenantId: api.scope }),
  agentPermission: () => api.allowed,
  agentServiceBindings: () => [],
}));
vi.mock('../api/workflow-definition-service', () => ({
  workflowDefinitionService: api,
}));
vi.mock('../api/workflow-definition-version-service', () => ({
  workflowDefinitionVersionService: api,
}));
vi.mock('../api/user-service', () => ({ userService: { list: api.people } }));
vi.mock('@levin/bpm-designer', async () => ({
  ...(await import('../../../../../bpm-designer/src/workflow-quick-approval')),
  ...(await import('../../../../../bpm-designer/src/workflow-task-graph')),
}));

const [catalog, draft] = workflowDesignSkills;
const binding = {
  businessEntityKey: 'bill',
  stateField: 'status',
  stateType: 'integer',
  stateMapping: [
    { label: '退回', value: 0 },
    { label: '通过', value: 1 },
  ],
};
const form = {
  name: '费用审批',
  entity: 'bill',
  state: 'status',
  approved: '1',
  rejected: '0',
  steps: JSON.stringify([
    { ids: ['a'] },
    {
      ids: ['b'],
      when: { amount: 500 },
      copy: ['a'],
      notify: ['Station'],
      deadline: 60,
      reminder: 10,
    },
  ]),
};
beforeEach(() => {
  vi.resetAllMocks();
  api.allowed = true;
  api.scope = 'a';
  api.people.mockResolvedValue({
    items: [
      { id: 'a', name: '甲', phone: 'SECRET' },
      { id: 'b', name: '乙' },
    ],
  });
  api.businessObjects.mockResolvedValue([
    {
      entityKey: 'bill',
      title: '单据',
      selectable: true,
      fields: [
        {
          key: 'status',
          type: 'integer',
          stateFieldAllowed: true,
          options: binding.stateMapping,
        },
        { key: 'amount', type: 'decimal', conditionAllowed: true },
      ],
    },
  ]);
  api.createBound.mockImplementation(({ processKey }) => ({
    id: 'd',
    processKey,
    bindingSnapshot: binding,
  }));
  api.create.mockResolvedValue('v1');
  api.retrieve.mockImplementation(() => ({
    ...api.create.mock.calls[0]?.[0],
    lifecycle: 'Draft',
    id: 'v1',
  }));
  api.list.mockResolvedValue({
    items: [{ workflowDefinitionId: 'd', versionNo: 4 }],
  });
});
describe('助手流程草稿', () => {
  it('授权目录不携带联系方式', async () => {
    expect(
      JSON.stringify(await catalog!.execute!({ people: true }, false)),
    ).not.toContain('SECRET');
  });
  it('确认后创建、读回条件审批草稿，保留原版本派生新草稿', async () => {
    const plan = await draft!.preview!(form);
    expect(api.createBound).not.toHaveBeenCalled();
    expect(plan.description).toContain('费用审批');
    await plan.execute();
    expect(await plan.recheck()).toBe(true);
    const graph = api.create.mock.calls[0]![0].lowflowDefinition;
    expect(
      graph.edges.some((edge: { condition?: unknown }) => edge.condition),
    ).toBe(true);
    expect(
      graph.nodes.find((n: { id: string }) => n.id === 'review_2'),
    ).toMatchObject({
      candidateUsers: ['b'],
      copies: [{ candidateUsers: ['a'] }],
      deadlineMinutes: 60,
      notifications: [
        { event: 'TaskCreated' },
        { event: 'TaskReminder' },
        { event: 'TaskDeadline' },
      ],
    });
    const old = JSON.stringify(graph);
    const edit = await draft!.preview!({
      versionId: 'v1',
      steps: '[{"node":"review_2","deadline":90}]',
    });
    api.create.mockResolvedValue('v5');
    api.retrieve.mockImplementation(({ id }) => ({
      ...api.create.mock.calls[id === 'v1' ? 0 : 1]?.[0],
      lifecycle: id === 'v1' ? 'Published' : 'Draft',
      id,
    }));
    await edit.execute();
    expect(api.createBound).toHaveBeenCalledTimes(1);
    expect(api.create.mock.calls[1]![0].versionNo).toBe(5);
    expect(JSON.stringify(graph)).toBe(old);
  });
  it.each([
    [{ ids: ['unknown'] }],
    [{ ids: ['a'], notify: ['http://invalid'] }],
    [{ ids: ['a'], deadline: 30, reminder: 40 }],
    [{ ids: ['a'], script: 'x' }],
    [{ ids: ['a'] }, { ids: ['b'], when: { hidden: 2 } }],
  ])('拒绝目录外输入和非法组合 %j', async (...items) => {
    await expect(
      draft!.preview!({ ...form, steps: JSON.stringify(items) }),
    ).rejects.toThrow();
    expect(api.createBound).not.toHaveBeenCalled();
  });
  it('手动状态映射按字段类型核对，固定字典不能被替换', async () => {
    const mapping = JSON.stringify(binding.stateMapping);
    await expect(draft!.preview!({ ...form, mapping })).rejects.toThrow('固定');
    api.businessObjects.mockResolvedValue([
      {
        entityKey: 'bill',
        selectable: true,
        fields: [
          {
            key: 'status',
            type: 'integer',
            stateFieldAllowed: true,
            manualMappingRequired: true,
          },
        ],
      },
    ]);
    const args = { ...form, mapping, steps: '[{"ids":["a"]}]' };
    expect((await draft!.preview!(args)).description).toContain('通过=1');
    await expect(
      draft!.preview!({ ...args, mapping: '[{"value":"1","label":"通过"}]' }),
    ).rejects.toThrow('类型');
  });
  it('范围或权限变化后不得提交', async () => {
    const plan = await draft!.preview!(form);
    api.scope = 'b';
    await expect(plan.execute()).rejects.toThrow();
    api.allowed = false;
    await expect(draft!.preview!(form)).rejects.toThrow();
    expect(api.createBound).not.toHaveBeenCalled();
  });
});
