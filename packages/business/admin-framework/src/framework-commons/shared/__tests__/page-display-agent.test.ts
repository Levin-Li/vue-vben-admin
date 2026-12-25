import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent } from 'vue';
import Settings from '../page-display-settings-drawer-v2.vue';
import { operationSession } from '../page-operations';
import {
  parseSettingsPatch,
  settingsOperationSurface,
} from '../page-display-agent';
import { verifySavedPageDisplay } from '../page-display-verification';

vi.mock('../../api', () => ({
  fetchDictOptions: vi.fn(async () => []),
  fetchEnumOptions: vi.fn(async () => []),
  fetchOptions: vi.fn(async () => []),
}));
vi.mock('../config-helpers', () => ({
  OAK_BASE_API_MODULE: 'test',
  roleOptionsLoader: vi.fn(async () => []),
}));
vi.mock('../script-workbench-dialog.vue', () => ({
  default: defineComponent({ template: '<div />' }),
}));
afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('助手页面配置契约', () => {
  it('严格补丁保留0/false/null继承，拒绝未知字段、非法类型和原型注入', () => {
    expect(
      parseSettingsPatch('field', '{"defaultValue":0,"forceUpdate":false}'),
    ).toEqual({ defaultValue: 0, forceUpdate: false });
    expect(parseSettingsPatch('field', '{"forceUpdate":null}')).toEqual({
      forceUpdate: undefined,
    });
    for (const value of [
      '{"key":"other"}',
      '{"url":"http://bad"}',
      '{"required":"false"}',
      '{"__proto__":{}}',
      '{"defaultValue":{"constructor":{}}}',
      '[]',
    ])
      expect(() => parseSettingsPatch('field', value)).toThrow();
    expect(() =>
      parseSettingsPatch('detail', '{"autoForceUpdateField":true}'),
    ).toThrow();
    expect(
      parseSettingsPatch(
        'group',
        '{"visibility":{"dependsOn":{"fieldKeys":["name"]}}}',
      ),
    ).toBeTruthy();
  });
  it('保存回读按目标ID、编码、完整配置及作用范围核对，兼容序列化元数据', () => {
    const expected = {
      id: 'saved',
      code: '/Test',
      scope: { tenantId: 'tenant-a' },
      config: {
        version: 1,
        edit: { fields: [{ key: 'count', forceUpdate: false }] },
      },
    };
    const record = {
      id: 'saved',
      code: '/Test',
      tenantId: 'tenant-a',
      valueContent: {
        pageDisplay: { ...expected.config, '@type': 'metadata' },
      },
    };
    expect(verifySavedPageDisplay(expected, record)).toBe(true);
    for (const different of [
      { ...record, id: 'other' },
      { ...record, code: '/Other' },
      { ...record, tenantId: 'tenant-b' },
      { ...record, valueContent: { pageDisplay: {} } },
      null,
    ])
      expect(verifySavedPageDisplay(expected, different)).toBe(false);
  });
  it('未授权或未打开的设置没有操作面', () => {
    const context = { path: '/Test', authorized: () => false, save: vi.fn() };
    expect(
      settingsOperationSurface({
        context,
        active: true,
        revision: '1',
        summary: '',
        actions: [],
      }),
    ).toBeUndefined();
  });
});

async function fixture() {
  let allowed = true;
  const save = vi.fn(async (_payload: unknown) => ({
    verified: true,
    message: '保存目标回读一致',
  }));
  const wrapper = mount(Settings, {
    attachTo: document.body,
    props: {
      code: '/Test',
      open: true,
      fields: [
        {
          key: 'count',
          label: '数量',
          type: 'number',
          required: true,
          search: true,
        },
        { key: 'password', label: '密码', type: 'password' },
      ],
      detailFields: [{ key: 'count', label: '数量' }],
      modelValue: {
        version: 1,
        edit: {
          fields: [
            {
              key: 'password',
              defaultValue: { value: 'never-send-this-password' },
            },
          ],
        },
      },
      agentContext: { path: '/Test', authorized: () => allowed, save },
    },
  });
  await flushPromises();
  const confirm = vi.fn(async () => true);
  const session = operationSession(
    () => ({
      path: '/Test',
      scope: () => 'user-a',
      captureSessionGuard: () => async () => {
        if (!allowed) throw Error('权限撤销');
      },
    }),
    confirm,
  );
  const act = async (label: string, value?: string) => {
    const action = session
      .inspect()
      .actions.find((item) => item.label === label);
    if (!action) throw Error('缺少操作 ' + label);
    await session.execute(action.id, value);
    await flushPromises();
  };
  return {
    wrapper,
    session,
    save,
    act,
    confirm,
    revoke: () => {
      allowed = false;
    },
  };
}

