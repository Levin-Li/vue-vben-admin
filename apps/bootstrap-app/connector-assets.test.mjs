import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import {
  checkAssets,
  packages,
  stageConnector,
} from '../../tools/codex-connector/assets.mjs';
import { checkConnectorDownloads } from '../../scripts/check-connector-downloads.mjs';
import { connectorAssets } from './connector-assets.ts';

function fixture(t) {
  const root = mkdtempSync(join(import.meta.dirname, '.connector-'));
  t.onTestFinished(() => rmSync(root, { recursive: true }));
  const dir = join(root, 'release');
  for (const file of packages) writeFileSync(join(root, file), file);
  return { root, dir };
}
it('框架站点无需持有安装包，拒绝旧目录与带哈希的安装程序', (t) => {
  const { root } = fixture(t);
  const outDir = join(root, 'dist');
  mkdirSync(outDir);
  const plugin = connectorAssets();
  plugin.configResolved({ root, build: { outDir } });
  plugin.writeBundle();
  writeFileSync(join(outDir, 'LevinConnector-macOS-AbC123.zip'), 'bad');
  assert.throws(() => plugin.writeBundle(), /移出/);
  rmSync(join(outDir, 'LevinConnector-macOS-AbC123.zip'));
  mkdirSync(join(outDir, 'connection-assistant'));
  writeFileSync(join(outDir, 'connection-assistant', 'manifest.json'), '{}');
  assert.throws(() => plugin.writeBundle(), /移出/);
});
it('独立交付校验三端，失败不更新本站清单，不覆盖已发布的版本', (t) => {
  const { root, dir } = fixture(t);
  const v = '1.0.0';
  const manifest = stageConnector(root, dir, v);
  assert.deepEqual(checkAssets(dir), manifest);
  assert.throws(() => stageConnector(root, dir, v));
  assert.throws(() => stageConnector(root, dir, '../evil'));
  assert.throws(() => stageConnector(root, dir, '1.1.0', 'http://cdn.example'));
  assert.equal(checkAssets(dir).version, v);
  for (const file of packages) {
    const path = join(dir, v, file);
    writeFileSync(path, file.toUpperCase());
    assert.throws(() => checkAssets(dir), /SHA-256/);
    writeFileSync(path, '');
    assert.throws(() => checkAssets(dir), /大小/);
    rmSync(path);
    assert.throws(() => checkAssets(dir), /ENOENT/);
    writeFileSync(path, file);
  }
  writeFileSync(
    join(dir, 'manifest.json'),
    JSON.stringify({ ...manifest, origin: 'https://invalid.example' }),
  );
  assert.throws(() => checkAssets(dir), /逐站配对/);
});
it('独立静态目录和 CDN 都只信任本站清单，拒绝首页回退和内容错配', async (t) => {
  const { root, dir } = fixture(t);
  const site = 'https://example.invalid/admin/connection-assistant';
  for (const [v, cdn] of [
    ['1.0.0', undefined],
    ['1.0.1', 'https://cdn.example/apps'],
  ]) {
    stageConnector(root, dir, v, cdn);
    const result = await checkConnectorDownloads(dir, site, (url, options) => {
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      const file = url.pathname.split('/').at(-1);
      if (file === 'manifest.json') {
        assert.equal(url.href, site + '/manifest.json');
        return new Response(readFileSync(join(dir, file)));
      }
      assert.equal(url.href, (cdn ?? site) + '/' + v + '/' + file);
      return new Response(file);
    });
    assert.equal(result.length, 4);
  }
  await assert.rejects(
    () =>
      checkConnectorDownloads(
        dir,
        site,
        () =>
          new Response('<html>', { headers: { 'content-type': 'text/html' } }),
      ),
    /未返回下载文件/,
  );
  await assert.rejects(
    () => checkConnectorDownloads(dir, site, () => new Response('bad')),
    /内容不一致/,
  );
});
