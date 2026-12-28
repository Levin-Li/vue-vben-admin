import { readFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

// 不执行页面配置。动态覆盖、歧义属性和未解析的类型不能成为授权依据。
const literal = (n) => (n && ts.isStringLiteralLike(n) ? n.text : undefined);
function prop(n, key) {
  if (
    !n ||
    !ts.isObjectLiteralExpression(n) ||
    n.properties.some(
      (p) =>
        ts.isSpreadAssignment(p) ||
        (p.name && ts.isComputedPropertyName(p.name)),
    )
  )
    return;
  const found = n.properties.filter((p) => p.name?.text === key);
  if (found.length === 1 && ts.isPropertyAssignment(found[0]))
    return found[0].initializer;
}
const yes = (n, key) => prop(n, key)?.kind === ts.SyntaxKind.TrueKeyword;

function annotation(n, name) {
  const all = (ts.getDecorators(n) ?? [])
    .map((d) => d.expression)
    .filter((e) => ts.isCallExpression(e) && e.expression.getText() === name);
  return all.length === 1 ? all[0].arguments[0] : undefined;
}
function declarations(source) {
  return source.statements.flatMap((s) =>
    ts.isVariableStatement(s) ? [...s.declarationList.declarations] : [],
  );
}
function directGet(method, key) {
  const body = method.body?.statements;
  if (body?.length !== 1 || !ts.isReturnStatement(body[0])) return false;
  const call = body[0].expression;
  if (
    !call ||
    !ts.isCallExpression(call) ||
    call.expression.getText() !== 'this.get' ||
    literal(call.arguments[0]) !== key ||
    call.arguments.length !== 2
  )
    return false;
  const params = method.parameters;
  if (
    params.length < 1 ||
    params.length > 2 ||
    params[0].name.getText() !== 'params' ||
    params[0].initializer ||
    params[0].dotDotDotToken
  )
    return false;
  if (
    params[1] &&
    (!params[1].questionToken ||
      params[1].name.getText() !== 'options' ||
      params[1].initializer)
  )
    return false;
  const options = call.arguments[1];
  if (!ts.isObjectLiteralExpression(options)) return false;
  const props = [...options.properties];
  if (params[1] && props[0]?.getText() === '...options') props.shift();
  if (props.length !== 1 || props[0].name?.getText() !== 'params') return false;
  if (ts.isShorthandPropertyAssignment(props[0]))
    return !props[0].objectAssignmentInitializer;
  if (!ts.isPropertyAssignment(props[0])) return false;
  return (
    /^(?:params\s*\?\s*toGenericSupportRequestScope\(params\)\s*:\s*params|toGenericSupportRequestScope\(params(?:\s*\?\?\s*\{\})?\))$/.test(
      props[0].initializer.getText(),
    ) &&
    method
      .getSourceFile()
      .statements.some(
        (s) =>
          ts.isImportDeclaration(s) &&
          literal(s.moduleSpecifier) === './support-request-scope' &&
          s.importClause?.namedBindings?.elements?.some(
            (i) =>
              !i.propertyName && i.name.text === 'toGenericSupportRequestScope',
          ),
      )
  );
}

// 仅解析同文件的数据类型；深度和宽度有界。any/Record 不能自行声明可传字段。
export function simpleType(n, source, depth = 0) {
  if (!n || depth > 4) return;
  if (
    n.kind === ts.SyntaxKind.AnyKeyword ||
    n.getText() === 'Record<string, unknown>'
  )
    return depth === 0 ? 'page' : undefined;
  if (
    [
      ts.SyntaxKind.StringKeyword,
      ts.SyntaxKind.NumberKeyword,
      ts.SyntaxKind.BooleanKeyword,
    ].includes(n.kind)
  )
    return n.getText();
  if (ts.isUnionTypeNode(n)) {
    const options = n.types.map(
      (t) => ts.isLiteralTypeNode(t) && literal(t.literal),
    );
    if (
      options.length <= 32 &&
      options.every((t) => t && /^[-.\w]{1,64}$/.test(t))
    )
      return { options };
    return;
  }
  if (ts.isArrayTypeNode(n)) {
    const item = simpleType(n.elementType, source, depth + 1);
    if (item === 'string' || item === 'number' || item?.options)
      return { array: item };
    return;
  }
  if (ts.isTypeReferenceNode(n) && !n.typeArguments) {
    const defs = source.statements.filter(
      (t) =>
        (ts.isInterfaceDeclaration(t) || ts.isTypeAliasDeclaration(t)) &&
        t.name.text === n.typeName.getText(),
    );
    if (defs.length !== 1 || defs[0].typeParameters) return;
    return simpleType(defs[0].type ?? defs[0], source, depth + 1);
  }
  if (!ts.isInterfaceDeclaration(n) && !ts.isTypeLiteralNode(n)) return;
  const fields = Object.create(null);
  for (const clause of n.heritageClauses ?? []) {
    for (const base of clause.types) {
      if (base.typeArguments) return;
      const parents = source.statements.filter(
        (s) =>
          ts.isInterfaceDeclaration(s) &&
          s.name.text === base.expression.getText(),
      );
      if (parents.length !== 1 || parents[0].typeParameters) return;
      const parent = simpleType(parents[0], source, depth + 1);
      if (
        !parent?.fields ||
        Object.keys(parent.fields).some((k) => k in fields)
      )
        return;
      Object.assign(fields, parent.fields);
    }
  }
  for (const m of n.members) {
    if (
      !ts.isPropertySignature(m) ||
      !ts.isIdentifier(m.name) ||
      m.name.text in fields ||
      Object.hasOwn(Object.prototype, m.name.text)
    )
      return;
    const type = simpleType(m.type, source, depth + 1);
    if (!type && !m.questionToken) return;
    if (type && !type.fields)
      fields[m.name.text] = { type, required: !m.questionToken };
    else if (!m.questionToken) return;
  }
  if (Object.keys(fields).length <= 64) return { fields };
}

const baseFields = new Set([
  'id',
  'name',
  'code',
  'containsName',
  'containsCode',
  'enable',
  'gteCreateTime',
  'lteCreateTime',
  'isException',
  'responseStatus',
]);
const special =
  /^Domain|^TenantService|^TrafficControl|^UrlExAcl|^FlowControl|^UrlAccess|^UserService|^ScheduledTask|^Workflow|^DataModel|^ServicePlugin|password|credential|secret|token|api.?key|login|rbac|role|permission|script|codegen|webhook|payment|refund|payable|fundaccount|fundexchange|settlement|invoice|contract|sign|approve|publish|delete|remove|send|upload|download|transfer|支付|退款|签署|审批|发布|权限|凭证|密码|密钥|脚本|插件|租户站点|工作流|用户管理|调度任务|领域动态|模型配置/i;
const limited =
  /user|member|setting|log|file|app|mail|inbox|notice|audit|tenant|mask|simpleapi|robot|domain|fixedjob|template/i;
function optionBinding(f, config, resource) {
  const loader = prop(f, 'loadOptions');
  if (
    !loader ||
    !ts.isIdentifier(loader) ||
    literal(prop(f, 'type')) !== 'select'
  )
    return;
  const candidates = declarations(config).filter(
    (d) => d.name.getText() === loader.text,
  );
  if (candidates.length !== 1) return;
  const call = candidates[0].initializer;
  if (
    !call ||
    !ts.isCallExpression(call) ||
    !ts.isIdentifier(call.expression) ||
    call.arguments.length !== 1
  )
    return;
  const method = call.expression.text;
  const kind =
    method === 'buildEnumOptionsLoader'
      ? 'enum'
      : method === 'buildDictOptionsLoader'
        ? 'dict'
        : null;
  const ref = literal(call.arguments[0]);
  if (
    !kind ||
    !ref ||
    !/^com\.levin\.oak\.base\.entities\.[A-Za-z0-9_]+[$.][A-Za-z0-9_]+$/.test(
      ref,
    ) ||
    !ref.startsWith(
      'com.levin.oak.base.entities.' + resource + (kind === 'enum' ? '$' : '.'),
    )
  )
    return;
  if (
    !config.statements.some(
      (n) =>
        ts.isImportDeclaration(n) &&
        literal(n.moduleSpecifier) === '../api-module' &&
        n.importClause?.namedBindings?.elements?.some(
          (e) => !e.propertyName && e.name.text === method,
        ),
    )
  )
    return;
  return {
    kind,
    ref,
    multiple: yes(f, 'multiple'),
    numeric: literal(prop(f, 'valueType')) === 'number',
  };
}
function pageFields(cfg, config, resource) {
  const fields = prop(cfg, 'fields');
  const inputs = {},
    outputs = [],
    labels = {};
  if (!fields || !ts.isArrayLiteralExpression(fields)) return;
  const seen = new Set();
  for (const f of fields.elements) {
    if (!ts.isObjectLiteralExpression(f)) continue;
    const key = literal(prop(f, 'key'));
    if (
      !key ||
      prop(f, 'hidden') ||
      prop(f, 'visibleWhen') ||
      prop(f, 'visibleForTenantUser') ||
      prop(f, 'sensitive') ||
      prop(f, 'permission') ||
      literal(prop(f, 'type')) === 'password' ||
      /密码|口令|凭据|密钥|令牌|身份证|手机|银行|验证码/.test(
        literal(prop(f, 'label')) ?? '',
      )
    )
      continue;
    if (seen.has(key)) {
      delete inputs[key];
      delete labels[key];
      if (outputs.includes(key)) outputs.splice(outputs.indexOf(key), 1);
      continue;
    }
    seen.add(key);
    if (
      yes(f, 'search') &&
      /^(in)?(Type|Status|Level|State|Category|type|status|level|state|category)$/.test(
        key,
      ) &&
      !prop(f, 'visibleForPlatformUser')
    ) {
      const option = optionBinding(f, config, resource);
      if (option) {
        inputs[key] = option;
        labels[key] = literal(prop(f, 'label')) ?? key;
      }
    }
    if (
      yes(f, 'table') &&
      !prop(f, 'tableValue') &&
      !prop(f, 'visibleForPlatformUser') &&
      [
        'name',
        'code',
        'enable',
        'createTime',
        'lastUpdateTime',
        'id',
        ...(resource === 'Menu' ? ['label'] : []),
      ].includes(key)
    )
      outputs.push(key);
    if (
      !yes(f, 'search') ||
      !baseFields.has(key) ||
      prop(f, 'visibleForPlatformUser') ||
      prop(f, 'loadOptions')
    )
      continue;
    inputs[key] = key.endsWith('CreateTime')
      ? 'datetime'
      : ['enable', 'isException'].includes(key)
        ? 'boolean'
        : 'string';
    const label = literal(prop(f, 'label'));
    if (label) labels[key] = label;
  }
  return { inputs, outputs, labels };
}

export function identifyContract(source, cls, route, config, instance) {
  const service = annotation(cls, 'Service');
  const base = literal(prop(service, 'basePath'));
  const title = literal(prop(service, 'title'));
  const controller = literal(prop(service, 'controllerClass'));
  const owner = cls.name.text;
  if (
    !/^\w+Service$/.test(owner) ||
    !base ||
    base !== '/' + route.resource ||
    !title ||
    !controller ||
    special.test([owner, title, controller].join(' '))
  )
    return;
  if (
    !cls.heritageClauses?.some(
      (c) =>
        c.token === ts.SyntaxKind.ExtendsKeyword &&
        c.types.length === 1 &&
        c.types[0].expression.getText() === 'RequestService',
    )
  )
    return;
  let fields;
  if (route.classification === 'dashboard')
    fields = { inputs: {}, outputs: [], labels: {} };
  else {
    if (
      !['shared-crud', 'tree'].includes(route.classification) ||
      !config ||
      config.parseDiagnostics.length
    )
      return;
    const cfgs = declarations(config)
      .map((d) => d.initializer)
      .filter(
        (n) =>
          literal(prop(n, 'apiBase')) === base &&
          prop(n, 'apiService')?.getText() === instance,
      );
    if (cfgs.length !== 1) return;
    const cfg = cfgs[0];
    if (
      (prop(cfg, 'allowQuery') && !yes(cfg, 'allowQuery')) ||
      ['listPath', 'dataAttrPolicyProvider', 'transformQuery'].some((k) =>
        prop(cfg, k),
      )
    )
      return;
    const permission = prop(cfg, 'queryPermission');
    if (
      permission &&
      (!ts.isCallExpression(permission) ||
        permission.expression.getText() !== 'buildApiMethodPermissions' ||
        permission.arguments.length !== 2 ||
        permission.arguments[0].getText() !== instance ||
        literal(permission.arguments[1]) !== 'list' ||
        !config.statements.some(
          (n) =>
            ts.isImportDeclaration(n) &&
            literal(n.moduleSpecifier) ===
              '@levin/admin-framework/framework-commons/shared/crud-permissions' &&
            n.importClause?.namedBindings?.elements?.some(
              (x) =>
                x.name.text === 'buildApiMethodPermissions' && !x.propertyName,
            ),
        ))
    )
      return;

    fields = pageFields(cfg, config, route.resource);
    if (!fields) return;
    if (limited.test(owner) && route.classification !== 'tree')
      fields.outputs = fields.outputs.filter((k) =>
        ['createTime', 'lastUpdateTime', 'enable'].includes(k),
      );
    if (route.classification === 'tree')
      fields.outputs = fields.outputs.filter((k) =>
        ['name', 'id', 'enable', 'label'].includes(k),
      );
    if (
      (prop(cfg, 'allowRetrieve') && !yes(cfg, 'allowRetrieve')) ||
      prop(cfg, 'detailPath') ||
      prop(cfg, 'retrievePermission') ||
      !fields.outputs.length
    )
      fields.noDetail = true;
  }
  const ops = {};
  for (const method of cls.members) {
    if (!ts.isMethodDeclaration(method) || !ts.isIdentifier(method.name))
      continue;
    const key = method.name.text;
    if (
      !['list', 'retrieve', 'stat', 'overview'].includes(key) ||
      !directGet(method, key)
    )
      continue;
    const auth = annotation(method, 'ResAuthorize');
    const action = literal(prop(auth, 'action'));
    if (
      !action ||
      literal(prop(auth, 'type')) !== literal(prop(service, 'type')) ||
      !literal(prop(auth, 'type')) ||
      literal(prop(auth, 'domain')) !== 'com.levin.oak.base' ||
      prop(auth, 'ignored') ||
      prop(auth, 'onlyRequireAuthenticated')
    )
      continue;
    const type = simpleType(method.parameters[0].type, source);
    if (!type) continue;
    const inputs = {};
    if (key === 'overview') {
      if (
        route.classification !== 'dashboard' ||
        !/^查询.*概览$/.test(action) ||
        !type.fields ||
        !method.type ||
        method.type.typeName?.getText() !== 'Promise'
      )
        continue;
      if (!method.type.typeArguments?.length) continue;
      const response = source.statements.filter(
        (n) =>
          ts.isInterfaceDeclaration(n) &&
          n.name.text === method.type.typeArguments[0]?.getText(),
      );
      const metrics = (response.length === 1 ? response[0].members : [])
        .filter(
          (f) =>
            ts.isPropertySignature(f) &&
            f.type?.getText() === 'number' &&
            /^(totalVisitCount|peakConcurrency)$/.test(f.name.text),
        )
        .map((f) => f.name.text);
      if (
        !metrics.length ||
        Object.keys(type.fields).some(
          (k) => {
            if (['statDate', 'accessSide'].includes(k)) return false;
            // 可选枚举排序不改变概览统计口径；助手输入仍只保留日期与访问端。
            const field = type.fields[k];
            const options = field.type?.options;
            return field.required || !options || !options.length || !(
              k === 'orderBy' && options.every(value => /^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) ||
              k === 'orderDir' && options.every(value => ['Asc', 'Desc', 'ASC', 'DESC'].includes(value))
            );
          },
        ) ||
        !type.fields.accessSide?.type?.options ||
        type.fields.statDate?.type !== 'string'
      )
        continue;
      ops[key] = {
        action,
        inputs: { statDate: 'date', accessSide: type.fields.accessSide.type },
        required: ['statDate', 'accessSide'],
        outputs: metrics,
      };
      continue;
    }
    if (
      route.classification === 'dashboard' ||
      action !==
        { list: '查询列表', retrieve: '查看详情', stat: '统计' }[key] ||
      (key === 'retrieve' && fields.noDetail)
    )
      continue;
    const common =
      key === 'retrieve'
        ? { id: 'string' }
        : {
            ...fields.inputs,
            ...(key === 'list'
              ? { pageIndex: 'number', pageSize: 'number' }
              : {}),
          };
    for (const [k, t] of Object.entries(common)) {
      if (type === 'page') inputs[k] = t;
      else if (type.fields?.[k]) inputs[k] = type.fields[k].type;
    }
    if (type.fields)
      for (const [k, v] of Object.entries(type.fields)) {
        if (
          key !== 'retrieve' &&
          (v.type?.options || v.type?.array?.options) &&
          /^in[A-Z]\w{1,40}$/.test(k) &&
          !special.test(k)
        )
          inputs[k] = v.type;
      }
    const required = key === 'retrieve' ? ['id'] : [];
    if (type.fields)
      for (const [k, v] of Object.entries(type.fields))
        if (v.required && !required.includes(k)) required.push(k);
    if (
      required.some((k) => !(k in inputs)) ||
      (key === 'list' && (!inputs.pageSize || !inputs.pageIndex))
    )
      continue;
    ops[key] = {
      action,
      inputs,
      required,
      outputs: key === 'stat' ? [] : fields.outputs,
    };
  }
  if (!ops.list && !ops.overview) return;
  return { controller, base, title, labels: fields.labels, ops };
}

export async function compileResources({
  sources,
  repoRoot,
  apiDir,
  bindings,
  inventory,
}) {
  const contracts = Object.create(null);
  const perms = JSON.parse(
    await readFile(
      path.join(apiDir, '../generated-menu-permissions.json'),
      'utf8',
    ),
  );
  const owners = new Map();
  for (const item of bindings) {
    const key = path
      .relative(repoRoot, path.resolve(apiDir, item.file + '.ts'))
      .split(path.sep)
      .join('/');
    const cls = sources
      .get(key)
      ?.statements.find(
        (n) => ts.isClassDeclaration(n) && n.name?.text === item.owner,
      );
    if (!cls) continue;
    const base = literal(prop(annotation(cls, 'Service'), 'basePath'));
    for (const method of cls.members.filter(ts.isMethodDeclaration)) {
      const ref = base + '/' + method.name.getText();
      owners.set(ref, owners.has(ref) ? null : item.owner);
    }
  }
  for (const binding of bindings) {
    if (bindings.filter((i) => i.owner === binding.owner).length !== 1)
      continue;
    const file = path
      .relative(repoRoot, path.resolve(apiDir, binding.file + '.ts'))
      .split(path.sep)
      .join('/');
    const source = sources.get(file);
    const cls = source?.statements.find(
      (n) => ts.isClassDeclaration(n) && n.name?.text === binding.owner,
    );
    if (!cls) continue;
    const base = literal(prop(annotation(cls, 'Service'), 'basePath'));
    const routes = inventory.routes.filter((r) => base === '/' + r.resource);
    if (routes.length !== 1) continue;
    const route = routes[0];
    if (!/^\.\/views\/[\w/-]+\/index\.vue$/.test(route.view)) continue;
    const view = path.resolve(apiDir, '..', route.view);
    let config;
    if (route.classification !== 'dashboard') {
      const filename = path.join(path.dirname(view), 'config.ts');
      let text;
      try {
        text = await readFile(filename, 'utf8');
      } catch (e) {
        if (e.code === 'ENOENT') continue;
        throw e;
      }
      config = ts.createSourceFile(
        filename,
        text,
        ts.ScriptTarget.Latest,
        true,
      );
      const matches = config.statements.filter(
        (n) =>
          ts.isImportDeclaration(n) &&
          literal(n.moduleSpecifier)?.startsWith('.') &&
          path.resolve(
            path.dirname(filename),
            n.moduleSpecifier.text + '.ts',
          ) === path.resolve(repoRoot, file) &&
          n.importClause?.namedBindings?.elements?.some(
            (i) => i.name.text === binding.name && !i.propertyName,
          ),
      );
      if (matches.length !== 1) continue;
    } else if (!(await readFile(view, 'utf8')).includes(binding.name)) continue;
    const contract = identifyContract(source, cls, route, config, binding.name);
    if (!contract) continue;
    for (const method of Object.keys(contract.ops))
      if (owners.get(base + '/' + method) !== binding.owner)
        delete contract.ops[method];
    if (!contract.ops.list && !contract.ops.overview) continue;
    const basic =
      perms['modules/com_levin_oak_base/' + route.view.slice(2)]?.basic;
    if (!basic?.includes(base + (contract.ops.list ? '/list' : '/overview')))
      continue;
    const dependencies = basic.map((ref) => [
      owners.get(ref),
      ref.slice(ref.lastIndexOf('/') + 1),
    ]);
    if (dependencies.some(([owner, method]) => !owner || !method)) continue;
    contracts[binding.owner] = { ...contract, dependencies };
  }
  return contracts;
}
