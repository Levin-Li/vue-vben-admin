// 只生成服务方法引用。权限表达式由运行时读取相同的 @ResAuthorize 元数据。
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { parse } from 'vue/compiler-sfc';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = 'packages/business/oak-base-admin/src/modules/com_levin_oak_base';
const common = 'packages/business/admin-framework/src/framework-commons';
const property = (node, name) =>
  node?.properties?.find((p) => p.name?.text === name)?.initializer;
const literal = (node) =>
  node && ts.isStringLiteralLike(node) ? node.text : undefined;
const flag = (o, k) => property(o, k)?.kind === ts.SyntaxKind.TrueKeyword;
const decorator = (node, name) =>
  ts
    .getDecorators(node)
    ?.find((d) => d.expression.expression?.getText() === name)?.expression;
function walk(node, fn) {
  if (node && fn(node) !== false)
    ts.forEachChild(node, (child) => {
      walk(child, fn);
    });
}
function files(dir, pattern) {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
    .flatMap((e) => {
      const path = join(dir, e.name);
      return e.isDirectory()
        ? e.name === '__tests__'
          ? []
          : files(path, pattern)
        : pattern.test(e.name)
          ? [path]
          : [];
    });
}

export function scan(project = root) {
  const dir = join(project, base),
    framework = join(project, common);
  const units = new Map(),
    services = new Map(),
    paths = new Map();
  const short = (file) => relative(project, file).replaceAll('\\', '/');
  function resolveFile(file, id) {
    const alias = '@levin/admin-framework/framework-commons/';
    const target = id.startsWith('.')
      ? resolve(dirname(file), id)
      : id.startsWith(alias)
        ? join(framework, id.slice(alias.length))
        : null;
    if (
      !target ||
      (!target.startsWith(dir + '/') && !target.startsWith(framework + '/'))
    )
      return;
    return [target, target + '.ts', target + '/index.ts'].find(
      (f) => /\.(ts|vue)$/.test(f) && existsSync(f),
    );
  }
  function unit(file) {
    if (units.has(file)) return units.get(file);
    const code = readFileSync(file, 'utf8');
    const sfc = file.endsWith('.vue')
      ? parse(code, { filename: file })
      : undefined;
    if (sfc?.errors.length) throw new Error('无法解析 ' + short(file));
    const blocks = sfc?.descriptor;
    const source = ts.createSourceFile(
      file,
      blocks
        ? [blocks.script, blocks.scriptSetup]
            .map((s) => s?.content || '')
            .join('\n')
        : code,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    if (source.parseDiagnostics.length)
      throw new Error('脚本语法错误 ' + short(file));
    const defs = new Map(),
      imports = new Map();
    for (const n of source.statements) {
      if (ts.isImportDeclaration(n) && !n.importClause?.isTypeOnly) {
        const from = resolveFile(file, n.moduleSpecifier.text);
        if (!from) continue;
        const clause = n.importClause;
        if (clause?.name) imports.set(clause.name.text, [from, 'default']);
        for (const item of clause?.namedBindings?.elements || []) {
          if (!item.isTypeOnly)
            imports.set(item.name.text, [
              from,
              item.propertyName?.text || item.name.text,
            ]);
        }
      }
      if (ts.isVariableStatement(n))
        for (const d of n.declarationList.declarations)
          if (d.name.text && d.initializer)
            defs.set(d.name.text, d.initializer);
      if (ts.isFunctionDeclaration(n) && n.name) defs.set(n.name.text, n);
    }
    const result = { source, defs, imports, template: blocks?.template?.ast };
    units.set(file, result);
    return result;
  }
  for (const file of [
    ...files(join(dir, 'api'), /service\.ts$/),
    join(framework, 'app/api/rbac-service.ts'),
  ].filter(existsSync)) {
    const u = unit(file);
    for (const cls of u.source.statements.filter(ts.isClassDeclaration)) {
      const path = literal(
        property(decorator(cls, 'Service')?.arguments[0], 'basePath'),
      );
      if (!path || !cls.name) continue;
      const methods = new Map();
      for (const method of cls.members.filter(ts.isMethodDeclaration)) {
        const auth = decorator(method, 'ResAuthorize');
        if (!auth) continue;
        const options = auth.arguments[0];
        const name = method.name.text;
        const route = method.body?.statements.flatMap((s) =>
          ts.isReturnStatement(s) &&
          s.expression &&
          ts.isCallExpression(s.expression)
            ? [literal(s.expression.arguments[0])]
            : [],
        )[0];
        const info = {
          path,
          name,
          login:
            flag(options, 'onlyRequireAuthenticated') ||
            flag(options, 'ignored'),
          action: literal(property(options, 'action')),
          route,
        };
        methods.set(name, info);
      }
      const svc = { path, methods };
      // 多个控制器共用前缀时只接受唯一的方法归属。
      if (!paths.has(path)) paths.set(path, new Map());
      const bucket = paths.get(path);
      for (const [name, api] of methods)
        bucket.set(name, bucket.has(name) ? null : api);
      services.set(file + '#' + cls.name.text, svc);
      for (const [name, expr] of u.defs)
        if (
          ts.isNewExpression(expr) &&
          expr.expression.getText() === cls.name.text
        )
          services.set(file + '#' + name, svc);
    }
  }
  function service(file, expr) {
    if (!expr) return;
    if (ts.isNewExpression(expr)) expr = expr.expression;
    const [src, name] = unit(file).imports.get(expr.text) || [file, expr.text];
    const instance = services.get(src + '#' + name);
    if (instance) return instance;
    const local = unit(src).defs.get(name);
    if (local && ts.isNewExpression(local) && local.expression !== expr)
      return service(src, local.expression);
  }
  const pages = {},
    audit = {};
  for (const file of files(join(dir, 'views'), /^index\.vue$/)) {
    const page = relative(dirname(dirname(dir)), file).replaceAll('\\', '/');
    const seenReads = new Map(),
      refs = new Map(),
      review = new Set(),
      login = new Set(),
      visited = new Set(),
      components = new Set();
    const note = (src, issue) =>
      review.add(
        short(src)
          .replace(base + '/', '')
          .replace(common + '/', 'framework/') +
          ' ' +
          issue,
      );
    function add(src, scope, api, reason) {
      if (!api) {
        note(src, reason + ' 未匹配已声明接口');
        return;
      }
      if (api.login) {
        login.add(api.path + '/' + api.name);
        return;
      }
      const dictionary = api.path === '/Dict' && api.name === 'retrieveByCode';
      if (
        !api.action ||
        !scope ||
        (!dictionary &&
          !/^(查询|查看|获取|搜索|选择|读取|加载|检索|列出|分页|列表|下拉)/.test(
            api.action,
          ))
      ) {
        note(
          src,
          reason + ' ' + api.path + '/' + api.name + ' 需确认归属或动作',
        );
        return;
      }
      if (
        !dictionary &&
        scope === 'basic' &&
        api.name !== 'list' &&
        /详情|明细/.test(api.action)
      ) {
        note(src, reason + ' 详情不自动归入基本权限');
        return;
      }
      if (paths.get(api.path)?.get(api.name) !== api) {
        note(src, reason + ' 服务路径不唯一');
        return;
      }
      if (!refs.has(scope)) refs.set(scope, new Set());
      refs.get(scope).add(api.path + '/' + api.name);
    }
    // 沿已知调用点追踪函数、变量和具名导入。条件分支只报告，不猜测其必要性。
    function trace(src, node, scope, reason) {
      if (!node) return;
      const id = src + ':' + node.pos + ':' + scope + ':' + reason;
      if (visited.has(id)) return;
      visited.add(id);
      const u = unit(src);
      const follow = (name) => {
        const [owner, sym] = u.imports.get(name) || [src, name];
        if (
          sym === 'createPageRoleOptionsLoader' ||
          sym === 'getSessionRoleOptions'
        ) {
          add(
            src,
            scope,
            paths.get('/Role')?.get('listUserRoleCode'),
            reason + ' 角色选项',
          );
          return;
        }
        const value = unit(owner).defs.get(sym);
        if (value) trace(owner, value, scope, reason);
        else if (/Options|Loader|Service|Api|fetch|load[A-Z]/.test(name))
          note(src, reason + ' ' + name + ' 需检查动态绑定');
      };
      if (ts.isIdentifier(node)) {
        follow(node.text);
        return;
      }
      walk(node, (n) => {
        if (
          ts.isIfStatement(n) ||
          ts.isConditionalExpression(n) ||
          ts.isSwitchStatement(n) ||
          (ts.isBinaryExpression(n) &&
            [
              ts.SyntaxKind.AmpersandAmpersandToken,
              ts.SyntaxKind.BarBarToken,
              ts.SyntaxKind.QuestionQuestionToken,
            ].includes(n.operatorToken.kind))
        ) {
          ts.forEachChild(n, (child) => {
            trace(src, child, null, reason);
          });
          return false;
        }
        if (ts.isCallExpression(n)) {
          const exp = n.expression;
          if (ts.isIdentifier(exp)) {
            if (
              [
                'buildModuleOptionsLoader',
                'buildOptionsLoader',
                'moduleFetchOptions',
                'fetchOptions',
              ].includes(exp.text)
            ) {
              const url = literal(n.arguments[0]);
              const parts = url?.match(/^(\/[^/]+)\/([^/]+)$/);
              const api = parts && paths.get(parts[1])?.get(parts[2]);
              add(
                src,
                scope,
                api?.route === parts?.[2] ? api : undefined,
                reason + ' ' + (url || '动态选项地址'),
              );
              return false;
            }
            if (
              /^(build(Module)?(Dict|Enum)OptionsLoader|moduleFetch(Dict|Enum)Options)$/.test(
                exp.text,
              )
            ) {
              if (exp.text.includes('Dict'))
                add(
                  src,
                  scope,
                  paths.get('/Dict')?.get('retrieveByCode'),
                  reason + ' 字典选项',
                );
              else login.add('EnumController');
              return false;
            }
            if (u.defs.has(exp.text) || u.imports.has(exp.text))
              follow(exp.text);
          } else if (ts.isPropertyAccessExpression(exp)) {
            const svc = service(src, exp.expression);
            if (
              !svc &&
              exp.expression.getText() === 'rbacService' &&
              paths.get('/rbac')?.get(exp.name.text)?.login
            ) {
              login.add('/rbac/' + exp.name.text);
              return false;
            }
            if (svc)
              add(
                src,
                scope,
                svc.methods.get(exp.name.text),
                reason + ' ' + exp.getText(),
              );
            else if (/(service|api|client)$/i.test(exp.expression.getText()))
              note(src, reason + ' ' + exp.getText() + ' 动态服务');
          } else if (ts.isElementAccessExpression(exp))
            note(src, reason + ' 动态方法');
        }
      });
    }
    function inspect(src, scope) {
      const mark = src + ':' + scope;
      if (components.has(mark)) return;
      components.add(mark);
      const u = unit(src);
      walk(u.source, (n) => {
        if (
          ts.isCallExpression(n) &&
          ['onMounted', 'onBeforeMount'].includes(n.expression.getText())
        ) {
          trace(src, n.arguments[0], scope, '页面初始化');
        }
        if (
          ts.isCallExpression(n) &&
          ts.isPropertyAccessExpression(n.expression)
        ) {
          const method = service(src, n.expression.expression)?.methods.get(
            n.expression.name.text,
          );
          if (
            method &&
            !method.login &&
            !refs.get('basic')?.has(method.path + '/' + method.name) &&
            /^(查询|查看|获取|搜索|选择|读取|加载|检索|列出|分页|列表|下拉)/.test(
              method.action || '',
            )
          ) {
            seenReads.set(method.path + '/' + method.name, src);
          }
        }
        if (!ts.isObjectLiteralExpression(n)) return;
        const query = property(n, 'queryPermission');
        const explicit =
          query &&
          ts.isCallExpression(query) &&
          query.expression.getText() === 'buildApiMethodPermissions';
        const primaryMethod = explicit
          ? literal(query.arguments[1])
          : undefined;
        if (explicit && scope === 'basic') {
          const lookup =
            service(src, query.arguments[0])?.methods.get(primaryMethod) ||
            paths.get(literal(property(n, 'apiBase')))?.get(primaryMethod);
          add(src, 'basic', lookup, '页面查询声明');
        }
        const instance = property(n, 'apiService');
        if (instance && !query && scope === 'basic') {
          const path = literal(property(n, 'apiBase'));
          const primary =
            service(src, instance)?.methods.get('list') ||
            paths.get(path)?.get('list');
          const list = property(instance, 'list');
          if (primary) add(src, 'basic', primary, 'CRUD 列表');
          else if (list) trace(src, list, 'basic', '适配器列表');
          else note(src, 'CRUD 未解析列表适配器');
        }
        if (
          !instance &&
          !query &&
          literal(property(n, 'apiBase')) &&
          property(n, 'fields') &&
          scope === 'basic'
        ) {
          const path = literal(property(n, 'apiBase'));
          const api = paths.get(path)?.get('list');
          if (api?.route === 'list') add(src, 'basic', api, 'CRUD 列表路径');
        }
        const edit = property(n, 'loadEditRecord');
        if (edit) trace(src, edit, 'update', '编辑回显');
        const loader = property(n, 'loadOptions');
        if (loader && scope !== null) {
          const reason =
            '下拉 ' +
            (literal(property(n, 'key')) || loader.getText().slice(0, 45));
          if (
            n.properties.some((p) =>
              /visible|hidden|permission|platform/i.test(p.name?.text || ''),
            )
          ) {
            note(src, reason + ' 条件显示');
            return;
          }
          if (flag(n, 'search')) trace(src, loader, scope, reason);
          else if (
            scope === 'basic' &&
            property(n, 'form')?.kind !== ts.SyntaxKind.FalseKeyword
          ) {
            if (!flag(n, 'disabledOnEdit'))
              trace(src, loader, 'update', reason);
            if (!flag(n, 'disabledOnCreate'))
              trace(src, loader, 'create', reason);
          } else trace(src, loader, scope === 'basic' ? null : scope, reason);
        }
        const handler = property(n, 'handler'),
          permission = property(n, 'permission');
        if (
          handler &&
          permission &&
          ts.isCallExpression(permission) &&
          permission.expression.getText() === 'buildApiMethodPermissions'
        ) {
          const op = literal(permission.arguments[1]);
          if (op) trace(src, handler, op, '操作 ' + op);
        }
      });
      function visit(el, context) {
        const props = el.props || [];
        const slot = props.find((p) => p.name === 'slot')?.arg?.content;
        if (context && slot?.startsWith('search-field-')) context = 'basic';
        else if (context && slot?.startsWith('create-')) context = 'create';
        else if (context && slot?.startsWith('edit-')) context = 'update';
        else if (slot?.startsWith('form-')) context = null;
        if (
          props.some(
            (p) =>
              ['if', 'else-if', 'else', 'show'].includes(p.name) ||
              ['open', 'visible'].includes(p.arg?.content),
          )
        )
          context = null;
        const tag = el.tag?.replace(/(^|-)(\w)/g, (_, a, b) => b.toUpperCase());
        const imported = u.imports.get(tag)?.[0];
        if (imported?.endsWith('.vue') && tag !== 'CrudPage')
          inspect(imported, context);
        const events = new Set(['create', 'update', 'retrieve', 'delete']);
        for (const p of props) {
          const arg = p.arg?.content,
            exp = p.exp?.content;
          if (!arg || !exp) continue;
          const op = p.name === 'on' && events.has(arg) ? arg : context;
          if (
            (p.name === 'on' && events.has(arg)) ||
            /^load-|^load[A-Z]|-load-api$/.test(arg)
          ) {
            const name = exp.match(/^(?:\(\)\s*=>\s*)?(\w+)/)?.[1];
            if (name && u.defs.has(name))
              trace(src, u.defs.get(name), op, '组件 ' + arg);
            else note(src, '组件 ' + arg + ' 动态回调');
          }
        }
        for (const child of el.children || []) visit(child, context);
      }
      if (u.template) visit(u.template, scope);
    }
    inspect(file, 'basic');
    for (const name of [
      'config.ts',
      'crud-config.ts',
      'report-crud-config.ts',
      'definition-crud-adapter.ts',
    ]) {
      const src = join(dirname(file), name);
      if (existsSync(src)) inspect(src, 'basic');
    }
    for (const [api, src] of seenReads)
      if (![...refs.values()].some((set) => set.has(api)))
        note(src, api + ' 未定位到唯一触发操作');
    if (!refs.get('basic')?.size && !login.size)
      note(file, '未确定需要额外授权的列表或初始化接口');
    pages[page] = Object.fromEntries(
      [...refs].sort().map(([k, v]) => [k, [...v].sort()]),
    );
    audit[page] = {
      dependencies: pages[page],
      authenticatedOnly: [...login].sort(),
      review: [...review].sort(),
    };
  }
  return { pages, audit };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { pages, audit } = scan();
  for (const [file, data] of [
    [join(root, base, 'generated-menu-permissions.json'), pages],
    [join(root, 'scripts/menu-permission-report.json'), audit],
  ]) {
    const content = JSON.stringify(data, null, 2) + '\n';
    if (process.argv.includes('--check')) {
      if (!existsSync(file) || readFileSync(file, 'utf8') !== content)
        throw Error('菜单依赖过期，请执行 pnpm run scan:menu-permissions');
    } else writeFileSync(file, content);
  }
  if (process.argv.includes('--dist')) {
    const dist = join(
      root,
      base.replace('/src/', '/dist/'),
      'generated-menu-permissions.json',
    );
    if (
      !existsSync(dist) ||
      JSON.stringify(JSON.parse(readFileSync(dist, 'utf8'))) !==
        JSON.stringify(pages)
    )
      throw Error('构建包的菜单权限清单未同步');
  }
  console.log(
    '页面',
    Object.keys(pages).length,
    '基本权限',
    Object.values(pages).filter((p) => p.basic).length,
    '操作依赖',
    Object.values(pages).filter((p) =>
      Object.keys(p).some((k) => k !== 'basic'),
    ).length,
    '待核查',
    Object.values(audit).reduce((n, p) => n + p.review.length, 0),
  );
}
