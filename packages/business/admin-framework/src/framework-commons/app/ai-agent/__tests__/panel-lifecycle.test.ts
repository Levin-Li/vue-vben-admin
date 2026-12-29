import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AgentPanel from '../agent-panel.vue';

const { turn } = vi.hoisted(() => ({ turn: vi.fn() }));
vi.mock('../agent-floating-window.vue', () => ({
  default: { inheritAttrs: false, template: '<slot />' },
}));
vi.mock('../chat', () => ({
  runAgentTurn: turn,
  getAgentConfigurationComponent: () => undefined,
  loadAgentProviders: async () => [
    {
      providerCode: 'offline',
      providerName: '模拟通道',
      defaultModelAlias: 'default',
      modelAliases: [{ alias: 'default', providerModelId: 'local' }],
    },
  ],
}));

const create = () =>
  mount(AgentPanel, {
    props: { userId: 'lifecycle', accessToken: 'local', initiallyOpen: true },
  });
let panel: ReturnType<typeof create>;
beforeEach(async () => {
  turn.mockReset();
  localStorage.clear();
  HTMLElement.prototype.scrollTo = vi.fn();
  panel = create();
  await flushPromises();
});
afterEach(() => panel.unmount());

async function send(value: string) {
  await panel.get('textarea').setValue(value);
  await panel.get('form').trigger('submit');
  await flushPromises();
}
async function stop() {
  await panel.get('button[aria-label="停止当前任务"]').trigger('click');
  await flushPromises();
}
const message = (content: string) => ({
  message: { role: 'Assistant', content },
});

it('先锁定任务，再通知取消；忽略迟到的完成、计划、文本和审批', async () => {
  const stale = Promise.withResolvers<any>();
  const reject = vi.fn();
  turn.mockReturnValueOnce(stale.promise);
  await send('查看站点');
  const [, , , , progress, signal, trace, stream, , control] =
    turn.mock.calls[0]!;
  let locked = false;
  signal.addEventListener('abort', () => {
    locked = control.isStopped?.();
  });
  await stop();
  expect(locked).toBe(true);
  progress('迟到进度');
  trace({ skill: 'check', id: 1, status: 'completed', source: '迟到动作' });
  stream('迟到消息');
  control.plan(['迟到计划']);
  control.retry();
  stale.resolve({
    ...message('迟到成功'),
    reject,
    pendingWrite: { description: '迟到审批', source: '旧任务' },
  });
  await flushPromises();
  expect(reject).toHaveBeenCalledOnce();
  expect(panel.text()).toContain('已停止');
  expect(panel.text()).not.toMatch(
    /迟到成功|迟到进度|迟到消息|迟到动作|迟到计划|重试只读任务/,
  );
  expect(panel.find('.inline-actions').exists()).toBe(false);
  turn.mockResolvedValueOnce(message('新任务正常'));
  await send('新任务');
  expect(panel.text()).toContain('新任务正常');
  expect(control.isStopped()).toBe(true);
  expect(turn.mock.calls[1]![5].aborted).toBe(false);
});

it('等待人工批准时停止，晚到的同意不会提交也不会恢复旧审批', async () => {
  const consent = Promise.withResolvers<boolean>();
  const approve = vi.fn(),
    reject = vi.fn();
  turn.mockResolvedValueOnce({
    ...message('预览'),
    approve,
    reject,
    pendingWrite: {
      description: '等待确认',
      source: '模拟',
      confirmRemoval: () => consent.promise,
    },
  });
  await send('操作');
  await send('确认');
  await stop();
  consent.resolve(true);
  await flushPromises();
  expect(approve).not.toHaveBeenCalled();
  expect(reject).toHaveBeenCalledOnce();
  expect(panel.find('.inline-actions').exists()).toBe(false);
});

