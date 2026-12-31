import { afterEach, expect, it, vi } from 'vitest';

import {
  connectorDirectory,
  connectorFileURL,
  downloads,
  fetchConnector,
  localAddress,
  validConnectorAddress,
} from '../connector-download';

afterEach(() => vi.unstubAllGlobals());
it('只接收本机或指定端口的私网 HTTP 和 HTTPS 地址', () => {
  for (const url of [
    localAddress,
    'http://10.1.2.3:17653',
    'http://172.16.1.1:17653',
    'http://192.168.1.1:17653',
    'https://10.1.2.3:17653',
    'https://172.31.0.1:17653',
    'https://192.168.2.7:17653',
  ])
    expect(validConnectorAddress(url)).toBe(true);
  for (const url of [
    'http://8.8.8.8:17653',
    'http://172.32.0.1:17653',
    'http://10.1.1.1:17653/v1',
    'http://user@10.1.1.1:17653',
    'http://192.168.1.1:80',
    'http://010.1.1.1:17653',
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
      version: '1.0.0',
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
        version: '1.0.0',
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

it('子路径站点只取本机清单，点击后通过 HTTPS CDN 获取指定版本，不发送凭据', async () => {
  const dir = connectorDirectory('/admin/');
  expect(dir.href).toBe(location.origin + '/admin/connection-assistant/');
  const file = downloads[1].file;
  expect(connectorFileURL(dir, '1.0.0', undefined, file).href).toBe(
    dir.href + '1.0.0/' + file,
  );
  const get = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        pairing: 'per-origin',
        version: '1.1.0',
        cdnBase: 'https://cdn.example/downloads',
        files: {
          [file]: {
            size: 3,
            sha256:
              'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
          },
        },
      }),
    )
    .mockResolvedValueOnce(new Response('abc'));
  vi.stubGlobal('fetch', get);
  expect(get).not.toHaveBeenCalled();
  await fetchConnector(file, new AbortController().signal);
  expect(get.mock.calls.map(([url]) => url.href)).toEqual([
    location.origin + '/connection-assistant/manifest.json',
    'https://cdn.example/downloads/1.1.0/' + file,
  ]);
  for (const [, options] of get.mock.calls)
    expect(options).toMatchObject({
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
});
it('拒绝路径穿越、非 HTTPS CDN 和携带凭据的地址', () => {
  const dir = connectorDirectory('/');
  for (const base of [
    '//bad.invalid',
    'http://bad.invalid',
    'javascript:alert(1)',
    'https://test@example.invalid',
    'https://cdn.example/?id=1',
    'https://cdn.example/#fragment',
  ])
    expect(() =>
      connectorFileURL(dir, '1.0.0', base, downloads[0].file),
    ).toThrow();
  expect(() =>
    connectorFileURL(dir, '../foo', undefined, downloads[0].file),
  ).toThrow();
});
