import { beforeEach, expect, it, vi } from 'vitest';
import {
  checkResourceQuery,
  readOf,
  resourceResult,
  resolveQueryOptions,
} from '../agent-resource-policy';
import {
  generatedBusinessSkills,
  generatedBinding,
} from '../agent-generated-business-skills';
import { generatedAgentServices } from '../api/generated-agent-services';
import catalog from '../api/agent-api-candidates.json';
const user = vi.hoisted(() => ({
  allowed: true,
  revision: 0,
  options: vi.fn(),
}));
vi.mock('@levin/admin-framework', async (load) => ({
  ...(await load<typeof import('@levin/admin-framework')>()),
  fetchEnumOptions: user.options,
  fetchDictOptions: user.options,
}));
vi.mock('../agent-business-common', async (load) => ({
  ...(await load<typeof import('../agent-business-common')>()),
  agentBusinessScope: () => ({}),
  agentPermission: () => user.allowed,
  agentGenericRequest: (v: object) => v,
}));
vi.mock('@levin/admin-framework/framework-commons/app/store', () => ({
  useAuthStore: () => ({
    captureSessionGuard: () => {
      const v = user.revision;
      return async () => {
        if (v !== user.revision) throw Error('会话已变化');
      };
    },
  }),
}));
beforeEach(() => {
  user.allowed = true;
  user.revision = 0;
  vi.restoreAllMocks();
});
const read = generatedBusinessSkills.find((s) =>
  s.id.endsWith('.read'),
)!.execute!;
const write = generatedBusinessSkills.find((s) =>
  s.id.endsWith('.write'),
)!.preview!;
it('不接受隐藏字段、异常分页、无效日期和伪造范围', () => {
  const rule = readOf('AccessLogService', 'list')!;
  expect(checkResourceQuery(rule, 'list', {})).toEqual({
    pageIndex: 1,
    pageSize: 10,
  });
  for (const input of [
    { requestBody: 'x' },
    { pageSize: 21 },
    { tenantId: 'elsewhere' },
    { gteCreateTime: '2026-02-30 12:00:00' },
    {
      lteCreateTime: '2026-01-01 00:00:00',
      gteCreateTime: '2026-01-02 00:00:00',
    },
  ])
    expect(() => checkResourceQuery(rule, 'list', input)).toThrow();
  const output = resourceResult(
    rule,
    'list',
    {
      items: [
        {
          createTime: '2026-01-01',
          token: 'private',
          requestBody: 'private',
          id: 'private',
        },
      ],
      totals: 238,
    },
    '日志',
  );
  expect(output.data).toEqual({
    items: [{ createTime: '2026-01-01' }],
    total: 238,
    returned: 1,
  });
});
it('性能监控按明确枚举和日期过滤，只返回可核实的计数', () => {
  const rule = readOf('DailyAccessStatService', 'overview')!;
  for (const input of [
    {},
    { accessSide: 'root', statDate: '2026-01-01' },
    { accessSide: 'Backend', statDate: '2026-02-30' },
  ])
    expect(() => checkResourceQuery(rule, 'overview', input)).toThrow();
  expect(
    resourceResult(
      rule,
      'overview',
      {
        hosts: ['hidden'],
        slowUrls: ['hidden'],
        peakConcurrency: 1,
        totalVisitCount: 4,
      },
      '概览',
    ).data,
  ).toEqual({ peakConcurrency: 1, totalVisitCount: 4 });
  expect(() => resourceResult(rule, 'overview', {}, '概览')).toThrow();
});
it('字典和枚举按唯一可用中文名称解析，不接受模糊输入', async () => {
  const rule = readOf('MemberUserService', 'list')!;
  user.options.mockResolvedValue([
    { label: '一级', value: '1' },
    { label: '二级', value: '2', disabled: true },
  ]);
  expect(await resolveQueryOptions(rule, { inLevel: ['一级'] })).toEqual({
    inLevel: [1],
  });
  await expect(
    resolveQueryOptions(rule, { inLevel: ['二级'] }),
  ).rejects.toThrow();
  user.options.mockResolvedValue([
    { label: '正常', value: 'ok' },
    { label: '正常', value: 'other' },
  ]);
  await expect(
    resolveQueryOptions(rule, { inState: ['正常'] }),
  ).rejects.toThrow();
});
it('失权拒绝发现与调用，查询中切换会话拒绝交付结果', async () => {
  const service = generatedAgentServices.AccessLogService as {
    list: () => Promise<unknown>;
  };
  const list = vi.spyOn(service, 'list').mockImplementation(async () => {
    user.revision++;
    return { items: [], totals: 0 };
  });
  const params = { service: 'AccessLogService', method: 'list', data: '{}' };
  const entry = catalog.candidates.find(
    (r) => r.owner === params.service && r.method === 'list',
  )!;
  user.allowed = false;
  expect(() => generatedBinding(entry)).toThrow();
  await expect(read(params, false)).rejects.toThrow();
  expect(list).not.toHaveBeenCalled();
  user.allowed = true;
  await expect(read(params, false)).rejects.toThrow('会话已变化');
  expect(list).toHaveBeenCalledOnce();
});
it('普通接口新增只提交一次，按返回 ID 读取并核对字段', async () => {
  const service = generatedAgentServices.BrandService as {
    create: () => Promise<string>;
    retrieve: () => Promise<unknown>;
  };
  const create = vi.spyOn(service, 'create').mockResolvedValue('99');
  const retrieve = vi
    .spyOn(service, 'retrieve')
    .mockResolvedValue({ id: '99', name: '新名称' });
  const pending = await write({
    service: 'BrandService',
    method: 'create',
    data: '{"name":"新名称"}',
  });
  expect(create).not.toHaveBeenCalled();
  expect(await pending.execute()).toContain('回读核验');
  expect(await pending.recheck()).toBe(true);
  retrieve.mockResolvedValue({ id: '100', name: '新名称' });
  await expect(pending.recheck()).rejects.toThrow();
  expect(create).toHaveBeenCalledTimes(1);
});
it('已确认编辑前再次检查乐观锁，版本变化时不得写入', async () => {
  const service = generatedAgentServices.BrandService as {
    update: () => Promise<number>;
    retrieve: () => Promise<unknown>;
  };
  const update = vi.spyOn(service, 'update').mockResolvedValue(1);
  const retrieve = vi
    .spyOn(service, 'retrieve')
    .mockResolvedValue({ id: '99', name: '原名称', optimisticLock: 2 });
  const pending = await write({
    service: 'BrandService',
    method: 'update',
    data: '{"id":"99","name":"新名称","optimisticLock":2}',
  });
  retrieve.mockResolvedValue({ id: '99', name: '原名称', optimisticLock: 3 });
  await expect(pending.execute()).rejects.toThrow();
  expect(update).not.toHaveBeenCalled();
});
