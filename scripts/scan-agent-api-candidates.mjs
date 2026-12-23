import { readdir, readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import { compileSwagger, parseOpenApi } from './agent-swagger.mjs';
import { compileResources } from './agent-resource-contracts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const business = path.join(root, 'packages/business');
const target = path.join(
  root,
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/agent-api-candidates.json',
);
// 字段契约索引和注册器是构建元数据，不是可调用业务接口。
const nonApiMetadataFiles = new Set([
  'generated-agent-services.ts',
  'generated-data-attr-shards.ts',
  'register-lazy-data-attr-contract.ts',
]);

async function filesIn(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '__tests__'
    )
      continue;
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await filesIn(file)));
    else if (
      entry.isFile() &&
      !/\.d\.[cm]?[jt]sx?$/.test(entry.name) &&
      !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry.name) &&
      !nonApiMetadataFiles.has(entry.name) &&
      /\.[cm]?[jt]sx?$/.test(entry.name) &&
      (/-service\.[cm]?[jt]sx?$/.test(entry.name) ||
        file.includes(`${path.sep}api${path.sep}`))
    )
      files.push(file);
  }
  return files;
}

function hasModifier(node, kind) {
  return node.modifiers?.some((modifier) => modifier.kind === kind) ?? false;
}

function isPublicCallable(member) {
  const callable =
    ts.isMethodDeclaration(member) ||
    (ts.isPropertyDeclaration(member) &&
      member.initializer &&
      (ts.isArrowFunction(member.initializer) ||
        ts.isFunctionExpression(member.initializer)));
  return Boolean(
    callable &&
    member.name &&
    !ts.isPrivateIdentifier(member.name) &&
    !hasModifier(member, ts.SyntaxKind.PrivateKeyword) &&
    !hasModifier(member, ts.SyntaxKind.ProtectedKeyword),
  );
}

function decoratorString(node, decoratorName, property) {
  const decorators = ts.canHaveDecorators(node)
    ? (ts.getDecorators(node) ?? [])
    : [];
  for (const decorator of decorators) {
    const expression = decorator.expression;
    if (
      !ts.isCallExpression(expression) ||
      !ts.isIdentifier(expression.expression) ||
      expression.expression.text !== decoratorName
    )
      continue;
    const argument = expression.arguments[0];
    if (!argument || !ts.isObjectLiteralExpression(argument)) continue;
    for (const item of argument.properties) {
      if (
        ts.isPropertyAssignment(item) &&
        item.name.getText() === property &&
        ts.isStringLiteral(item.initializer)
      )
        return item.initializer.text;
    }
  }
  return null;
}

