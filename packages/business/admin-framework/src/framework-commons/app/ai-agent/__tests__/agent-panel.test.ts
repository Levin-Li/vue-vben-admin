import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import AgentPanel from '../agent-panel.vue';

const mocks = vi.hoisted(() => ({
  loadProviders: vi.fn(),
  runTurn: vi.fn(),
  configuration: vi.fn(),
}));

// 会话单测在本地渲染插槽，真实宿主的收展与定位另测。
vi.mock('../agent-floating-window.vue', () => ({
  default: { inheritAttrs: false, template: '<slot />' },
}));

vi.mock('../chat', () => ({
  getAgentConfigurationComponent: mocks.configuration,
  loadAgentProviders: mocks.loadProviders,
  runAgentTurn: mocks.runTurn,
}));

beforeEach(() => {
  mocks.loadProviders.mockReset();
  mocks.runTurn.mockReset();
  mocks.configuration.mockReset();
  mocks.loadProviders.mockResolvedValue([
    {
      providerCode: 'deepseek',
      providerName: 'DeepSeek',
      defaultModelAlias: 'default',
      modelAliases: [{ alias: 'default', providerModelId: 'test-model' }],
    },
  ]);
  HTMLElement.prototype.scrollTo = vi.fn();
});

async function submit(wrapper: ReturnType<typeof mount>, content: string) {
  await wrapper.find('textarea').setValue(content);
  await wrapper.find('form').trigger('submit');
  await flushPromises();
}

const settings = defineComponent({
  emits: ['saved', 'close'],
  setup(_props, { emit }) {
    return () => h('button', { onClick: () => emit('saved') }, '保存模型');
  },
});

