// 操作归属只用于解释调用来源。此模块没有写入菜单或角色的入口。
import ts from 'typescript';
const read =
  /^(通过编码查看详情|查询|查看|获取|搜索|选择|读取|加载|检索|列出|分页|列表|下拉)/;
const lifecycle = new Set([
  'onMounted',
  'onBeforeMount',
  'onActivated',
  'onBeforeUnmount',
  'onUnmounted',
  'watch',
  'watchEffect',
]);
const crud = new Set([
  'list',
  'create',
  'retrieve',
  'update',
  'delete',
  'loadEditRecord',
  'beforeCreate',
  'beforeUpdate',
  'beforeSubmit',
  'afterSubmit',
  'onFieldChange',
  'onFormChange',
]);
const deferred = new Set([
  'setTimeout',
  'setInterval',
  'nextTick',
  'queueMicrotask',
]);
const prop = (n, name) =>
  n?.properties?.find((p) => p.name?.text === name)?.initializer;
const simple = (n) => (n && ts.isStringLiteralLike(n) ? n.text : undefined);
const visit = (n, f) => {
  if (n) {
    f(n);
    ts.forEachChild(n, (c) => {
      visit(c, f);
    });
  }
};
function enclosing(n) {
  for (let p = n.parent; p; p = p.parent) if (ts.isFunctionLike(p)) return p;
}
function label(n) {
  return (
    n?.name?.text ??
    n?.parent?.name?.text ??
    n?.parent?.expression?.text ??
    '回调'
  );
}
function identifierNames(expr, direct) {
  const result = new Set();
  const parsed = ts.createSourceFile(
    'event.ts',
    expr,
    ts.ScriptTarget.Latest,
    true,
  );
  if (parsed.parseDiagnostics.length) return result;
  const first = parsed.statements[0]?.expression;
  if (!first) return result;
  if (ts.isIdentifier(first)) result.add(first.text);
  if (ts.isPropertyAccessExpression(first)) direct(first, new Set());
  const shadow = new Set();
  visit(parsed, (n) => {
    if (ts.isFunctionLike(n))
      for (const param of n.parameters) shadow.add(param.name.getText());
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression))
      direct(n.expression, shadow);
    if (
      ts.isCallExpression(n) &&
      ts.isIdentifier(n.expression) &&
      !shadow.has(n.expression.text)
    )
      result.add(n.expression.text);
  });
  return result;
}
export function resolveTriggers({
  files,
  sites,
  unit,
  local,
  origin,
  pathOf,
  service,
}) {
  const inline = [],
    fieldSources = new Map();
  const roots = new Map(),
    links = new Map(),
    components = new Map(),
    args = new Map();
  // 只建立实际调用位置提供的函数参数边。没有传入的回调不参与归属。
  for (const file of files)
    visit(unit(file).source, (n) => {
      if (!ts.isCallExpression(n) || !ts.isIdentifier(n.expression)) return;
      const target = resolveName(file, n.expression.text, n.expression);
      if (!target || !ts.isFunctionLike(target) || !target.body) return;
      target.parameters.forEach((p, i) => {
        const fn = fnOf(file, n.arguments[i]);
        if (
          !fn ||
          (file === target.getSourceFile().fileName &&
            ts.isArrowFunction(fn) &&
            !fn.parameters.length &&
            fn.body.getText() === 'undefined')
        )
          return;
        if (!args.has(p)) args.set(p, new Set());
        args.get(p).add(fn);
      });
    });
  const pos = (file, n) =>
    pathOf(file) +
    ':' +
    (n.loc?.start.line ??
      unit(file).source.getLineAndCharacterOfPosition(n.getStart()).line + 1);
  function root(fn, action, at, type, emptyCall = false, event) {
    if (!fn || !action) return;
    if (!roots.has(fn)) roots.set(fn, new Map());
    roots.get(fn).set(at + ' ' + action, {
      action,
      at,
      type,
      ...(emptyCall ? { emptyCall } : {}),
      ...(['completed', 'saved', 'refresh', 'success'].includes(event)
        ? { refresh: true }
        : {}),
    });
  }
  function link(to, from) {
    if (!to || !from || to === from) return;
    if (!links.has(to)) links.set(to, new Set());
    links.get(to).add(from);
  }
  function resolveName(file, name, n, seen = new Set()) {
    if (!name) return;
    const source = unit(file);
    const candidate = n && local(n, name);
    if (candidate === null) {
      for (let p = n.parent; p; p = p.parent) {
        if (!ts.isFunctionLike(p)) continue;
        const param = p.parameters.find((arg) => arg.name.getText() === name);
        if (param) {
          const bound = [...(args.get(param) || [])];
          return bound.length === 1 ? bound[0] : undefined;
        }
      }
    }
    if (candidate === null) return;
    const [owner, symbol] = candidate
      ? [file, name]
      : origin(...(source.imports.get(name) || [file, name]));
    const def = candidate || unit(owner).defs.get(symbol);
    if (!def || seen.has(def)) return;
    seen.add(def);
    if (ts.isFunctionLike(def)) return def;
    if (ts.isIdentifier(def)) return resolveName(owner, def.text, def, seen);
    if (
      ts.isCallExpression(def) &&
      ['computed', 'debounce', 'throttle', 'useDebounceFn'].includes(
        def.expression.getText(),
      )
    )
      return def.arguments[0];
  }
  function fnOf(file, n) {
    if (!n) return;
    if (ts.isFunctionLike(n)) return n;
    if (ts.isIdentifier(n)) return resolveName(file, n.text, n);
  }
  function propertyRoot(file, n) {
    const key = n.name?.text,
      owner = n.parent;
    if (!key || !ts.isObjectLiteralExpression(owner)) return;
    const value = ts.isMethodDeclaration(n)
      ? n
      : ts.isShorthandPropertyAssignment(n)
        ? n.name
        : n.initializer;
    if (
      value &&
      ts.isIdentifier(value) &&
      ['loadOptions', 'tenantLoadOptions', 'userLoadApi'].includes(key)
    ) {
      const field = simple(prop(owner, 'key'));
      const [originFile, id] = origin(
        ...(unit(file).imports.get(value.text) || [file, value.text]),
      );
      const loader = unit(originFile).defs.get(id);
      if (
        field &&
        loader &&
        ts.isCallExpression(loader) &&
        /^(buildModuleOptionsLoader|buildOptionsLoader)$/.test(
          loader.expression.getText(),
        )
      ) {
        if (!fieldSources.has(loader)) fieldSources.set(loader, []);
        fieldSources.get(loader).push({
          action: field + ' · ' + key,
          at: pos(file, n),
          type: '字段联动',
          chain: [value.text],
        });
      }
    }
    const fn = fnOf(file, value);
    if (!fn) return;
    const at = pos(file, n);
    if (
      key === 'onOk' &&
      ts.isCallExpression(owner.parent) &&
      /\.(confirm|info|warning|error)$/.test(owner.parent.expression.getText())
    ) {
      root(fn, owner.parent.expression.getText() + ' · 确认', at, '弹窗确认');
    }
    if (
      (key === 'read' || key === 'query') &&
      ts.isReturnStatement(owner.parent)
    ) {
      const factory = enclosing(owner);
      if (factory?.parent?.expression?.text === 'computed') link(fn, factory);
    }
    if (key === 'handler' || key === 'beforeRequest') {
      const permission = prop(owner, 'permission');
      const op =
        permission &&
        ts.isCallExpression(permission) &&
        permission.expression.getText() === 'buildApiMethodPermissions'
          ? simple(permission.arguments[1])
          : undefined;
      const text = simple(prop(owner, 'label'));
      if (
        permission &&
        ts.isCallExpression(permission) &&
        permission.expression.getText() === 'buildApiMethodPermissions' &&
        permission.arguments[1] &&
        ts.isPropertyAccessExpression(permission.arguments[1])
      ) {
        const access = permission.arguments[1],
          factory = enclosing(n),
          map = factory?.parent;
        if (
          factory &&
          map &&
          ts.isCallExpression(map) &&
          ts.isPropertyAccessExpression(map.expression) &&
          map.expression.name.text === 'map' &&
          ts.isIdentifier(map.expression.expression) &&
          factory.parameters[0]?.name.getText() === access.expression.getText()
        ) {
          const symbol = map.expression.expression.text;
          const [src, key] = origin(
            ...(unit(file).imports.get(symbol) || [file, symbol]),
          );
          let values = unit(src).defs.get(key);
          while (
            values &&
            (ts.isAsExpression(values) || ts.isSatisfiesExpression(values))
          )
            values = values.expression;
          if (
            values &&
            ts.isArrayLiteralExpression(values) &&
            values.elements.length <= 64
          ) {
            const codes = values.elements.map(
              (v) =>
                ts.isObjectLiteralExpression(v) &&
                !v.properties.some((t) => ts.isSpreadAssignment(t)) &&
                simple(prop(v, access.name.text)),
            );
            if (codes.every(Boolean))
              for (const code of codes) root(fn, code, at, '动作清单');
          }
        }
      }
      if (op || text)
        root(fn, [text, op].filter(Boolean).join(' · '), at, '页面动作');
      else if (
        prop(owner, 'label') &&
        ts.isConditionalExpression(prop(owner, 'label'))
      ) {
        const label = prop(owner, 'label');
        const names = [simple(label.whenTrue), simple(label.whenFalse)];
        if (names.every(Boolean))
          for (const name of names) root(fn, name, at, '页面动作');
      }
    }
    if (crud.has(key)) {
      const parent = owner.parent;
      if (
        parent.name?.text === 'apiService' ||
        prop(owner, 'apiService') ||
        parent.type?.getText().includes('CrudApiService')
      )
        root(fn, key, at, 'CRUD');
    }
    if (
      ['loadOptions', 'tenantLoadOptions', 'userLoadApi', 'onChange'].includes(
        key,
      )
    ) {
      const field = simple(prop(owner, 'key'));
      if (field) root(fn, field + ' · ' + key, at, '字段联动');
    }
  }
  function template(file, el, slot = '', locals = new Set()) {
    const attrs = el?.props || [];
    const directive = attrs.find((p) => p.name === 'slot');
    if (directive) {
      slot = directive.arg?.content || slot;
      locals = new Set([
        ...locals,
        ...(directive.exp?.content.match(/\w+/g) || []),
      ]);
    }
    const tag = el.tag?.replace(/(^|-)(\w)/g, (_, p, c) => c.toUpperCase());
    const child = unit(file).imports.get(tag)?.[0];
    if (child?.endsWith('.vue')) {
      if (!components.has(child)) components.set(child, new Set());
      components
        .get(child)
        .add(pos(file, el) + ' ' + tag + (slot ? ' · ' + slot : ''));
    }
    for (const p of attrs) {
      const arg = p.arg?.content,
        expr = p.exp?.content?.trim();
      if (!arg || !expr || !p.arg.isStatic) continue;
      if (
        p.name !== 'on' &&
        !(
          p.name === 'bind' &&
          /^(load-|save-|on-|.*-api$|reader$|query$|query-|preview-|search-)/.test(
            arg,
          )
        )
      )
        continue;
      const caption = el.children
        ?.find((c) => c.type === 2)
        ?.content.trim()
        .slice(0, 32);
      const names = identifierNames(expr, (member, shadow) => {
        if (
          !ts.isIdentifier(member.expression) ||
          shadow.has(member.expression.text) ||
          locals.has(member.expression.text)
        )
          return;
        const api = service(file, member.expression)?.methods.get(
          member.name.text,
        );
        if (!api?.declared || api.login || !api.action || !api.path) return;
        const at = pos(file, p);
        inline.push({
          ref: api.path + '/' + api.name,
          at,
          entry: at,
          actionName: api.action,
          action: [slot, tag, caption, (p.name === 'on' ? '@' : ':') + arg]
            .filter(Boolean)
            .join(' · '),
          type: '模板直接调用',
          chain: [member.getText()],
          uses: [],
          issues: [],
        });
      });
      for (const name of names) {
        if (locals.has(name)) continue;
        const fn = resolveName(file, name);
        const action = [
          slot,
          tag,
          caption,
          p.name === 'on' ? '@' + arg : ':' + arg,
          name,
        ]
          .filter(Boolean)
          .join(' · ');
        root(
          fn,
          action,
          pos(file, p),
          p.name === 'on' ? '模板事件' : '组件回调',
          expr.replace(/\s+/g, '') === name + '()',
          p.name === 'on' ? arg : undefined,
        );
      }
    }
    for (const child of el.children || []) template(file, child, slot, locals);
  }
  for (const file of files) {
    const u = unit(file);
    if (u.template) template(file, u.template);
    visit(u.source, (n) => {
      if (
        ts.isPropertyAssignment(n) ||
        ts.isShorthandPropertyAssignment(n) ||
        ts.isMethodDeclaration(n)
      )
        propertyRoot(file, n);
      if (ts.isArrowFunction(n) && ts.isReturnStatement(n.parent)) {
        const factory = enclosing(n);
        if (factory?.parent?.expression?.text === 'computed') link(n, factory);
      }
      if (
        ts.isArrowFunction(n) &&
        ts.isCallExpression(n.parent) &&
        n.parent.expression.text === 'computed' &&
        ts.isArrowFunction(n.body)
      )
        link(n.body, n);
      if (!ts.isCallExpression(n)) return;
      const name = n.expression.getText(),
        parent = enclosing(n);
      const selected = callbackMember(file, n, unit, local, origin);
      if (selected) link(selected.member, parent);
      if (lifecycle.has(name)) {
        const callback = n.arguments[name === 'watch' ? 1 : 0];
        const fields = new Set();
        if (name === 'watch' && ts.isArrayLiteralExpression(n.arguments[0]))
          for (const arg of n.arguments[0].elements)
            if (ts.isIdentifier(arg)) fields.add(arg.text);
        if (name === 'watch')
          visit(n.arguments[0], (x) => {
            if (
              ts.isPropertyAccessExpression(x) &&
              ts.isIdentifier(x.expression)
            )
              fields.add(x.getText());
            else if (ts.isIdentifier(x) && x === n.arguments[0])
              fields.add(x.text);
          });
        root(
          fnOf(file, callback),
          [name, ...fields].join(' · '),
          pos(file, n),
          name.startsWith('watch') ? '字段监听' : '生命周期',
        );
      } else if (ts.isIdentifier(n.expression))
        link(fnOf(file, n.expression), parent);
      if (
        deferred.has(name) ||
        (ts.isPropertyAccessExpression(n.expression) &&
          ['then', 'catch', 'finally', 'map', 'forEach'].includes(
            n.expression.name.text,
          ))
      )
        link(fnOf(file, n.arguments[0]), parent);
    });
  }
  function paths(fn) {
    const queue = [[fn, []]],
      seen = new Set(),
      results = new Map();
    while (queue.length) {
      const [node, chain] = queue.shift();
      if (!node || seen.has(node)) continue;
      seen.add(node);
      const next = [label(node), ...chain];
      for (const [key, entry] of roots.get(node) || [])
        if (!results.has(key)) results.set(key, { ...entry, chain: next });
      for (const caller of links.get(node) || []) queue.push([caller, next]);
    }
    return [...results.values()];
  }
  function requiresRecord(node) {
    const fn = enclosing(node),
      param = fn?.parameters[0];
    if (
      !param?.questionToken ||
      param.initializer ||
      !ts.isIdentifier(param.name)
    )
      return;
    for (let p = node; p && p.parent !== fn; p = p.parent) {
      const t = p.parent;
      if (
        ((ts.isIfStatement(t) && t.thenStatement === p) ||
          (ts.isConditionalExpression(t) && t.whenTrue === p)) &&
        (t.expression ?? t.condition)?.getText() === param.name.text
      ) {
        let reassigned = false;
        visit(fn.body, (x) => {
          if (
            ts.isBinaryExpression(x) &&
            x.left.getText() === param.name.text &&
            ts.isAssignmentOperator(x.operatorToken.kind)
          )
            reassigned = true;
        });
        if (!reassigned) return param.name.text;
      }
    }
  }
  const triggers = inline,
    shared = [],
    unresolved = [],
    resolved = new Set();
  for (const { file, node, ref, at, api, issues } of sites) {
    const guard = requiresRecord(node);
    const candidates = (
      fieldSources.get(node) || paths(enclosing(node))
    ).filter((path) => !(guard && path.emptyCall && path.chain.length === 1));
    const uses = [...(components.get(file) || [])].sort();
    const info = {
      ref,
      at,
      actionName: api.action || '',
      uses,
      issues: [...issues],
      ...(guard ? { requires: guard } : {}),
    };
    // 一个服务可以由多个入口复用。路径只证明可能触发，不能据此分配权限。
    const usage = api.usage;
    if (
      usage &&
      api.declared &&
      !api.login &&
      issues.size &&
      candidates.length > 1
    ) {
      info.request = usage;
      info.usage = usage.kind === 'effect' ? '副作用' : '读取候选';
      for (const path of candidates)
        path.usage =
          usage.kind === 'read' && path.refresh ? '刷新候选' : info.usage;
    }
    const entry = candidates[0];
    const explicit =
      entry &&
      ['页面动作', '模板事件', '组件回调', 'CRUD', '弹窗确认'].includes(
        entry.type,
      );
    const isRead = read.test(api.action) || ref === '/Dict/retrieveByCode';
    const allowed = api.declared && api.action && (isRead || explicit);
    const isGuarded =
      issues.size && [...issues].some((t) => t.includes('条件显示'));
    if (candidates.length === 1 && allowed && !isGuarded) {
      triggers.push({ ...info, ...entry, at, entry: entry.at });
      for (const issue of issues) resolved.add(issue);
    } else if (issues.size) {
      // 同一个具名回调由多处直接绑定，保留每个入口。跨不同业务函数的间接调用不作此推断。
      const principal = (c) => c.chain.filter((t) => !lifecycle.has(t));
      const common = principal(candidates[0] || { chain: [] });
      const direct =
        !!enclosing(node)?.name &&
        candidates.some((c) => c.chain.length === 1 && c.type === '模板事件');
      const sameCallback =
        candidates.length > 1 &&
        common.length &&
        common[0] !== 'handler' && common[0] !== 'beforeRequest' &&
        common[0] !== '回调' &&
        (candidates.every((c) => principal(c).join('/') === common.join('/')) ||
          (direct && !enclosing(node).parameters.length));
      const enumerated =
        candidates.length > 1 &&
        candidates.every(
          (c) =>
            (c.type === '动作清单' && c.at === entry.at) ||
            (c.type === '字段联动' && fieldSources.has(node)),
        );
      if (
        (sameCallback || enumerated) &&
        allowed &&
        !isGuarded &&
        isRead &&
        api.usage?.kind !== 'effect'
      ) {
        shared.push({ ...info, paths: candidates });
        for (const issue of issues) resolved.add(issue);
      } else
        unresolved.push({
          ...info,
          paths: candidates,
          reason: isGuarded
            ? '条件字段未确定'
            : candidates.length > 1
              ? '多个触发入口'
              : !entry
                ? '未找到静态入口'
                : '入口不足以确定业务操作',
        });
    }
  }
  return { triggers, shared, unresolved, resolved };
}

