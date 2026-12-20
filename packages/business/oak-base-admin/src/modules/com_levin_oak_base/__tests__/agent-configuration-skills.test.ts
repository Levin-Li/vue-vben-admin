import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configurationSkills } from '../agent-configuration-skills';
import {
  previewAgentWrite,
  executeAgentSkill,
  registerAdminAgentSkills,
} from '../../../../../admin-framework/src/framework-commons/app/ai-agent/skills';
import { runAgentTurn } from '../../../../../admin-framework/src/framework-commons/app/ai-agent/chat';

const state = vi.hoisted(() => ({
  allowed: true,
  user: 'u1',
  tenant: 't1',
  list: vi.fn(),
  create: vi.fn(),
  retrieve: vi.fn(),
  update: vi.fn(),
  canApply: vi.fn(),
  applyDomain: vi.fn(),
  applySslCert: vi.fn(),
  listDnsRecords: vi.fn(),
  createDnsRecord: vi.fn(),
  updateDnsRecordById: vi.fn(),
  getDefinition: vi.fn(),
  saveFields: vi.fn(),
  queryModels: vi.fn(),
  save: vi.fn(),
}));
vi.mock(
  '@levin/admin-framework',
  async () =>
    import('../../../../../admin-framework/src/framework-commons/app/ai-agent/skills'),
);
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({
    userInfo: { id: state.user, tenantId: state.tenant },
  }),
}));
vi.mock('../agent-business-common', () => ({
  agentBusinessScope: () => ({ tenantId: state.tenant }),
  agentGenericRequest: (v: unknown) => v,
  agentPermission: () => state.allowed,
  agentReadSkills: () => [],
  agentServiceBindings: () => [],
  projectAgentRecord: (r: Record<string, unknown>, keys: string[]) =>
    Object.fromEntries(Object.entries(r).filter(([k]) => keys.includes(k))),
}));
vi.mock('../api/tenant-service', () => ({ tenantService: { ...state } }));
vi.mock('../api/tenant-site-service', () => ({
  tenantSiteService: { ...state },
}));
vi.mock('../api/domain-service', () => ({ domainService: state }));
vi.mock('../api/domain-ssl-cert-service', () => ({
  domainSslCertService: state,
}));
vi.mock('../api/traffic-control-rule-service', () => ({
  trafficControlRuleService: { ...state },
}));
vi.mock('../api/url-ex-acl-service', () => ({ urlExAclService: { ...state } }));
vi.mock('../api/data-model-service', () => ({ dataModelService: state }));
const call = (name: string, args: Record<string, unknown>) => ({
  skill: 'com.levin.oak.base.configure.' + name,
  arguments: args,
});
const preview = (name: string, args: Record<string, unknown>) =>
  previewAgentWrite(call(name, args), false);
