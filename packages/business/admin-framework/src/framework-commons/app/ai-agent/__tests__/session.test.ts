import { connection } from './native-fixture';
import { afterEach, expect, it, vi } from 'vitest';
import { ref } from 'vue';

import { runAgentTurn, type AgentMessage } from '../chat';
import {
  registerHistory,
  snapshotSession,
  useHistory,
  type Snapshot,
} from '../history';
import { pageTools, registerPage } from '../page';
import { registerAdminAgentSkills } from '../skills';

afterEach(() => {
  registerHistory();
  registerAdminAgentSkills('testSession', []);
});

it('恢复历史不持有操作、密钥、原始来源或预览确认权', () => {
  const data = snapshotSession({
    id: '1',
    title: '标题',
    pinned: false,
    messages: [
      { content: 'token=private', role: 'User' },
      {
        content: '敏感操作，如要执行，请输入“确认”',
        role: 'Assistant',
        action: { label: 'open', open: vi.fn() },
      },
    ],
    traces: [{ id: 1, skill: 'x', status: 'preview', source: 'private' }],
  });
  expect(JSON.stringify(data)).not.toMatch(/private|敏感操作|action|确认/);
  expect(data.traces[0]?.status).toBe('stopped');
});

it('任务开始即保存，完成覆盖中断提示，另一设备可搜索与恢复', async () => {
  let stored: Snapshot = { revision: '1', threads: [] };
  registerHistory(async (data) => {
    if (data) {
      expect(data.revision).toBe(stored.revision);
      stored = {
        revision: String(Number(stored.revision) + 1),
        threads: data.threads,
      };
    }
    return stored;
  });
  const messages = ref<AgentMessage[]>([]);
  const history = useHistory(messages, ref([]));
  await history.transfer(true);
  messages.value.push({ role: 'User', content: '查找客户' });
  await history.capture(true);
  expect(stored.threads[0]?.messages.at(-1)?.content).toContain('不会自动继续');
  messages.value.push({ role: 'Assistant', content: '结果样例' });
  await history.capture();
  const other = useHistory(ref([]), ref([]));
  await other.transfer(true);
  other.query.value = '样例';
  expect(other.filtered.value).toHaveLength(1);
  expect(other.current.value).toBe(history.current.value);
  expect(other.sessions.value[0]?.messages).toEqual(messages.value);
});
it('身份切换后丢弃迟到的同步响应', async () => {
  let resolve!: (value: Snapshot) => void;
  registerHistory(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const history = useHistory(ref([]), ref([]));
  const started = history.transfer(true);
  history.reset();
  resolve({
    revision: 'old',
    threads: [
      { id: 'a', title: '旧范围', messages: [], traces: [], pinned: false },
    ],
  });
  await started;
  expect(history.sessions.value).toEqual([]);
});
it('页面工具在共享撤销后拒绝，且不能访问隐藏菜单', async () => {
  const path = '/clob/V1/Customer';
  const act = vi.fn().mockResolvedValue('已查询');
  const detach = registerPage(path, '/Customer', {
    active: () => true,
    context: () => ({ count: 1 }),
    act,
  });
  try {
    const nav = { path, menus: [{ path }], open: vi.fn() };
    expect(
      pageTools(() => ({ ...nav, menus: [{ path, show: false }] }), '查询'),
    ).toBeUndefined();
    let enabled = true;
    const tools = pageTools(() => (enabled ? nav : undefined), '查询客户');
    await tools!.skill.execute!({ action: 'query' }, false);
    enabled = false;
    await expect(
      tools!.skill.execute!({ action: 'query' }, false),
    ).rejects.toThrow();
    expect(act).toHaveBeenCalledTimes(1);
  } finally {
    detach();
  }
});
it('计划后缺少必填参数主动追问，不调用接口', async () => {
  const execute = vi.fn();
  registerAdminAgentSkills('testSession', [
    {
      id: 'testSession.list',
      description: '查询',
      permission: 'list',
      maxRecords: 2,
      risk: 'read',
      execute,
      inputSchema: {
        required: ['name'],
        properties: { name: { type: 'string' } },
      },
    },
  ]);
  const plan = vi.fn();
  connection(
    [['find_tools', { query: 'testSession' }]],

    [['show_plan', { steps: ['查询', '汇总'] }]],
    [['testSession_list', {}]],
    '请提供 name',
  );
  const result = await runAgentTurn(
    [{ role: 'User', content: '查一下' }],
    '/',
    false,
    '',
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { plan },
  );
  expect(plan).toHaveBeenCalledWith(['查询', '汇总']);
  expect(result.message.content).toContain('name');
  expect(execute).not.toHaveBeenCalled();
});
it('暂停时取消阻止后续技能，已停止请求不提供自动重试', async () => {
  const controller = new AbortController();
  const retry = vi.fn();
  connection('模型答案');
  const checkpoint = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockImplementationOnce(async () => controller.abort());
  const result = await runAgentTurn(
    [{ role: 'User', content: '查询' }],
    '/',
    false,
    '',
    vi.fn(),
    controller.signal,
    undefined,
    undefined,
    undefined,
    { checkpoint, retry },
  );
  expect(result.message.content).toContain('已停止');
  expect(retry).not.toHaveBeenCalled();
});

it('网页和本机仅恢复同渠道的会话', async () => {
  const local = ref(false);
  const messages = ref<AgentMessage[]>([{ role: 'User', content: '网页' }]);
  const history = useHistory(messages, ref([]), local);
  await history.capture();
  const web = history.filtered.value[0];
  local.value = true;
  history.select();
  expect(history.filtered.value).toHaveLength(0);
  history.select(web);
  expect(messages.value).toEqual([]);
  messages.value.push({ role: 'User', content: '本机' });
  await history.capture();
  expect(history.filtered.value.map((s) => s.title)).toEqual(['本机']);
  local.value = false;
  expect(history.filtered.value.map((s) => s.title)).toEqual(['网页']);
});

it('会话改名和删除必须明确确认，取消或空白不修改', async () => {
  const history = useHistory(
    ref<AgentMessage[]>([{ role: 'User', content: '原名' }]),
    ref([]),
  );
  await history.capture();
  const id = history.current.value;
  history.manage(id, 'rename');
  history.editing.value!.title = ' ';
  history.confirm();
  expect(history.filtered.value[0]?.title).toBe('原名');
  history.editing.value!.title = '新标题';
  history.confirm();
  expect(history.filtered.value[0]?.title).toBe('新标题');
  history.manage(id, 'delete');
  history.cancel();
  history.confirm();
  expect(history.filtered.value).toHaveLength(1);
  history.manage(id, 'delete');
  history.confirm();
  expect(history.filtered.value).toHaveLength(0);
});

it('会话同步仅保存模型匹配标识并恢复，不携带配置秘密', async () => {
  let saved: Snapshot = { revision: '1', threads: [] };
  registerHistory(async (h) => (saved = h || saved));
  const choice = {
    providerCode: 'deepseek',
    alias: '新模型',
    modelId: 'new-model',
  };
  const original = useHistory(
    ref<AgentMessage[]>([{ role: 'User', content: '问题' }]),
    ref([]),
    ref(false),
    {
      read: () => ({
        ...choice,
        apiKey: 'hidden-value',
        baseUrl: 'private-url',
      }),
      restore: vi.fn(),
    },
  );
  await original.transfer(true);
  await original.capture();
  expect(JSON.stringify(saved)).not.toMatch(/hidden-value|private-url/);
  const restore = vi.fn();
  const other = useHistory(ref([]), ref([]), ref(false), {
    read: () => undefined,
    restore,
  });
  await other.transfer(true);
  expect(restore).toHaveBeenCalledWith(choice);
});

it('浏览器模式不访问服务器，恢复选中会话并隔离其他用户', async () => {
  const remote = vi.fn();
  registerHistory(remote);
  const open = async (key: string) => {
    const messages = ref<AgentMessage[]>([]);
    const local = ref(false);
    const history = useHistory(messages, ref([]), local, {
      read: () => undefined,
      restore: () => {},
      storageKey: () => key,
      preferenceKey: () => key + '-selected-' + local.value,
    });
    await history.transfer(true);
    return { history, messages, local };
  };
  const key = crypto.randomUUID();
  const { history, messages } = await open(key);
  messages.value.push({ role: 'User', content: '第一条' });
  await history.capture();
  const first = history.sessions.value[0]!;
  history.activate();
  messages.value.push({ role: 'User', content: '第二条' });
  await history.capture();
  history.activate(first);
  const restored = await open(key);
  expect(restored.messages.value[0]?.content).toBe('第一条');
  restored.local.value = true;
  restored.history.restore();
  expect(restored.messages.value).toEqual([]);
  expect((await open(key + '-other')).history.sessions.value).toEqual([]);
  expect(remote).not.toHaveBeenCalled();
  localStorage.removeItem(key);
  localStorage.removeItem(key + '-selected-false');
});

it('只核对非标准页的授权菜单导航，不提供页面记录和写入', async () => {
  const nav = {
    path: '/home',
    menus: [{ path: '/stats', name: '监控' }],
    open: async (path: string) => {
      nav.path = path;
    },
    resolveView: (path: string) => ({ path, title: '监控' }),
    captureSessionGuard: () => async () => {},
  };
  const tools = pageTools(() => nav, '打开监控')!;
  const result = await tools.skill.execute!(
    { action: 'open', target: '监控' },
    false,
  );
  expect(result.data).toEqual({ opened: '监控', navigationOnly: true });
  expect(tools.commit).toBeUndefined();
});
