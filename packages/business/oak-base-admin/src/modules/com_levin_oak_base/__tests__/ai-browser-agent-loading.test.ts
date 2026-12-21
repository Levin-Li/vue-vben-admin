import { expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ loaded: 0, get: vi.fn() }));
vi.mock('../api/user-personal-setting-service', () => ({
  userPersonalSettingService: { list: state.get, create: state.get },
}));
vi.mock('@levin/oak-base-admin/ai-sdk-browser', async (importOriginal) => {
  state.loaded += 1;
  return importOriginal();
});

it('基础入口、供应商目录和无效配置不加载模型SDK', async () => {
  const { oakBrowserAgentTransport } =
    await import('../api/ai-browser-agent-service');
  expect(state.loaded).toBe(0);
  state.get.mockResolvedValue({ items: [] });
  expect(await oakBrowserAgentTransport.listProviders()).toEqual([]);
  await expect(oakBrowserAgentTransport.chat([], 'deepseek')).rejects.toThrow(
    'AI 助手设置',
  );
  expect(state.loaded).toBe(0);
});

it('同步个人会话不下载模型客户端也不指定归属', async () => {
  const { oakBrowserAgentTransport } =
    await import('../api/ai-browser-agent-service');
  const history = { revision: 'v1', threads: [] };
  state.get.mockResolvedValue(history.revision);
  const signal = new AbortController().signal;
  expect(await oakBrowserAgentTransport.history!(history, signal)).toEqual(
    history,
  );
  expect(state.get).toHaveBeenLastCalledWith(
    {
      code: 'web-agent.history',
      categoryName: 'Web Agent',
      valueType: 'Json',
      valueContent: JSON.stringify(history),
    },
    { signal, __silentError: true, __sensitiveResponse: true },
  );
  expect(state.loaded).toBe(0);
});
