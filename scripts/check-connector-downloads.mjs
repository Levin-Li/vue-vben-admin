import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkAssets,
  downloadBase,
  packages,
} from '../tools/codex-connector/assets.mjs';

// 从独立发布目录校验目标站点。仅允许使用本地已确认的 CDN，网络清单不能改变请求目标。
export async function checkConnectorDownloads(dir, base, get = fetch) {
  const manifest = checkAssets(dir);
  const site = new URL(base);
  if (
    !['http:', 'https:'].includes(site.protocol) ||
    site.username ||
    site.password ||
    site.search ||
    site.hash
  )
    throw Error('请指定静态目录地址');
  if (!site.pathname.endsWith('/')) site.pathname += '/';
  const files = [];
  const root = downloadBase(manifest, site);
  for (const name of ['manifest.json', ...packages]) {
    const index = name === 'manifest.json';
    const response = await get(new URL(name, index ? site : root), {
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: AbortSignal.timeout(90000),
    });
    if (
      !response.ok ||
      response.headers.get('content-type')?.toLowerCase().includes('text/html')
    )
      throw Error(name + ' 未返回下载文件，HTTP ' + response.status);
    const actual = Buffer.from(await response.arrayBuffer());
    if (
      !actual.equals(
        readFileSync(join(dir, index ? '' : manifest.version, name)),
      )
    )
      throw Error(name + ' 与本次独立发布内容不一致');
    files.push({ name, size: actual.length });
  }
  return files;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, base] = process.argv.slice(2);
  if (!dir || !base)
    throw Error(
      '用法：node scripts/check-connector-downloads.mjs <独立发布目录> <清单所在静态目录 URL>',
    );
  console.table(await checkConnectorDownloads(dir, base));
}