describe('网页AI助手状态', () => {
  it('总授权按用户保存，任务结束和停止后临时授权作废', async () => {
    localStorage.removeItem('admin.assistant.auto-authorization.v1:auto-user');
    let finish!: (value: unknown) => void;
    mocks.runTurn.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const nav = { path:'/reports', menus:[{path:'/reports',name:'报表'}], open:vi.fn() };
    const wrapper = mount(AgentPanel,{props:{accessToken:'auto-test',userId:'auto-user',navigation:nav}});
    await wrapper.get('.agent-launcher').trigger('click'); await flushPromises();
    const toggle = wrapper.get('input[aria-label="授权所有操作"]');
    expect((toggle.element as HTMLInputElement).checked).toBe(false);
    await toggle.setValue(true);
    expect(localStorage.getItem('admin.assistant.auto-authorization.v1:auto-user')).toBe('true');
    await submit(wrapper,'配置当前报表');
    const task = mocks.runTurn.mock.calls[0]![9].authorization;
    expect(task.automatic('ReportDefinition','字段与统计')).toBe(true);
    await toggle.setValue(false);
    expect(task.automatic('ReportDefinition','字段与统计')).toBe(false);
    await wrapper.get('.task-authorization').trigger('click');
    expect(task.automatic('ReportDefinition','字段与统计')).toBe(true);
    await wrapper.get('button[aria-label="停止当前任务"]').trigger('click');
    expect(task.automatic('ReportDefinition','字段与统计')).toBe(false);
    finish({message:{role:'Assistant',content:'已停止'}}); await flushPromises();
    await wrapper.setProps({userId:'other-auto-user'});
    expect((toggle.element as HTMLInputElement).checked).toBe(false);
    wrapper.unmount();
  });
  it('无模型时显示配置入口并拒绝发送', async () => {
    mocks.configuration.mockReturnValue(settings);
    mocks.loadProviders.mockResolvedValue([]);
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'empty', userId: 'empty' },
    });
    await wrapper.get('.agent-launcher').trigger('click');
    await flushPromises();
    const hint = wrapper.get('.model-warning');
    expect(hint.text()).toContain('暂无可用模型');
    await submit(wrapper, '你好');
    expect(mocks.runTurn).not.toHaveBeenCalled();
    await hint.trigger('click');
    expect(wrapper.text()).toContain('保存模型');
    wrapper.unmount();
  });
  it('取消选择后提示并阻止发送，重新选择后恢复', async () => {
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'choose', userId: 'choose' },
    });
    await wrapper.get('.agent-launcher').trigger('click');
    await flushPromises();
    const pick = wrapper.get('select[aria-label="选择模型"]');
    await pick.setValue('');
    const hint = wrapper.get('.model-warning');
    expect(hint.text()).toContain('尚未选择模型');
    await submit(wrapper, '你好');
    expect(mocks.runTurn).not.toHaveBeenCalled();
    await hint.trigger('click');
    expect(wrapper.get('.model-trigger').attributes('aria-expanded')).toBe(
      'true',
    );
    await pick.setValue(JSON.stringify(['deepseek', 'default', 'test-model']));
    expect(wrapper.find('.model-warning').exists()).toBe(false);
    wrapper.unmount();
  });
  it('打开配置窗口并在保存后刷新模型目录', async () => {
    mocks.configuration.mockReturnValue(settings);
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token-a', userId: 'user-a' },
    });
    await flushPromises();
    await wrapper.get('.agent-launcher').trigger('click');
    await wrapper
      .findAll('button')
      .find((button) => button.attributes('aria-label') === '模型配置')
      ?.trigger('click');
    await flushPromises();
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '保存模型')
      ?.trigger('click');
    await flushPromises();
    expect(mocks.loadProviders).toHaveBeenCalledTimes(2);
  });
  it('刷新后已选供应商失效时不自动切换到其他供应商', async () => {
    mocks.configuration.mockReturnValue(settings);
    mocks.loadProviders
      .mockResolvedValueOnce([
        {
          providerCode: 'openai',
          providerName: 'OpenAI',
          defaultModelAlias: 'default',
          modelAliases: [{ alias: 'default', providerModelId: 'test-model' }],
        },
      ])
      .mockResolvedValueOnce([
        {
          providerCode: 'deepseek',
          providerName: 'DeepSeek',
          defaultModelAlias: 'default',
          modelAliases: [{ alias: 'default', providerModelId: 'test-model' }],
        },
      ]);
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token-a', userId: 'user-a' },
    });
    await flushPromises();
    await wrapper.get('.agent-launcher').trigger('click');
    await wrapper
      .findAll('button')
      .find((button) => button.attributes('aria-label') === '模型配置')
      ?.trigger('click');
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '保存模型')
      ?.trigger('click');
    await flushPromises();
    expect(
      (
        wrapper.get('select[aria-label="选择模型"]')
          .element as HTMLSelectElement
      ).value,
    ).toBe(JSON.stringify(['openai', 'default', 'test-model']));
    expect(wrapper.text()).toContain('所选模型在当前范围不可用');
    await wrapper.get('textarea').setValue('你好');
    expect(
      wrapper.get('button[type="submit"]').attributes('disabled'),
    ).toBeDefined();
  });
  it('执行中可用回车或按钮调整同一个任务，停止后不再收到补充', async () => {
    let finish!: (value: unknown) => void;
    mocks.runTurn.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token-a', userId: 'user-a' },
    });
    await flushPromises();
    await wrapper.get('.agent-launcher').trigger('click');
    await wrapper.get('textarea').setValue('查本周');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    const control = mocks.runTurn.mock.calls[0]![9];
    await wrapper.get('textarea').setValue('改成上周');
    await wrapper.get('textarea').trigger('keydown', { key: 'Enter' });
    await wrapper.get('textarea').setValue('只看总数');
    await wrapper.get('button[aria-label="发送调整"]').trigger('click');
    await flushPromises();
    expect(control.takeAdjustments()).toEqual(['改成上周', '只看总数']);
    expect(control.takeAdjustments()).toEqual([]);
    expect(mocks.runTurn).toHaveBeenCalledOnce();
    await wrapper.get('textarea').setValue('再查前一天');
    await wrapper.get('form').trigger('submit');
    await wrapper.get('button[aria-label="停止当前任务"]').trigger('click');
    expect(control.takeAdjustments()).toEqual([]);
    finish({ message: { role: 'Assistant', content: '任务已停止' } });
    await flushPromises();
    wrapper.unmount();
  });
  it('流式内容在完成前展示，结束后只保留最终消息', async () => {
    let finish!: (value: unknown) => void;
    mocks.runTurn.mockImplementation(
      (
        _history,
        _path,
        _admin,
        _provider,
        _progress,
        _signal,
        _trace,
        onText,
      ) => {
        onText('正在回答');
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    );
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token-a', userId: 'user-a' },
    });
    await flushPromises();
    await wrapper.find('.agent-launcher').trigger('click');
    await wrapper.find('textarea').setValue('你好');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.text()).toContain('正在回答');
    finish({ message: { role: 'Assistant', content: '完整回答' } });
    await flushPromises();
    expect(wrapper.text()).not.toContain('正在回答');
    expect(wrapper.text()).toContain('完整回答');
  });
  it('无可用网页模型时提示配置入口并保留未发送草稿', async () => {
    mocks.loadProviders.mockResolvedValue([]);
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token-a', userId: 'user-a' },
    });
    await flushPromises();
    await wrapper.find('.agent-launcher').trigger('click');
    await flushPromises();
    await submit(wrapper, '你好');
    expect(wrapper.text()).toContain('AI 助手模型配置');
    expect(
      wrapper.find('button[type="submit"]').attributes('disabled'),
    ).toBeDefined();
    expect(
      (wrapper.find('textarea').element as HTMLTextAreaElement).value,
    ).toBe('你好');
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });
  it('入口、标题、助手发言和无障碍标签统一为AI助手', async () => {
    mocks.runTurn.mockResolvedValue({
      message: { role: 'Assistant', content: '测试回复' },
    });
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token-a', userId: 'user-a' },
    });
    await flushPromises();
    expect(wrapper.find('.agent-launcher').text()).toBe('AI助手');
    expect(wrapper.find('.agent-launcher').attributes('aria-label')).toBe(
      '展开AI助手',
    );
    await wrapper.find('.agent-launcher').trigger('click');
    expect(wrapper.find('section').attributes('aria-label')).toBe('AI助手');
    expect(wrapper.find('strong').text()).toBe('AI助手');
    await submit(wrapper, '你好');
    expect(wrapper.find('.from-agent .agent-speaker').text()).toBe('AI助手');
    expect(wrapper.text()).not.toContain('系统 AI');
  });
  it('等待确认时发送其他要求会撤销旧审批并继续会话', async () => {
    const reject = vi.fn();
    const approve = vi.fn();
    mocks.runTurn
      .mockResolvedValueOnce({
        message: { role: 'Assistant', content: '草稿预览' },
        reject,
        approve,
        pendingWrite: { description: '草稿', source: '报表', recheck: vi.fn() },
      })
      .mockResolvedValueOnce({
        message: { role: 'Assistant', content: '按新要求预览' },
      });
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token-a', userId: 'user-a' },
    });
    await flushPromises();
    await wrapper.find('.agent-launcher').trigger('click');
    await submit(wrapper, '做一张报表');
    await submit(wrapper, '按天和IP来汇总');
    expect(reject).toHaveBeenCalledOnce();
    expect(approve).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('按新要求预览');
    wrapper.unmount();
  });
  it('写入结果不确定时保留复查状态且绝不重复提交', async () => {
    const execute = vi.fn().mockRejectedValue(new Error('核验连接中断'));
    const recheck = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    mocks.runTurn.mockResolvedValue({
      message: { role: 'Assistant', content: '队列启停预览' },
      approve: execute,
      pendingWrite: {
        description: '队列启停',
        source: '队列接口',
        execute,
        recheck,
      },
    });
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token-a', userId: 'user-a', scopeKey: 'scope-a' },
    });
    await flushPromises();
    await wrapper.find('.agent-launcher').trigger('click');
    await submit(wrapper, '停用队列 q1');
    await submit(wrapper, '确认');
    expect(execute).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('不会重复提交');

    await submit(wrapper, '确认');
    expect(execute).toHaveBeenCalledTimes(1);
    await submit(wrapper, '复查');
    expect(recheck).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('仍不确定');
    await submit(wrapper, '复查');
    expect(recheck).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('当前状态已达到目标');
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('租户或域范围变化后清除旧供应商并自动选择新范围可用项', async () => {
    mocks.loadProviders
      .mockResolvedValueOnce([
        {
          providerCode: 'a',
          providerName: 'A',
          defaultModelAlias: 'default',
          modelAliases: [{ alias: 'default', providerModelId: 'test-model' }],
        },
        {
          providerCode: 'b',
          providerName: 'B',
          defaultModelAlias: 'default',
          modelAliases: [{ alias: 'default', providerModelId: 'test-model' }],
        },
      ])
      .mockResolvedValueOnce([
        {
          providerCode: 'c',
          providerName: 'C',
          defaultModelAlias: 'default',
          modelAliases: [{ alias: 'default', providerModelId: 'test-model' }],
        },
      ]);
    const wrapper = mount(AgentPanel, {
      props: {
        accessToken: 'token-a',
        userId: 'user-a',
        scopeKey: 'tenant-1:domain-1',
      },
    });
    await flushPromises();
    await wrapper.find('.agent-launcher').trigger('click');
    const selector = wrapper.find('select');
    expect((selector.element as HTMLSelectElement).value).toBe(
      JSON.stringify(['a', 'default', 'test-model']),
    );
    await selector.setValue(JSON.stringify(['b', 'default', 'test-model']));
    const previousSignal = mocks.loadProviders.mock
      .calls[0]?.[0] as AbortSignal;
    expect(previousSignal.aborted).toBe(false);
    await wrapper.setProps({ scopeKey: 'tenant-2:domain-2' });
    expect(previousSignal.aborted).toBe(true);
    await flushPromises();
    expect(mocks.loadProviders).toHaveBeenCalledTimes(2);
    await wrapper.find('.agent-launcher').trigger('click');
    expect((wrapper.find('select').element as HTMLSelectElement).value).toBe(
      JSON.stringify(['c', 'default', 'test-model']),
    );
    expect(wrapper.text()).not.toContain('B');
  });

  it('同租户切换组织会废止旧组织的待确认写入', async () => {
    const execute = vi.fn();
    mocks.runTurn
      .mockResolvedValueOnce({
        message: { role: 'Assistant', content: '旧组织队列预览' },
        pendingWrite: {
          description: '旧组织队列',
          source: '队列接口',
          execute,
          recheck: vi.fn(),
        },
      })
      .mockResolvedValueOnce({
        message: { role: 'Assistant', content: '没有待确认操作' },
      });
    const wrapper = mount(AgentPanel, {
      props: {
        accessToken: 'token-a',
        userId: 'user-a',
        scopeKey: 'tenant-1:org-1:domain-1',
      },
    });
    await flushPromises();
    await wrapper.find('.agent-launcher').trigger('click');
    await submit(wrapper, '停用旧组织队列');
    expect(wrapper.text()).toContain('旧组织队列预览');

    await wrapper.setProps({ scopeKey: 'tenant-1:org-2:domain-1' });
    await flushPromises();
    expect(wrapper.find('.agent-launcher').exists()).toBe(true);
    await wrapper.find('.agent-launcher').trigger('click');
    expect(wrapper.text()).not.toContain('旧组织队列预览');
    await submit(wrapper, '确认');
    expect(execute).not.toHaveBeenCalled();
    expect(mocks.runTurn).toHaveBeenCalledTimes(2);
  });
  it('连续相同成功记录折叠，页面和详情变化或失败独立显示', async () => {
    mocks.runTurn.mockImplementationOnce(async (...args) => {
      const emit = (
        id: number,
        source = '业务管理 · 保存',
        status = 'completed',
        detail = '版本已读回',
      ) => args[6]({ id, source, skill: 'page.operation', status, detail });
      emit(1);
      emit(2);
      emit(3);
      emit(4, '组织 · 保存');
      emit(5, undefined, 'failed');
      emit(6, undefined, 'failed');
      emit(7);
      emit(8, undefined, 'completed', '另一次变更');
      return { message: { role: 'Assistant', content: '检查结束' } };
    });
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token', userId: 'trace-isolated' },
    });
    await flushPromises();
    await wrapper.find('.agent-launcher').trigger('click');
    await submit(wrapper, '查看业务');
    expect(wrapper.findAll('.agent-step')).toHaveLength(6);
    const step = wrapper.get('.agent-step');
    expect(step.get('summary').text()).toContain('×3');
    expect(step.get('summary').text()).toContain('业务管理 · 保存');
    expect(step.attributes('open')).toBeUndefined();
    await step.get('summary').trigger('click');
    expect(step.findAll('li')).toHaveLength(3);
    expect(wrapper.findAll('.agent-step[data-state="failed"]')).toHaveLength(2);
    wrapper.unmount();
  });

  it('进度跟随本轮消息，下一轮保留之前的结果且不重复记录', async () => {
    mocks.runTurn
      .mockImplementationOnce(async (...args) => {
        args[9].plan(['读取数据', '汇总']);
        const step = {
          id: 1,
          skill: 'page.operation',
          source: '授权目录',
        };
        args[6]({ ...step, status: 'running' });
        args[6]({ ...step, status: 'completed', count: 4 });
        return { message: { role: 'Assistant', content: '完成汇总' } };
      })
      .mockResolvedValueOnce({
        message: { role: 'Assistant', content: '下一轮完成' },
      });
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token', userId: 'u1' },
    });
    await flushPromises();
    await wrapper.find('.agent-launcher').trigger('click');
    await submit(wrapper, '开始汇总');
    await submit(wrapper, '再来一次');
    const log = wrapper.get('.agent-messages');
    expect(log.findAll('.agent-step')).toHaveLength(1);
    expect(log.text()).toMatch(
      /开始汇总.*授权目录.*已完成.*完成汇总.*再来一次.*下一轮完成/s,
    );
    expect(log.text()).not.toContain('执行中');
    expect(wrapper.find('.agent-traces').exists()).toBe(false);
  });

  it('确认核验成功后继续原任务并保留执行记录', async () => {
    const resume = vi.fn(async (_signal, onTrace) => {
      onTrace({
        id: 1,
        skill: 'customer.change',
        status: 'completed',
        source: '客户接口',
      });
      return {
        message: {
          role: 'Assistant',
          content: '客户已核验，继续分析完成',
          source: '客户接口',
        },
      };
    });
    mocks.runTurn.mockResolvedValueOnce({
      message: { role: 'Assistant', content: '客户修改预览' },
      approve: resume,
      pendingWrite: {
        description: '修改客户',
        source: '客户接口',
        execute: async () => '客户已核验',
        recheck: async () => true,
      },
    });
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token', userId: 'u1' },
    });
    await flushPromises();
    await wrapper.find('.agent-launcher').trigger('click');
    await submit(wrapper, '把客户分组设为VIP并分析');
    await submit(wrapper, '确认');
    expect(resume).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('客户已核验');
    expect(wrapper.text()).toContain('继续分析完成');
    expect(wrapper.text()).toContain('客户接口');
    expect(wrapper.text()).toContain('已完成');
  });

  it('停止按钮取消在途模型请求并保留停止说明', async () => {
    mocks.runTurn.mockImplementationOnce(
      async (_history, _path, _super, _provider, _progress, signal) =>
        new Promise((resolve) => {
          signal.addEventListener(
            'abort',
            () =>
              resolve({
                message: { role: 'Assistant', content: '已停止后续处理。' },
              }),
            { once: true },
          );
        }),
    );
    const wrapper = mount(AgentPanel, {
      props: { accessToken: 'token', userId: 'u1' },
    });
    await flushPromises();
    await wrapper.find('.agent-launcher').trigger('click');
    await wrapper.find('textarea').setValue('分析');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    const action = wrapper.get('.agent-compose button');
    expect(action.attributes('aria-label')).toBe('停止当前任务');
    expect(action.attributes('disabled')).toBeUndefined();
    expect(wrapper.findAll('.agent-stop')).toHaveLength(1);
    await action.trigger('click');
    await flushPromises();
    expect((mocks.runTurn.mock.calls[0]?.[5] as AbortSignal).aborted).toBe(
      true,
    );
    expect(wrapper.text()).toContain('已停止后续处理');
    expect(wrapper.get('.agent-compose button').attributes('aria-label')).toBe(
      '发送',
    );
  });
});

