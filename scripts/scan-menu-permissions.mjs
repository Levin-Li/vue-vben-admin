// 只生成服务方法引用。权限表达式由运行时读取相同的 @ResAuthorize 元数据。
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  resolveTriggers,
  callbackMember,
  operationIndex,
} from './menu-operation-triggers.mjs';
import { indexPolicies, summarize } from './menu-permission-diagnostics.mjs';
import { parse } from 'vue/compiler-sfc';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = 'packages/business/oak-base-admin/src/modules/com_levin_oak_base';
const common = 'packages/business/admin-framework/src/framework-commons';
const property = (node, name) => {
  const p = node?.properties?.find((p) => p.name?.text === name);
  return (
    p &&
    (ts.isMethodDeclaration(p)
      ? p
      : ts.isShorthandPropertyAssignment(p)
        ? p.name
        : p.initializer)
  );
};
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

// 只用于判定调用用途。服务级标记不能添加授权，也不能绕过后端契约。
function requestUsage(method, base, parts, policy) {
  const tags = ts
    .getJSDocTags(method)
    .filter((t) => t.tagName.text === 'permissionUsage');
  const tag = tags[0]?.comment;
  const where = () =>
    method.getSourceFile().fileName + ' ' + method.name.getText();
  if (tags.length && (tags.length !== 1 || !['read', 'effect'].includes(tag)))
    throw Error(where() + ' 无效 permissionUsage，允许 read 或 effect');
  // 非标准返回形式只有显式标注时才深入解析。
  if (
    !tag &&
    !method.body?.statements.some(
      (s) =>
        ts.isReturnStatement(s) &&
        s.expression &&
        ts.isCallExpression(s.expression),
    )
  )
    return;
  const calls = [];
  walk(method.body, (n) => {
    if (
      ts.isCallExpression(n) &&
      ts.isPropertyAccessExpression(n.expression) &&
      n.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      /^(get|post|put|patch|deleteRequest)$/.test(n.expression.name.text)
    )
      calls.push(n);
  });
  const call = calls.length === 1 ? calls[0] : undefined;
  const route = literal(call?.arguments[0]);
  const verb = call?.expression.name.text
    .replace('deleteRequest', 'delete')
    .toUpperCase();
  const endpoint = base && route && base + '/' + route;
  const operation =
    parts.every(Boolean) && parts[0] + ':' + parts[1] + '::' + parts[2];
  if (
    !endpoint ||
    !operation ||
    policy(endpoint, verb)?.operation !== operation
  ) {
    if (tag)
      throw Error(
        where() + ' permissionUsage 需要唯一匹配的请求和后端权限契约',
      );
    return;
  }
  const standardWrite =
    verb === 'POST' && route === 'create' && parts[2] === '新增';
  if (
    tag === 'read' &&
    (standardWrite ||
      !['POST', 'GET'].includes(verb) ||
      ['create', 'delete', 'update', 'save'].includes(route))
  )
    throw Error(where() + ' 写操作不可声明为 permissionUsage read');
  const kind =
    tag ||
    (standardWrite
      ? 'effect'
      : verb === 'GET' &&
          /^(查询|查看|获取|搜索|选择|读取|加载|检索|列出|分页|列表|下拉)/.test(
            parts[2],
          )
        ? 'read'
        : undefined);
  if (kind)
    return {
      kind,
      verb,
      endpoint,
      operation,
      source: tag ? '服务声明' : '契约推导',
    };
}

