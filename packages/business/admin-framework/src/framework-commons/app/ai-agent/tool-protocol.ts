import { checkStructure } from './structured-contract';
import { draftInput } from './structured-draft';
import { tool, type Model } from '@openai/agents-core';
import { z } from 'zod/v4';

// SDK 保留历史调用分派。仅统一界面的模型请求收起已由新协议覆盖的别名。
const aliases = new Set([
  'act',
  'batch',
  'context',
  'navigate',
  'lookup',
  'lookup_many',
  'structured_input',
  'local_operations',
  'progress',
]);
export function pageModel(model: Model): Model {
  function project(request: Parameters<Model['getResponse']>[0]) {
    return {
      ...request,
      tools: request.tools.filter(
        (t) => t.type !== 'function' || !aliases.has(t.name),
      ),
    };
  }
  return {
    getRetryAdvice: model.getRetryAdvice?.bind(model),
    getResponse: (request) => model.getResponse(project(request)),
    getStreamedResponse: (request) =>
      model.getStreamedResponse(project(request)),
  };
}

const index = z.union([
  z.int().nonnegative(),
  z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative()),
]);
const target = z
  .string()
  .trim()
  .min(1)
  .max(155)
  .regex(/^(?!@$).+/)
  .describe('完整唯一名称、@完整名称或当前有效编号');
const record = z.record(
  z.string().regex(/^(?!(?:__proto__|constructor|prototype)$)[\s\S]*$/),
  z.unknown(),
);
const value = z
  .union([z.string().max(12000), record, z.array(record).min(1)])
  .describe('仅按钮可省略。普通字段传文字，结构化字段可传对象或对象数组');
const step = z.strictObject({ target, value: value.optional() });
const lookup = z.strictObject({
  query: z.string().max(100).default(''),
  ref: z.string().max(64).default(''),
  offset: index.default(0),
});
const cursor = z.strictObject({ cursor: z.string().min(1).max(64) });
const page = { offset: index.default(0) };
const detail = z.strictObject({ ...page, target });
const action = step.extend({
  since: index.optional(),
  then: z.array(target).min(1).max(6).optional(),
});
export const schemas = {
  observe: z.union([
    z.strictObject({ uncover: z.literal(true) }),
    z.strictObject({ refs: z.array(z.string().min(1).max(64)).min(1).max(12) }),
    z.strictObject({ ...page, since: index.optional() }),
    detail,
    z.strictObject({ ...page, targets: z.array(target).min(1).max(12) }),
    z.strictObject({ ...page, detail: target }),
    cursor,
  ]),
  verify: z.strictObject({ target: target.optional() }),
  discover: z.union([
    z.strictObject({ refs: z.array(z.string().min(1).max(64)).min(1).max(6) }),
    lookup,
    cursor,
    z.strictObject({ items: z.array(lookup).min(1).max(6) }),
  ]),
  execute: z.union([
    z.strictObject({ draft: draftInput }),
    action,
    z.strictObject({ actions: z.array(step).min(1) }),
    z.strictObject({ entry: z.string().regex(/^entry-[a-f0-9-]{36}$/) }),
    z.strictObject({ menu: z.string().trim().min(1).max(128) }),
    z.strictObject({
      target,
      ref: z.string().min(1),
      overrides: z.array(z.strictObject({ index, changes: record })).optional(),
    }),
    z.strictObject({ local: z.array(target).min(1).max(6) }),
  ]),
  plan: z.union([
    z.strictObject({
      remaining: z.array(z.string().min(1).max(160)).max(24),
      outcomes: z
        .array(
          z.strictObject({
            id: z.string().min(1).max(48),
            description: z.string().min(1).max(160),
            needs: z.enum(['persisted', 'verified']),
            receipt: z.string().max(64).optional(),
          }),
        )
        .max(24)
        .optional(),
    }),
    z.strictObject({
      question: z.string().trim().min(1).max(160),
      options: z.array(z.string().trim().min(1).max(96)).min(2).max(6),
    }),
    z.strictObject({ waitForConfirmation: z.literal(true) }),
    z.strictObject({
      withdraw: z.array(z.string().min(1).max(64)).min(1).max(24),
    }),
  ]),
  lookup,
  lookup_many: z.strictObject({ items: z.array(lookup).min(1).max(6) }),
  context: z.strictObject({ keyword: z.string().max(90).default('') }),
  batch: z.strictObject({
    items: z
      .array(z.strictObject({ id: target, value: value.optional() }))
      .min(1),
  }),
};
export const examples: Record<keyof typeof schemas, object[]> = {
  observe: [{}, { target: '字段名' }],
  verify: [{}],
  discover: [{ query: '功能名' }],
  execute: [
    { target: '按钮名' },
    { draft: { create: true, value: [] } },
    { target: '字段名', value: '文字' },
    { actions: [{ target: '字段名', value: '文字' }] },
  ],
  plan: [{ remaining: [] }],
  context: [{}],
  lookup: [{ query: '功能名' }],
  lookup_many: [{ items: [{}] }],
  batch: [{ items: [{ id: '字段名', value: '文字' }] }],
};