it('从会话更多菜单重命名，模型选择保持按需展开', async () => {
  mocks.runTurn.mockResolvedValue({
    message: { role: 'Assistant', content: '简短摘要' },
  });
  const wrapper = mount(AgentPanel, {
    attachTo: document.body,
    props: { accessToken: 'local-test', userId: 'tester' },
  });
  await flushPromises();
  await wrapper.get('.agent-launcher').trigger('click');
  expect(wrapper.get('.model-options').isVisible()).toBe(false);
  await wrapper.get('[aria-label="模型与连接"]').trigger('click');
  expect(wrapper.get('.model-options').isVisible()).toBe(true);
  await submit(wrapper, '布局验收');
  expect(wrapper.get('.model-options').isVisible()).toBe(false);
  await wrapper.get('[aria-label="会话列表"]').trigger('click');
  expect(wrapper.get('.session-list').classes()).toContain('revealed');
  expect(wrapper.get('.thread.active small').text()).toBe('简短摘要');
  expect(wrapper.find('.thread-options').exists()).toBe(false);
  await wrapper.get('.thread-more').trigger('click');
  await wrapper
    .get('.thread-options')
    .findAll('button')
    .find((button) => button.text() === '重命名')!
    .trigger('click');
  await wrapper.get('[aria-label="会话名称"]').setValue('新标题');
  await wrapper.get('[aria-label="会话名称"]').trigger('keydown.enter');
  expect(wrapper.get('.thread-title').text()).toBe('新标题');
  await wrapper.get('[aria-label="关闭会话列表"]').trigger('click');
  expect(wrapper.get('.session-list').classes()).not.toContain('revealed');
  wrapper.unmount();
});

