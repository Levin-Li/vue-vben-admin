import { z } from 'zod/v4';
import {
  checkStructure,
  decodeItems,
  OperationFailure,
} from './structured-contract';

const key = z.union([
  z
    .string()
    .min(1)
    .max(155)
    .regex(/^(?!(?:__proto__|prototype|constructor)$).+$/),
  z.int().nonnegative(),
]);
const path = z.array(key).max(64).default([]);
const ref = z.string().min(1).max(64);
const value = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.unknown()),
  z.looseObject({}),
]);
const entry = { ref, version: z.int().positive().optional() };
export const draftInput = z.union([
  z.strictObject({
    create: z.literal(true),
    value: z.union([z.array(z.unknown()), z.looseObject({})]),
  }),
  z.strictObject({ ...entry, operation: z.enum(['read', 'remove']), path }),
  z.strictObject({
    ...entry,
    operation: z.enum(['set', 'append']),
    path,
    value,
  }),
  z.strictObject({ ...entry, operation: z.literal('validate') }),
  z.strictObject({
    ...entry,
    operation: z.literal('fill'),
    target: z.string().trim().min(1).max(155),
  }),
]);
type DraftInput = z.output<typeof draftInput>;
type Data = Record<string, unknown> | unknown[];
function container(data: unknown): Data {
  if (!data || typeof data !== 'object')
    throw new OperationFailure('指定节点不是对象或数组');
  return data as Data;
}
function child(parent: Data, key: string | number) {
  if (
    Array.isArray(parent) !== (typeof key === 'number') ||
    !Object.hasOwn(parent, key)
  )
    throw new OperationFailure('路径不存在或索引类型不匹配');
  return (parent as Record<string, unknown>)[key];
}
export function structuredDrafts(redact: (s: string) => string) {
  const entries = new Map<
    string,
    { data: Data; version: number; scope: string }
  >();
  const list = () =>
    [...entries].map(([draftRef, v]) => ({ draftRef, version: v.version }));
  function apply(args: DraftInput, scope = '') {
    const create = 'create' in args;
    const id = create ? 'draft-' + crypto.randomUUID() : args.ref;
    const saved = entries.get(id);
    if (
      !create &&
      (!saved ||
        saved.scope !== scope ||
        (args.version !== undefined && saved.version !== args.version))
    )
      throw new OperationFailure(
        '草稿引用或版本已失效，请核对本轮引用',
        'target',
      );
    const before = saved?.data;
    // 先校验再复制，拒绝危险键、非自有路径、稀疏写入和越限值。
    checkStructure(args);
    const data = structuredClone(create ? args.value : before!);
    const result = {
      draftRef: id,
      version: saved?.version ?? 0,
      persisted: false,
    };
    if (!create) {
      if (args.operation === 'validate' || args.operation === 'fill') {
        const items = decodeItems(data);
        return args.operation === 'fill'
          ? { fill: { id: args.target, items } }
          : { ...result, structureValid: true, businessVerified: false };
      }
      const parts = args.path.slice();
      const last =
        args.operation === 'set' || args.operation === 'remove'
          ? parts.pop()
          : undefined;
      if (
        parts.some((k) =>
          ['__proto__', 'constructor', 'prototype'].includes(String(k)),
        ) ||
        ['__proto__', 'constructor', 'prototype'].includes(String(last))
      )
        throw new OperationFailure('路径不可用');
      let node: unknown = data;
      for (const part of parts) node = child(container(node), part);
      if (args.operation === 'read') return { ...result, value: node };
      const parent = container(node);
      if (args.operation === 'append') {
        if (!Array.isArray(parent))
          throw new OperationFailure('append 只允许数组');
        parent.push(args.value);
      } else {
        if (last === undefined)
          throw new OperationFailure('修改或删除必须指定节点');
        if (Array.isArray(parent)) {
          if (typeof last !== 'number' || last >= parent.length)
            throw new OperationFailure('请用有效数组下标，新增请用 append');
          if (args.operation === 'remove') parent.splice(last, 1);
          else if ('value' in args) parent[last] = args.value;
        } else {
          if (typeof last !== 'string')
            throw new OperationFailure('对象属性需使用文本');
          if (args.operation === 'remove') {
            child(parent, last);
            delete parent[last];
          } else if ('value' in args) parent[last] = args.value;
        }
      }
    }
    checkStructure(data);
    const text = JSON.stringify(data);
    if (
      text.length > 12000 ||
      redact(text) !== text ||
      /password|bearer |token|credential|secret|api.?key|private.?key|密钥|口令|凭据|密码|令牌|验证码/i.test(
        text,
      )
    )
      throw new OperationFailure('配置含受保护字段或超过 12000 字符，不予暂存');
    const changed = text !== JSON.stringify(before);
    if (changed) {
      result.version++;
      if (create && entries.size >= 64)
        throw new OperationFailure('本任务临时配置已达到容量限制');
      entries.set(id, { data, version: result.version, scope });
    }
    return { ...result, draftChanged: changed, size: text.length };
  }
  return { apply, list, clear: () => entries.clear() };
}
