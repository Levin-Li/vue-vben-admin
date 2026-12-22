// 从实际 dist 解析 Vite 改写后的地址；按清单逐一验证同源下载，不保存或执行安装文件。
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  packages,
  verifyConnector,
} from '../packages/business/admin-framework/scripts/connector-assets.mjs';

export async function checkConnectorDownloads(dir, base, get = fetch) {
  const site = new URL(base);
  if (
    !['http:', 'https:'].includes(site.protocol) ||
    site.username ||
    site.password ||
    site.search ||
    site.hash
  )
    throw new Error('请提供不含凭据和参数的站点基路径');
  if (!site.pathname.endsWith('/')) site.pathname += '/';
  const names = ['manifest.json', ...packages];
  const paths = new Map();
  for (const file of readdirSync(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!file.isFile()) continue;
    const name = names.find(
      (n) =>
        file.name === n ||
        (file.name.startsWith(basename(n, n.slice(n.lastIndexOf('.'))) + '-') &&
          file.name.endsWith(n.slice(n.lastIndexOf('.')))),
    );
    if (!name) continue;
    const path = join(file.parentPath, file.name);
    if (name === 'manifest.json') {
      const manifest = JSON.parse(readFileSync(path, 'utf8'));
      if (!packages.some((n) => manifest.files?.[n])) continue;
    }
    if (paths.has(name)) throw new Error('构建目录存在多个版本：' + name);
    paths.set(name, path);
  }
  verifyConnector((name) => {
    if (!paths.has(name)) throw new Error('构建缺少 ' + name);
    return readFileSync(paths.get(name));
  });
  const files = new Map();
  for (const name of names) {
    const target = relative(dir, paths.get(name))
      .split(sep)
      .map(encodeURIComponent)
      .join('/');
    const url = new URL(target, site);
    if (url.origin !== site.origin) throw new Error('下载地址必须同源');
    const response = await get(url, {
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(90000),
    });
    if (
      !response.ok ||
      response.headers.get('content-type')?.toLowerCase().includes('text/html')
    )
      throw new Error(target + ' 未返回下载文件，HTTP ' + response.status);
    const actual = Buffer.from(await response.arrayBuffer());
    if (!actual.equals(readFileSync(paths.get(name))))
      throw new Error(target + ' 与本次构建内容不一致');
    files.set(name, actual);
  }
  verifyConnector((name) => files.get(name));
  return [...files].map(([name, bytes]) => ({ name, size: bytes.length }));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , dir, base] = process.argv;
  if (!dir || !base)
    throw new Error(
      '用法：node scripts/check-connector-downloads.mjs <dist目录> <站点基地址>',
    );
  console.table(await checkConnectorDownloads(dir, base));
}