export function protocolTool<K extends keyof typeof schemas>(
  name: K,
  description: string,
  run: (data: z.output<(typeof schemas)[K]>) => Promise<unknown>,
  invalid: (message: string) => void,
) {
  const schema = schemas[name];
  if (typeof z.toJSONSchema !== 'function')
    throw Error('助手工具契约需要 Zod 4，请检查框架的运行时依赖。');
  const { $schema, ...json } = z.toJSONSchema(schema, {
    io: 'input',
    target: 'draft-7',
  });
  const accepted = examples[name];
  return tool<any>({
    name,
    strict: false,
    description:
      description +
      ' 示例 ' +
      accepted.map((v) => JSON.stringify(v)).join(' 或 '),
    parameters: { type: 'object', ...json } as any,
    execute: async (raw) => {
      if (
        name === 'execute' &&
        raw &&
        typeof raw === 'object' &&
        'draft' in raw
      ) {
        try {
          checkStructure(raw.draft);
        } catch {
          invalid('临时结构无效');
          return JSON.stringify({
            error: 'INVALID_STRUCTURE',
            executed: false,
            field: 'draft',
            reason: '存在危险属性、数字越界或嵌套过深',
          });
        }
      }
      const parsed = schema.safeParse(raw);
      if (parsed.success)
        return run(parsed.data as z.output<(typeof schemas)[K]>);
      const issues = parsed.error.issues;
      const first = issues[0]!;
      const groups = first.code === 'invalid_union' ? first.errors : [issues];
      const score = (list: typeof issues) =>
        list.reduce(
          (n, i) =>
            n + (i.code === 'unrecognized_keys' ? i.keys.length * 2 : 1),
          0,
        );
      const issue =
        groups.slice().sort((a, b) => score(a) - score(b))[0]?.[0] ?? first;
      const path = issue.path.length ? issue.path : first.path;
      const field =
        [
          ...path,
          ...(issue.code === 'unrecognized_keys'
            ? issue.keys.map((k) =>
                /^[a-zA-Z_]{1,32}$/.test(k) ? k : 'unknown',
              )
            : []),
        ].join('.') || 'arguments';
      const reason =
        issue.code === 'unrecognized_keys'
          ? '参数不支持或与其他参数互斥，请只使用一种调用形式'
          : /offset|since|index/.test(field)
            ? '需要非负安全整数或纯数字字符串'
            : /target|detail|id$/.test(field)
              ? '需要非空完整名称或当前有效编号'
              : '缺少参数或类型、长度不符合工具定义';
      invalid(reason);
      return JSON.stringify({
        success: false,
        executed: false,
        error: 'INVALID_ARGUMENTS',
        field,
        reason,
        accepted,
      });
    },
  });
}
