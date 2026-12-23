import { validateJsonInput } from '@levin/admin-framework/framework-commons/app/ai-agent/json-input';
import { AgentPlanError } from '@levin/admin-framework';

export type Schema = {
  $ref?: string;
  type?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  description?: string;
  format?: string;
  readOnly?: boolean;
  writeOnly?: boolean;
  enum?: unknown[];
  nullable?: boolean;
  additionalProperties?: boolean | Schema;
  anyOf?: Schema[];
  oneOf?: Schema[];
  allOf?: Schema[];
};
export type Operation = {
  id: string;
  verb: string;
  path: string;
  title: string;
  summary: string;
  risk: 'read' | 'write' | 'approval';
  permission?: string;
  params: {
    name: string;
    in: 'path' | 'query';
    required: boolean;
    schema: Schema;
  }[];
  body?: { schema: Schema; media: string; required: boolean };
  output: Schema;
};
export type Module = { items: Operation[]; models: Record<string, Schema> };
const invalid = new Set(['__proto__', 'prototype', 'constructor']);
export function resolve(s: Schema, models: Module['models']) {
  const seen = new Set<string>();
  while (s.$ref) {
    if (seen.has(s.$ref) || !Object.hasOwn(models, s.$ref))
      throw Error('无效模型引用');
    seen.add(s.$ref);
    s = models[s.$ref]!;
  }
  return s;
}
function inputShape(op: Operation, models: Module['models']) {
  const props: Record<string, Schema> = Object.create(null);
  const required = new Set<string>();
  for (const p of op.params) {
    const s = resolve(p.schema, models);
    if (p.in === 'query' && s.properties) {
      // SpringDoc 的 req、paging 对应同一组 URL 查询字段。
      Object.assign(props, s.properties);
      for (const key of s.required ?? []) required.add(key);
    } else {
      props[p.name] = p.schema;
      if (p.required || p.in === 'path') required.add(p.name);
    }
  }
  if (op.body) {
    props.body = op.body.schema;
    if (op.body.media === 'multipart/form-data') {
      const s = resolve(op.body.schema, models);
      props.body = {
        ...s,
        required: s.required?.filter((k) => k !== 'file'),
        properties: Object.fromEntries(
          Object.entries(s.properties ?? {}).filter(([k]) => k !== 'file'),
        ),
      };
    }
    if (op.body.required) required.add('body');
  }
  return { type: 'object', properties: props, required: [...required] };
}
function validateKeys(value: unknown) {
  if (!value || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value)) {
    if (
      invalid.has(k) ||
      (k.includes('.') && k.split('.').some((x) => invalid.has(x)))
    )
      throw new AgentPlanError('非法参数键');
    validateKeys(v);
  }
}
export function toolInput(op: Operation, models: Module['models']) {
  const root = inputShape(op, models);
  const defs: Record<string, Schema> = Object.create(null);
  // 完整结构只在浏览器中编译一次，保留循环引用。按层展示说明，避免深层 DTO 重复占用上下文。
  function full(s: Schema): Schema {
    if (s.$ref) {
      const key = s.$ref;
      if (!Object.hasOwn(defs, key)) {
        defs[key] = {};
        defs[key] = full(resolve(s, models));
      }
      return { $ref: '#/$defs/' + key };
    }
    const { description, format, readOnly, writeOnly, nullable, ...copy } = s;
    if (s.properties) {
      const fields = Object.entries(s.properties).filter(
        ([k, v]) => !invalid.has(k) && !v.readOnly,
      );
      copy.properties = Object.fromEntries(
        fields.map(([k, v]) => [k, full(v)]),
      );
      copy.required = (s.required ?? []).filter((k) =>
        Object.hasOwn(copy.properties!, k),
      );
      copy.additionalProperties ??= false;
    }
    if (typeof s.additionalProperties === 'object')
      copy.additionalProperties = full(s.additionalProperties);
    if (s.items) copy.items = full(s.items);
    for (const k of ['oneOf', 'allOf', 'anyOf'] as const)
      if (s[k]) copy[k] = s[k].map(full);
    return nullable ? { anyOf: [copy, { type: 'null' }] } : copy;
  }
  const contract = { ...full(root), $defs: defs };
  const check = validateJsonInput(contract);
  const properties = outline(root, models, 2).properties ?? {};
  return {
    inputSchema: { properties: {}, required: root.required },
    jsonInput: {
      properties,
      validate: (args: Record<string, unknown>) => {
        validateKeys(args);
        check(args);
      },
    },
  };
}
export function outline(
  raw: Schema,
  models: Module['models'],
  depth: number,
): Schema {
  const s = resolve(raw, models);
  const out: Schema = { type: s.type ?? (s.properties ? 'object' : undefined) };
  if (s.enum && s.enum.length <= 32) out.enum = s.enum;
  if (s.description && depth > 0) out.description = s.description.slice(0, 42);
  if (s.items) out.items = depth > 0 ? outline(s.items, models, depth - 1) : {};
  if (depth > 0 && s.properties) {
    out.properties = Object.fromEntries(
      Object.entries(s.properties)
        .filter(([, v]) => !v.readOnly)
        .map(([k, v]) => [k, outline(v, models, depth - 1)]),
    );
    if (s.required?.length)
      out.required = s.required.filter((k) =>
        Object.hasOwn(out.properties!, k),
      );
  }
  return out;
}
export function describe(
  op: Operation,
  models: Module['models'],
  path: string,
) {
  const [side, ...keys] = path.split('.');
  let current: Schema = side === 'output' ? op.output : inputShape(op, models);
  for (const key of keys) {
    const s = resolve(current, models);
    const next =
      key === '[]'
        ? s.items
        : s.properties && Object.hasOwn(s.properties, key)
          ? s.properties[key]
          : undefined;
    if (!next) throw new AgentPlanError('字段不存在');
    current = next;
  }
  const s = resolve(current, models);
  return {
    ...s,
    properties:
      s.properties &&
      Object.fromEntries(
        Object.entries(s.properties).map(([k, v]) => [
          k,
          outline(v, models, 0),
        ]),
      ),
  };
}
export function requestParts(op: Operation, args: Record<string, unknown>) {
  if (
    !/^\/(?!\/)[\w./{}-]+$/.test(op.path) ||
    /(^|\/)\.{1,2}(\/|$)/.test(op.path)
  )
    throw Error('无效接口路径');
  const query = { ...args };
  let body: unknown;
  if (op.body) {
    body = query.body;
    delete query.body;
  }
  const path = op.path.replace(/\{([\w-]+)\}/g, (_, key: string) => {
    const val = query[key];
    if (
      !['string', 'number'].includes(typeof val) ||
      !String(val) ||
      /[\\/%?#\u0000-\u001f]/.test(String(val)) ||
      /^\.{1,2}$/.test(String(val))
    )
      throw new AgentPlanError('无效路径参数');
    delete query[key];
    return encodeURIComponent(String(val));
  });
  if (/[{}]/.test(path)) throw Error('缺少路径参数');
  return { path, query, body };
}
