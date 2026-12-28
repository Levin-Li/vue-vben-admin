import { describe, expect, it, vi } from 'vitest';
import {
  createTaskAuthorization,
  authorizationStorageKey,
} from '../authorization';
import {
  assertAgentRequest,
  isAgentTenant,
  ordinaryAgentConfirmation,
  recordAgentManualDelete,
  recordAgentManualConfirmation,
  withAgentOperation,
} from '../../../agent-operation-policy';
import {
  getAdminFrameworkRuntime,
  setAdminFrameworkRuntime,
  requestClient,
} from '../../../runtime';

describe('两级授权与对象硬限制', () => {
  it('停止后不再发送派生请求，原生Headers的内容不丢失', async () => {
    let before: ReturnType<typeof getAdminFrameworkRuntime> | undefined;
    try { before=getAdminFrameworkRuntime(); } catch { /* 首次初始化 */ }
    const send=vi.fn(async()=>({}));
    setAdminFrameworkRuntime({requestClient:{get:send,post:send,put:send,delete:send,request:send} as any});
    try {
      const headers=new Headers({'X-Existing':'native','x-levin-ai-operation':'forged'});
      await withAgentOperation(()=>requestClient.get('/Demo/list',{headers}),'Demo');
      const sentHeaders=((send.mock.calls[0] as unknown[])[1] as {headers:Record<string,string>}).headers;
      expect(Object.fromEntries(Object.entries(sentHeaders).map(([key,value])=>[key.toLowerCase(),value]))).toMatchObject({'x-existing':'native','x-levin-ai-operation':'1'});
      expect(headers.get('x-levin-ai-operation')).toBe('forged');
      send.mockClear(); const stop=new AbortController();
      await expect(withAgentOperation(async()=>{stop.abort();await requestClient.get('/Demo/list');},'Demo',stop.signal)).rejects.toThrow();
      expect(send).not.toHaveBeenCalled();
    } finally {setAdminFrameworkRuntime(before!);}
  });
  it('所有传输形式统一标记AI，保留头部且不污染人工配置', async () => {
    let before: ReturnType<typeof getAdminFrameworkRuntime> | undefined;
    try {
      before = getAdminFrameworkRuntime();
    } catch {
      /* 首次初始化 */
    }
    const send = vi.fn(async () => ({}));
    setAdminFrameworkRuntime({
      requestClient: {
        get: send,
        post: send,
        put: send,
        delete: send,
        request: send,
        upload: send,
      } as any,
    });
    const config = {
      headers: { 'X-Existing': 'kept', 'x-levin-ai-operation': 'forged' },
      signal: new AbortController().signal,
    };
    try {
      await withAgentOperation(async () => {
        await requestClient.get('/Demo/list', config);
        await requestClient.post('/Demo/create', { name: 'fixture' }, config);
        await requestClient.put('/Demo/update', { id: 'fixture' }, config);
        await requestClient.delete('/Demo/delete', config);
        await requestClient.upload!('/File/upload', {}, config);
        await requestClient.request('/Demo/list', config);
        await requestClient.request({
          url: '/Demo/list',
          method: 'GET',
          ...config,
        });
      }, 'Demo');
      expect(send).toHaveBeenCalledTimes(7);
      for (const call of send.mock.calls as unknown[][]) {
        const sent = (call.at(-1) as any)?.headers
          ? (call.at(-1) as any)
          : (call[0] as any);
        expect(sent.headers).toMatchObject({
          'X-Existing': 'kept',
          'X-Levin-AI-Operation': '1',
        });
        expect(sent.headers).not.toHaveProperty('x-levin-ai-operation');
      }
      expect(config.headers).toEqual({
        'X-Existing': 'kept',
        'x-levin-ai-operation': 'forged',
      });
      vi.useFakeTimers({toFake:['Date']});
      vi.setSystemTime(Date.now()+15_001);
      await requestClient.get('/Demo/list', config);
      expect((send.mock.calls.at(-1) as unknown[])[1]).toMatchObject({
        headers: { 'X-Existing': 'kept' },
      });
      expect((send.mock.calls.at(-1) as unknown[])[1]).not.toHaveProperty(
        'headers.X-Levin-AI-Operation',
      );
    } finally {
      vi.useRealTimers();
      setAdminFrameworkRuntime(before!);
    }
  });
  it('间接更新或事件不能免确认，普通编辑确认也不能授权删除', async () => {
    await expect(
      withAgentOperation(
        async () => assertAgentRequest('/User/update', 'PUT'),
        'ReportDefinition',
      ),
    ).rejects.toThrow('人工确认');
    await expect(
      withAgentOperation(
        async () => assertAgentRequest('/Domain/fireEvent', 'POST'),
        'ReportDefinition',
      ),
    ).rejects.toThrow('人工确认');
    await withAgentOperation(async () => {
      recordAgentManualConfirmation('保存', 'User');
      assertAgentRequest('/User/update', 'PUT');
    }, 'User');
    await expect(
      withAgentOperation(async () => {
        recordAgentManualConfirmation('保存', 'User');
        assertAgentRequest('/User/delete', 'DELETE');
      }, 'User'),
    ).rejects.toThrow('人工确认');
  });
  it('真实框架请求代理在转交宿主前拦截租户及未确认删除，兼容baseURL', async () => {
    let before: ReturnType<typeof getAdminFrameworkRuntime> | undefined;
    try {
      before = getAdminFrameworkRuntime();
    } catch {
      /* 测试前尚未配置宿主 */
    }
    const send = vi.fn(async () => ({}));
    setAdminFrameworkRuntime({
      requestClient: {
        request: send,
        get: send,
        post: send,
        put: send,
        delete: send,
      } as any,
    });
    try {
      await expect(
        withAgentOperation(() => requestClient.get('/Tenant/list')),
      ).rejects.toThrow('租户对象');
      await expect(
        withAgentOperation(() =>
          requestClient.request('retrieve', {
            baseURL: '/Tenant/',
            method: 'GET',
          }),
        ),
      ).rejects.toThrow('租户对象');
      await expect(
        withAgentOperation(() =>
          requestClient.request({
            url: 'retrieve',
            baseURL: '/BizTenantController/',
            method: 'GET',
          }),
        ),
      ).rejects.toThrow('租户对象');
      await expect(
        withAgentOperation(() => requestClient.delete('/User/delete')),
      ).rejects.toThrow('人工确认');
      expect(send).not.toHaveBeenCalled();
      await withAgentOperation(async () => {
        recordAgentManualDelete('delete', 'User');
        await requestClient.delete('/User/delete');
      }, 'User');
      expect(send).toHaveBeenCalledOnce();
    } finally {
      setAdminFrameworkRuntime(before!);
    }
  });
  it('默认逐步确认，任务授权可撤销且不跨任务继承', () => {
    const setup = {
      global: () => false,
      scope: () => 'user-a:site-a',
      signal: new AbortController().signal,
    };
    const task = createTaskAuthorization(setup);
    expect(task.automatic('ReportDefinition', '字段与统计 点击')).toBe(false);
    task.grant();
    expect(task.automatic('ReportDefinition', '字段与统计 点击')).toBe(true);
    task.revoke();
    expect(task.automatic('ReportDefinition', '填写')).toBe(false);
    task.grant();
    task.finish();
    expect(task.automatic('ReportDefinition', '填写')).toBe(false);
    expect(
      createTaskAuthorization(setup).automatic('ReportDefinition', '填写'),
    ).toBe(false);
  });
  it('总开关读取实时值，范围、停止和完成都会失效', () => {
    let enabled = true,
      scope = 'a';
    const abort = new AbortController();
    const task = createTaskAuthorization({
      global: () => enabled,
      scope: () => scope,
      signal: abort.signal,
    });
    expect(task.automatic('ReportDefinition', '点击')).toBe(true);
    enabled = false;
    expect(task.automatic('ReportDefinition', '点击')).toBe(false);
    enabled = true;
    scope = 'b';
    expect(task.automatic('ReportDefinition', '点击')).toBe(false);
    scope = 'a';
    expect(task.automatic('ReportDefinition', '点击')).toBe(false);
    abort.abort();
    expect(task.automatic('ReportDefinition', '点击')).toBe(false);
    expect(authorizationStorageKey('a')).not.toBe(authorizationStorageKey('b'));
  });
  it('租户精确匹配、别名和编码均拒绝，租户站点与租户设置不混同', () => {
    for (const resource of [
      '/Tenant/list',
      'com.levin.oak.base.controller.BizTenantController',
      '/%54enant/retrieve',
      'Tenant',
    ]) {
      expect(isAgentTenant(resource)).toBe(true);
      expect(() => ordinaryAgentConfirmation(resource, '查询')).toThrow(
        '租户对象',
      );
    }
    for (const resource of [
      'TenantSite',
      'SettingForTenant',
      'TenantPluginSetting',
    ])
      expect(isAgentTenant(resource)).toBe(false);
  });
  it('敏感删除、敏感外发及中断复核永不自动授权', () => {
    const task = createTaskAuthorization({
      global: () => true,
      scope: () => 'u',
      signal: new AbortController().signal,
    });
    for (const resource of [
      'User',
      'OrgUser',
      'TenantSite',
      'RootDomain',
      'Domain',
    ])
      expect(task.automatic(resource, '执行')).toBe(false);
    for (const action of [
      '删除',
      '批量删除',
      '分享截图',
      '修改权限',
      '结果不明',
      '执行脚本',
    ])
      expect(task.automatic('ReportDefinition', action)).toBe(false);
  });
  it('手工请求不受助手禁区影响，助手的间接租户请求在发送前拒绝', async () => {
    expect(() => assertAgentRequest('/Tenant/list', 'GET')).not.toThrow();
    await expect(
      withAgentOperation(async () => {
        assertAgentRequest('/Tenant/list', 'GET');
      }),
    ).rejects.toThrow('租户对象');
    await expect(
      withAgentOperation(async () => {
        assertAgentRequest('/TenantSite/list', 'GET');
      }),
    ).resolves.toBeUndefined();
  });
  it('受保护对象的批量及别名删除没有人工确认不发出，授权不残留', async () => {
    for (const url of [
      '/User/batchDelete',
      '/BizTenantSiteController/delete',
      '/RootDomain/delete',
    ]) {
      await expect(
        withAgentOperation(async () => {
          assertAgentRequest(url, 'POST');
        }),
      ).rejects.toThrow('人工确认');
      await expect(
        withAgentOperation(async () => {
          recordAgentManualDelete('delete', url);
          assertAgentRequest(url, 'POST');
        }),
      ).resolves.toBeUndefined();
      await expect(
        withAgentOperation(async () => {
          assertAgentRequest(url, 'POST');
        }),
      ).rejects.toThrow('人工确认');
    }
  });
  it('用户删除确认不能借给域名删除，并发操作不能共享确认', async () => {
    await expect(
      withAgentOperation(async () => {
        recordAgentManualDelete('delete', 'User');
        assertAgentRequest('/RootDomain/delete', 'DELETE');
      }, 'User'),
    ).rejects.toThrow('人工确认');
    await withAgentOperation(async () => {
      recordAgentManualDelete('delete', 'User');
      await expect(
        withAgentOperation(
          async () => assertAgentRequest('/User/delete', 'DELETE'),
          'User',
        ),
      ).rejects.toThrow('尚未结束');
    }, 'User');
  });
  it('正常配置上传不因泛用校验说明误判脚本执行，高风险资源仍确认', () => {
    expect(
      ordinaryAgentConfirmation(
        'ReportDefinition',
        '保存并上传页面展示配置 上传前会校验尺寸、分组、引用和脚本',
      ),
    ).toBe(true);
    for (const resource of [
      'PaymentOrder',
      'Role',
      'WorkflowDefinition',
      'DomainSslCert',
    ])
      expect(ordinaryAgentConfirmation(resource, '确定')).toBe(false);
  });
});

it('任务授权与全局授权都不能把禁止的业务写入当成普通点击',async()=>{
 const auth=createTaskAuthorization({request:'仅修改这份草稿，不要申请红冲',scope:()=> 'test',global:()=>true,signal:new AbortController().signal});
 expect(()=>auth.assert('EInvoice','申请红冲')).toThrow(/超出/);
 auth.grant();
 expect(()=>auth.automatic('EInvoice','申请红冲')).toThrow(/超出/);
 const {captureWriteEvidence}=await import('../../../agent-operation-policy');
 const read=vi.fn();
 let late:ReturnType<typeof captureWriteEvidence>;
 await withAgentOperation(async()=>{
   late=captureWriteEvidence();
   late?.('a',1);
   late?.('',1);
 },'Page',undefined,read);
 late!?.('b',2);
 expect(read).toHaveBeenCalledTimes(1);
 expect(read).toHaveBeenCalledWith({id:'a',version:1});
});
