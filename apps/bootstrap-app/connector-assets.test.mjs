import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { it } from 'vitest';

import { checkAssets, connectorAssets } from './connector-assets.ts';

it('核对通用包标记、三个文件、长度和摘要', (t) => {
  const root = mkdtempSync(join(import.meta.dirname, '.connector-'));
  t.onTestFinished(() => rmSync(root, { recursive: true }));
  const dir = join(root, 'connection-assistant');
  mkdirSync(dir);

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
  plugin.configResolved({ root, publicDir: root, build: { outDir: 'dist' } });
  assert.throws(() => plugin.writeBundle(), /ENOENT/);
  cpSync(dir, join(root, 'dist/connection-assistant'), { recursive: true });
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