it('供应商分组搜索和切换，同一会话保留上下文，新会话沿用，旧会话恢复原选择', async () => {
  const directory = ['deepseek', 'openai'].map((providerCode) => ({
    providerCode,
    providerName: providerCode,
    defaultModelAlias: '日常',
    modelAliases: [
      { alias: '深度', providerModelId: providerCode + '-pro' },
      { alias: '日常', providerModelId: providerCode + '-fast' },
    ],
  }));
  mocks.loadProviders.mockResolvedValue(directory);
  mocks.runTurn.mockResolvedValue({
    message: { role: 'Assistant', content: '已收到' },
  });
  const wrapper = mount(AgentPanel, {
    attachTo: document.body,
    props: { userId: 'scope-a', accessToken: 'local' },
  });
  await flushPromises();
  await wrapper.get('.agent-launcher').trigger('click');
  const pick = wrapper.get('select[aria-label="选择模型"]');
  expect(pick.findAll('optgroup')).toHaveLength(3);
  expect(wrapper.get('.model-trigger').text()).toContain('日常');
  await wrapper.get('[aria-label="搜索模型"]').setValue('deepseek-PRO');
  expect(pick.findAll('option')).toHaveLength(1);
  await pick.setValue(JSON.stringify(['deepseek', '深度', 'deepseek-pro']));
  await submit(wrapper, '会话一');
  expect(mocks.runTurn.mock.calls.at(-1)?.[9].choice).toMatchObject({
    modelId: 'deepseek-pro',
  });
  await pick.setValue(JSON.stringify(['openai', '深度', 'openai-pro']));
  expect(wrapper.text()).toContain('已收到');
  await submit(wrapper, '继续');
  expect(mocks.runTurn.mock.calls.at(-1)?.[0]).toHaveLength(4);
  await wrapper.get('[aria-label="新建会话"]').trigger('click');
  await submit(wrapper, '会话二');
  expect(mocks.runTurn.mock.calls.at(-1)?.[9].choice).toMatchObject({
    modelId: 'openai-pro',
  });
  await pick.setValue(JSON.stringify(['deepseek', '日常', 'deepseek-fast']));
  await wrapper.get('[aria-label="会话一"]').trigger('click');
  expect((pick.element as HTMLSelectElement).value).toBe(
    JSON.stringify(['openai', '深度', 'openai-pro']),
  );
  expect(wrapper.get('.agent-messages').text()).not.toContain('会话二');
  wrapper.unmount();
});

