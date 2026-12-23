import { afterEach, expect, it, vi } from 'vitest';
import type { AgentSkill } from '@levin/admin-framework';
import { swaggerTools } from '../agent-openapi-tools';
import { projectCounts } from '../agent-report-skills';

const state = vi.hoisted(() => ({ allowed: true }));
vi.mock('@levin/admin-framework/framework-commons/app/store', () => ({
  useAuthStore: () => ({ captureSessionGuard: () => async () => {} }),
}));
vi.mock(
  '@levin/admin-framework/framework-commons/api-authorize',
  async (original) => ({
    ...(await original<object>()),
    getServiceMeta: () => ({ basePath: '/Area' }),
  }),
);
vi.mock('../agent-generated-business-skills', () => ({
  generatedEntry: () => ({
    entry: { action: '查询列表', controllerClass: 'Area' },
    risk: 'read',
  }),
  getEntry: () => {
    if (!state.allowed) throw Error('取消授权');
    return { service: {} };
  },
  generatedWrite: {},
  generatedRead: {
    execute: async () => ({ source: '测试', count: 0, data: { items: [] } }),
  },
}));
afterEach(() => {
  vi.unstubAllGlobals();
  state.allowed = true;
});

it('只取命中服务，重试失败的下载，分离会话并复核权限', async () => {
  const group = { owner: 'AreaService', title: '区域', methods: ['list'] };
  const op = {
    method: 'list',
    name: 'swagger_AreaService_list',
    risk: 'read',
    path: '/Area/list',
    httpMethod: 'GET',
    inputSchema: { properties: {}, required: [] },
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(
      Response.json([
        group,
        { ...group, owner: 'BrandService', title: '品牌' },
      ]),
    )
    .mockResolvedValueOnce(Response.json([op]));
  vi.stubGlobal('fetch', request);
  const items: AgentSkill[] = [];
  const [search] = await swaggerTools(undefined, (t) => items.push(...t));
  expect(request).not.toHaveBeenCalled();
  const run = () => search!.execute!({ query: '区域' }, true);
  await expect(run()).rejects.toThrow();
  expect((await run()).count).toBe(1);
  expect(request).toHaveBeenCalledTimes(3);
  expect(items[0]?.available?.()).toBe(true);
  const other: AgentSkill[] = [];
  await swaggerTools(undefined, (t) => other.push(...t));
  expect(other).toHaveLength(0);
  state.allowed = false;
  expect(items[0]?.available?.()).toBe(false);
  await expect(items[0]!.execute!({}, true)).rejects.toThrow();
  expect((await run()).count).toBe(0);
});
it('预览只投影实际计数，拒绝任意维度与额外列', () => {
  expect(projectCounts([['3']], false)).toEqual([{ count: '3' }]);
  expect(projectCounts([['2026-12-23', '3']], true)).toEqual([
    { day: '2026-12-23', count: '3' },
  ]);
  expect(() => projectCounts([['name', '3']], true)).toThrow();
  expect(() => projectCounts([['3', 'private']], false)).toThrow();
});
