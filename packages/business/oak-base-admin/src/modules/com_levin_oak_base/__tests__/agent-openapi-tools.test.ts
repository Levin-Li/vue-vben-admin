import { afterEach, expect, it, vi } from 'vitest';
import type { AgentSkill } from '@levin/admin-framework';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { oakBusinessSkills } from '../agent-business-skills';
import { swaggerTools, needsApprovalForInput } from '../agent-openapi-tools';
import { projectCounts } from '../agent-report-skills';
import {
  toolInput,
  requestParts,
  type Module,
} from '../agent-openapi-contract';
import { project } from '../agent-openapi-request';

const state = vi.hoisted(() => ({ allowed: true }));
vi.mock('@levin/admin-framework/framework-commons/app/store', () => ({
  useAuthStore: () => ({ captureSessionGuard: () => async () => {} }),
}));
vi.mock('@vben/runtime/stores', async (original) => ({
  ...(await original<object>()),
  useAccessStore: () => ({ accessToken: 'local' }),
}));
vi.mock(
  '@levin/admin-framework/framework-commons/rbac-access',
  async (original) => ({
    ...(await original<object>()),
    useRbacAccess: () => ({ hasPermission: () => state.allowed }),
  }),
);
vi.mock('../agent-business-common', async (original) => ({
  ...(await original<object>()),
  agentBusinessScope: () => ({}),
  agentGenericRequest: (v: unknown) => v,
}));
afterEach(() => {
  vi.unstubAllGlobals();
  state.allowed = true;
});
const read = (name: string) =>
  JSON.parse(
    readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        '../api/swagger-tools',
        name + '.json',
      ),
      'utf8',
    ),
  );
it('搜索命中才加载，失败重试，独立会话和审批后复核权限', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(Response.json(read('index')))
    .mockResolvedValueOnce(Response.json(read('AreaService')));
  vi.stubGlobal('fetch', request);
  const items: AgentSkill[] = [];
  const [search] = await swaggerTools(undefined, (t) => items.push(...t));
  expect(request).not.toHaveBeenCalled();
  const run = () =>
    search!.execute!({ query: 'AreaService', action: 'delete' }, true);
  await expect(run()).rejects.toThrow();
  await run();
  const del = items.find((t) => t.description.includes(' DELETE '))!;
  expect(del.taskWrite).toBeUndefined();
  expect(del.risk).toBe('confirm');
  const pending = await del.preview!({ id: '123' });
  expect(request).toHaveBeenCalledTimes(3);
  const other: AgentSkill[] = [];
  await swaggerTools(undefined, (t) => other.push(...t));
  expect(other).toHaveLength(0);
  state.allowed = false;
  expect(del.available?.()).toBe(false);
  await expect(pending.execute()).rejects.toThrow();
  expect((await run()).count).toBe(0);
});
it('全量函数都可编译为浏览器输入契约', () => {
  const errors = [];
  for (const { owner } of read('index')) {
    const group: Module = read(owner);
    for (const op of group.items) {
      try {
        toolInput(op, group.models);
      } catch (e) {
        errors.push([op.path, String(e)]);
      }
    }
  }
  expect(errors.slice(0, 3)).toEqual([]);
}, 30000);
it('拒绝未知字段、嵌套枚举错误、路径越界与凭证泄露', () => {
  const op = {
    ...read('AreaService').items[0],
    params: [{ in: 'path', name: 'group', schema: { type: 'string' } }],
    path: '/api/{group}',
    body: {
      required: true,
      schema: {
        type: 'array',
        items: {
          type: 'object',
          required: ['kind'],
          properties: { kind: { type: 'string', enum: ['A', 'B'] } },
        },
      },
    },
  };
  const { jsonInput } = toolInput(op, {});
  jsonInput.validate({ group: 'test', body: [{ kind: 'A' }] });
  expect(() =>
    jsonInput.validate({ group: 'test', body: [{ kind: 'C' }] }),
  ).toThrow();
  expect(() =>
    jsonInput.validate({ group: 'test', body: [{ kind: 'A', rogue: 1 }] }),
  ).toThrow();
  expect(() => requestParts(op, { group: '../outside' })).toThrow();
  expect(
    project({ id: '123', obj: { accessToken: 'hidden' } }, {}, {}),
  ).toEqual({ id: '123', obj: {} });
});
it('预览只投影实际计数，拒绝任意维度与额外列', () => {
  expect(projectCounts([['3']], false)).toEqual([{ count: '3' }]);
  expect(projectCounts([['2026-12-23', '3']], true)).toEqual([
    { day: '2026-12-23', count: '3' },
  ]);
  expect(() => projectCounts([['name', '3']], true)).toThrow();
  expect(() => projectCounts([['3', 'private']], false)).toThrow();
});

it('普通写入中夹带的逻辑删除、嵌套移除或发布必须审批', () => {
  expect(needsApprovalForInput({ body: { id: '1', name: '编辑' } })).toBe(
    false,
  );
  expect(needsApprovalForInput({ body: { deleted: true } })).toBe(true);
  expect(needsApprovalForInput({ body: { rows: [{ op: 'remove' }] } })).toBe(
    true,
  );
  expect(needsApprovalForInput({ body: { status: 'Published' } })).toBe(true);
});

it('含接口检索的首轮仅发送三个基础定义，不提前下载接口契约', async () => {
  const { registerAdminAgentSkills } =
    await import('@levin/admin-framework/framework-commons/app/ai-agent/skills');
  const { runAgentTurn } =
    await import('@levin/admin-framework/framework-commons/app/ai-agent/chat');
  const { connection } =
    await import('../../../../../admin-framework/src/framework-commons/app/ai-agent/__tests__/native-fixture');
  const all = oakBusinessSkills({} as import('vue-router').Router).map(
    (skill) => ({ ...skill, available: () => true }),
  );
  registerAdminAgentSkills('com.levin.oak.base', all, swaggerTools);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  try {
    const calls = connection([['find_tools', { query: '报表' }]], '已发现');
    await runAgentTurn(
      [{ role: 'User', content: '创建报表需要哪些工具' }],
      '/',
      false,
      'test',
      vi.fn(),
    );
    const tools = calls[0].tools;
    expect(tools.map((t: any) => t.function.name).sort()).toEqual([
      'find_tools',
      'show_plan',
      'swagger_search',
    ]);
    expect(fetch).not.toHaveBeenCalled();
    expect(calls[1].tools.map((t: any) => t.function.name)).toContain(
      'report_create',
    );
    expect(JSON.stringify(calls[1].tools)).not.toContain(
      'workflow_designDraft',
    );
    console.log(
      '含API检索的首轮工具字节数',
      new TextEncoder().encode(JSON.stringify(tools)).length,
    );
  } finally {
    registerAdminAgentSkills('com.levin.oak.base', []);
  }
});