function candidate(
  file,
  owner,
  node,
  source,
  title = null,
  controllerClass = null,
) {
  const name =
    node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
      ? node.name.text
      : null;
  const dynamic = !name;
  return {
    file,
    owner,
    title,
    controllerClass,
    method: name,
    action: decoratorString(node, 'ResAuthorize', 'action'),
    line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
    parameters: (node.parameters ?? node.initializer?.parameters ?? []).map(
      (parameter) => ({
        name: ts.isIdentifier(parameter.name) ? parameter.name.text : null,
        type: parameter.type?.getText(source) ?? null,
        optional: Boolean(parameter.questionToken || parameter.initializer),
      }),
    ),
    permissionMetadata: (ts.canHaveDecorators(node)
      ? (ts.getDecorators(node) ?? [])
      : []
    ).some((decorator) =>
      /^@ResAuthorize\s*\(/.test(decorator.getText(source)),
    ),
    dynamic,
    executable: false,
  };
}

export async function scanAgentApiCandidates(options = {}) {
  const repoRoot = options.repoRoot ?? root;
  const scanRoot = options.businessRoot ?? business;
  const discoveredFiles = await filesIn(scanRoot);
  const files = discoveredFiles.toSorted();
  const candidates = [];
  const unresolved = [];
  const classes = new Map();
  for (const file of files) {
    const relative = path.relative(repoRoot, file).split(path.sep).join('/');
    const ext = path.extname(file).toLowerCase();
    const kinds = {
      '.tsx': ts.ScriptKind.TSX,
      '.jsx': ts.ScriptKind.JSX,
      '.js': ts.ScriptKind.JS,
      '.mjs': ts.ScriptKind.JS,
      '.cjs': ts.ScriptKind.JS,
    };
    const kind = kinds[ext] ?? ts.ScriptKind.TS;
    const source = ts.createSourceFile(
      relative,
      await readFile(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      kind,
    );
    if (source.parseDiagnostics.length > 0)
      throw new Error(`无法解析 ${relative}`);
    options.sources?.set(relative, source);
    for (const node of source.statements) {
      if (ts.isClassDeclaration(node) && node.name) {
        if (classes.has(node.name.text)) {
          throw new Error(
            `服务类名称重复，无法安全解析继承：${node.name.text}`,
          );
        }
        classes.set(node.name.text, { file: relative, node, source });
        for (const member of node.members) {
          if (isPublicCallable(member)) {
            candidates.push(
              candidate(
                relative,
                node.name.text,
                member,
                source,
                decoratorString(node, 'Service', 'title'),
                decoratorString(node, 'Service', 'controllerClass'),
              ),
            );
          }
        }
      } else if (
        ts.isFunctionDeclaration(node) &&
        node.name &&
        hasModifier(node, ts.SyntaxKind.ExportKeyword)
      ) {
        candidates.push(candidate(relative, null, node, source));
      } else if (
        ts.isVariableStatement(node) &&
        hasModifier(node, ts.SyntaxKind.ExportKeyword)
      ) {
        for (const declaration of node.declarationList.declarations) {
          if (!ts.isIdentifier(declaration.name) || !declaration.initializer)
            continue;
          const owner = declaration.name.text;
          if (ts.isObjectLiteralExpression(declaration.initializer)) {
            for (const member of declaration.initializer.properties) {
              if (
                ts.isMethodDeclaration(member) ||
                (ts.isPropertyAssignment(member) &&
                  (ts.isArrowFunction(member.initializer) ||
                    ts.isFunctionExpression(member.initializer)))
              ) {
                candidates.push(candidate(relative, owner, member, source));
              } else if (
                ts.isSpreadAssignment(member) ||
                (ts.isPropertyAssignment(member) &&
                  ts.isComputedPropertyName(member.name))
              ) {
                unresolved.push({
                  file: relative,
                  owner,
                  reason: '动态对象属性需要人工核查',
                });
              }
            }
          } else if (
            ts.isArrowFunction(declaration.initializer) ||
            ts.isFunctionExpression(declaration.initializer)
          ) {
            candidates.push(candidate(relative, null, declaration, source));
          } else if (ts.isCallExpression(declaration.initializer)) {
            unresolved.push({
              file: relative,
              owner,
              reason: '导出值由函数动态创建，需要人工核查',
            });
          }
        }
      }
    }
  }
  for (const { file, node } of classes.values()) {
    const owner = node.name.text;
    const declared = new Set(
      candidates
        .filter((entry) => entry.file === file && entry.owner === owner)
        .map((entry) => entry.method),
    );
    const seen = new Set([owner]);
    let current = node;
    while (current.heritageClauses?.length) {
      const parent = current.heritageClauses.flatMap((clause) => [
        ...clause.types,
      ])[0];
      if (!parent || !ts.isIdentifier(parent.expression)) {
        unresolved.push({ file, owner, reason: '动态基类需要人工核查' });
        break;
      }
      const parentName = parent.expression.text;
      if (parentName === 'RequestService' || parentName === 'Object') break;
      if (seen.has(parentName) || !classes.has(parentName)) {
        unresolved.push({
          file,
          owner,
          reason: `基类 ${parentName} 无法静态解析`,
        });
        break;
      }
      seen.add(parentName);
      const base = classes.get(parentName);
      for (const member of base.node.members) {
        if (!isPublicCallable(member)) continue;
        const item = candidate(base.file, parentName, member, base.source);
        if (declared.has(item.method)) continue;
        candidates.push({
          ...item,
          file,
          owner,
          title: decoratorString(node, 'Service', 'title'),
          controllerClass: decoratorString(node, 'Service', 'controllerClass'),
          inheritedFrom: parentName,
          declarationFile: base.file,
        });
        declared.add(item.method);
      }
      current = base.node;
    }
  }
  return {
    version: 1,
    files: files.map((file) =>
      path.relative(repoRoot, file).split(path.sep).join('/'),
    ),
    candidates,
    unresolved,
  };
}

// 固定绑定原始服务实例，模型不能指定模块路径。
async function generateBusinessServiceBindings(result, sources, bindings) {
  const eligible = result.candidates.filter(
    (entry) =>
      entry.controllerClass &&
      entry.permissionMetadata &&
      entry.file.startsWith(
        'packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/',
      ),
  );
  for (const file of [
    ...new Set(eligible.map((entry) => entry.file)),
  ].toSorted()) {
    const source = sources.get(file);
    for (const node of source.statements) {
      if (
        !ts.isVariableStatement(node) ||
        !hasModifier(node, ts.SyntaxKind.ExportKeyword)
      )
        continue;
      for (const declaration of node.declarationList.declarations) {
        const initial = declaration.initializer;
        if (
          !ts.isIdentifier(declaration.name) ||
          !initial ||
          !ts.isNewExpression(initial) ||
          !ts.isIdentifier(initial.expression)
        )
          continue;
        const owner = initial.expression.text;
        if (
          eligible.some((entry) => entry.file === file && entry.owner === owner)
        )
          bindings.push({
            owner,
            name: declaration.name.text,
            file: path
              .relative(path.dirname(target), path.join(root, file))
              .split(path.sep)
              .join('/')
              .replace(/\.ts$/, ''),
          });
      }
    }
  }
  const imports = bindings
    .map(
      (item, index) =>
        `import { ${item.name} as service${index} } from './${item.file}';`,
    )
    .join('\n');
  const entries = bindings
    .map((item, index) => `  ${JSON.stringify(item.owner)}: service${index},`)
    .join('\n');
  return `// 自动生成：node scripts/scan-agent-api-candidates.mjs\n${imports}\n\nexport const generatedAgentServices: Record<string, object> = {\n${entries}\n};\n`;
}

// 对比导出对象的每个键、实际使用的实例和模块路径，忽略编译带来的排版差异。
function bindingMap(text) {
  const ast = ts.createSourceFile(
    'bindings.ts',
    text,
    ts.ScriptTarget.Latest,
    true,
  );
  const imports = new Map();
  let result;
  for (const item of ast.statements) {
    if (ts.isImportDeclaration(item)) {
      const named = item.importClause?.namedBindings;
      if (
        !named ||
        !ts.isNamedImports(named) ||
        !ts.isStringLiteral(item.moduleSpecifier)
      )
        throw new Error('无法解析 AI 服务导入');
      for (const binding of named.elements)
        imports.set(binding.name.text, [
          item.moduleSpecifier.text.replace(/\.mjs$/, ''),
          binding.propertyName?.text ?? binding.name.text,
        ]);
    }
    if (
      !ts.isVariableStatement(item) ||
      !hasModifier(item, ts.SyntaxKind.ExportKeyword)
    )
      continue;
    for (const decl of item.declarationList.declarations) {
      if (
        !ts.isIdentifier(decl.name) ||
        decl.name.text !== 'generatedAgentServices'
      )
        continue;
      if (!decl.initializer || !ts.isObjectLiteralExpression(decl.initializer))
        throw new Error('无法解析 AI 服务绑定');
      result = decl.initializer.properties.map((prop) => {
        if (
          !ts.isPropertyAssignment(prop) ||
          !ts.isIdentifier(prop.initializer) ||
          !imports.has(prop.initializer.text)
        )
          throw new Error('AI 服务实例缺失');
        return [prop.name.text, imports.get(prop.initializer.text)];
      });
    }
  }
  if (
    !result ||
    result.length !== imports.size ||
    ast.parseDiagnostics.length > 0
  )
    throw new Error('AI 服务绑定格式错误');
  return JSON.stringify(result);
}

async function readOptional(file) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// 装饰器只补充与页面一致的 RBAC 表达式，不参与决定 Swagger 是否生成。
export function collectAuthorization(sources) {
  const permissions = new Map();
  for (const [file, source] of sources) {
    if (!file.includes('/com_levin_oak_base/api/')) continue;
    for (const cls of source.statements) {
      if (!ts.isClassDeclaration(cls)) continue;
      const base = decoratorString(cls, 'Service', 'basePath') || '';
      for (const member of cls.members) {
        if (!ts.isMethodDeclaration(member) || !member.body) continue;
        const get = (k) => decoratorString(member, 'ResAuthorize', k);
        const action = get('action'),
          domain = get('domain') || decoratorString(cls, 'Service', 'domain');
        let type = get('type') || decoratorString(cls, 'Service', 'type');
        if (!domain || !type || !action) continue;
        if (type.endsWith('-'))
          type += decoratorString(cls, 'Service', 'title') || '';
        const expression = [domain, type, get('res') || '', action].join(':');
        function visit(node) {
          if (
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.expression.kind === ts.SyntaxKind.ThisKeyword
          ) {
            const verb = {
              get: 'GET',
              post: 'POST',
              put: 'PUT',
              deleteRequest: 'DELETE',
              patch: 'PATCH',
            }[node.expression.name.text];
            const path = node.arguments[0];
            if (verb && path && ts.isStringLiteralLike(path)) {
              const key =
                verb +
                ' /com.levin.oak.base/V1/api/' +
                [base, path.text].filter(Boolean).join('/').replace(/^\/+/, '');
              permissions.set(
                key,
                permissions.has(key) && permissions.get(key) !== expression
                  ? null
                  : expression,
              );
            }
          }
          ts.forEachChild(node, visit);
        }
        visit(member.body);
      }
    }
  }
  return permissions;
}

// 每次以业务源码为准，不把生成的绑定当作新的业务服务。
export async function syncAgentCatalog({
  repoRoot = root,
  check = false,
  dist = false,
} = {}) {
  const sources = new Map();
  const result = await scanAgentApiCandidates({
    sources,
    repoRoot,
    businessRoot: path.join(repoRoot, 'packages/business'),
  });
  const output = path.join(repoRoot, path.relative(root, target));
  const services = [];
  const bindings = await generateBusinessServiceBindings(
    result,
    sources,
    services,
  );
  const inventory = await readOptional(
    path.join(repoRoot, 'scripts/admin-page-inventory.json'),
  );
  const contracts = inventory
    ? await compileResources({
        sources,
        repoRoot,
        apiDir: path.dirname(output),
        bindings: services,
        inventory: JSON.parse(inventory),
      })
    : null;
  if (!contracts && repoRoot === root) throw new Error('缺少页面清单');

  const files = [
    [output, `${JSON.stringify(result, null, 2)}\n`],
    [path.join(path.dirname(output), 'generated-agent-services.ts'), bindings],
  ];
  if (contracts)
    files.push([
      path.join(path.dirname(output), 'agent-resource-contracts.json'),
      JSON.stringify(contracts, null, 2) + '\n',
    ]);
  const apiDir = path.dirname(output);
  const swaggerFiles = new Map();
  const snapshotFile = path.join(
    repoRoot,
    'scripts/agent-swagger.snapshot.json',
  );
  if (repoRoot === root || (await readOptional(snapshotFile))) {
    const fromFile = process.env.LEVIN_AGENT_OPENAPI_FILE;
    const source = fromFile
      ? parseOpenApi(await readFile(fromFile, 'utf8'))
      : undefined;
    const { index, chunks, snapshot, report } = compileSwagger({
      document: source,
      permissions: collectAuthorization(sources),
      snapshot: source
        ? undefined
        : JSON.parse(await readFile(snapshotFile, 'utf8')),
    });
    if (!index.length) throw Error('Swagger 未生成可调用工具');
    if (source) files.push([snapshotFile, JSON.stringify(snapshot) + '\n']);
    files.push([
      path.join(repoRoot, 'scripts/agent-swagger.coverage.json'),
      JSON.stringify(report, null, 2) + '\n',
    ]);
    swaggerFiles.set('index.json', JSON.stringify(index) + '\n');
    for (const [group, chunk] of chunks)
      swaggerFiles.set(group + '.json', JSON.stringify(chunk) + '\n');
    if (repoRoot === root)
      console.log(
        'OpenAPI 路径',
        report.paths,
        '操作',
        report.total,
        '已生成',
        report.generated,
        '未生成',
        report.missing,
        '模块',
        report.modules,
        '本地权限映射',
        report.localPermissions,
      );
    const directory = path.join(apiDir, 'swagger-tools');
    if (!check) await mkdir(directory, { recursive: true });
    for (const [file, text] of swaggerFiles)
      files.push([path.join(directory, file), text]);
    for (const name of await readdir(directory)) {
      if (swaggerFiles.has(name)) continue;
      if (check || !/^[A-Za-z][A-Za-z0-9_]*Service\.json$/.test(name))
        throw Error('Swagger 工具分片未同步：' + name);
      await unlink(path.join(directory, name));
    }
  }
  let updated = 0;
  for (const [file, text] of files) {
    if ((await readOptional(file)) === text) continue;
    if (check) throw new Error(`AI 接口候选目录或服务绑定已过期：${file}`);
    await writeFile(file, text);
    updated++;
  }
  if (dist) {
    const dir = path.join(
      repoRoot,
      'packages/business/oak-base-admin/dist/modules/com_levin_oak_base/api',
    );
    if (
      contracts &&
      JSON.stringify(
        JSON.parse(
          await readFile(
            path.join(dir, 'agent-resource-contracts.json'),
            'utf8',
          ),
        ),
      ) !== JSON.stringify(contracts)
    )
      throw new Error('打包的业务能力与源码不一致');
    if (swaggerFiles.size) {
      const folder = path.join(dir, 'swagger-tools');
      if ((await readdir(folder)).length !== swaggerFiles.size)
        throw Error('打包的 Swagger 分片数量不一致');
      for (const [file, text] of swaggerFiles) {
        if (
          JSON.stringify(
            JSON.parse(await readFile(path.join(folder, file), 'utf8')),
          ) !== JSON.stringify(JSON.parse(text))
        )
          throw Error('打包的 Swagger 工具与源码不一致：' + file);
      }
    }
    const packed = JSON.parse(
      await readFile(path.join(dir, 'agent-api-candidates.json'), 'utf8'),
    );
    if (JSON.stringify(packed) !== JSON.stringify(result))
      throw new Error('打包的 AI 接口目录与源码不一致');
    const code = await readFile(
      path.join(dir, 'generated-agent-services.mjs'),
      'utf8',
    );
    if (bindingMap(code) !== bindingMap(bindings))
      throw new Error('打包的 AI 服务绑定与源码不一致');
  }
  return { result, updated };
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { result, updated } = await syncAgentCatalog({
    check: process.argv.includes('--check'),
    dist: process.argv.includes('--dist'),
  });
  process.stdout.write(
    `已扫描 ${result.files.length} 个源文件、${result.candidates.length} 个方法；更新 ${updated} 个文件，${result.unresolved.length} 项待核查。\n`,
  );
}
