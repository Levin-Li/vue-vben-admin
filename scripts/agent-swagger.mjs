// 只编译已有服务能安全表达的 OpenAPI 子集。引用只在当前文档中解析。
const record = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('需要对象');
  return value;
};
const label = (v) =>
  typeof v === 'string' && /^[\p{L}\p{N} _（）()、.-]{1,64}$/u.test(v) ? v : '';
const own = (obj, k) => (Object.hasOwn(obj, k) ? obj[k] : undefined);

export function parseOpenApi(text) {
  let doc = JSON.parse(text);
  // 本项目 Spring 应用会将 OpenAPI 的字节数组序列化成一层 JSON Base64。
  if (typeof doc === 'string') {
    const bytes = Uint8Array.from(atob(doc), (c) => c.charCodeAt(0));
    doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }
  if (!/^3\.[01]\./.test(doc?.openapi)) throw Error('不支持的 OpenAPI 版本');
  record(doc.paths);
  return doc;
}

function resolve(doc, raw, group = 'schemas') {
  let node = record(raw);
  const visited = new Set();
  while (Object.hasOwn(node, '$ref')) {
    const ref = node.$ref;
    if (
      typeof ref !== 'string' ||
      !ref.startsWith('#/components/' + group + '/') ||
      visited.has(ref) ||
      visited.size >= 32
    )
      throw Error('外部、循环或过深的引用');
    const name = ref.slice(('#/components/' + group + '/').length);
    if (!name || name.includes('/')) throw Error('无效的引用');
    visited.add(ref);
    node = record(own(record(record(doc.components)[group]), name));
  }
  if (node.oneOf || node.anyOf || node.allOf || node.not || node.discriminator)
    throw Error('需要专门的复合参数契约');
  return node;
}
function field(node) {
  const type = node.type;
  if (
    (type !== 'integer' && type !== 'boolean' && type !== 'string') ||
    node.readOnly ||
    node.writeOnly ||
    ['binary', 'byte', 'password'].includes(String(node.format))
  )
    return;
  const value = { type };
  const desc = label(node.title) || label(node.description);
  if (desc) value.description = desc;
  if (node.enum !== undefined) {
    if (
      !Array.isArray(node.enum) ||
      !node.enum.length ||
      node.enum.length > 100 ||
      !node.enum.every((item) =>
        type === 'integer' ? Number.isSafeInteger(item) : typeof item === type,
      )
    )
      return;
    value.enum = node.enum;
  }
  for (const k of ['minimum', 'maximum', 'minLength', 'maxLength']) {
    const n = node[k];
    if (n === undefined) continue;
    if (typeof n !== 'number' || !Number.isSafeInteger(n)) return;
    value[k] = n;
  }
  return value;
}

