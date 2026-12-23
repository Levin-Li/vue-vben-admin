import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const packages = [
  'LevinConnector-macOS.zip',
  'LevinConnector-Windows-amd64.exe',
  'LevinConnector-Windows-arm64.exe',
];
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const versionPattern = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9_-]+)?$/;
export function downloadBase(manifest, local) {
  if (!versionPattern.test(manifest.version)) throw Error('版本无效');
  if (manifest.cdnBase === undefined)
    return new URL(manifest.version + '/', local);
  const url = new URL(manifest.cdnBase);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error('CDN 目录须为 HTTPS 且无凭据、查询或片段');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return new URL(manifest.version + '/', url);
}

export function checkAssets(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  if (
    manifest?.pairing !== 'per-origin' ||
    'origin' in manifest ||
    Object.keys(manifest.files ?? {}).length !== packages.length
  )
    throw Error('连接助手必须提供完整的逐站配对通用安装包');
  downloadBase(manifest, 'https://localhost/');
  for (const name of packages) {
    const bytes = readFileSync(join(dir, manifest.version, name));
    if (
      !bytes.length ||
      bytes.length > 64000000 ||
      bytes.length !== manifest.files[name]?.size
    )
      throw Error(name + ' 大小与清单不符或超限');
    if (digest(bytes) !== manifest.files[name].sha256)
      throw Error(name + ' SHA-256 校验失败');
  }
  return manifest;
}

// 已发布的版本目录不可覆盖。先写入并验证文件，最后原子替换清单。
export function stageConnector(source, dir, version, cdnBase) {
  if (!versionPattern.test(version)) throw Error('需要有效版本');
  const files = {};
  mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(join(dir, '.stage-'));
  try {
    mkdirSync(join(tmp, version));
    for (const name of packages) {
      const bytes = readFileSync(join(source, name));
      files[name] = { size: bytes.length, sha256: digest(bytes) };
      writeFileSync(join(tmp, version, name), bytes);
    }
    const manifest = {
      pairing: 'per-origin',
      version,
      ...(cdnBase === undefined ? {} : { cdnBase }),
      files,
    };
    writeFileSync(
      join(tmp, 'manifest.json'),
      JSON.stringify(manifest, null, 2) + '\n',
    );
    checkAssets(tmp);
    renameSync(join(tmp, version), join(dir, version));
    renameSync(join(tmp, 'manifest.json'), join(dir, 'manifest.json'));
    return manifest;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [src, dest, version, cdnBase] = process.argv.slice(2);
  if (!src || !dest || !version)
    throw Error(
      '用法：node assets.mjs <源目录> <发布目录> <版本> [HTTPS CDN 目录]',
    );
  console.log(stageConnector(resolve(src), resolve(dest), version, cdnBase));
}
