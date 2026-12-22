import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { it } from 'vitest';

import { checkAssets, connectorAssets } from './connector-assets.ts';

it('核对通用包标记、三个文件、长度和摘要', (t) => {
  const root = mkdtempSync(join(import.meta.dirname, '.connector-'));
  t.onTestFinished(() => rmSync(root, { recursive: true }));
  const dir = join(
    root,
    'packages/business/admin-framework/connection-assistant',
  );
  mkdirSync(dir, { recursive: true });

  const files = {};
  for (const file of [
    'LevinConnector-macOS.zip',
    'LevinConnector-Windows-amd64.exe',
    'LevinConnector-Windows-arm64.exe',
  ]) {
    writeFileSync(join(dir, file), file);
    files[file] = {
      size: file.length,
      sha256: createHash('sha256').update(file).digest('hex'),
    };
  }
  const manifest = join(dir, 'manifest.json');
  writeFileSync(
    manifest,
    JSON.stringify({ origin: 'https://old.example', files }),
  );
  assert.throws(() => checkAssets(dir), /通用安装包/);
  writeFileSync(manifest, JSON.stringify({ pairing: 'per-origin', files }));
  const plugin = connectorAssets();
  plugin.configResolved({
    root: join(root, 'apps/bootstrap-app'),
    build: { outDir: 'dist' },
  });
  assert.throws(() => plugin.writeBundle(), /ENOENT/);
  cpSync(dir, join(root, 'apps/bootstrap-app/dist/connection-assistant'), {
    recursive: true,
  });
  plugin.writeBundle();

  for (const file of Object.keys(files)) {
    const path = join(dir, file);
    writeFileSync(path, file.toUpperCase());
    assert.throws(() => checkAssets(dir), /SHA-256/);
    writeFileSync(path, '');
    assert.throws(() => checkAssets(dir), /大小/);
    rmSync(path);
    assert.throws(() => checkAssets(dir), /ENOENT/);
    writeFileSync(path, file);
  }
});

it('匹配业务项目哈希地址和子路径，拒绝返回首页的 200 响应', async (t) => {
  const { checkConnectorDownloads } =
    await import('../../scripts/check-connector-downloads.mjs');
  const root = mkdtempSync(join(import.meta.dirname, '.connector-'));
  t.onTestFinished(() => rmSync(root, { recursive: true }));
  const dir = join(root, 'assets');
  mkdirSync(dir);
  const files = {},
    data = new Map();
  for (const name of [
    'LevinConnector-macOS.zip',
    'LevinConnector-Windows-amd64.exe',
    'LevinConnector-Windows-arm64.exe',
  ]) {
    files[name] = {
      size: name.length,
      sha256: createHash('sha256').update(name).digest('hex'),
    };
    data.set(name.replace('.', '-AbC123.'), name);
  }
  data.set(
    'manifest-D123.json',
    JSON.stringify({ pairing: 'per-origin', files }),
  );
  for (const [name, value] of data) writeFileSync(join(dir, name), value);
  const site = 'https://example.invalid/admin';
  const result = await checkConnectorDownloads(root, site, (url) => {
    assert.ok(url.href.startsWith(site + '/assets/'));
    return new Response(data.get(url.pathname.split('/').at(-1)));
  });
  assert.equal(result.length, 4);
  await assert.rejects(
    checkConnectorDownloads(
      root,
      site,
      () => new Response('index', { headers: { 'content-type': 'text/html' } }),
    ),
    /未返回下载/,
  );
});
