import { babelParse, MagicString, parse, walk } from 'vue/compiler-sfc';

// 只根据已知接口的导入绑定和静态返回值判断，不执行加载器，也不依赖字段名或选项数量。
const sources = new Map([
  ['moduleFetchEnumOptions', 'enum'],
  ['moduleFetchDictOptions', 'dictionary'],
  ['fetchEnumOptions', 'enum'],
  ['fetchDictOptions', 'dictionary'],
  ['loadEnumValueOptions', 'enum'],
  ['loadDictValueOptions', 'dictionary'],
]);

function unwrap(node) {
  while (
    [
      'TSAsExpression',
      'TSSatisfiesExpression',
      'AwaitExpression',
      'TSNonNullExpression',
    ].includes(node?.type)
  ) {
    node = node.argument ?? node.expression;
  }
  return node;
}

function importedSource(path, name) {
  if (!sources.has(name)) return;
  if (name.startsWith('module')) {
    if (/(^|\/)api-module$/.test(path)) return sources.get(name);
  } else if (name.startsWith('load')) {
    if (
      path === '@levin/admin-framework/framework-commons/shared/config-helpers'
    )
      return sources.get(name);
  } else if (
    /^@levin\/admin-framework(?:\/framework-commons(?:\/api)?)?$/.test(path) ||
    /^\.\.?\/(?:\.\.\/)*api$/.test(path)
  ) {
    return sources.get(name);
  }
}

// 仅跟随模块常量、无参包装和不改变选项来源的过滤，不推测任意回调。
function loaderSource(fn, imports, namespaces, declarations, seen = new Set()) {
  if (!fn || fn.params?.length || seen.has(fn)) return;
  seen.add(fn);
  let body = fn.body;
  const locals = new Map();
  if (body?.type === 'BlockStatement') {
    for (const stmt of body.body.slice(0, -1)) {
      if (stmt.type !== 'VariableDeclaration' || stmt.kind !== 'const') return;
      for (const entry of stmt.declarations) {
        if (entry.id.type !== 'Identifier') return;
        locals.set(entry.id.name, unwrap(entry.init));
      }
    }
    const last = body.body.at(-1);
    if (last?.type !== 'ReturnStatement') return;
    body = last.argument;
  }
  function infer(expr) {
    const node = unwrap(expr);
    if (!node || seen.has(node)) return;
    seen.add(node);
    if (node.type === 'Identifier')
      return infer(locals.get(node.name) ?? declarations.get(node.name));
    if (
      node.type === 'ArrayExpression' &&
      node.elements.length &&
      node.elements.every(
        (item) =>
          item?.type === 'ObjectExpression' &&
          item.properties.some(
            (prop) => (prop.key?.name ?? prop.key?.value) === 'value',
          ),
      )
    )
      return 'enum';
    if (node.type !== 'CallExpression') return;
    const callee = node.callee;
    if (callee.type === 'Identifier') {
      if (fn.id?.name === callee.name || locals.has(callee.name)) return;
      const source = imports.get(callee.name);
      if (source) return source;
      const wrapper = declarations.get(callee.name);
      if (
        !node.arguments.length &&
        ['FunctionExpression', 'ArrowFunctionExpression'].includes(
          wrapper?.type,
        )
      )
        return loaderSource(wrapper, imports, namespaces, declarations, seen);
    }
    if (callee.type !== 'MemberExpression' || callee.computed) return;
    const name = callee.property.name;
    if (['filter', 'slice'].includes(name)) return infer(callee.object);
    if (callee.object.type !== 'Identifier' || locals.has(callee.object.name))
      return;
    if (callee.object.name === 'Promise' && name === 'resolve')
      return infer(node.arguments[0]);
    const path = namespaces.get(callee.object.name);
    if (path) return importedSource(path, name);
  }
  return infer(body);
}

function annotate(script, offset, editor, jsx) {
  const { program } = babelParse(script, {
    sourceType: 'module',
    plugins: ['typescript', 'decorators-legacy', ...(jsx ? ['jsx'] : [])],
  });
  const imports = new Map();
  const namespaces = new Map();
  const declarations = new Map();
  const explicit = new Set();
  for (const statement of program.body) {
    if (
      statement.type === 'ImportDeclaration' &&
      statement.importKind !== 'type'
    ) {
      const path = statement.source.value.replace(/\.[cm]?[jt]s$/, '');
      for (const spec of statement.specifiers) {
        if (spec.type === 'ImportNamespaceSpecifier')
          namespaces.set(spec.local.name, path);
        if (spec.type !== 'ImportSpecifier' || spec.importKind === 'type')
          continue;
        const source = importedSource(path, spec.imported.name);
        if (source) imports.set(spec.local.name, source);
      }
    }
    const declaration =
      statement.type === 'ExportNamedDeclaration'
        ? statement.declaration
        : statement;
    if (
      declaration?.type === 'VariableDeclaration' &&
      declaration.kind === 'const'
    ) {
      for (const entry of declaration.declarations) {
        if (entry.id.type === 'Identifier')
          declarations.set(entry.id.name, unwrap(entry.init));
      }
    }
  }

  const candidates = new Set();
  walk(program, {
    enter(node) {
      if (
        node.type === 'AssignmentExpression' &&
        node.left.type === 'MemberExpression' &&
        (node.left.property.name ?? node.left.property.value) === 'optionSource'
      )
        explicit.add(node.left.object.name);
      if (
        node.type === 'ObjectProperty' &&
        !node.computed &&
        (node.key.name ?? node.key.value) === 'loadOptions'
      ) {
        const value = unwrap(node.value);
        candidates.add(
          value.type === 'Identifier' ? declarations.get(value.name) : value,
        );
      }
    },
  });

  for (const [name, fn] of declarations) {
    if (explicit.has(name)) candidates.delete(fn);
  }
  for (const fn of candidates) {
    if (!['ArrowFunctionExpression', 'FunctionExpression'].includes(fn?.type))
      continue;
    const source = loaderSource(fn, imports, namespaces, declarations);
    if (!source) continue;
    editor.prependLeft(offset + fn.start, 'Object.assign(');
    editor.appendRight(
      offset + fn.end,
      ', { optionSource: "' + source + '" })',
    );
  }
}

/** 同一变换用于 Vite 和 mkdist 产物。已包装的加载器不会被重复注入。 */
export function transformOptionSources(source, id) {
  if (
    !/\.(?:[cm]?[jt]sx?|vue)$/.test(id) ||
    /\.d\.[cm]?ts$/.test(id) ||
    !source.includes('loadOptions')
  )
    return;
  const editor = new MagicString(source);
  if (id.endsWith('.vue')) {
    const { descriptor } = parse(source, { filename: id });
    for (const block of [descriptor.script, descriptor.scriptSetup]) {
      if (block?.content.includes('loadOptions'))
        annotate(
          block.content,
          block.loc.start.offset,
          editor,
          block.lang?.endsWith('x'),
        );
    }
  } else {
    annotate(source, 0, editor, id.endsWith('x'));
  }
  if (!editor.hasChanged()) return;
  return {
    code: editor.toString(),
    map: editor.generateMap({ hires: true, source: id }).toString(),
  };
}