it('页面辅助按菜单权限切换提示，关闭后取消授权', async () => {
  const path = '/clob/V1/Customer';
  const navigation = { path, menus: [{ path, name: '客户' }], open: vi.fn() };
  const view = mount(AgentPanel, {
    props: { navigation, userId: 'mode-test' },
  });
  await view.get('.agent-launcher').trigger('click');

  const mode = () => view.get<HTMLSelectElement>('[aria-label="界面操作模式"]');
  expect(mode().element.value).toBe('fast');
  await mode().setValue('human');
  await view.setProps({ userId: 'another' });
  await view.get('.agent-launcher').trigger('click');
  expect(mode().element.value).toBe('fast');
  await view.setProps({ userId: 'mode-test' });
  await view.get('.agent-launcher').trigger('click');
  expect(mode().element.value).toBe('human');
  await mode().setValue('fast');
  const toggle = view.get('.page-toggle');
  expect(toggle.text()).toContain('正在协助操作 · 客户');
  const work = {
    ...navigation,
    path: '/work',
    resolve: (id: string) => ({
      path: id,
      resource: 'customers',
      title: id === path ? '客户' : '客户设计',
      hidden: id !== path,
    }),
  };
  await view.setProps({ navigation: work });
  expect(toggle.text()).toContain('正在协助操作 · 客户设计');
  await view.setProps({ navigation: { ...work, menus: [] } });
  expect(toggle.text()).toContain('当前页面暂不支持');
  await toggle.get('input').setValue(false);
  expect(toggle.text()).toContain('允许 AI 操作页面');
  view.unmount();
});