it('真实组件经统一操作通道完成五视图、必填配置、字段强制更新及上传确认', async () => {
  const f = await fixture();
  try {
    for (const view of [
      '查询表单',
      '新增表单',
      '编辑表单',
      '详情表单',
      '展示列表',
    ]) {
      await f.act('选择配置视图', view);
      expect(f.session.inspect().summary).toContain(view);
    }
    await f.act('选择配置视图', '编辑表单');
    await f.act('选择配置字段或分组', '密码 [password]');
    expect(f.session.inspect().summary).not.toContain(
      'never-send-this-password',
    );
    await expect(
      f.act('修改当前配置项', '{"defaultValue":"no"}'),
    ).rejects.toThrow('受保护');
    await f.act('选择配置字段或分组', '数量 [count]');
    const invalid = f.session
      .inspect()
      .actions.find((item) => item.label === '设置字段提交方式')!;
    expect(invalid.options).toEqual(['展示提交']);
    await f.act('修改当前配置项', '{"defaultValue":0,"forceUpdate":true}');
    await f.act('设置字段提交方式', '置灰提交');
    expect(f.session.inspect().summary).toContain('disabled');
    await f.act(
      '修改当前视图基础配置',
      '{"initialMode":"quick","autoForceUpdateField":false}',
    );
    await f.act('保存并上传页面展示配置');
    expect(f.save).toHaveBeenCalledOnce();
    expect(f.save.mock.calls[0]?.[0]).toMatchObject({
      config: {
        edit: {
          initialMode: 'quick',
          autoForceUpdateField: false,
          fields: expect.arrayContaining([
            expect.objectContaining({
              key: 'count',
              disabled: true,
              defaultValue: { value: 0 },
              forceUpdate: true,
            }),
          ]),
        },
      },
    });
    expect(f.confirm).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.stringContaining('任意租户'));
    expect(f.session.inspect().summary).toContain('保存目标回读一致');
  } finally {
    f.wrapper.unmount();
  }
});

it('取消、草稿变化与撤权均不能上传，旧操作引用不可复用', async () => {
  const f = await fixture();
  try {
    f.confirm.mockResolvedValueOnce(false);
    await f.act('保存并上传页面展示配置');
    expect(f.save).not.toHaveBeenCalled();
    const old = f.session
      .inspect()
      .actions.find((item) => item.label === '保存并上传页面展示配置')!.id;
    document.body
      .querySelector<HTMLButtonElement>(
        '[data-test="page-display-v2-keep-alive"]',
      )!
      .click();
    await flushPromises();
    await expect(f.session.execute(old)).rejects.toThrow();
    const latest = f.session
      .inspect()
      .actions.find((item) => item.label === '保存并上传页面展示配置')!.id;
    f.revoke();
    await expect(f.session.execute(latest)).rejects.toThrow();
    expect(f.save).not.toHaveBeenCalled();
  } finally {
    f.wrapper.unmount();
  }
});

it('回读不确定时保留已发起事实并移除助手上传入口，禁止重试', async () => {
  const f = await fixture();
  try {
    f.save.mockResolvedValueOnce({
      verified: false,
      message: '已上传但回读不一致，禁止重复上传',
    });
    await expect(f.act('保存并上传页面展示配置')).rejects.toThrow('回读');
    expect(f.save).toHaveBeenCalledOnce();
    expect(
      f.session
        .inspect()
        .actions.some((item) => item.label === '保存并上传页面展示配置'),
    ).toBe(false);
    expect(f.session.inspect().summary).toContain('禁止重复上传');
  } finally {
    f.wrapper.unmount();
  }
});

it('真实Runner和统一工具可理解配置草稿，网络模型替身不跳过本地校验和审批', async () => {
  const f = await fixture();
  const { Modal } = await import('ant-design-vue');
  vi.spyOn(Modal, 'confirm').mockImplementation((options: any) => {
    queueMicrotask(() => {
      options.onOk?.();
      options.afterClose?.();
    });
    return { destroy: vi.fn(), update: vi.fn() } as any;
  });
  try {
    const { connection } =
      await import('../../app/ai-agent/__tests__/native-fixture');
    const requests = connection(
      [['observe', { offset: 0 }]],
      [['act', { id: '@选择配置视图', value: '编辑表单' }]],
      [['observe', { offset: 0 }]],
      [['act', { id: '@选择配置字段或分组', value: '数量 [count]' }]],
      [['observe', { offset: 0 }]],
      [['act', { id: '@修改当前配置项', value: '{"defaultValue":0}' }]],
      '已修改当前页面配置草稿，未上传。',
    );
    const { runAgentTurn } = await import('../../app/ai-agent/chat');
    const nav = {
      path: '/Test',
      viewKey: 'settings-test',
      scope: () => 'user-a',
      menus: [{ path: '/Test', name: '配置验收' }],
      open: vi.fn(),
      selectSidebar: vi.fn(),
      captureSessionGuard: () => async () => {},
    };
    await runAgentTurn(
      [
        {
          role: 'User',
          content:
            '在页面展示设置中把编辑表单数量的默认值设为0，仅修改草稿，不上传。',
        },
      ],
      '/Test',
      true,
      'test',
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      { navigation: () => nav },
    );
    expect(requests.length).toBeGreaterThan(3);
    expect(JSON.stringify(requests)).not.toContain('never-send-this-password');
    expect(f.session.inspect().summary).toContain('"value":0');
    expect(f.save).not.toHaveBeenCalled();
  } finally {
    f.wrapper.unmount();
    sessionStorage.clear();
  }
}, 15_000);

