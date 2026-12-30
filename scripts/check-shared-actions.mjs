import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  inspectButtons,
  connectButtons,
} from '../packages/business/admin-framework/scripts/business-actions.mjs';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');
const base = join(
  root,
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base',
);
const read = (file) => readFileSync(file, 'utf8');
export function inspectPage(source, filename = 'sample.vue') {
  const { descriptor, controls, invalid, unsupported } = inspectButtons(
    source,
    filename,
  );
  const script = [descriptor.scriptSetup, descriptor.script]
    .map((s) => s?.content || '')
    .join('\n');
  const ast = ts.createSourceFile(
    filename + '.ts',
    script,
    ts.ScriptTarget.Latest,
    true,
  );
  const imports = new Map();
  for (const node of ast.statements) {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      const clause = node.importClause;
      const source = node.moduleSpecifier.text;
      if (clause?.name) imports.set(clause.name.text, [source, 'default']);
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const n of clause.namedBindings.elements)
          if (!n.isTypeOnly)
            imports.set(n.name.text, [
              source,
              n.propertyName?.text ?? n.name.text,
            ]);
      }
    }
    if (!ts.isVariableStatement(node)) continue;
    for (const v of node.declarationList.declarations) {
      const call = v.initializer;
      if (
        !ts.isIdentifier(v.name) ||
        !call ||
        !ts.isCallExpression(call) ||
        !['defineAsyncComponent', 'defineAdminAsyncComponent'].includes(
          call.expression.getText(ast),
        )
      )
        continue;
      const loader = call.arguments[0];
      if (
        !loader ||
        !ts.isArrowFunction(loader) ||
        !ts.isCallExpression(loader.body) ||
        loader.body.expression.kind !== ts.SyntaxKind.ImportKeyword
      )
        continue;
      const spec = loader.body.arguments[0];
      if (spec && ts.isStringLiteralLike(spec))
        imports.set(v.name.text, [spec.text, 'default']);
    }
  }
  const mounted = [];
  function walk(node) {
    if (node.type === 1) {
      const binding =
        imports.get(node.tag) ??
        imports.get(
          node.tag.replace(/(^|-)([a-z])/g, (_, sep, c) => c.toUpperCase()),
        );
      if (binding) mounted.push([node.tag, ...binding]);
    }
    for (const child of node.children ?? []) walk(child);
  }
  if (descriptor.template?.ast) walk(descriptor.template.ast);
  const buttons = controls.filter((item) => item.mode !== 'context').length;
  const transformed = inspectButtons(
    connectButtons(source, filename),
    filename,
  );
  const missing = controls
    .filter((item) => !transformed.invalid.includes(item.line))
    .map((item) => item.line);
  const interactions = controls.map((c) => ({ line: c.line, mode: c.mode }));
  return { mounted, buttons, missing, invalid, unsupported, interactions };
}

