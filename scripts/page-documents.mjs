import { execFileSync } from 'node:child_process';
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

// 从按钮所在的页面确定唯一目录。只允许显式文件名，禁止运行时从记录拼接路径。
export function pageDocuments(root) {
  const modules = resolve(root, 'src/modules');
  if (!existsSync(modules)) return [];
  const files = new Set();
  for (const entry of readdirSync(modules, { recursive: true })) {
    if (!entry.endsWith('.vue')) continue;
    const page = join(modules, entry);
    const source = readFileSync(page, 'utf8');
    if (
      !source.includes('createPageDocumentDownloader') &&
      !source.includes('downloadPageDocument(')
    )
      continue;
    const [module, views, ...parts] = dirname(entry).split(sep);
    if (views !== 'views' || !parts.length)
      throw new Error(`无法确定文档所属页面: ${entry}`);
    const folder = resolve(root, 'docs/pages', module, ...parts);
    const glob = relative(dirname(page), folder).split(sep).join('/') + '/*.md';
    const patterns = [
      ...source.matchAll(
        /\bcreatePageDocumentDownloader\s*\(\s*import\.meta\.glob(?:<string>)?\(\s*['"]([^'"]+)['"]/g,
      ),
    ];
    if (patterns.length !== 1 || patterns[0][1] !== glob)
      throw new Error(`页面文档目录不匹配: ${entry} 应引用 ${glob}`);
    const calls = [
      ...source.matchAll(
        /\bdownloadPageDocument\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
      ),
    ];
    if (
      !calls.length ||
      calls.length !==
        (source.match(/\bdownloadPageDocument\s*\(/g) || []).length
    ) {
      throw new Error(`下载按钮必须指定文档文件名: ${entry}`);
    }
    for (const [, , name] of calls) {
      if (!/^[^/\\\r\n]+\.md$/.test(name))
        throw new Error(`非法文档文件名: ${name}`);
      const path = join(folder, name);
      if (
        !existsSync(path) ||
        !statSync(path).isFile() ||
        !statSync(path).size ||
        realpathSync(path) !== join(realpathSync(root), relative(root, path))
      ) {
        throw new Error(`页面文档缺失或无效: ${path}`);
      }
      files.add(relative(root, path).split(sep).join('/'));
    }
  }
  return [...files];
}

export function verifyPageDocumentArchive(root, archive, entries) {
  const names = new Set(entries.split(/\r?\n/));
  for (const file of pageDocuments(root)) {
    const path = 'package/' + file;
    if (!names.has(path)) throw new Error(`发布包缺少页面文档: ${file}`);
    const bytes = execFileSync('tar', ['-xOf', archive, path], {
      maxBuffer: 16 * 1024 * 1024,
    });
    if (!bytes.equals(readFileSync(resolve(root, file))))
      throw new Error(`发布包页面文档内容不一致: ${file}`);
  }
}
