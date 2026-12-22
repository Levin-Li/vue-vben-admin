import { expect, it, vi } from 'vitest';
import { runAgentTurn } from '../chat';
import { expertTurn } from '../experts';
import index from '../experts/library/index.json';

it('全量目录与隔离记录相符，按业务识别，项目角色优先', async () => {
  expect(index.total).toBeGreaterThanOrEqual(328);
  expect(index.groups.length).toBeGreaterThanOrEqual(22);
  expect(
    index.groups.flatMap((g) => g.names).length + index.blocked.length,
  ).toBe(index.total);
  for (const [text, expected] of [
    ['请制作员工绩效管理方案', 'hr-performance-reviewer'],
    ['请审查这份采购合同的风险', 'legal-contract-reviewer'],
    ['请为招聘面试制定计划', 'hr-recruiter'],
    ['帮我分析库存积压', 'supply-chain-inventory-forecaster'],
    ['给员工分配权限', 'business-authorization'],
    ['请使用微信公众号运营给出建议', 'marketing-wechat-operator'],
  ]) {
    const turn = expertTurn(text!);
    await turn.start(vi.fn());
    expect(turn.id, text).toBe(expected);
  }
});
it('第三方指引只按参考材料传输，内容受限，不属于业务证据', async () => {
  const model = vi.fn().mockResolvedValue('答复');
  const result = await runAgentTurn(
    [{ role: 'User', content: '制定绩效管理方案' }],
    '/demo',
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    model,
  );
  expect(result.message.expertId).toBe('hr-performance-reviewer');
  expect(result.message.source).toBeUndefined();
  const messages = model.mock.calls[0]![0];
  const ref = messages.find((m: { content: string }) =>
    m.content.startsWith('外部专家资料'),
  );
  expect(ref.role).toBe('User');
  expect(ref.content.length).toBeLessThan(900);
  expect(ref.content).not.toMatch(/https?:|\x60\x60\x60|skill_call/);
  expect(model).toHaveBeenCalledTimes(1);
  const follow = expertTurn('那上个月呢？', result.message.expertId);
  await follow.start(vi.fn());
  expect(follow.id).toBe(result.message.expertId);
});

it('创建一个空白角色只到预览，否定和专家回复不能授权', async () => {
  const { registerAdminAgentSkills } = await import('../skills');
  const id = 'com.levin.oak.base.authorization.createRole';
  const execute = vi.fn();
  const preview = vi.fn().mockResolvedValue({
    description: '待核对',
    execute,
    recheck: async () => true,
    source: '测试',
  });
  registerAdminAgentSkills('com.levin.oak.base.authorization', [
    {
      id,
      risk: 'confirm',
      description: '空白角色',
      permission: '创建',
      maxRecords: 1,
      inputSchema: { properties: {}, required: [] },
      writeIntent: ['创建角色'],
      preview,
    },
  ]);
  try {
    const model = vi
      .fn()
      .mockResolvedValue(
        JSON.stringify({ type: 'skill_call', skill: id, arguments: {} }),
      );
    const run = (content: string) =>
      runAgentTurn(
        [{ role: 'User', content }],
        '/demo',
        false,
        'test',
        vi.fn(),
        undefined,
        undefined,
        undefined,
        model,
      );
    for (const no of ['不要创建一个空白角色', '只给权限分配方案，不创建角色'])
      await run(no).catch(() => {});
    expect(preview).not.toHaveBeenCalled();
    const result = await run('请创建一个空白角色，不分配任何权限');
    expect(result.message.expertId).toBe('business-authorization');
    expect(result.pendingWrite).toBeDefined();
    expect(execute).not.toHaveBeenCalled();
  } finally {
    registerAdminAgentSkills('com.levin.oak.base.authorization', []);
  }
});

it('只问人数时不向专家转交行摘要，也不把缺失的总数当成零', async () => {
  const { registerAdminAgentSkills } = await import('../skills');
  const id = 'demo.list';
  const execute = vi.fn();
  registerAdminAgentSkills('demo', [
    {
      id,
      risk: 'read',
      description: '专用列表',
      permission: 'read',
      maxRecords: 2,
      inputSchema: { properties: {}, required: [] },
      execute,
    },
  ]);
  try {
    for (const total of [7, 0, undefined]) {
      execute.mockResolvedValue({
        source: '用户列表',
        count: 1,
        data: { total, items: [{ name: '仅供界面显示' }] },
      });
      const model = vi
        .fn()
        .mockResolvedValueOnce(
          JSON.stringify({ type: 'skill_call', skill: id, arguments: {} }),
        )
        .mockResolvedValue('完成');
      const result = await runAgentTurn(
        [
          {
            role: 'User',
            content: '评估绩效管理方案，只列出总人数和一条建议，不查个人明细。',
          },
        ],
        '/demo',
        false,
        'test',
        vi.fn(),
        undefined,
        undefined,
        undefined,
        model,
      );
      expect(JSON.stringify(model.mock.calls)).not.toContain('仅供界面显示');
      if (total === undefined)
        expect(result.message.content).toContain('未返回有效总数');
      else
        expect(model.mock.calls[1]?.[0].at(-1).content).toContain(
          '"total":' + total,
        );
    }
  } finally {
    registerAdminAgentSkills('demo', []);
  }
});

it('所有可用的上游角色均能按标题定位并按需读取；本地同名角色优先', async () => {
  const { libraryCandidates, excerpt } = await import('../expert-library');
  const { default: local } = await import('../experts/catalog.json');
  for (const group of index.groups) {
    for (const [i, name] of group.names.entries()) {
      const id = group.ids[i]!;
      if (local.some((c) => c.name === name || c.id === id)) continue;
      const [match] = await libraryCandidates(name);
      expect(match?.card.id, name).toBe(id);
      const body = await excerpt(match!.card, name);
      expect(body?.length, name).toBeGreaterThan(0);
      expect(body?.length, name).toBeLessThanOrEqual(680);
    }
  }
}, 30000);

it('先搜索后选中第三方角色，不能加载候选外的角色', async () => {
  const search = {
    type: 'skill_call',
    skill: 'expert.search',
    arguments: { query: '招聘专家' },
  };
  const turn = expertTurn('请给我一份新团队方案');
  expect(await turn.start(vi.fn())).toContain('expert.search');
  const candidates = await turn.invoke(search, vi.fn());
  expect(candidates).toContain('hr-recruiter');
  expect(
    await turn.invoke(
      {
        type: 'skill_call',
        skill: 'expert.load',
        arguments: { id: 'legal-contract-reviewer' },
      },
      vi.fn(),
    ),
  ).toBe(false);
  expect(
    await turn.invoke(
      {
        type: 'skill_call',
        skill: 'expert.load',
        arguments: { id: 'hr-recruiter' },
      },
      vi.fn(),
    ),
  ).toContain('外部专家资料');
});