export function operationFor(doc, binding, prefix) {
  try {
    const path = record(own(record(doc.paths), prefix + binding.path));
    const operation = record(own(path, binding.verb));
    if (operation.deprecated || operation.$ref || path.$ref) return;
    const fields = Object.create(null);
    const required = new Set();
    const keys = new Set();
    function add(name, schema, mandatory) {
      if (
        typeof name !== 'string' ||
        !/^[A-Za-z][A-Za-z0-9_]*$/.test(name) ||
        ['constructor', 'prototype'].includes(name)
      ) {
        if (mandatory) throw Error('无效必填项');
        return;
      }
      const property = field(resolve(doc, schema));
      if (
        keys.has(name) &&
        JSON.stringify(fields[name]) !== JSON.stringify(property)
      )
        throw Error('参数冲突');
      keys.add(name);
      if (property) fields[name] = property;
      if (mandatory) required.add(name);
    }
    function flatten(node) {
      const props = record(node.properties);
      const needed = node.required ?? [];
      if (
        !Array.isArray(needed) ||
        needed.some((k) => typeof k !== 'string' || !Object.hasOwn(props, k))
      )
        throw Error('无效的必填项');
      for (const [name, schema] of Object.entries(props))
        add(name, schema, needed.includes(name));
    }
    // SpringDoc 将一个 GET 的查询对象和分页对象分别表示成 req、paging。
    for (const scoped of [path.parameters, operation.parameters]) {
      if (scoped === undefined) continue;
      if (!Array.isArray(scoped)) return;
      for (const raw of scoped) {
        const param = resolve(doc, raw, 'parameters');
        if (param.in !== 'query') {
          if (param.required || param.in === 'path') return;
          continue;
        }
        const node = resolve(doc, param.schema);
        if (node.type === 'object' && node.properties) flatten(node);
        else add(param.name, node, param.required === true);
      }
    }
    if (binding.verb === 'get') {
      if (operation.requestBody) return;
    } else {
      const body = resolve(doc, operation.requestBody, 'requestBodies');
      const media = record(record(body.content)['application/json']);
      flatten(resolve(doc, media.schema));
    }
    const response = resolve(
      doc,
      record(operation.responses)['200'],
      'responses',
    );
    const content = record(response.content);
    const schema = resolve(
      doc,
      record(content['application/json'] ?? content['*/*']).schema,
    );
    const data = record(schema.properties).data;
    const result = data ? resolve(doc, data) : undefined;
    if (
      binding.method === 'list' &&
      (!result?.properties ||
        record(record(result.properties).items).type !== 'array')
    )
      return;
    if (binding.method === 'create' && result?.type !== 'string') return;
    if (binding.method === 'retrieve' && !result?.properties) return;
    if (binding.method === 'stat' && !result) return;
    return {
      fields,
      required: [...required],
      summary: label(operation.summary),
      result: result?.type === undefined ? 'void' : String(result.type),
    };
  } catch {
    return undefined;
  }
}

// Swagger 决定类型、必填和约束；本地范围只能缩小它，不能凭空补出字段。
export function projectParameters(operation, allowed, localRequired) {
  const properties = {};
  for (const [key, kind] of Object.entries(allowed)) {
    const p = operation.fields[key];
    if (!p || p.type !== kind) continue;
    const prop = { ...p };
    if (key === 'pageSize' || key === 'pageIndex') {
      prop.minimum = Math.max(1, prop.minimum ?? 1);
      prop.maximum = Math.min(
        key === 'pageSize' ? 20 : 1000,
        prop.maximum ?? Infinity,
      );
    }
    if (prop.type === 'string')
      prop.maxLength = Math.min(128, prop.maxLength ?? 128);
    if (
      (prop.minimum ?? -Infinity) > (prop.maximum ?? Infinity) ||
      (prop.minLength ?? 0) > (prop.maxLength ?? Infinity)
    )
      return;
    properties[key] = prop;
  }
  const required = [...new Set([...operation.required, ...localRequired])];
  if (required.some((k) => !Object.hasOwn(properties, k))) return;
  return { properties, required };
}

