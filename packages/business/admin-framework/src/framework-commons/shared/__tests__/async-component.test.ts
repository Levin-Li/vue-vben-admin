import { afterEach, expect, it, vi } from 'vitest';
import { createApp, h } from 'vue';
import { defineAdminAsyncComponent, loadComponent } from '../async-component';

const failure = new TypeError(
  'Failed to fetch dynamically imported module: /old.js',
);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('短时导入失败只重试一次，成功后不提示', async () => {
  const loader = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue('ok');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  expect(await loadComponent(loader)).toBe('ok');
  expect(loader).toHaveBeenCalledTimes(2);
  expect(confirm).not.toHaveBeenCalled();
});

it.each([true, false])(
  '持续失败只提示一次，版本检查可用 %s',
  async (online) => {
    const entry = document.createElement('script');
    entry.type = 'module';
    entry.src = '/old.js';
    vi.spyOn(document, 'querySelector').mockReturnValue(entry);
    const fetch = vi.fn();
    if (online)
      fetch.mockResolvedValue(
        new Response('<script type="module" src="/new.js"></script>'),
      );
    else fetch.mockRejectedValue(new TypeError('offline'));
    vi.stubGlobal('fetch', fetch);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const loader = vi.fn().mockRejectedValue(failure);
    await expect(loadComponent(loader)).rejects.toBe(failure);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining(online ? '新版本' : '加载失败'),
    );
  },
);

it('代码异常不重试或触发刷新', async () => {
  const loader = vi.fn().mockRejectedValue(new TypeError('invalid props'));
  await expect(loadComponent(loader)).rejects.toThrow('invalid props');
  expect(loader).toHaveBeenCalledOnce();
});

it('模型配置类弹窗重试成功后直接展示，无需再次点击', async () => {
  const loader = vi
    .fn()
    .mockRejectedValueOnce(failure)
    .mockResolvedValue({
      render: () => h('div', '模型配置'),
    });
  const host = document.createElement('div');
  const app = createApp(defineAdminAsyncComponent(loader));
  app.mount(host);
  try {
    await vi.waitFor(() => expect(host.textContent).toBe('模型配置'));
    expect(loader).toHaveBeenCalledTimes(2);
  } finally {
    app.unmount();
  }
});
