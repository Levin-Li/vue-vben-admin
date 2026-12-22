import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const packages = [
  'LevinConnector-macOS.zip',
  'LevinConnector-Windows-amd64.exe',
  'LevinConnector-Windows-arm64.exe',
];
export function verifyConnector(read) {
  const manifest = JSON.parse(read('manifest.json').toString('utf8'));
  if (
    manifest?.pairing !== 'per-origin' ||
    'origin' in manifest ||
    Object.keys(manifest.files ?? {}).length !== packages.length
  )
    throw new Error('连接助手必须提供完整的逐站配对通用安装包');
  for (const name of packages) {
    const bytes = read(name);
    const entry = manifest.files[name];
    if (
      !bytes.length ||
      bytes.length > 64000000 ||
      bytes.length !== entry?.size
    )
      throw new Error(name + ' 大小与清单不符或超限');
    if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256)
      throw new Error(name + ' SHA-256 校验失败');
  }
}
export function checkAssets(dir) {
  verifyConnector((name) => readFileSync(join(dir, name)));
}