const prefix = '/com.levin.oak.base/V1/api';
// 只读方法必须有页面声明或经评审的服务策略，写操作只接受明确列出的资源。
function bindingPolicy(binding, candidates, contracts, rules) {
  const { owner, method, verb, path } = binding;
  const matches = candidates.filter(
    (e) => e.owner === owner && e.method === method,
  );
  const entry = matches[0];
  if (
    matches.length !== 1 ||
    !entry.permissionMetadata ||
    !entry.controllerClass ||
    entry.dynamic ||
    candidates.filter(
      (e) => e.controllerClass === entry.controllerClass && e.method === method,
    ).length !== 1
  )
    return;
  const write = method === 'update' || method === 'create';
  const resource = contracts[owner];
  const legacy =
    rules.reviewedWrites.includes(owner) || rules.legacyReads.includes(owner);
  if (
    verb !==
    (method === 'create' ? 'post' : method === 'update' ? 'put' : 'get')
  )
    return;
  if (write && !rules.reviewedWrites.includes(owner)) return;
  const allowed = Object.create(null);
  let required;
  if (legacy) {
    const actions = {
      list: ['查询列表'],
      retrieve: ['查看详情'],
      stat: ['统计'],
      create: ['新增', '保存客户', '保存供应伙伴', '保存渠道伙伴'],
      update: ['更新', '更新客户', '更新供应伙伴', '更新渠道伙伴'],
    };
    if (
      !Object.hasOwn(actions, method) ||
      !actions[method].includes(entry.action) ||
      entry.parameters[0]?.type !== 'any' ||
      entry.parameters.slice(1).some((p) => !p.optional)
    )
      return;
    for (const key of rules.fields[method])
      allowed[key] = ['optimisticLock', 'pageIndex', 'pageSize'].includes(key)
        ? 'integer'
        : key === 'enable'
          ? 'boolean'
          : 'string';
    required = rules.required[method] ?? [];
  } else {
    const op = resource?.ops?.[method];
    if (
      !op ||
      resource.controller !== entry.controllerClass ||
      resource.title !== entry.title ||
      op.action !== entry.action ||
      resource.base + '/' + method !== path
    )
      return;
    for (const [key, kind] of Object.entries(op.inputs)) {
      if (typeof kind === 'string')
        allowed[key] =
          kind === 'number'
            ? 'integer'
            : kind === 'boolean'
              ? 'boolean'
              : 'string';
      else if ('options' in kind || ('kind' in kind && !kind.multiple))
        allowed[key] = 'string';
    }
    required = op.required;
  }
  return {
    owner,
    method,
    verb,
    path,
    allowed,
    required,
    title: entry.title,
    action: entry.action,
    controllerClass: entry.controllerClass,
    risk: write ? 'confirm' : 'read',
  };
}

// 快照仅保留经过前端白名单的 Swagger 字段。绝不分发原始文档、服务器地址、示例、默认值或鉴权信息。
export function compileSwagger({
  bindings,
  candidates,
  contracts,
  rules,
  document,
  snapshot,
}) {
  const operations = Object.create(null);
  const groups = new Map();
  for (const binding of bindings) {
    const b = bindingPolicy(binding, candidates, contracts, rules);
    if (!b) continue;
    const key = b.verb.toUpperCase() + ' ' + prefix + b.path;
    const op = document
      ? operationFor(document, b, prefix)
      : snapshot?.operations?.[key];
    if (!op) continue;
    const fields = Object.fromEntries(
      Object.entries(op.fields).filter(([name]) =>
        Object.hasOwn(b.allowed, name),
      ),
    );
    operations[key] = { ...op, fields };
    const inputSchema = projectParameters(
      operations[key],
      b.allowed,
      b.required,
    );
    if (!inputSchema) continue;
    if (
      b.method === 'list' &&
      (!inputSchema.properties.pageIndex || !inputSchema.properties.pageSize)
    )
      continue;
    const name = 'swagger_' + b.owner + '_' + b.method;
    if (!/^[a-zA-Z0-9_]{1,64}$/.test(name)) continue;
    if (!groups.has(b.owner)) groups.set(b.owner, []);
    groups
      .get(b.owner)
      .push({
        name,
        method: b.method,
        httpMethod: b.verb.toUpperCase(),
        path: b.path,
        description: [b.title, op.summary || b.action].join(' · '),
        inputSchema,
        risk: b.risk,
        output: op.result,
      });
  }
  const index = [];
  const chunks = new Map();
  for (const [owner, raw] of groups) {
    const tools = raw.filter(
      (t) => t.risk === 'read' || raw.some((s) => s.method === 'retrieve'),
    );
    if (!tools.length) continue;
    chunks.set(owner, tools);
    index.push({
      owner,
      title: candidates.find((c) => c.owner === owner && c.title)?.title,
      methods: tools.map((t) => t.method),
    });
  }
  return {
    index,
    chunks,
    snapshot: { openapi: document?.openapi ?? snapshot?.openapi, operations },
  };
}
