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

  function visit(node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      if (clause?.name)
        imports.set(clause.name.text, node.moduleSpecifier.text);
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const name of clause.namedBindings.elements)
          imports.set(name.name.text, node.moduleSpecifier.text);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  const mounted = [];
  function walk(node) {
    if (node.type === 1 && imports.has(node.tag))
      mounted.push([node.tag, imports.get(node.tag)]);
    for (const child of node.children ?? []) walk(child);
  }
  if (descriptor.template?.ast) walk(descriptor.template.ast);
  const buttons = controls.filter(item => item.mode !== 'context').length;
  const transformed = inspectButtons(
    connectButtons(source, filename),
    filename,
  );
  const missing = controls
    .filter((item) => !transformed.invalid.includes(item.line))
    .map((item) => item.line);
  return { mounted, buttons, missing, invalid, unsupported };
}

export function coverage(file, seen = new Set()) {
  if (seen.has(file) || !existsSync(file)) return [];
  seen.add(file);
  const entry = inspectPage(read(file), file);
  const rows = [{ path: relative(root, file), ...entry }];
  for (const [tag, source] of entry.mounted) {
    if (source.startsWith('.') && source.endsWith('.vue'))
      rows.push(...coverage(resolve(dirname(file), source), seen));
    if (source === '@levin/bpm-runtime-ui' && tag === 'WorkflowStartWorkbench')
      rows.push(
        ...coverage(
          join(
            root,
            'packages/business/bpm-runtime-ui/src/workflow-start-workbench.vue',
          ),
          seen,
        ),
      );
  }
  return rows;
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
  const failures = [],
    pages = [];
  for (const route of routes) {
    const entries = coverage(resolve(base, route.view));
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
      '（--json 查看位置）',
    );
  if (data.failures.length) {
    console.error(data.failures.join('\n'));
    process.exitCode = 1;
  }
}