// 只遍历本仓库受信业务源码和实际使用的具名导出，不加载或执行被分析的脚本。
const modulesRoot = join(root, 'packages/business');
const packages = new Map();
for (const name of readdirSync(modulesRoot)) {
  const file = join(modulesRoot, name, 'package.json');
  if (name !== 'admin-framework' && existsSync(file))
    packages.set(
      JSON.parse(read(file)).name,
      join(modulesRoot, name, 'src/index.ts'),
    );
}
function component(from, source, symbol, visited = new Set()) {
  const candidate = source.startsWith('.')
    ? resolve(dirname(from), source)
    : packages.get(source);
  if (
    !candidate ||
    !/^[^/]+\/src\//.test(relative(modulesRoot, candidate)) ||
    candidate.includes('/third-party/') ||
    candidate.startsWith(join(modulesRoot, 'admin-framework') + '/')
  )
    return;
  const file = [candidate, candidate + '.ts', join(candidate, 'index.ts')].find(
    (f) => /\.(vue|ts)$/.test(f) && existsSync(f),
  );
  if (!file || visited.has(file)) return;
  if (file.endsWith('.vue')) return symbol === 'default' ? file : undefined;
  visited.add(file);
  const ast = ts.createSourceFile(
    file,
    read(file),
    ts.ScriptTarget.Latest,
    true,
  );
  for (const node of ast.statements) {
    if (
      !ts.isExportDeclaration(node) ||
      node.isTypeOnly ||
      !node.moduleSpecifier ||
      !ts.isStringLiteral(node.moduleSpecifier) ||
      !node.exportClause ||
      !ts.isNamedExports(node.exportClause)
    )
      continue;
    const entry = node.exportClause.elements.find(
      (n) => !n.isTypeOnly && n.name.text === symbol,
    );
    if (entry)
      return component(
        file,
        node.moduleSpecifier.text,
        entry.propertyName?.text ?? entry.name.text,
        visited,
      );
  }
}
export function coverage(file, seen = new Set(), cache = new Map()) {
  if (seen.has(file) || !existsSync(file)) return [];
  seen.add(file);
  if (!cache.has(file)) cache.set(file, inspectPage(read(file), file));
  const entry = cache.get(file);
  const rows = [{ path: relative(root, file), ...entry }];
  for (const [, source, symbol] of entry.mounted) {
    const child = component(file, source, symbol);
    if (child) rows.push(...coverage(child, seen, cache));
  }
  return rows;
}

// 非清单入口也要能回查。静态字符串只作为线索，不能据此开放路由或认定已挂载。
export function entryReferences(files) {
  const sources = new Map(files.map((file) => [file, []]));
  const names = new Set(files.map((file) => file.split('/').at(-1)));
  for (const pkg of readdirSync(modulesRoot)) {
    const src = join(modulesRoot, pkg, 'src');
    if (!existsSync(src)) continue;
    for (const name of readdirSync(src, { recursive: true }).sort()) {
      if (!name.endsWith('.ts') || /\.test\.|__tests__|\.d\.ts$/.test(name))
        continue;
      const file = join(src, name);
      const code = read(file);
      if (!code.includes('.vue')) continue;
      const tree = ts.createSourceFile(
        file,
        code,
        ts.ScriptTarget.Latest,
        true,
      );
      function visit(node) {
        if (
          ts.isStringLiteralLike(node) &&
          names.has(node.text.split('/').at(-1))
        ) {
          let path;
          if (node.text.startsWith('.'))
            path = relative(root, resolve(dirname(file), node.text));
          else if (node.text.startsWith('/') && node.text.endsWith('.vue')) {
            const possible = files.filter(
              (f) =>
                f.endsWith(
                  '/views/' + node.text.split('/').slice(3).join('/'),
                ) && node.text.split('/').length >= 5,
            );
            if (possible.length === 1) path = possible[0];
          }
          if (path && sources.has(path))
            sources.get(path).push({
              file: relative(root, file),
              line:
                tree.getLineAndCharacterOfPosition(node.getStart(tree)).line +
                1,
              kind:
                ts.isCallExpression(node.parent) &&
                node.parent.expression.kind === ts.SyntaxKind.ImportKeyword
                  ? 'lazy-import'
                  : 'reference',
            });
        }
        ts.forEachChild(node, visit);
      }
      visit(tree);
    }
  }
  return sources;
}

// 静态扫描只证明模板可连接。独立验收提供按账号逐条记录的证据。
export function runtimeCoverage(pages, runs) {
  const byResource = new Map(pages.map((page) => [page.resource, []]));
  for (const run of runs) {
    const records = byResource.get(run.resource);
    if (
      !records ||
      !['observed', 'denied', 'verified', 'failed'].includes(run.result) ||
      !Number.isSafeInteger(run.calls) ||
      run.calls < 1 ||
      !Number.isFinite(run.elapsedMs) ||
      run.elapsedMs <= 0 ||
      ![run.evidence, run.actor].every((x) => typeof x === 'string' && x.trim())
    )
      throw Error(
        '真实验收记录缺少有效路由、账号、结果、耗时、模型调用或独立证据',
      );
    records.push(run);
  }
  const verified = [...byResource.values()].filter((rows) =>
    rows.some((row) => row.result === 'verified'),
  ).length;
  return {
    verified,
    unverified: byResource.size - verified,
    byResource: Object.fromEntries(byResource),
  };
}