it('确认期间作用范围变化会废弃上传引用', async () => {
  const f = await fixture();
  try {
    f.confirm.mockImplementationOnce(async () => {
      (f.wrapper.vm as any).$.setupState.scope.tenantId = 'changed-scope';
      await flushPromises();
      return true;
    });
    await expect(f.act('保存并上传页面展示配置')).rejects.toThrow();
    expect(f.save).not.toHaveBeenCalled();
  } finally { f.wrapper.unmount(); }
});

it('已配对本机规划器通过原view_control协议配置，同样不能直接写业务数据', async () => {
  const f = await fixture();
  try {
    const decisions = [
      { configuration: 'observe' },
      { configuration: 'act', id: '@选择配置视图', value: '编辑表单' },
      { configuration: 'observe' },
      { configuration: 'act', id: '@选择配置字段或分组', value: '数量 [count]' },
      { configuration: 'observe' },
      { configuration: 'act', id: '@修改当前配置项', value: '{"defaultValue":0}' },
    ];
    const { codexPageModel } = await import('../../app/ai-agent/codex-page-model');
    const planner = vi.fn(async () => {
      const args = decisions.shift();
      return args ? { tool: 'view_control', args: JSON.stringify(args), text: '' } : { tool: 'final', args: '{}', text: '已修改配置草稿，未上传。' };
    });
    const { runBrowserAgent } = await import('../../app/ai-agent/sdk-runner');
    const nav = { path: '/Test', viewKey: 'paired-settings', scope: () => 'user-a', menus: [{ path: '/Test', name: '配置验收' }], open: vi.fn(), captureSessionGuard: () => async () => {} };
    await runBrowserAgent({ history: [{ role: 'User', content: '修改编辑表单数量默认值为0，只改配置草稿不要上传' }], connection: { adapter: codexPageModel(planner), redact: value => value }, superAdmin: true, control: { mode: 'fast', navigation: () => nav }, onProgress: vi.fn() });
    expect(planner).toHaveBeenCalledTimes(7);
    expect(f.session.inspect().summary).toContain('"value":0');
    expect(f.save).not.toHaveBeenCalled();
  } finally { f.wrapper.unmount(); sessionStorage.clear(); }
}, 15_000);

it('本机原协议的明确配置上传也遵守总授权且只执行一次', async () => {
  const f=await fixture();
  const {Modal}=await import('ant-design-vue');
  const confirm=vi.spyOn(Modal,'confirm');
  const {createTaskAuthorization}=await import('../../app/ai-agent/authorization');
  const authorization=createTaskAuthorization({global:()=>true,scope:()=> 'user-a',signal:new AbortController().signal,request:'将编辑数量默认值设为0并上传配置'});
  try {
    const decisions=[
      {configuration:'observe'},
      {configuration:'act',id:'@选择配置视图',value:'编辑表单'},
      {configuration:'act',id:'@选择配置字段或分组',value:'数量 [count]'},
      {configuration:'act',id:'@修改当前配置项',value:'{"defaultValue":0}'},
      {configuration:'act',id:'@保存并上传页面展示配置'},
    ];
    const {codexPageModel}=await import('../../app/ai-agent/codex-page-model');
    const planner=vi.fn(async()=>{const args=decisions.shift();return args?{tool:'view_control',args:JSON.stringify(args),text:''}:{tool:'final',args:'{}',text:'已核验配置上传。'};});
    const {runBrowserAgent}=await import('../../app/ai-agent/sdk-runner');
    const nav={path:'/Test',viewKey:'paired-auto',scope:()=> 'user-a',menus:[{path:'/Test',name:'配置验收'}],open:vi.fn(),captureSessionGuard:()=>async()=>{}};
    await runBrowserAgent({history:[{role:'User',content:'将编辑数量默认值设为0并上传配置'}],connection:{adapter:codexPageModel(planner),redact:value=>value},superAdmin:true,control:{authorization,mode:'fast',navigation:()=>nav},onProgress:vi.fn()});
    expect(f.save).toHaveBeenCalledOnce(); expect(confirm).not.toHaveBeenCalled();
    expect(f.session.inspect().summary).toContain('保存目标回读一致');
  } finally { authorization.finish(); f.wrapper.unmount(); sessionStorage.clear(); }
});