it('已发出的审批停止后不能重放，只能单独只读复查', async () => {
  const delayed = Promise.withResolvers<any>();
  const approve = vi.fn(() => delayed.promise);
  const recheck = vi.fn(async () => true);
  turn.mockResolvedValueOnce({
    ...message('预览'),
    approve,
    pendingWrite: { description: '已派发', source: '模拟', recheck },
  });
  await send('操作');
  const control = turn.mock.calls[0]![9];
  await send('确认');
  await stop();
  delayed.resolve(message('已完全成功'));
  await flushPromises();
  expect(control.isStopped()).toBe(true);
  expect(panel.text()).not.toContain('已完全成功');
  expect(panel.text()).toContain('复查');
  await send('确认');
  expect(approve).toHaveBeenCalledOnce();
  await send('复查');
  expect(recheck).toHaveBeenCalledOnce();
  expect(panel.text()).toContain('当前状态已达到目标');
  expect(control.isStopped()).toBe(true);
});

it('复查等待期间停止，迟到结果保留未知状态', async () => {
  const check = Promise.withResolvers<boolean>();
  turn.mockResolvedValueOnce({
    ...message('预览'),
    approve: async () => {
      throw Error('中断');
    },
    pendingWrite: {
      description: '已派发',
      source: '模拟',
      recheck: () => check.promise,
    },
  });
  await send('操作');
  await send('确认');
  await send('复查');
  await stop();
  check.resolve(true);
  await flushPromises();
  expect(panel.text()).not.toContain('当前状态已达到目标');
  expect(panel.text()).toContain('复查');
});

it('本轮诊断只显示白名单，不展示未知错误和业务原文', async () => {
  turn.mockImplementationOnce(async (...args: any[]) => {
    args[9].measure({
      kind: 'diagnostic',
      stage: 'budget',
      code: 'over_limit',
      beforeBytes: 140000,
      afterBytes: 131000,
      detail: '不可显示原文',
    });
    args[9].measure({
      kind: 'diagnostic',
      stage: 'internal',
      code: '机密错误',
    });
    return message('本轮结束');
  });
  await send('查看');
  const details = panel.get('details[data-agent-exclude="cost"]');
  expect(details.text()).toContain('请求超限');
  expect(details.text()).not.toMatch(/不可显示原文|机密错误/);
});

it('切换新任务后，旧回执与重试入口不能覆盖新消息', async () => {
  const old = Promise.withResolvers<any>();
  turn
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce(message('新任务成功'));
  await send('原任务');
  const oldControl = turn.mock.calls[0]![9];
  await stop();
  await send('新任务');
  oldControl.retry();
  oldControl.measure({
    kind: 'diagnostic',
    stage: 'budget',
    code: 'over_limit',
  });
  old.resolve(message('旧任务成功'));
  await flushPromises();
  expect(panel.text()).toContain('新任务成功');
  expect(panel.text()).not.toMatch(/旧任务成功|重试只读任务|请求超限/);
});

it('连接尚未完成时停止，迟到的连接不会启动 Runner', async () => {
  const chat = await vi.importActual<typeof import('../chat')>('../chat');
  const connecting = Promise.withResolvers<any>();
  const connect = vi.fn(() => connecting.promise);
  let stopped = false;
  chat.registerAdminAgentModelTransport({
    connect,
    listProviders: async () => [],
    chat: vi.fn(),
  });
  const result = chat.runAgentTurn(
    [{ role: 'User', content: '查看' }],
    '/demo',
    false,
    'local',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { isStopped: () => stopped },
  );
  expect(connect).toHaveBeenCalledOnce();
  stopped = true;
  connecting.resolve({});
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
});

it('等待菜单复核期间锁定任务，不能在授权检查结束后再打开页面', async () => {
  const chat = await vi.importActual<typeof import('../chat')>('../chat');
  let stopped = false;
  const open = vi.fn();
  const pending = chat.runAgentTurn(
    [{ role: 'User', content: '打开首页' }],
    '/demo',
    false,
    'local',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    {
      isStopped: () => stopped,
      navigationOnly: true,
      navigation: () => ({
        home: '/home',
        path: '/demo',
        menus: [],
        open,
        captureSessionGuard: () => async () => {
          stopped = true;
        },
      }),
    },
  );
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(open).not.toHaveBeenCalled();
});