export function checkRoutes(routes) {
  const cache = new Map();
  const failures = [],
    pages = [];
  for (const route of routes) {
    const entries = coverage(resolve(base, route.view), new Set(), cache);
    if (!entries.length) failures.push(route.resource + ' 页面不存在');
    for (const entry of entries) {
      if (entry.missing.length)
        failures.push(entry.path + ' 编译器漏接 ' + entry.missing.join(','));
      if (entry.invalid.length)
        failures.push(
          entry.path + ' 不应手写内部标记 ' + entry.invalid.join(','),
        );
    }
    pages.push({
      resource: route.resource,
      classification: route.classification,
      dependencies: entries.map((entry) => entry.path),
      controls: entries.reduce((sum, e) => sum + e.buttons, 0),
      diagnostics: entries.flatMap((e) =>
        e.unsupported.map((item) => ({ ...item, path: e.path })),
      ),
    });
  }
  return { pages, failures };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const data = checkRoutes(
    JSON.parse(read(join(root, 'scripts/admin-page-inventory.json'))).routes,
  );
  if (
    !read(join(root, 'apps/bootstrap-app/vite.config.mts')).includes(
      'businessActions(',
    ) ||
    !read(
      join(
        root,
        'packages/business/admin-framework/src/framework-commons/app/bootstrap.ts',
      ),
    ).includes('registerBusinessButtons(')
  )
    data.failures.push('应用缺少业务模板插件或运行时指令');
  const modules = join(root, 'packages/business');
  data.templates = [];
  for (const name of readdirSync(modules)) {
    if (name === 'admin-framework') continue;
    const src = join(modules, name, 'src');
    if (!existsSync(src)) continue;
    for (const file of readdirSync(src, { recursive: true })
      .filter((p) => p.endsWith('.vue'))
      .sort()) {
      const path = join(src, file);
      const result = inspectPage(read(path), path);
      data.templates.push({
        file: relative(root, path),
        controls: result.buttons,
        interactions: result.interactions,
        diagnostics: result.unsupported,
      });
      if (result.invalid.length || result.missing.length)
        data.failures.push(relative(root, path) + ' 绑定异常');
    }
  }
  const evidence = process.argv.find((arg) => arg.startsWith('--runs='));
  data.runtime = runtimeCoverage(
    data.pages,
    evidence ? JSON.parse(read(evidence.slice(7))) : [],
  );
  const traced = new Set(data.pages.flatMap((page) => page.dependencies));
  const outside = data.templates.filter(
    (entry) =>
      !traced.has(entry.file) &&
      (entry.diagnostics.length || entry.interactions.length),
  );
  const references = entryReferences(outside.map((t) => t.file));
  data.unattributed = outside.map(({ file, diagnostics }) => ({
    file,
    diagnostics,
    references: references.get(file),
  }));
  const count = (kind) => data.pages.filter(kind).length;
  if (process.argv.includes('--json'))
    console.log(JSON.stringify(data, null, 2));
  else
    console.log(
      '静态模板',
      data.templates.length,
      '独立核验通过的路由',
      data.runtime.verified,
      '未核验通过',
      data.runtime.unverified,
      '业务路由',
      data.pages.length,
      '公共 CRUD',
      count((p) => p.classification === 'shared-crud'),
      '专用页面',
      count(
        (p) =>
          p.classification !== 'shared-crud' && p.classification !== 'demo',
      ),
      '示例',
      count((p) => p.classification === 'demo'),
      '存在其它类型交互需框架复核的路由',
      count((p) => p.diagnostics.length),
      '扫描路由未关联的诊断文件',
      data.unattributed.length,
      '（--json 查看位置）',
    );
  if (data.failures.length) {
    console.error(data.failures.join('\n'));
    process.exitCode = 1;
  }
}