it('独立窗口被拦截时不丢失输入', async () => {
  const popup = vi.spyOn(window, 'open').mockReturnValue(null);
  try {
    const view = mount(AgentPanel);
    await view.get('.agent-launcher').trigger('click');
    await view.get('textarea').setValue('待发送');
    await view.get('[aria-label="独立窗口"]').trigger('click');
    expect(view.text()).toContain('允许弹出窗口');
    expect(view.get('textarea').element.value).toBe('待发送');
    view.unmount();
  } finally {
    popup.mockRestore();
  }
});

it('嵌入和退出通知菜单，收起后回到悬浮模式并保留草稿', async () => {
  vi.stubGlobal('innerWidth', 1440);
  const view = mount(AgentPanel);
  try {
    await view.get('.agent-launcher').trigger('click');
    await view.get('textarea').setValue('尚未提交');
    await view.get('[aria-label="嵌入左侧"]').trigger('click');
    expect(view.emitted('dock')).toEqual([[true]]);
    await view.get('[aria-label="收起AI助手"]').trigger('click');
    expect(view.emitted('dock')).toEqual([[true], [false]]);
    await view.get('.agent-launcher').trigger('click');
    expect(view.get('textarea').element.value).toBe('尚未提交');
    expect(view.find('.docked').exists()).toBe(false);
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

it('退出会话清理独立窗口', async () => {
  const child = window.open();
  if (!child) throw new Error('测试窗口不可用');
  const popup = vi.spyOn(window, 'open').mockReturnValue(child);
  const close = vi.spyOn(child, 'close');
  const view = mount(AgentPanel);
  try {
    await view.get('.agent-launcher').trigger('click');
    await view.get('[aria-label="独立窗口"]').trigger('click');
    view.vm.clearConversation();
    expect(close).toHaveBeenCalledOnce();
  } finally {
    view.unmount();
    close.mockRestore();
    popup.mockRestore();
  }
});

it('无模型时只放行已授权的纯导航，按钮和回车共用判断', async () => {
  mocks.loadProviders.mockResolvedValue([]);
  mocks.runTurn.mockResolvedValue({
    message: { role: 'Assistant', content: '已打开' },
  });
  const navigation = {
    path: '/home',
    menus: [{ path: '/help', name: '文档中心' }],
    open: vi.fn(),
  };
  const wrapper = mount(AgentPanel, {
    props: { accessToken: 'test', userId: 'local-nav', navigation },
  });
  await wrapper.get('.agent-launcher').trigger('click');
  await flushPromises();
  const input = wrapper.get('textarea');
  const disabled = () =>
    wrapper.get('button[type="submit"]').attributes('disabled') !== undefined;
  await input.setValue('打开文档中心');
  expect(disabled()).toBe(false);
  await input.trigger('keydown.enter');
  await flushPromises();
  expect(mocks.runTurn).toHaveBeenCalledOnce();
  expect(mocks.runTurn.mock.calls[0]![9].navigationOnly).toBe(true);
  await input.setValue('普通问题');
  expect(disabled()).toBe(true);
  await input.setValue('打开文档中心');
  await wrapper.get('.page-toggle input').setValue(false);
  expect(disabled()).toBe(true);
  wrapper.unmount();
});

it('私网 HTTP 表单提示明文风险，并拒绝将 API 路径当成网页连接地址', async () => {
  const fetcher = vi.fn(async () => Response.json({ version: 1 }));
  vi.stubGlobal('fetch', fetcher);
  const wrapper = mount(AgentPanel, {
    props: { userId: 'lan-form', accessToken: 'test' },
  });
  try {
    await wrapper.get('.agent-launcher').trigger('click');
    await flushPromises();
    await wrapper.get('[aria-label="模型与连接"]').trigger('click');
    await wrapper.get('select[aria-label="选择模型"]').setValue('local-codex');
    await flushPromises();
    await wrapper.get('[aria-label="连接地址"]').trigger('click');
    const input = wrapper.get('#connection-address');
    const target = 'http://192.168.1.5:17653';
    await input.setValue(target + '/v1');
    await wrapper.get('.local-address').trigger('submit');
    expect(wrapper.get('.address-help').text()).toContain('不含 /v1');
    await input.setValue(target);
    expect(wrapper.get('.address-help').text()).toContain('HTTP 明文传输');
    await input.setValue('https://192.168.1.5:17653');
    expect(wrapper.get('.address-help').text()).not.toContain('明文传输');
  } finally {
    wrapper.unmount();
    vi.unstubAllGlobals();
  }
});
