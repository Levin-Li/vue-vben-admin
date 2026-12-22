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

it('个人会话只在浏览器保存，不注册旧的服务器历史同步或下载模型客户端', async () => {
  state.get.mockClear();
  const { oakBrowserAgentTransport } = await import('../api/ai-browser-agent-service');
  expect(oakBrowserAgentTransport.history).toBeUndefined();
  expect(state.get).not.toHaveBeenCalled();
  expect(state.loaded).toBe(0);
});