const address = { domain: 'example.org' };
const dns = { siteId: 's1', host: 'www', recordType: 'A', value: '192.0.2.3' };
const quote = {
  name: '供应商',
  domainApplyApi: 'https://hidden.test',
  registrationPrice: '9.99',
  currency: 'USD',
};
beforeEach(() => {
  vi.resetAllMocks();
  state.user = 'u1';
  state.allowed = true;
  state.tenant = 't1';
  state.list.mockResolvedValue({ items: [], totals: 0 });
  state.retrieve.mockResolvedValue({
    id: 's1',
    ...address,
    privateKey: 'hidden',
  });
  state.create.mockImplementation(async (data) => {
    state.retrieve.mockResolvedValue({
      ...data,
      id: 's1',
      privateKey: 'hidden',
    });
    return 's1';
  });
  state.canApply.mockResolvedValue(quote);
  state.applyDomain.mockResolvedValue({
    id: 'd1',
    name: address.domain,
    privateKey: 'hidden',
  });
  state.listDnsRecords.mockResolvedValue([]);
  registerAdminAgentSkills('com.levin.oak.base', configurationSkills);
});
describe('助手业务配置', () => {
  it('缺少必填参数先追问，确认写入后允许再次查询同一解析记录', async () => {
    const invoke = (model: ReturnType<typeof vi.fn>) =>
      runAgentTurn(
        [{ role: 'User', content: '配置 DNS 解析' }],
        '/',
        false,
        'test',
        () => {},
        undefined,
        undefined,
        undefined,
        model,
      );
    const proposal = (id: string, args: Record<string, unknown>) =>
      JSON.stringify({ type: 'skill_call', ...call(id, args) });
    const ask = await invoke(
      vi.fn().mockResolvedValue(proposal('dnsCreate', { siteId: 's1' })),
    );
    expect(ask.message.content).toContain('host');
    expect(state.createDnsRecord).not.toHaveBeenCalled();
    const read = proposal('dns', { siteId: 's1' });
    const model = vi
      .fn()
      .mockResolvedValueOnce(read)
      .mockResolvedValueOnce(proposal('dnsCreate', dns))
      .mockResolvedValueOnce(read)
      .mockResolvedValueOnce('记录已核对');
    state.createDnsRecord.mockImplementation(async () =>
      state.listDnsRecords.mockResolvedValue([{ ...dns, id: 'r1' }]),
    );
    const start = await invoke(model);
    const end = await start.continueAfterWrite!(
      await start.pendingWrite!.execute(),
      () => {},
    );
    expect(end.message.content).toContain('记录已核对');
    expect(state.createDnsRecord).toHaveBeenCalledTimes(1);
  });

  it('基础目录满载时仍保留授权配置技能，续办不重复建站', async () => {
    const extra = Array.from({ length: 120 }, (_, index) => ({
      ...configurationSkills[0]!,
      id: 'test.base.read' + index,
    }));
    registerAdminAgentSkills('test.base', extra);
    try {
      const model = vi.fn().mockResolvedValue('已收到');
      await runAgentTurn(
        [{ role: 'User', content: '查询站点' }],
        '/',
        false,
        'test',
        () => {},
        undefined,
        undefined,
        undefined,
        model,
      );
      expect(JSON.stringify(model.mock.calls[0])).toContain(
        'configure.site.create',
      );
    } finally {
      registerAdminAgentSkills('test.base', []);
    }
    state.list.mockResolvedValue({ items: [address], totals: 1 });
    await expect(
      preview('site.create', { name: '官网', ...address }),
    ).rejects.toThrow(/已有/);
    expect(state.create).not.toHaveBeenCalled();
  });
  it('回读不符时不向后续任务提供成功标识', async () => {
    state.create.mockResolvedValue('s2');
    const p = await preview('site.create', { name: '官网', ...address });
    await expect(p.execute()).rejects.toThrow(/先查询/);
  });
  it('修改模型保留范围和版本，模型变化后拒绝旧确认', async () => {
    const m = {
      key: 'orders',
      name: '订单',
      title: '旧',
      version: 1,
      scopeKind: 'TENANT',
      tenantShared: true,
    };
    state.getDefinition.mockResolvedValue(m);
    const p = await preview('modelUpdate', { key: 'orders', title: '新' });
    state.getDefinition.mockResolvedValue({ ...m, version: 2 });
    await expect(p.execute()).rejects.toThrow();
    expect(state.save).not.toHaveBeenCalled();
  });

  it('预览不写，流控维度明确，禁止重放', async () => {
    const p = await preview('traffic.create', {
      name: '每分钟',
      limitDimensionList: 'Ip',
      domainList: 'example.org',
      limitCount: 100,
      windowSeconds: 60,
    });
    expect(state.create).not.toHaveBeenCalled();
    await p.execute();
    expect(state.create).toHaveBeenCalledWith(
      expect.objectContaining({
        limitDimensionList: ['Ip'],
        domainList: ['example.org'],
        limitCount: 100,
      }),
    );
    await expect(p.execute()).rejects.toThrow();
  });
  it('拒绝越权、切换范围、注入密码及无范围的全局规则', async () => {
    await expect(
      preview('tenant.create', {
        name: '测试',
        adminInitialPassword: 'hidden',
      }),
    ).rejects.toThrow();
    await expect(
      preview('acl.create', { name: '拒绝', interceptType: 'AccessDenied' }),
    ).rejects.toThrow();
    const p = await preview('acl.create', {
      name: '拒绝',
      interceptType: 'AccessDenied',
      ipList: '192.0.2.3',
    });
    state.allowed = false;
    await expect(p.recheck()).rejects.toThrow();
    state.allowed = true;
    state.tenant = 't2';
    await expect(p.execute()).rejects.toThrow();
    expect(state.create).not.toHaveBeenCalled();
  });
  it('付费报价变化中止，缺价拒绝', async () => {
    const p = await preview('register', address);
    expect(p.description).toContain('9.99');
    expect(p.description).not.toContain('hidden');
    state.canApply.mockResolvedValue({ ...quote, registrationPrice: '12' });
    await expect(p.execute()).rejects.toThrow();
    state.canApply.mockResolvedValue({
      ...quote,
      registrationPrice: undefined,
      hasFreeDomain: true,
    });
    await expect(preview('register', address)).rejects.toThrow();
    expect(state.applyDomain).not.toHaveBeenCalled();
  });
  it('注册传递限价，供应商响应只投影状态', async () => {
    const p = await preview('register', address);
    expect(await p.execute()).not.toContain('hidden');
    expect(state.applyDomain).toHaveBeenCalledWith(
      expect.objectContaining({ registrationPrice: '9.99', currency: 'USD' }),
    );
  });
  it('免费申请绑定免费限制，供应商异常不泄露原文或自动重试', async () => {
    state.canApply.mockResolvedValue({
      ...quote,
      registrationPrice: undefined,
      freeOnly: true,
    });
    state.applyDomain.mockRejectedValue(new Error('hidden'));
    const p = await preview('register', address);
    await expect(p.execute()).rejects.toThrow(/勿重复/);
    expect(state.applyDomain).toHaveBeenCalledWith(
      expect.objectContaining({ freeOnly: true }),
    );
    expect(state.applyDomain).toHaveBeenCalledTimes(1);
  });
  it('DNS 覆盖前复查记录，隐藏 TXT', async () => {
    const rows = [
      { ...dns, id: 'r1' },
      { recordType: 'TXT', value: 'hidden' },
    ];
    state.listDnsRecords.mockResolvedValue(rows);
    const read = await executeAgentSkill(call('dns', { siteId: 's1' }), false);
    expect(JSON.stringify(read)).not.toContain('hidden');
    const p = await preview('dnsUpdate', {
      ...dns,
      value: '192.0.2.4',
      recordId: 'r1',
    });
    state.listDnsRecords.mockResolvedValue([
      { ...rows[0], value: '192.0.2.5' },
    ]);
    await expect(p.execute()).rejects.toThrow();
    expect(state.updateDnsRecordById).not.toHaveBeenCalled();
  });
  it('保留旧字段与权限组并绑定模型版本', async () => {
    const model = {
      key: 'orders',
      version: 3,
      fields: [{ key: 'old' }],
      permissionGroups: [{ key: 'g' }],
    };
    state.getDefinition.mockResolvedValue(model);
    state.saveFields.mockResolvedValue({ ...model, version: 4 });
    const p = await preview('field', {
      key: 'orders',
      fieldKey: 'item',
      name: '项目',
      type: 'STRING',
      optionRef: 'items',
      nullable: false,
      listEnabled: true,
    });
    await p.execute();
    expect(state.saveFields).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedVersion: 3,
        permissionGroups: model.permissionGroups,
        fields: [
          { key: 'old' },
          expect.objectContaining({ optionSource: 'DICT', listEnabled: true }),
        ],
      }),
    );
  });
  it('真实会话确认后携带站点标识，DNS 回读后再申请证书', async () => {
    const model = vi
      .fn()
      .mockResolvedValueOnce(
        JSON.stringify({
          type: 'skill_call',
          ...call('site.create', { name: '官网', ...address }),
        }),
      )
      .mockResolvedValueOnce(
        JSON.stringify({ type: 'skill_call', ...call('dnsCreate', dns) }),
      )
      .mockResolvedValueOnce(
        JSON.stringify({
          type: 'skill_call',
          ...call('certificate', { siteId: 's1' }),
        }),
      );
    const turn = await runAgentTurn(
      [{ role: 'User', content: '创建站点并配置 DNS 申请证书' }],
      '/',
      false,
      'test',
      () => {},
      undefined,
      undefined,
      undefined,
      model,
    );
    const first = await turn.pendingWrite!.execute();
    const second = await turn.continueAfterWrite!(first, () => {});
    expect(JSON.stringify(model.mock.calls[1])).toContain('s1');
    state.createDnsRecord.mockImplementation(async () => {
      state.listDnsRecords.mockResolvedValue([{ ...dns, id: 'r1' }]);
    });
    const result = await second.pendingWrite!.execute();
    expect(result).toContain('回读匹配');
    const third = await second.continueAfterWrite!(result, () => {});
    expect(state.applySslCert).not.toHaveBeenCalled();
    await third.pendingWrite!.execute();
    expect(state.applySslCert).toHaveBeenCalledWith('s1');
  });
});