// 仅沿唯一的直接返回值解析 factory().method()，不把同一对象的其它方法当成当前调用。
export function callbackMember(file, call, unit, local, origin) {
  const access = call.expression;
  if (
    !ts.isPropertyAccessExpression(access) ||
    !ts.isCallExpression(access.expression)
  )
    return;
  const seen = new Set();
  function returned(src, expr) {
    if (!ts.isCallExpression(expr) || !ts.isIdentifier(expr.expression)) return;
    const name = expr.expression.text;
    const binding = local(expr.expression, name);
    if (binding === null) return;
    const [owner, key] = binding
      ? [src, name]
      : origin(...(unit(src).imports.get(name) || [src, name]));
    const fn = binding || unit(owner).defs.get(key);
    if (
      !fn ||
      !ts.isFunctionLike(fn) ||
      !fn.body ||
      seen.has(fn) ||
      fn.asteriskToken ||
      fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)
    )
      return;
    seen.add(fn);
    let value = fn.body;
    if (ts.isBlock(value)) {
      const returns = [];
      visit(value, (n) => {
        if (ts.isReturnStatement(n) && enclosing(n) === fn) returns.push(n);
      });
      if (
        returns.length !== 1 ||
        returns[0].parent !== value ||
        !returns[0].expression
      )
        return;
      value = returns[0].expression;
    }
    while (ts.isParenthesizedExpression(value)) value = value.expression;
    if (ts.isCallExpression(value)) return returned(owner, value);
    if (
      !ts.isObjectLiteralExpression(value) ||
      value.properties.some(
        (p) =>
          !ts.isPropertyAssignment(p) || !ts.isArrowFunction(p.initializer),
      )
    )
      return;
    const member = prop(value, access.name.text);
    if (!member) return;
    return {
      member,
      owner,
      fn,
      values: expr.arguments.map((arg) => simple(arg)),
    };
  }
  return returned(file, access.expression);
}

// 仅输出接口和触发点摘要。源码、条件表达式和完整调用链保留在开发报告。
export function operationIndex(audit) {
  const index = {};
  for (const [key, row] of Object.entries(audit)) {
    const groups = new Map();
    for (const [status, records] of [
      ['已定位', row.triggers],
      ['共用', row.shared],
      ['待核对', row.unresolved],
    ]) {
      for (const item of records) {
        const paths = item.paths || [item];
        const names = paths.map((t) =>
          t.action.replace(/\s+/g, ' ').slice(0, 80),
        );
        const record = {
          ref: item.ref,
          status,
          ...(item.request
            ? {
                usage: item.usage,
                operation: item.request.operation,
                refresh: paths.filter((p) => p.usage === '刷新候选').length,
              }
            : {}),
          entries: [...new Set(names)].slice(0, 4),
          total: names.length,
        };
        groups.set(JSON.stringify(record), record);
      }
    }
    if (groups.size) index[key] = [...groups.values()];
  }
  return index;
}
