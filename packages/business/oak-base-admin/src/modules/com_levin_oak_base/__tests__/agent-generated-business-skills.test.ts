import { beforeEach, describe, expect, it, vi } from 'vitest';

import { generatedBusinessSkills } from '../agent-generated-business-skills';

const mocks = vi.hoisted(() => ({
  allowed: true,
  stat: vi.fn(),
  retrieve: vi.fn(),
  list: vi.fn(),
  update: vi.fn(),
  reportSourceList: vi.fn(),
  reportSourceCreate: vi.fn(),
  reportDatasetList: vi.fn(),
  scope: {} as Record<string, string>,
}));
vi.mock('@levin/admin-framework/framework-commons/app/store', () => ({
  useAuthStore: () => ({ captureSessionGuard: () => async () => {} }),
}));
vi.mock('../api/generated-agent-services', () => ({
  generatedAgentServices: {
    JobPostService: { stat: mocks.stat },
    CustomerService: { list: mocks.list, update: mocks.update, retrieve: mocks.retrieve },
    ReportDataSourceService: { list: mocks.reportSourceList, create: mocks.reportSourceCreate },
    ReportSharedDatasetService: { list: mocks.reportDatasetList },
  },
}));
vi.mock('../api/agent-api-candidates.json', async (importOriginal) => {
  const original = await importOriginal<{ default: { candidates: Array<Record<string, unknown>> } }>();
  const candidates = [...original.default.candidates];
  for (const [owner, method, action] of [
    ['ReportDataSourceService', 'list', '查询列表'],
    ['ReportDataSourceService', 'create', '新增'],
    ['ReportSharedDatasetService', 'list', '查询列表'],
  ]) {
    if (!candidates.some((item) => item.owner === owner && item.method === method)) {
      candidates.push({ owner, method, action, title: action, controllerClass: 'fixture.Controller',
        permissionMetadata: { action }, parameters: [{ name: 'data', optional: false }], executable: false });
    }
  }
  return { default: { ...original.default, candidates } };
});
vi.mock('../agent-business-common', () => ({
  agentPermission: () => mocks.allowed,
  agentBusinessScope: () => mocks.scope,
  agentGenericRequest: (value: unknown) => value,
  projectAgentRecord: (row: Record<string, unknown>, fields: string[]) =>
    Object.fromEntries(
      Object.entries(row).filter(([key]) => fields.includes(key)),
    ),
}));

const searchExecute = generatedBusinessSkills[0]?.execute;
const readExecute = generatedBusinessSkills[1]?.execute;
const writePreview = generatedBusinessSkills[2]?.preview;
if (!searchExecute || !readExecute || !writePreview)
  throw new Error('缺少业务技能');
beforeEach(() => {
  mocks.allowed = true;
  mocks.scope = {};
  mocks.list.mockReset();
  mocks.retrieve.mockReset().mockResolvedValue({id:'1',name:'原名称',optimisticLock:1});
  mocks.update.mockReset().mockImplementation(async () => {
    mocks.retrieve.mockResolvedValue({id:'1',name:'新名称',optimisticLock:2});
    return 1;
  });
  mocks.reportSourceList.mockReset();
  mocks.reportSourceCreate.mockReset();
  mocks.reportDatasetList.mockReset();
});
describe('自动绑定的业务接口技能', () => {
  it('报表数据源和数据集服务不进入通用技能', async () => {
    for (const owner of ['ReportDataSourceService', 'ReportSharedDatasetService']) {
      const result = await searchExecute({ query: owner }, false);
      expect(result.count).toBe(0);
      await expect(readExecute({ service: owner, method: 'list', data: '{}' }, false)).rejects.toThrow('专门的业务技能');
    }
    await expect(writePreview({ service: 'ReportDataSourceService', method: 'create', data: '{}' }))
      .rejects.toThrow('专门的业务技能');
    expect(mocks.reportSourceList).not.toHaveBeenCalled();
    expect(mocks.reportSourceCreate).not.toHaveBeenCalled();
    expect(mocks.reportDatasetList).not.toHaveBeenCalled();
  });
  it('搜索只返回当前有权限的原服务接口', async () => {
    const result = await searchExecute({ query: 'CustomerService' }, false);
    expect(JSON.stringify(result.data)).toContain('CustomerService');
    mocks.allowed = false;
    const denied = await searchExecute({ query: 'CustomerService' }, false);
    expect(denied.count).toBe(0);
  });
  it('只读操作调用原服务并裁剪敏感返回字段', async () => {
    mocks.list.mockResolvedValue({
      items: [{ id: '1', name: '客户', password: 'secret' }],
    });
    const result = await readExecute(
      { service: 'CustomerService', method: 'list', data: '{}' },
      false,
    );
    expect(mocks.list).toHaveBeenCalledWith({});
    expect(JSON.stringify(result)).not.toContain('secret');
    mocks.allowed = false;
    await expect(
      readExecute(
        { service: 'CustomerService', method: 'list', data: '{}' },
        false,
      ),
    ).rejects.toThrow('权限');
  });
  it('普通写操作先预览，确认时再次检查权限', async () => {
    const pending = await writePreview({
      service: 'CustomerService',
      method: 'update',
      data: '{"id":"1","name":"新名称","optimisticLock":1}',
    });
    expect(mocks.update).not.toHaveBeenCalled();
    mocks.allowed = false;
    await expect(pending.execute()).rejects.toThrow('权限');
    mocks.allowed = true;
    await pending.execute();
    expect(await pending.recheck()).toBe(true);
    expect(mocks.update).toHaveBeenCalledWith({ id: '1', name: '新名称', optimisticLock: 1 });
  });
  it('确认时选择范围发生变化则拒绝执行', async () => {
    mocks.scope = { tenantId: 'one' };
    const pending = await writePreview({
      service: 'CustomerService',
      method: 'update',
      data: '{"id":"1","name":"新名称","optimisticLock":1}',
    });
    mocks.scope = { tenantId: 'two' };
    await expect(pending.recheck()).rejects.toThrow('范围已变化');
    await expect(pending.execute()).rejects.toThrow('范围已变化');
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('拒绝受保护字段、未登记方法和危险动作', async () => {
    await expect(
      writePreview({
        service: 'CustomerService',
        method: 'update',
        data: '{"password":"x"}',
      }),
    ).rejects.toThrow('受保护');
    await expect(
      readExecute(
        { service: 'CustomerService', method: 'notRegistered', data: '{}' },
        false,
      ),
    ).rejects.toThrow('业务服务绑定');
    await expect(
      writePreview({
        service: 'CustomerService',
        method: 'delete',
        data: '{}',
      }),
    ).rejects.toThrow();
  });
});

it('授权统计只保留总量，区分零和无效值，拒绝越权查询', async () => {
  const args = {service:'JobPostService',method:'stat',data:'{}'};
  for (const totals of [0,27]) {
    mocks.stat.mockResolvedValue({totals, name:'不可泄漏',items:[{id:1}]});
    const result=await readExecute!(args,false);
    expect(result.data).toEqual({total:totals});
  }
  for (const totals of [null,undefined,-1,1.5,'9']) {
    mocks.stat.mockResolvedValue({totals});
    await expect(readExecute!(args,false)).rejects.toThrow('统计未返回有效总数');
  }
  mocks.allowed=false;
  mocks.stat.mockClear();
  await expect(readExecute!(args,false)).rejects.toThrow('权限');
  expect(mocks.stat).not.toHaveBeenCalled();
});