export function scan(project = root) {
  const dir = join(project, base),
    framework = join(project, common);
  const policy = indexPolicies(dir);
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
            .filter(Boolean)
            .sort((a, b) => a.loc.start.offset - b.loc.start.offset)
            .reduce(
              (text, block) =>
                text +
                code
                  .slice(text.length, block.loc.start.offset)
                  .replace(/[^\n]/g, ' ') +
                block.content,
              '',
            )
        : code,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    if (source.parseDiagnostics.length)
      throw new Error('脚本语法错误 ' + short(file));
    const starExports = [];
    const defs = new Map(),
      imports = new Map();
    for (const n of source.statements) {
      if (ts.isImportDeclaration(n) && !n.importClause?.isTypeOnly) {
        const from = resolveFile(file, n.moduleSpecifier.text);
        if (n.moduleSpecifier.text === '@levin/admin-framework') {
          for (const item of n.importClause?.namedBindings?.elements || []) {
            if (
              !item.isTypeOnly &&
              (item.propertyName?.text || item.name.text) === 'UserOrgSelector'
            )
              imports.set(item.name.text, [
                join(framework, 'shared/user-org-selector.vue'),
                'default',
              ]);
          }
        }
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
      if (ts.isExportDeclaration(n) && n.moduleSpecifier && !n.isTypeOnly) {
        const from = resolveFile(file, n.moduleSpecifier.text);
        if (from && !n.exportClause) starExports.push(from);
        if (from)
          for (const e of n.exportClause?.elements || []) {
            if (!e.isTypeOnly)
              imports.set(e.name.text, [
                from,
                e.propertyName?.text || e.name.text,
              ]);
          }
      }
      if (ts.isVariableStatement(n))
        for (const d of n.declarationList.declarations)
          if (d.name.text && d.initializer)
            defs.set(d.name.text, d.initializer);
      if (ts.isFunctionDeclaration(n) && n.name) defs.set(n.name.text, n);
    }
    const result = {
      source,
      defs,
      imports,
      starExports,
      template: blocks?.template?.ast,
    };
    units.set(file, result);
    return result;
  }
  for (const file of [
    ...files(join(dir, 'api'), /service\.ts$/),
    ...(existsSync(join(framework, 'app/api'))
      ? files(join(framework, 'app/api'), /service\.ts$/)
      : []),
  ].filter(existsSync)) {
    const u = unit(file);
    for (const cls of u.source.statements.filter(ts.isClassDeclaration)) {
      const path = literal(
        property(decorator(cls, 'Service')?.arguments[0], 'basePath'),
      );
      const controller = literal(
        property(decorator(cls, 'Service')?.arguments[0], 'controllerClass'),
      );
      if ((!path && !controller) || !cls.name) continue;
      const methods = new Map();
      for (const method of cls.members.filter(ts.isMethodDeclaration)) {
        const auth = decorator(method, 'ResAuthorize');
        const options = auth?.arguments[0];
        const name = method.name.text;
        const route = method.body?.statements.flatMap((s) =>
          ts.isReturnStatement(s) &&
          s.expression &&
          ts.isCallExpression(s.expression)
            ? [literal(s.expression.arguments[0])]
            : [],
        )[0];
        const parts = ['domain', 'type', 'action'].map((name) =>
          literal(property(options, name)),
        );
        const inherited =
          !path && parts.every(Boolean)
            ? policy.uniqueEndpoint(
                controller,
                parts[0] + ':' + parts[1] + '::' + parts[2],
              )
            : undefined;
        const info = {
          usage: requestUsage(method, path, parts, policy),
          inherited,
          path: path || controller,
          name,
          declared: !!auth,
          operation: !!decorator(method, 'CRUD.Op'),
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
      if (path && !paths.has(path)) paths.set(path, new Map());
      const bucket = path ? paths.get(path) : new Map();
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
  function constant(file, expr, seen = new Set()) {
    if (!expr) return;
    if (ts.isStringLiteralLike(expr)) return expr.text;
    if (!ts.isIdentifier(expr) || seen.has(expr)) return;
    seen.add(expr);
    const [src, name] = unit(file).imports.get(expr.text) || [file, expr.text];
    const def = unit(src).defs.get(name);
    if (
      def &&
      ts.isVariableDeclaration(def.parent) &&
      def.parent.parent.flags & ts.NodeFlags.Const
    )
      return constant(src, def, seen);
  }
  // 只沿唯一的公开转出继续解析。星号导入存在歧义时保留原诊断。
  function exported(file, name, seen = new Set()) {
    const key = file + '#' + name;
    if (seen.has(key)) return [];
    seen.add(key);
    const u = unit(file);
    if (u.defs.has(name)) {
      const def = u.defs.get(name);
      const stmt = ts.isVariableDeclaration(def.parent)
        ? def.parent.parent.parent
        : def;
      return stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
        ? [[file, name]]
        : [];
    }
    if (
      u.imports.has(name) &&
      u.source.statements.some(
        (n) =>
          ts.isExportDeclaration(n) &&
          n.exportClause?.elements?.some((e) => e.name.text === name),
      )
    ) {
      return exported(...u.imports.get(name), seen);
    }
    return u.starExports.flatMap((from) => exported(from, name, seen));
  }
  function origin(file, name) {
    const matches = exported(file, name);
    return matches.length === 1 ? matches[0] : [file, name];
  }
  function service(file, expr, seen = new Set()) {
    if (seen.has(expr)) return;
    seen.add(expr);
    if (!expr) return;
    if (ts.isNewExpression(expr)) expr = expr.expression;
    const [src, name] = unit(file).imports.get(expr.text) || [file, expr.text];
    const instance = services.get(origin(src, name).join('#'));
    if (instance) return instance;
    const local = unit(src).defs.get(name);
    if (local && (ts.isNewExpression(local) || ts.isIdentifier(local)))
      return service(src, local, seen);
  }
  const pages = {},
    audit = {};
  const entries = new Set(files(join(dir, 'views'), /^index\.vue$/));
  const routes = join(dir, 'admin-crud.ts');
  if (existsSync(routes))
    walk(unit(routes).source, (n) => {
      if (
        !ts.isCallExpression(n) ||
        n.expression.kind !== ts.SyntaxKind.ImportKeyword
      )
        return;
      const view = literal(n.arguments[0]);
      if (!view?.startsWith('./views/') || !view.endsWith('.vue')) return;
      const target = resolveFile(routes, view);
      if (!target) throw Error('路由页面不存在 ' + view);
      entries.add(target);
    });
  const frameworkRoutes = join(framework, 'app/router/routes');
  if (existsSync(frameworkRoutes))
    for (const src of files(frameworkRoutes, /\.ts$/)) {
      walk(unit(src).source, (n) => {
        if (
          !ts.isCallExpression(n) ||
          n.expression.getText() !== 'resolveAdminPage'
        )
          return;
        const view = literal(n.arguments[0]);
        if (!view?.endsWith('.vue')) return;
        const target = view.startsWith('/system/com_levin_oak_base/')
          ? join(dir, 'views', view.slice('/system/com_levin_oak_base/'.length))
          : join(framework, 'app/views', view);
        if (!existsSync(target)) throw Error('框架路由页面不存在 ' + view);
        entries.add(target);
      });
    }
  for (const file of entries) {
    const page = file.startsWith(framework + '/')
      ? 'framework/' + relative(framework, file).replaceAll('\\', '/')
      : relative(dirname(dirname(dir)), file).replaceAll('\\', '/');
    const seenReads = new Map(),
      refs = new Map(),
      contracts = {},
      conditional = new Map(),
      modelOperations = [],
      selectorBindings = new Set(),
      handledSites = new Set(),
      declaredActions = {},
      operationOwners = new Map(),
      origins = new Map(),
      evidence = new Set(),
      review = new Set(),
      login = new Set(),
      visited = new Set(),
      components = new Set();
    const positions = new Map(),
      currentNodes = new Map(),
      analyzed = new Set(),
      requests = new Map();
    const pathOf = (src) =>
      short(src)
        .replace(base + '/', '')
        .replace(common + '/', 'framework/');
    function remember(src, api, node, issue) {
      const at = location(src);
      if (!node?.getSourceFile || !api || !api.path) return;
      const ref = api.path + '/' + api.name;
      const key = at + ' ' + ref + ' ' + node.pos;
      if (!requests.has(key))
        requests.set(key, { file: src, node, ref, at, api, issues: new Set() });
      const request = requests.get(key);
      if (issue) request.issues.add(issue);
      return request;
    }
    function locate(src, node) {
      currentNodes.set(src, node);
      positions.set(
        src,
        node.loc?.start.line ??
          unit(src).source.getLineAndCharacterOfPosition(node.getStart()).line +
            1,
      );
    }
    const location = (src) =>
      short(src)
        .replace(base + '/', '')
        .replace(common + '/', 'framework/') +
      ':' +
      (positions.get(src) || 1);
    const note = (src, issue, api) => {
      const text = location(src) + ' ' + issue.replace(/\s+/g, ' ');
      review.add(text);
      if (api) remember(src, api, currentNodes.get(src), text);
    };
    // 条件依赖只能用于展示和诊断，不进入 refs 或角色写入。
    function candidate(src, endpoint, condition, verb, at = location(src)) {
      const contract = policy(endpoint, verb);
      if (!contract) return false;
      const record = { at, endpoint, condition, operation: contract.operation };
      conditional.set(JSON.stringify(record), record);
      handledSites.add(location(src) + ' ' + endpoint);
      return true;
    }
    // 解析局部表单工厂里的闭包。遇到形参或重名声明停止向外查找。
    function local(node, name) {
      for (let p = node.parent; p && !ts.isSourceFile(p); p = p.parent) {
        if (
          ts.isFunctionLike(p) &&
          p.parameters.some((x) => x.name.getText() === name)
        )
          return null;
        if (!ts.isBlock(p)) continue;
        for (const st of p.statements) {
          if (ts.isFunctionDeclaration(st) && st.name?.text === name) return st;
          if (ts.isVariableStatement(st))
            for (const decl of st.declarationList.declarations)
              if (decl.name.getText() === name)
                return st.declarationList.flags & ts.NodeFlags.Const
                  ? (decl.initializer ?? null)
                  : null;
        }
      }
    }
    let guard;
    const factoryLoaders = new Map();
    // 调用点只传播确定的字符串实参。模板路径遇到无法穷举的分支时保留告警。
    const params = new Map();
    const servicesForProps = new Map();
    function strings(src, node) {
      if (!node) return [];
      if (ts.isConditionalExpression(node)) {
        const a = strings(src, node.whenTrue),
          b = strings(src, node.whenFalse);
        return a.length && b.length ? [...new Set([...a, ...b])] : [];
      }
      if (ts.isIdentifier(node)) {
        for (let fn = node.parent; fn; fn = fn.parent) {
          if (!ts.isFunctionLike(fn)) continue;
          const index = fn.parameters.findIndex(
            (arg) => arg.name.getText() === node.text,
          );
          if (index !== -1) return params.get(fn)?.[index] || [];
        }
      }
      const text = constant(src, node);
      return text === undefined ? [] : [text];
    }
    function urls(src, node) {
      if (!node || !ts.isTemplateExpression(node)) return strings(src, node);
      let values = [node.head.text];
      for (const span of node.templateSpans) {
        const options =
          span.expression.getText() === 'OAK_BASE_API_MODULE'
            ? ['']
            : strings(src, span.expression);
        if (!options.length || values.length * options.length > 16) return [];
        values = values.flatMap((a) =>
          options.map((b) => a + b + span.literal.text),
        );
      }
      return values;
    }
    function userPaths(src, reason, tenant) {
      const urls = tenant
        ? ['/User/list', '/User/selectorCandidates']
        : ['/User/list'];
      for (const url of urls)
        if (
          !candidate(
            src,
            url,
            reason +
              (tenant
                ? url.endsWith('list')
                  ? ' · 未指定租户'
                  : ' · 已指定租户'
                : ''),
            'GET',
          )
        )
          note(src, reason + ' ' + url + ' 缺少唯一后端契约');
    }
    function orgPaths(src, tenant) {
      for (const name of [
        'fetchAuthorizedOrgTree',
        ...(tenant ? ['fetchAuthorizedOrgTreeByTenant'] : []),
      ]) {
        const api = paths.get('/rbac')?.get(name);
        if (api?.login) login.add('/rbac/' + name);
        else note(src, '默认组织树 ' + name + ' 未匹配已声明接口');
      }
    }
    function selector(src, el, props) {
      locate(src, el);
      const prop = (name) =>
        props.find((p) => p.arg?.content === name || p.name === name);
      const org = prop('org-load-api') || prop('load-org-tree');
      const user = prop('user-load-api') || prop('load-users');
      const types = prop('selectable-types')?.exp?.content;
      const orgOnly = /^\[\s*['"]org['"]\s*\]$/.test(types || '');
      const path = prop('user-list-path');
      if (!org) orgPaths(src, false);
      if (!user && !orgOnly) {
        if (path) {
          const url =
            path.value?.content ??
            path.exp?.content?.match(/^['"](\/[^'"]+)['"]$/)?.[1];
          if (!url || !candidate(src, url, '展开用户 · 自定义列表', 'GET'))
            note(src, '用户选择器 userListPath 动态服务');
        } else userPaths(src, '展开用户 · 默认列表', false);
      }
      if (props.some((p) => p.name === 'bind' && !p.arg))
        note(src, '选择器整组属性 动态回调');
      selectorBindings.add(
        [
          location(src),
          org?.exp?.content || '默认组织树',
          orgOnly ? '仅组织' : user?.exp?.content || '列表路径',
        ].join(' · '),
      );
    }
    function add(src, scope, api, reason) {
      if (!api) {
        note(src, reason + ' 未匹配已声明接口');
        return;
      }
      if (scope === false) return;
      if (!api.declared) {
        const endpoint = api.path + '/' + (api.route || api.name);
        const known = api.route && policy(endpoint);
        if (scope && known)
          throw Error(
            location(src) +
              ' ' +
              endpoint +
              ' 存在后端契约但服务未声明 ResAuthorize',
          );
        note(src, reason + ' ' + endpoint + ' 未匹配已声明接口');
        return;
      }
      if (api.login) {
        login.add(api.path + '/' + api.name);
        return;
      }
      if (
        scope &&
        operationOwners.get(scope) === api &&
        api.operation &&
        !/^(查询|查看|获取|搜索|选择|读取|加载|检索|列出|分页|列表|下拉)/.test(
          api.action || '',
        )
      ) {
        const key = api.path + '/' + api.name;
        const contract = policy(api.path + '/' + (api.route || api.name));
        if (contract) contracts[key] = contract;
        declaredActions[scope] = key;
        return;
      }
      if (api.usage?.kind === 'effect') {
        note(
          src,
          reason + ' ' + api.path + '/' + api.name + ' 需确认归属或动作',
          api,
        );
        return;
      }
      if (api.inherited) {
        if (
          !/^(查询|查看|读取|选择|获取|搜索)/.test(api.action) ||
          !candidate(src, api.inherited, reason + ' · 继承服务调用')
        )
          note(src, reason + ' ' + api.inherited + ' 需确认归属或动作');
        return;
      }
      if (
        !scope &&
        guard &&
        api.action &&
        /^(查询|查看|读取|选择|获取|搜索)/.test(api.action) &&
        candidate(
          src,
          api.path + '/' + (api.route || api.name),
          guard.reason,
          undefined,
          guard.at,
        )
      )
        return;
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
          api,
        );
        return;
      }
      if (
        !dictionary &&
        scope === 'basic' &&
        api.name !== 'list' &&
        /详情|明细/.test(api.action)
      ) {
        note(src, reason + ' 详情不自动归入基本权限', api);
        return;
      }
      if (paths.get(api.path)?.get(api.name) !== api) {
        note(src, reason + ' 服务路径不唯一');
        return;
      }
      const current = currentNodes.get(src);
      if (current?.getSourceFile && ts.isCallExpression(current))
        remember(src, api, current);
      if (!refs.has(scope)) refs.set(scope, new Set());
      const key = api.path + '/' + api.name;
      const wire = api.route ? api.path + '/' + api.route : key;
      const found = policy(wire);
      if (found) contracts[key] = found;
      else if (existsSync(join(dir, 'api/data-attr-contract.json')))
        note(src, key + ' 缺少唯一后端契约');
      const cause = scope + ' ' + key;
      if (!origins.has(cause)) origins.set(cause, new Set());
      origins.get(cause).add(location(src));
      refs.get(scope).add(key);
      evidence.add(
        [scope, api.path + '/' + api.name, reason, location(src)].join(' · '),
      );
    }
    // 沿已知调用点追踪函数、变量和具名导入。条件分支只报告，不猜测其必要性。
    function trace(src, node, scope, reason) {
      if (!node || scope === false) return;
      locate(src, node);
      const id =
        JSON.stringify(
          [...(servicesForProps.get(src) || [])].map((item) => item.path),
        ) +
        src +
        ':' +
        node.pos +
        ':' +
        scope +
        ':' +
        reason +
        ':' +
        (guard?.at || '') +
        JSON.stringify([...params.values()]);
      if (visited.has(id)) return;
      visited.add(id);
      const u = unit(src);
      const follow = (name, at = node) => {
        const binding = local(at, name);
        if (binding !== undefined) {
          if (binding) trace(src, binding, scope, reason);
          else if (/Options|Loader|Service|Api|fetch|load[A-Z]/.test(name))
            note(src, reason + ' ' + name + ' 需检查动态绑定');
          return;
        }
        let [owner, sym] = u.imports.get(name) || [src, name];
        const links = new Set();
        while (unit(owner).imports.has(sym)) {
          const key = owner + '#' + sym;
          if (links.has(key)) {
            note(src, reason + ' 循环导入需检查动态绑定');
            return;
          }
          links.add(key);
          [owner, sym] = unit(owner).imports.get(sym);
        }
        if (
          ['notifyApiErrorOnce', 'getApiErrorMessage'].includes(sym) &&
          owner.startsWith(framework + '/')
        )
          return;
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
        [owner, sym] = origin(owner, sym);
        const value = unit(owner).defs.get(sym);
        if (value) {
          if (
            ts.isFunctionLike(value) &&
            ts.isCallExpression(at.parent) &&
            at.parent.expression === at
          ) {
            if (params.has(value)) return;
            params.set(
              value,
              at.parent.arguments.map((arg) => strings(src, arg)),
            );
            try {
              trace(owner, value, scope, reason);
            } finally {
              params.delete(value);
            }
          } else trace(owner, value, scope, reason);
        } else if (/Options|Loader|Service|Api|fetch|load[A-Z]/.test(name))
          note(src, reason + ' ' + name + ' 需检查动态绑定');
      };
      if (ts.isIdentifier(node)) {
        follow(node.text);
        return;
      }
      if (ts.isPropertyAccessExpression(node)) {
        const svc = service(src, node.expression);
        if (svc) {
          add(
            src,
            scope,
            svc.methods.get(node.name.text),
            reason + ' ' + node.getText(),
          );
          return;
        }
      }
      walk(node, (n) => {
        locate(src, n);
        if (ts.isCallExpression(n)) {
          const result = callbackMember(src, n, unit, local, origin);
          if (result && !params.has(result.fn)) {
            const { fn, owner, values, member } = result;
            params.set(
              fn,
              values.map((value) => (value === undefined ? [] : [value])),
            );
            try {
              trace(owner, member, null, reason);
            } finally {
              params.delete(fn);
            }
            return false;
          }
        }
        if (
          ts.isConditionalExpression(n) &&
          ts.isBinaryExpression(n.condition) &&
          n.condition.operatorToken.kind ===
            ts.SyntaxKind.EqualsEqualsEqualsToken
        ) {
          const { left, right } = n.condition;
          const fn =
            ts.isIdentifier(left) &&
            [...params.keys()]
              .reverse()
              .find((f) =>
                f.parameters.some((p) => p.name.getText() === left.text),
              );
          if (
            fn &&
            ts.isStringLiteralLike(right) &&
            fn.getSourceFile() === n.getSourceFile()
          ) {
            const values = strings(src, left);
            if (values.length === 1 && local(left, left.text) === null) {
              trace(
                src,
                values[0] === right.text ? n.whenTrue : n.whenFalse,
                null,
                reason,
              );
              return false;
            }
          }
        }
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
          const oldGuard = guard;
          if (!guard && ts.isConditionalExpression(n)) {
            guard = {
              at: location(src),
              reason:
                reason +
                ' · 条件分支 ' +
                n.condition.getText().replace(/\s+/g, ' ').slice(0, 90),
            };
          }
          try {
            ts.forEachChild(n, (child) => {
              trace(src, child, null, reason);
            });
          } finally {
            guard = oldGuard;
          }
          return false;
        }
        if (ts.isCallExpression(n)) {
          const exp = n.expression;
          if (
            ts.isIdentifier(exp) &&
            ['notifyApiErrorOnce', 'getApiErrorMessage'].includes(exp.text) &&
            u.imports.get(exp.text)?.[0].startsWith(framework + '/')
          )
            return false;
          if (ts.isIdentifier(exp)) {
            const [owner, sym] = u.imports.get(exp.text) || [src, exp.text];
            if (
              owner === join(framework, 'shared/crud-user-selector.ts') &&
              ['getCrudUserLoadApi', 'getCrudUserSearchApi'].includes(sym)
            ) {
              userPaths(src, reason + ' · 默认用户候选', !!n.arguments[2]);
              return false;
            }
            if (
              owner === join(framework, 'shared/crud-org-selector.ts') &&
              sym === 'getCrudOrgLoadApi'
            ) {
              orgPaths(src, !!n.arguments[1]);
              return false;
            }
            if (
              [
                'fetchCrudList',
                'moduleFetchCrudList',
                'oakBaseGet',
                'oakBasePost',
              ].includes(sym)
            ) {
              const first = n.arguments[0];
              const url = constant(src, first);
              if (
                url &&
                candidate(
                  src,
                  url,
                  reason + ' · 封装请求',
                  sym === 'oakBasePost' ? 'POST' : 'GET',
                )
              )
                return false;
            }
            if (
              [
                'buildModuleOptionsLoader',
                'buildOptionsLoader',
                'moduleFetchOptions',
                'fetchOptions',
              ].includes(exp.text)
            ) {
              const url = constant(src, n.arguments[0]);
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
            if (
              u.defs.has(exp.text) ||
              u.imports.has(exp.text) ||
              local(exp, exp.text) !== undefined
            )
              follow(exp.text, exp);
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
            else if (exp.expression.getText() === 'requestClient') {
              const arg = n.arguments[0];
              const choices = urls(src, arg);
              const verb = exp.name.text.toUpperCase();
              if (!choices.length)
                note(src, reason + ' ' + exp.getText() + ' 动态服务');
              for (const url of choices) {
                const known = policy(url, verb);
                if (!known) note(src, reason + ' ' + url + ' 动态服务');
                else if (
                  /^(查询|查看|获取|读取|选择)/.test(
                    known.operation.split('::').at(-1),
                  )
                ) {
                  candidate(
                    src,
                    url,
                    reason +
                      ' · ' +
                      (choices.length > 1 ? '路径分支' : '直接请求'),
                    verb,
                  );
                } else
                  note(
                    src,
                    reason +
                      ' ' +
                      url +
                      ' ' +
                      known.operation +
                      ' 需确认归属或动作',
                  );
              }
            } else if (
              exp.expression.getText() === 'props.service' &&
              servicesForProps.has(src)
            ) {
              for (const bound of servicesForProps.get(src)) {
                const api = bound.methods.get(exp.name.text);
                if (
                  !api?.route ||
                  !candidate(
                    src,
                    bound.path + '/' + api.route,
                    reason + ' · 组件服务 ' + bound.path,
                    'GET',
                  )
                )
                  note(
                    src,
                    reason +
                      ' ' +
                      bound.path +
                      '/' +
                      exp.name.text +
                      ' 动态服务',
                  );
              }
            } else if (
              exp.name.text === 'buildRequestPath' &&
              ts.isCallExpression(n.parent) &&
              n.parent.expression.getText() === 'loadDataAttrPolicy' &&
              scope &&
              operationOwners.get(scope) &&
              literal(n.arguments[0]) === scope
            ) {
              const owner = operationOwners.get(scope);
              const endpoint = owner.path + '/' + (owner.route || owner.name);
              const contract = policy(endpoint, literal(n.parent.arguments[0]));
              if (contract) {
                contracts[endpoint] = contract;
                selectorBindings.add(
                  location(src) + ' · 校验字段策略 ' + endpoint,
                );
              } else note(src, endpoint + ' 缺少唯一后端契约');
            } else if (/(service|api|client)$/i.test(exp.expression.getText()))
              note(src, reason + ' ' + exp.getText() + ' 动态服务');
          } else if (ts.isElementAccessExpression(exp)) {
            const values = strings(src, exp.argumentExpression);
            const method = values.length === 1 ? values[0] : undefined;
            const svc = service(src, exp.expression);
            if (method && svc)
              add(
                src,
                scope,
                svc.methods.get(method),
                reason + ' ' + exp.getText(),
              );
            else note(src, reason + ' 动态方法');
          }
        }
      });
    }
    function targetScope(src, n, scope) {
      const create = scope === 'create';
      for (let obj = n; obj; obj = obj.parent) {
        if (!ts.isObjectLiteralExpression(obj)) continue;
        if (
          property(obj, create ? 'allowCreate' : 'allowEdit')?.kind ===
          ts.SyntaxKind.FalseKeyword
        )
          return false;
        const value = property(
          obj,
          create ? 'createPermission' : 'editPermission',
        );
        if (!value) continue;
        const targets = new Set();
        walk(value, (call) => {
          if (
            !ts.isCallExpression(call) ||
            call.expression.getText() !== 'buildApiMethodPermissions'
          )
            return;
          const method = service(src, call.arguments[0])?.methods.get(
            literal(call.arguments[1]),
          );
          if (
            method?.operation &&
            /^(维护|新增|编辑|修改|保存|更新)/.test(method.action || '')
          )
            targets.add(method.name);
        });
        if (targets.size === 1) return [...targets][0];
        if (targets.size > 1) return null;
      }
      return scope;
    }
    function inspect(src, scope, bindings = null) {
      const mark = src + ':' + scope + JSON.stringify(bindings);
      if (components.has(mark)) return;
      components.add(mark);
      analyzed.add(src);
      const u = unit(src);
      // 从配置工厂调用处获取实际传入的选项加载器。相同工厂的多个绑定不做猜测。
      walk(u.source, (call) => {
        if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression))
          return;
        const imported = u.imports.get(call.expression.text);
        if (!imported) return;
        const [owner, name] = imported;
        const fn = unit(owner).defs.get(name);
        if (!fn || !ts.isFunctionLike(fn)) return;
        call.arguments.forEach((obj, i) => {
          const param = fn.parameters[i]?.name?.getText();
          if (!param || !ts.isObjectLiteralExpression(obj)) return;
          for (const field of obj.properties) {
            const key = field.name?.text;
            if (!key || !/^load[A-Z].*Options$/.test(key)) continue;
            const value = property(obj, key);
            const id = owner + '#' + name + '#' + param + '.' + key;
            const cb = value && u.defs.get(value.text);
            if (factoryLoaders.has(id) || !cb) factoryLoaders.set(id, null);
            else factoryLoaders.set(id, { src, cb });
          }
        });
      });
      walk(u.source, (n) => {
        locate(src, n);
        if (
          ts.isIdentifier(n) &&
          !ts.isImportSpecifier(n.parent) &&
          !ts.isImportClause(n.parent)
        ) {
          const imported = u.imports.get(n.text)?.[0];
          if (
            imported?.endsWith('.ts') &&
            imported.startsWith(dirname(src) + '/') &&
            /\b(apiService|apiBase|loadOptions|queryPermission|loadEditRecord|userLoadApi)\b/.test(
              unit(imported).source.text,
            )
          )
            inspect(imported, scope);
        }
        if (
          ts.isCallExpression(n) &&
          ['onMounted', 'onBeforeMount', 'onActivated'].includes(
            n.expression.getText(),
          )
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
            !method.inherited &&
            !method.login &&
            !refs.get('basic')?.has(method.path + '/' + method.name) &&
            // requestUsage 已核对请求与后端授权契约。这里只记录调用点，不添加菜单依赖。
            (method.usage?.kind === 'effect' ||
              method.usage?.kind === 'read' ||
              /^(查询|查看|获取|搜索|选择|读取|加载|检索|列出|分页|列表|下拉)/.test(
                method.action || '',
              ))
          ) {
            const hit = remember(src, method, n);
            if (hit) seenReads.set(hit.at + ' ' + hit.ref, hit);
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
            paths
              .get(constant(src, property(n, 'apiBase')))
              ?.get(primaryMethod);
          add(src, 'basic', lookup, '页面查询声明');
        }
        const instance = property(n, 'apiService');
        if (instance && !query && scope === 'basic') {
          const path = constant(src, property(n, 'apiBase'));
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
          constant(src, property(n, 'apiBase')) &&
          property(n, 'fields') &&
          scope === 'basic'
        ) {
          const path = constant(src, property(n, 'apiBase'));
          const api = paths.get(path)?.get('list');
          if (api?.route === 'list') add(src, 'basic', api, 'CRUD 列表路径');
        }
        const linkedScope = property(n, 'changeScope');
        if (linkedScope) {
          const fn = ts.isIdentifier(linkedScope)
            ? local(linkedScope, linkedScope.text)
            : linkedScope;
          if (fn)
            walk(fn, (call) => {
              if (
                !ts.isCallExpression(call) ||
                !ts.isIdentifier(call.expression)
              )
                return;
              const binding = local(call, call.expression.text);
              if (!binding) return;
              walk(binding, (request) => {
                if (
                  !ts.isCallExpression(request) ||
                  !ts.isPropertyAccessExpression(request.expression)
                )
                  return;
                const method = service(
                  src,
                  request.expression.expression,
                )?.methods.get(request.expression.name.text);
                if (!method) return;
                locate(src, request);
                const endpoint =
                  method.path + '/' + (method.route || method.name);
                selectorBindings.add(
                  location(src) +
                    ' · 字段联动 ' +
                    call.expression.text +
                    ' → ' +
                    endpoint,
                );
                if (method.login) login.add(endpoint);
                else add(src, null, method, '字段联动');
              });
            });
        }
        const edit = property(n, 'loadEditRecord');
        if (edit && scope)
          trace(src, edit, targetScope(src, n, 'update'), '编辑回显');
        // 公共选择器可经回调或命名导入取数。带条件的加载器只报告，不推断操作归属。
        const loader = property(n, 'loadOptions') || property(n, 'userLoadApi');
        const control = literal(property(n, 'type'));
        if (
          control === 'org-tree-select' &&
          !loader &&
          !property(n, 'options') &&
          !property(n, 'tenantLoadOptions')
        )
          orgPaths(src, true);
        if (control === 'user-tree-select' && !property(n, 'userLoadApi')) {
          const key = literal(property(n, 'key')) || '用户字段';
          if (flag(n, 'search')) userPaths(src, key + ' · 查询用户', false);
          if (property(n, 'form')?.kind !== ts.SyntaxKind.FalseKeyword)
            userPaths(src, key + ' · 表单用户', true);
        }
        const permissionNames = [
          'queryPermission',
          'createPermission',
          'editPermission',
          'detailPermission',
          'deletePermission',
        ];
        for (const name of permissionNames) {
          const call = property(n, name);
          if (
            !call ||
            !ts.isCallExpression(call) ||
            !ts.isIdentifier(call.expression)
          )
            continue;
          const fn =
            local(call, call.expression.text) ??
            u.defs.get(call.expression.text);
          const code = literal(call.arguments[0]);
          if (!code || !fn || !fn.getText().includes('.permissionExpr'))
            continue;
          locate(src, call);
          const at = location(src);
          if (
            !modelOperations.some(
              (item) => item.at === at && item.action === name,
            )
          )
            modelOperations.push({
              at,
              action: name,
              code,
              source: '运行时模型 permissionExpr',
            });
        }
        const linked = property(n, 'tenantLoadOptions');
        if (linked) {
          locate(src, linked);
          const oldGuard = guard;
          guard = {
            at: location(src),
            reason: '租户联动 · ' + (literal(property(n, 'key')) || '字段候选'),
          };
          try {
            trace(src, linked, null, '租户联动候选');
          } finally {
            guard = oldGuard;
          }
        }
        if (
          literal(property(n, 'type')) === 'role-select' &&
          !loader &&
          scope
        ) {
          const api = paths.get('/Role')?.get('listUserRoleCode');
          if (flag(n, 'search')) add(src, scope, api, '角色查询控件');
          else if (property(n, 'form')?.kind !== ts.SyntaxKind.FalseKeyword) {
            if (property(n, 'formCreate')?.kind !== ts.SyntaxKind.FalseKeyword)
              add(src, targetScope(src, n, 'create'), api, '角色新增控件');
            if (
              property(n, 'formEdit')?.kind !== ts.SyntaxKind.FalseKeyword &&
              !flag(n, 'disabledOnEdit')
            )
              add(src, targetScope(src, n, 'update'), api, '角色编辑控件');
          }
        }
        if (loader) {
          const reason =
            '下拉 ' +
            (literal(property(n, 'key')) || loader.getText().slice(0, 45));
          if (
            n.properties.some((p) =>
              /visible|hidden|permission|platform/i.test(p.name?.text || ''),
            )
          ) {
            locate(src, loader);
            const position = location(src);
            if (
              ts.isArrowFunction(loader) &&
              ts.isArrayLiteralExpression(loader.body) &&
              !loader.body.elements.length
            ) {
              selectorBindings.add(position + ' · 本地空候选');
              return;
            }
            if (
              ts.isConditionalExpression(loader) &&
              loader.whenFalse.getText() === 'undefined'
            ) {
              let parent = loader.parent;
              while (parent && !ts.isFunctionDeclaration(parent))
                parent = parent.parent;
              const binding = factoryLoaders.get(
                src +
                  '#' +
                  parent?.name?.text +
                  '#' +
                  loader.whenTrue.getText(),
              );
              if (binding) {
                const old = guard;
                guard = {
                  at: position,
                  reason: reason + ' · ' + loader.condition.getText(),
                };
                try {
                  trace(binding.src, binding.cb, null, reason);
                } finally {
                  guard = old;
                }
                if (
                  [...conditional.values()].some((item) => item.at === position)
                )
                  return;
              }
            }
            if (ts.isIdentifier(loader)) {
              const value = u.defs.get(loader.text);
              if (
                value &&
                ts.isCallExpression(value) &&
                /^build(Module)?EnumOptionsLoader$/.test(
                  value.expression.getText(),
                )
              ) {
                login.add('EnumController');
                selectorBindings.add(position + ' · 条件枚举选项');
                return;
              }
            }
            const oldGuard = guard;
            const platform =
              flag(n, 'visibleForPlatformUser') &&
              n.properties.filter((p) =>
                /visible|hidden|permission|platform/i.test(p.name?.text || ''),
              ).length === 1;
            if (platform)
              guard = {
                at: location(src),
                reason:
                  reason +
                  ' · 仅平台用户可见 · ' +
                  (flag(n, 'search') ? '查询' : '表单'),
              };
            try {
              trace(src, loader, null, reason + ' 条件显示');
            } finally {
              guard = oldGuard;
            }
            if (
              !platform ||
              ![...conditional.values()].some((c) => c.at === position)
            ) {
              locate(src, loader);
              note(src, reason + ' 条件显示');
            }
            return;
          }
          if (!scope || flag(n, 'search')) trace(src, loader, scope, reason);
          else if (
            scope === 'basic' &&
            property(n, 'form')?.kind !== ts.SyntaxKind.FalseKeyword
          ) {
            if (
              !flag(n, 'disabledOnEdit') &&
              property(n, 'formEdit')?.kind !== ts.SyntaxKind.FalseKeyword
            )
              trace(src, loader, targetScope(src, n, 'update'), reason);
            if (
              !flag(n, 'disabledOnCreate') &&
              property(n, 'formCreate')?.kind !== ts.SyntaxKind.FalseKeyword
            )
              trace(src, loader, targetScope(src, n, 'create'), reason);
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
          if (op) {
            const owner = service(src, permission.arguments[0])?.methods.get(
              op,
            );
            operationOwners.set(op, owner);
            const beforeRequest = property(n, 'beforeRequest');
            if (beforeRequest) trace(src, beforeRequest, scope ? op : null, '操作 ' + op);
            trace(src, handler, scope ? op : null, '操作 ' + op);
            operationOwners.delete(op);
          }
        }
      });
      function visit(el, context, slotNames = new Set()) {
        const props = el.props || [];
        const slotProp = props.find((p) => p.name === 'slot');
        const slot = slotProp?.arg?.content;
        if (slotProp?.exp?.content)
          slotNames = new Set([
            ...slotNames,
            ...(slotProp.exp.content.match(/\w+/g) || []),
          ]);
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
        const value = props.find((p) => p.arg?.content === 'service')?.exp
          ?.content;
        const passed = {};
        if (value) passed.service = value;
        if (imported && value) {
          const expr = ts.createSourceFile(
            'binding.ts',
            value,
            ts.ScriptTarget.Latest,
            true,
          ).statements[0]?.expression;
          const operands =
            expr && ts.isConditionalExpression(expr)
              ? [expr.whenTrue, expr.whenFalse]
              : [expr];
          const resolved = operands.map((operand) =>
            operand && ts.isIdentifier(operand)
              ? service(src, operand)
              : undefined,
          );
          if (resolved.every(Boolean)) {
            const known = servicesForProps.get(imported) || new Set();
            for (const item of resolved) known.add(item);
            servicesForProps.set(imported, known);
          }
        }
        const isSelector =
          imported === join(framework, 'shared/user-org-selector.vue');
        // 父组件的加载器透传到内嵌控件，仍按父组件的调用点追踪。
        if (imported?.endsWith('.vue') && !isSelector) {
          for (const p of props) {
            const key = p.arg?.content;
            if (!key || !/-load-api$/.test(key) || !p.exp?.content) continue;
            const symbol = p.exp.content.trim();
            if (u.defs.has(symbol) || u.imports.has(symbol)) {
              passed[key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = [
                src,
                symbol,
                p.loc.start.line,
              ];
            }
          }
        }
        // 选择器内部把同一调用转发到树组件。以传入该实例的实际回调和默认取数路径为准。
        if (isSelector) selector(src, el, props);
        else if (
          imported?.endsWith('.vue') &&
          tag !== 'CrudPage' &&
          imported !== join(framework, 'shared/dynamic-crud-page.vue')
        )
          inspect(imported, context, passed);
        const events = new Set(['create', 'update', 'retrieve', 'delete']);
        for (const p of props) {
          locate(src, p);
          const arg = p.arg?.content,
            exp = p.exp?.content?.trim();
          if (!arg || !exp || arg === 'load-on-initial-value') continue;
          const op =
            context && p.name === 'on' && events.has(arg) ? arg : context;
          if (
            (p.name === 'on' && events.has(arg)) ||
            /^load-|^load[A-Z]|-load-api$/.test(arg) ||
            (arg === 'save-target' && u.defs.has(exp))
          ) {
            if (
              arg === 'load-list' &&
              slotNames.has(exp) &&
              exp === 'loadList'
            ) {
              selectorBindings.add(location(src) + ' · 当前表格刷新 ' + exp);
              continue;
            }
            const parent = bindings?.[exp];
            if (
              isSelector &&
              bindings &&
              !parent &&
              arg === 'org-load-api' &&
              exp === 'orgLoadApi' &&
              !u.defs.has(exp) &&
              /\borgLoadApi\?\s*:\s*UserOrgSelectorLoadOrgTree\b/.test(
                u.source.text,
              )
            ) {
              selectorBindings.add(
                location(src) + ' · 未传入可选组织加载器，回退到授权组织树',
              );
              orgPaths(src, false);
              continue;
            }
            if (
              isSelector &&
              parent &&
              u.source.text.includes('defineProps') &&
              !u.defs.has(exp)
            ) {
              selectorBindings.add(
                location(src) +
                  ' · 转发 ' +
                  exp +
                  ' · ' +
                  short(parent[0]) +
                  ':' +
                  parent[2],
              );
              if (arg === 'org-load-api') orgPaths(src, false);
              continue;
            }
            if (p.name === 'on' && arg === 'update') {
              const inline = ts.createSourceFile(
                'event.ts',
                exp,
                ts.ScriptTarget.Latest,
                true,
              ).statements[0]?.expression;
              if (inline && ts.isArrowFunction(inline)) {
                const body = ts.isParenthesizedExpression(inline.body)
                  ? inline.body.expression
                  : inline.body;
                const param = inline.parameters[0]?.name.getText();
                if (
                  (ts.isCallExpression(body) &&
                    body.expression.getText() === 'Object.assign' &&
                    body.arguments.length === 2 &&
                    body.arguments[0].getText() === 'formState' &&
                    body.arguments[1].getText() === param) ||
                  (ts.isBinaryExpression(body) &&
                    body.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
                    /^formState\.\w+$/.test(body.left.getText()) &&
                    body.right.getText() === param)
                ) {
                  selectorBindings.add(location(src) + ' · 本地表单赋值');
                  continue;
                }
              }
            }
            const returned = exp.match(/^(?:async\s+)?\(\)\s*=>\s*(\w+)$/)?.[1];
            if (returned && u.defs.has(returned)) {
              trace(src, u.defs.get(returned), null, '组件 ' + arg);
              selectorBindings.add(
                location(src) + ' · ' + arg + ' · ' + returned,
              );
              continue;
            }
            const direct = exp.match(
              /^(?:\(\)\s*=>\s*)?(\w+)\.(\w+)(?:\([^()]*\))?$/,
            );
            const method =
              direct &&
              service(src, { text: direct[1] })?.methods.get(direct[2]);
            if (method) {
              add(src, op, method, '组件 ' + arg);
              continue;
            }
            const name = exp.match(/^(?:(?:async\s+)?\(\)\s*=>\s*)?(\w+)/)?.[1];
            if (name && (u.defs.has(name) || u.imports.has(name))) {
              const [owner, symbol] = u.imports.get(name) || [src, name];
              const callback = unit(owner).defs.get(symbol);
              if (callback) {
                const previous = guard;
                if (isSelector)
                  guard = {
                    at: location(src),
                    reason: '选择器回调 ' + arg + ' · ' + name,
                  };
                try {
                  trace(
                    owner,
                    callback,
                    isSelector || arg === 'save-target' ? null : op,
                    '组件 ' + arg,
                  );
                } finally {
                  guard = previous;
                }
              } else note(src, '组件 ' + arg + ' 动态回调');
            } else note(src, '组件 ' + arg + ' 动态回调');
          }
        }
        for (const child of el.children || []) visit(child, context, slotNames);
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
    for (const [place, hit] of seenReads) {
      if (hit.api.usage?.kind === 'effect' && hit.issues.size) continue;
      if (
        handledSites.has(place) ||
        [...refs.values()].some((set) => set.has(hit.ref))
      )
        continue;
      const issue = place + ' 未定位到唯一触发操作';
      hit.issues.add(issue);
      review.add(issue);
    }
    const sites = [...requests.values()];
    for (const hit of sites) analyzed.add(hit.file);
    const { triggers, unresolved, resolved, shared } = resolveTriggers({
      files: analyzed,
      sites,
      unit,
      local,
      origin,
      pathOf,
      service,
    });
    for (const issue of resolved) review.delete(issue);
    for (const row of unresolved)
      for (const issue of row.issues) review.add(issue);
    if (!refs.get('basic')?.size && !login.size && !modelOperations.length)
      review.add(
        location(file).replace(/:\d+$/, ':1') +
          ' 未确定需要额外授权的列表或初始化接口',
      );
    const dependencies = Object.fromEntries(
      [...refs].sort().map(([k, v]) => [k, [...v].sort()]),
    );
    if (!page.startsWith('framework/')) pages[page] = dependencies;
    audit[page] = {
      dependencies,
      triggers,
      shared,
      unresolved,
      declaredActions,
      conditional: [...conditional.values()],
      selectorBindings: [...selectorBindings].sort(),
      modelOperations,
      contracts,
      repeated: Object.fromEntries(
        [...origins]
          .filter(([, locations]) => locations.size > 1)
          .map(([key, locations]) => [key, [...locations].sort()]),
      ),
      evidence: [...evidence].sort(),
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
    [join(root, base, 'generated-menu-review.json'), summarize(audit)],
    [
      join(root, base, 'generated-operation-triggers.json'),
      operationIndex(audit),
    ],
  ]) {
    const content = JSON.stringify(data, null, 2) + '\n';
    if (process.argv.includes('--check')) {
      if (!existsSync(file) || readFileSync(file, 'utf8') !== content)
        throw Error('菜单依赖过期，请执行 pnpm run scan:menu-permissions');
    } else writeFileSync(file, content);
  }
  if (process.argv.includes('--dist')) {
    for (const [name, expected] of [
      ['generated-menu-permissions.json', pages],
      ['generated-menu-review.json', summarize(audit)],
      ['generated-operation-triggers.json', operationIndex(audit)],
    ]) {
      const dist = join(root, base.replace('/src/', '/dist/'), name);
      if (
        !existsSync(dist) ||
        JSON.stringify(JSON.parse(readFileSync(dist, 'utf8'))) !==
          JSON.stringify(expected)
      )
        throw Error('构建包的菜单权限清单未同步 ' + name);
    }
  }
  const issues = Object.entries(audit).flatMap(([page, row]) =>
    row.review.map((text) => page + ' ' + text),
  );
  if (issues.length)
    console.warn(
      '页面权限待核查（不自动补权），详见 scripts/menu-permission-report.json',
      issues.slice(0, 3),
    );
  if (process.argv.includes('--verbose'))
    for (const text of issues) console.warn(text);
  console.log(
    '页面',
    Object.keys(pages).length,
    '公共框架页面',
    Object.keys(audit).length - Object.keys(pages).length,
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
