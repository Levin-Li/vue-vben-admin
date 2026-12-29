import { babelParse, MagicString, parse, walk } from 'vue/compiler-sfc';

// 只根据已知接口的导入绑定和静态返回值判断，不执行加载器，也不依赖字段名或选项数量。
const sources = new Map([
  ['moduleFetchEnumOptions', 'enum'],
  ['moduleFetchDictOptions', 'dictionary'],
  ['fetchEnumOptions', 'enum'],
  ['fetchDictOptions', 'dictionary'],
]);

function unwrap(node) {
  while (['TSAsExpression', 'TSSatisfiesExpression', 'AwaitExpression', 'TSNonNullExpression'].includes(node?.type)) {
    node = node.argument ?? node.expression;
  }
  return node;
}

function annotate(script, offset, editor, jsx) {
  const { program } = babelParse(script, {
    sourceType: 'module',
    plugins: ['typescript', 'decorators-legacy', ...(jsx ? ['jsx'] : [])],
  });
  const imports = new Map();
  const declarations = new Map();
  const explicit = new Set();
  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration' && statement.importKind !== 'type') {
      const path = statement.source.value.replace(/\.[cm]?[jt]s$/, '');
      for (const spec of statement.specifiers) {
        if (spec.type !== 'ImportSpecifier' || spec.importKind === 'type') continue;
        const name = spec.imported.name;
        const source = sources.get(name);
        if (!source) continue;
        const known = name.startsWith('module')
          ? /(^|\/)api-module$/.test(path)
          : /^@levin\/admin-framework(?:\/framework-commons\/api)?$/.test(path) || /^\.\.?\/(?:\.\.\/)*api$/.test(path);
        if (known) imports.set(spec.local.name, source);
      }
    }
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type === 'VariableDeclaration' && declaration.kind === 'const') {
      for (const entry of declaration.declarations) {
        if (entry.id.type === 'Identifier') declarations.set(entry.id.name, unwrap(entry.init));
      }
    }
  }

  const candidates = new Set();
  walk(program, {
    enter(node) {
      if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression' &&
          (node.left.property.name ?? node.left.property.value) === 'optionSource')
        explicit.add(node.left.object.name);
      if (node.type === 'ObjectProperty' && !node.computed &&
          (node.key.name ?? node.key.value) === 'loadOptions') {
        const value = unwrap(node.value);
        candidates.add(value.type === 'Identifier' ? declarations.get(value.name) : value);
      }
    },
  });

  for (const [name, fn] of declarations) {
    if (explicit.has(name)) candidates.delete(fn);
  }
  for (const fn of candidates) {
    if (!['ArrowFunctionExpression', 'FunctionExpression'].includes(fn?.type)) continue;
    let body = fn.body;
    if (body.type === 'BlockStatement') {
      if (body.body.length !== 1 || body.body[0].type !== 'ReturnStatement') continue;
      body = body.body[0].argument;
    }
    body = unwrap(body);
    let source;
    if (body?.type === 'CallExpression' && body.callee.type === 'Identifier') {
      if (fn.params.length || fn.id?.name === body.callee.name) continue;
      source = imports.get(body.callee.name);
    } else {
      // 关联选择器可能用空数组占位；只有明确的固定选项才视为枚举。
      if (fn.params.length) continue;
      if (body?.type === 'CallExpression' && body.callee.type === 'MemberExpression' &&
          body.callee.object.name === 'Promise' && body.callee.property.name === 'resolve')
        body = unwrap(body.arguments[0]);
      const array = body?.type === 'Identifier' ? declarations.get(body.name) : body;
      if (array?.type === 'ArrayExpression' && array.elements.length > 0 &&
          array.elements.every(item => item?.type === 'ObjectExpression' &&
            item.properties.some(prop => (prop.key?.name ?? prop.key?.value) === 'value')))
        source = 'enum';
    }
    if (!source) continue;
    editor.prependLeft(offset + fn.start, 'Object.assign(');
    editor.appendRight(offset + fn.end, ', { optionSource: "' + source + '" })');
  }
}

/** 同一变换用于 Vite 和 mkdist 产物。已包装的加载器不会被重复注入。 */
export function transformOptionSources(source, id) {
  if (!/\.(?:[cm]?[jt]sx?|vue)$/.test(id) || /\.d\.[cm]?ts$/.test(id) ||
      !source.includes('loadOptions')) return;
  const editor = new MagicString(source);
  if (id.endsWith('.vue')) {
    const { descriptor } = parse(source, { filename: id });
    for (const block of [descriptor.script, descriptor.scriptSetup]) {
      if (block?.content.includes('loadOptions'))
        annotate(block.content, block.loc.start.offset, editor, block.lang?.endsWith('x'));
    }
  } else {
    annotate(source, 0, editor, id.endsWith('x'));
  }
  if (!editor.hasChanged()) return;
  return { code: editor.toString(), map: editor.generateMap({ hires: true, source: id }).toString() };
}
