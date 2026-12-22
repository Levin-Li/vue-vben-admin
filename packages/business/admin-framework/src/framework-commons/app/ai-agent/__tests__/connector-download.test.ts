import { afterEach, expect, it, vi } from 'vitest';

import {
  downloads,
  fetchConnector,
  localAddress,
  validConnectorAddress,
} from '../connector-download';

afterEach(() => vi.unstubAllGlobals());
it('只接收本机或指定端口的私网加密地址', () => {
  for (const url of [
    localAddress,
    'https://10.1.2.3:17653',
    'https://172.31.0.1:17653',
    'https://192.168.2.7:17653',
  ])
    expect(validConnectorAddress(url)).toBe(true);
  for (const url of [
    'http://192.168.1.1:17653',
    'https://172.32.1.1:17653',
    'https://10.0.0.256:17653',
    'https://127.0.0.1:17653',
    'https://user@10.0.0.1:17653',
    'https://10.0.0.1:1234',
    'https://10.0.0.1:17653/path',
    'https://example.com',
  ])
    expect(validConnectorAddress(url)).toBe(false);
});
it('只接受清单内匹配大小、摘要的安装包，拒绝错误页面和篡改', async () => {
  const file = downloads[0].file;
  const signal = new AbortController().signal;
  const manifest = () =>
    Response.json({
      pairing: 'per-origin',
      files: {
        [file]: {
          size: 3,
          sha256:
            'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        },
      },
    });
  const mocked = vi
    .fn()
    .mockResolvedValueOnce(manifest())
    .mockResolvedValueOnce(new Response('abc'))
    .mockResolvedValueOnce(manifest())
    .mockResolvedValueOnce(new Response('bad'))
    .mockResolvedValueOnce(
      new Response('<html>', { headers: { 'content-type': 'text/html' } }),
    );
  vi.stubGlobal('fetch', mocked);
  await expect(fetchConnector('../invalid', signal)).rejects.toThrow();
  const blob = await fetchConnector(file, signal);
  expect(blob.size).toBe(3);
  await expect(fetchConnector(file, signal)).rejects.toThrow('校验失败');
  await expect(fetchConnector(file, signal)).rejects.toThrow('网页');
});

it('识别下游站点首页回退、文件缺失及旧版清单', async () => {
  const file = downloads[0].file;
  const signal = new AbortController().signal;
  const mocked = vi
    .fn()
    .mockResolvedValueOnce(
      new Response('<html>', { headers: { 'Content-Type': 'text/html' } }),
    )
    .mockResolvedValueOnce(new Response('', { status: 404 }))
    .mockResolvedValueOnce(
      Response.json({
        pairing: 'per-origin',
        origin: 'https://old.invalid',
        files: {},
      }),
    );
  vi.stubGlobal('fetch', mocked);
  await expect(fetchConnector(file, signal)).rejects.toThrow('网页');
  await expect(fetchConnector(file, signal)).rejects.toThrow('404');
  await expect(fetchConnector(file, signal)).rejects.toThrow('清单');
  expect(mocked).toHaveBeenCalledTimes(3);
});
