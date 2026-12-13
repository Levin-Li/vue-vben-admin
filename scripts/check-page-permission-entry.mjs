import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import { parse } from 'vue/compiler-sfc';

// 只识别页面中可以明确定位的旧调用。业务授权仍由服务端执行。
export function legacyEntries(source, filename) {
  const blocks = [];
  if (filename.endsWith('.vue')) {
    const { descriptor, errors } = parse(source, { filename });
    if (errors.length) throw new Error(String(errors[0]));
    for (const block of [descriptor.script, descriptor.scriptSetup]) {
      if (block) blocks.push(block.content);
    }
    if (descriptor.template) {
      const text = descriptor.template.content;
      if (/\b(?:useRbacAccess|hasAccessByCodes|hasAccessByRoles)\s*\(|\.accessCodes\b/.test(text))
        blocks.push('useRbacAccess()');
    }
  } else blocks.push(source);
  let hits = 0;
  for (const block of blocks) {
    const file = ts.createSourceFile(filename, block, ts.ScriptTarget.Latest, true,
      filename.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    if (file.parseDiagnostics.length) throw new Error('页面脚本无法解析');
    function visit(node) {
      if (ts.isIdentifier(node) &&
          ['useRbacAccess', 'hasAccessByCodes', 'hasAccessByRoles', 'accessCodes'].includes(node.text)) hits++;
      ts.forEachChild(node, visit);
    }
    visit(file);
  }
  return hits;
}

export function checkPages(root, baseline) {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z',
    '--', 'apps', 'packages/business'], { cwd: root, encoding: 'utf8' }).split('\0');
  const issues = [];
  let checked = 0;
  for (const path of files) {
    if (!/\/(?:views|pages)\/.*\.(?:vue|tsx?|jsx?)$/.test(path) ||
        /\/(?:__tests__|__fixtures__|node_modules|dist)\/|\.(?:spec|test|d)\.ts$/.test(path)) continue;
    const full = resolve(root, path);
    if (!existsSync(full)) continue;
    checked++;
    try {
      const hits = legacyEntries(readFileSync(full, 'utf8'), path);
      if (hits > (baseline[path] ?? 0)) issues.push([path, hits]);
    } catch (error) {
      issues.push([path, String(error)]);
    }
  }
  return { checked, issues };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(import.meta.dirname, '..');
  const baseline = JSON.parse(readFileSync(resolve(root, 'scripts/page-permission-legacy.json'), 'utf8'));
  const { checked, issues } = checkPages(root, baseline);
  console.log('权限入口检查，页面及辅助文件数量', checked);
  for (const [path, result] of issues)
    console.error(path, typeof result === 'number' ? '请使用 usePermission 或公共 CRUD，禁止新增旧判权调用' : result);
  if (issues.length || !checked) process.exitCode = 1;
}
