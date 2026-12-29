import { AgentPlanError } from './skills';

const stages = {
  validation: 'invalid_arguments',
  target: 'stale_target',
  control: 'control_rejected',
  permission: 'denied',
  write: 'unknown_write',
} as const;

export type FailureStage = keyof typeof stages;
export class OperationFailure extends AgentPlanError {
  constructor(
    message: string,
    readonly stage: FailureStage = 'validation',
  ) {
    super(message);
  }
}

export function operationFailure(stage: FailureStage, executed: boolean) {
  return { kind: 'diagnostic' as const, stage, code: stages[stage], executed };
}

type RecordValue = Record<string, unknown>;

function record(value: unknown): value is RecordValue {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// 对表示形式做无损转换，不解释业务字段。配置内任意层都不可携带原型路径。
export function checkStructure(value: unknown, depth = 0): void {
  if (depth > 64) throw new OperationFailure('配置嵌套过深，请拆分输入');
  if (
    typeof value === 'number' &&
    (!Number.isFinite(value) ||
      (Number.isInteger(value) && !Number.isSafeInteger(value)))
  )
    throw new OperationFailure('数字超出精确表示范围，请按字段格式输入');
  if (Array.isArray(value)) {
    for (const child of value) checkStructure(child, depth + 1);
  } else if (record(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key))
        throw new OperationFailure('配置属性不可用');
      checkStructure(child, depth + 1);
    }
  }
}

export function decodeItems(raw: unknown): RecordValue[] {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch (error) {
      // 只取位置，解析器的原始异常可能带业务输入。
      const pos =
        error instanceof SyntaxError &&
        /position (\d+)/.exec(error.message)?.[1];
      throw new OperationFailure(
        '尚未填写：需要有效 JSON' +
          (pos ? '，位置 ' + pos : '') +
          '。当前引用仍可用，items 可直接传原生对象数组，不要重复编码或加 Markdown 围栏。',
      );
    }
  }
  const items = Array.isArray(value) ? value : [value];
  if (!items.length || !items.every(record))
    throw new OperationFailure(
      'items 需要非空对象数组或单个对象，不接受标量或重复编码',
    );
  checkStructure(items);
  return items;
}

export function applyOverrides(items: RecordValue[], changes: unknown) {
  if (!Array.isArray(changes) || changes.length > items.length)
    throw new OperationFailure('overrides 需要有效的覆盖数组');
  const seen = new Set<number>();
  const result = items.slice();
  for (const patch of changes) {
    if (
      !record(patch) ||
      Object.keys(patch).some((k) => !['index', 'changes'].includes(k)) ||
      typeof patch.index !== 'number' ||
      !Number.isSafeInteger(patch.index) ||
      patch.index < 0 ||
      patch.index >= items.length ||
      seen.has(patch.index) ||
      !record(patch.changes)
    )
      throw new OperationFailure(
        '每项覆盖只接受不重复的有效 index 和 changes 对象',
      );
    checkStructure(patch.changes);
    seen.add(patch.index);
    result[patch.index] = { ...items[patch.index], ...patch.changes };
  }
  return result;
}

export function validSteps(steps: unknown): steps is string[] {
  return (
    Array.isArray(steps) &&
    steps.length <= 6 &&
    steps.every(
      (s) =>
        typeof s === 'string' &&
        s.startsWith('@') &&
        s.slice(1).trim() &&
        s.length <= 155,
    )
  );
}
