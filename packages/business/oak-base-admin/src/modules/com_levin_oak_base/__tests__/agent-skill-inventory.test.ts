import { writeFileSync } from 'node:fs';
import type { Router } from 'vue-router';
import { expect, it, vi } from 'vitest';
import { getServiceMeta } from '@levin/admin-framework/framework-commons/api-authorize';
import inventory from '../../../../../../../scripts/admin-page-inventory.json';
import { generatedBinding } from '../agent-generated-business-skills';
import { generatedEntry } from '../agent-api-policy';
import { oakBusinessSkills } from '../agent-business-skills';
import { oakBaseAdminBackendRouteMappings as mappings } from '../backend-route-mappings';
import catalog from '../api/agent-api-candidates.json';
import { generatedAgentServices } from '../api/generated-agent-services';

// 只核对服务和策略的结构，不用某一账号的权限代替全量目录。
vi.mock('../agent-business-common', async (load) => ({
  ...(await load<typeof import('../agent-business-common')>()),
  agentPermission: () => true,
}));
it('业务技能覆盖可按控制器和页面单独核查，不从依赖推断按钮已接入', () => {
  const skills = oakBusinessSkills({} as Router);
  const rows = catalog.candidates.map((e) => {
    const special = skills
      .filter((s) =>
        s.sourceBindings?.some(
          (b) =>
            b.controllerClass === e.controllerClass && b.method === e.method,
        ),
      )
      .map((s) => s.id);
    const service = e.owner && generatedAgentServices[e.owner];
    const base = service ? getServiceMeta(service).basePath : undefined;
    let direct = '',
      reason = '';
    try {
      direct = generatedBinding(e);
    } catch (error) {
      reason = (error as Error).message;
    }
    let auto = false;
    if (direct) auto = !!generatedEntry(e.owner!, e.method!).contract;
    return {
      title: e.title,
      owner: e.owner,
      method: e.method,
      action: e.action,
      controller: e.controllerClass,
      base,
      layer: e.file.split('/')[2],
      special,
      direct,
      reason,
      auto,
    };
  });
  const pages = mappings.map((m) => {
    const route = inventory.routes.find((r) => r.resource === m.resource);
    const operations = (m.operations ?? []).map((op) => {
      const matches = rows.filter(
        (r) =>
          r.base === '/' + m.resource &&
          r.method === op.opName &&
          op.apiMethods.includes(r.method),
      );
      const row = matches.length === 1 ? matches[0] : undefined;
      return {
        label: op.label,
        op: op.opName,
        direct: row?.direct ?? '',
        refs: row?.special ?? [],
      };
    });
    return {
      path: m.path,
      resource: m.resource,
      title: m.title,
      classification: route?.classification,
      operations,
    };
  });
  const business = rows.filter(
    (r) => r.layer === 'oak-base-admin' && !!r.controller,
  );
  const groups = new Map<string, typeof business>();
  for (const row of business)
    if (row.title)
      groups.set(row.title, [...(groups.get(row.title) ?? []), row]);
  const missing = [...groups]
    .filter(([, list]) =>
      list.every((row) => !row.direct && !row.special.length),
    )
    .map(([name]) => name);
  console.info(
    '业务类别',
    groups.size,
    '未直接绑定',
    missing.length,
    missing.join('、'),
    '自动绑定接口',
    business.filter((r) => r.auto).length,
  );
  expect(business.length).toBeGreaterThan(0);
  expect(rows.every((r) => !r.direct || !!r.controller)).toBe(true);
  expect(
    pages
      .flatMap((p) => p.operations)
      .every((o) => o.op !== 'export' || !o.direct),
  ).toBe(true);
  if (process.env.AGENT_SKILL_REPORT)
    writeFileSync(
      process.env.AGENT_SKILL_REPORT,
      JSON.stringify(
        { rows, pages, missing, unresolved: catalog.unresolved },
        null,
        2,
      ),
    );
});

