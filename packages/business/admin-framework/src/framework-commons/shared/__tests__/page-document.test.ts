import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPageDocumentDownloader } from '../page-document';

const mocks = vi.hoisted(() => ({ download: vi.fn(), error: vi.fn() }));
vi.mock('@vben/runtime/utils', () => ({
  downloadFileFromBlob: mocks.download,
}));
vi.mock('ant-design-vue', () => ({ message: { error: mocks.error } }));

describe('页面指定文档下载', () => {
  const download = createPageDocumentDownloader({
    './说明.md': '/assets/manual.567.md',
    './对接.md': '/assets/guide.890.md',
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('两个按钮各自只获取指定文件，保留原始字节和中文文件名', async () => {
    const fetch = vi.fn(async (url: string) => new Response('中文\r\n' + url));
    vi.stubGlobal('fetch', fetch);
    await download('对接.md');
    await download('说明.md');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/assets/guide.890.md',
      '/assets/manual.567.md',
    ]);
    expect(mocks.download.mock.calls.map(([file]) => file.fileName)).toEqual([
      '对接.md',
      '说明.md',
    ]);
    expect(await mocks.download.mock.calls[0]?.[0].source.text()).toBe(
      '中文\r\n/assets/guide.890.md',
    );
  });

  it('未知文件、路径、404、空响应和登录页均不下载', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(''))
      .mockResolvedValueOnce(
        new Response('<html>', { headers: { 'content-type': 'text/html' } }),
      );
    vi.stubGlobal('fetch', fetch);
    await download('不存在.md');
    await download('../对接.md');
    expect(fetch).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i++) await download('对接.md');
    expect(mocks.error).toHaveBeenCalledTimes(5);
    expect(mocks.download).not.toHaveBeenCalled();
  });
});