it('用实际模块和帮助清单识别邮件中转及跨业务总数，不向模型发送菜单', async () => {
  const { localBusinessPages } =
    await import('@levin/admin-framework/framework-commons/app/ai-agent/business-discovery');
  const { runAgentTurn } =
    await import('@levin/admin-framework/framework-commons/app/ai-agent/chat');
  const { default: manifest } = await import('../help-content/manifest.json');
  const route = mappings.find((m) => m.resource === 'EmailRelayRoute')!;
  const { path, title } = route;
  const nav = {
    path: '/',
    open: vi.fn(),
    menus: [
      { name: '邮件服务', path: '/mail', children: [{ path, name: title }] },
    ],
    resolve: () => ({ path, title }),
  };
  const directory = () =>
    localBusinessPages(
      nav,
      [
        {
          name: 'test',
          title: '隔离模块',
          backendRouteMappings: mappings,
          agentHelp: manifest.documents,
        },
      ],
      () => true,
    );
  const { connection } =
    await import('../../../../../admin-framework/src/framework-commons/app/ai-agent/__tests__/native-fixture');
  const requests = connection(
    [['find_tools', { query: 'find_page' }]],
    [['find_page', { query: '邮件中转' }]],
    '已查阅',
  );

  const result = await runAgentTurn(
    [{ role: 'User', content: '我要配置邮件中转' }],
    '/',
    false,
    'test',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { directory },
  );
  expect(result.message.content).toBe('已查阅');
  const guide = requests[2].messages.at(-1).content;
  expect(guide).toContain('邮件服务 → 邮件中转');
  expect(guide).toContain('邮件中转路由指南');
  expect(guide).toContain('预检');
  expect(JSON.stringify(requests[0].messages)).not.toContain('邮件服务 →');
  expect(nav.open).not.toHaveBeenCalled();
  const skills = oakBusinessSkills({} as Router);
  for (const [subject, id] of [
    ['角色', 'role.list'],
    ['用户', 'user.list'],
    ['组织', 'org.list'],
    ['工单', 'ticket.list'],
    ['租户', 'tenant.list'],
  ] as const) {
    const matched = skills.filter((s) => s.id === 'com.levin.oak.base.' + id);
    expect(matched, subject).toHaveLength(1);
    const skill = matched[0]!;
    expect(skill.risk).toBe('read');
    expect(skill.inputSchema.required).toEqual([]);
    expect(
      [skill.subject, skill.description, skill.permission].join(' '),
    ).toContain(subject);
  }
});

it('业务函数名唯一且满足供应商长度要求', async () => {
  const { toolName } =
    await import('@levin/admin-framework/framework-commons/app/ai-agent/sdk-runner');
  const names = oakBusinessSkills({} as Router).map((s) => toolName(s.id));
  expect(new Set(names).size).toEqual(names.length);
  expect(names.every((n) => /^[a-zA-Z0-9_-]{1,64}$/.test(n))).toBe(true);
});

it('全业务目录下首轮模型请求只包含基础工具', async () => {
  const { runAgentTurn } =
    await import('@levin/admin-framework/framework-commons/app/ai-agent/chat');
  const { registerAdminAgentSkills } =
    await import('@levin/admin-framework/framework-commons/app/ai-agent/skills');
  const { connection } =
    await import('../../../../../admin-framework/src/framework-commons/app/ai-agent/__tests__/native-fixture');
  const all = oakBusinessSkills({} as Router).map((s) => ({
    ...s,
    available: () => true,
  }));
  registerAdminAgentSkills('com.levin.oak.base', all);
  try {
    const requests = connection(
      [
        ['find_tools', { query: '报表' }],
        ['find_tools', { query: '工作流' }],
        ['find_tools', { query: '文档' }],
      ],
      '找到工具',
    );
    await runAgentTurn(
      [{ role: 'User', content: '你好' }],
      '/',
      true,
      'test',
      vi.fn(),
    );
    const names = requests[1].tools.map((t: any) => t.function.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'report_catalog',
        'report_create',
        'workflow_designCatalog',
        'workflow_designDraft',
        'docs_search',
        'docs_read',
      ]),
    );
    expect(names).not.toContain('user_list');
    const tools = requests[0].tools;
    expect(tools.map((t: any) => t.function.name).sort()).toEqual([
      'find_tools',
      'show_plan',
    ]);
    expect(new TextEncoder().encode(JSON.stringify(tools)).length).toBeLessThan(
      1500,
    );
    console.log(
      '首轮工具统计',
      all.length,
      tools.length,
      new TextEncoder().encode(JSON.stringify(tools)).length,
    );
  } finally {
    registerAdminAgentSkills('com.levin.oak.base', []);
  }
});
