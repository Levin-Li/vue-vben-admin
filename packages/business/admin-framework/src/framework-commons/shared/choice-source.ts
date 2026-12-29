import type { SelectOption } from '../api';
import type { CrudOptionSource } from './types';

// 只标记框架自己创建的结果。不可枚举的符号不会进入 JSON、导出或提交字段。
const sourceKey = Symbol.for('@levin/admin-framework/choice-source');
type Source = CrudOptionSource | 'remote';

function sourceOf(value: unknown): Source | undefined {
  if (!value || typeof value !== 'object') return;
  const source = Reflect.get(value, sourceKey);
  if (source === 'enum' || source === 'dictionary' || source === 'remote')
    return source;
}

export function markChoiceOptions(options: SelectOption[], source: Source) {
  Object.defineProperty(options, sourceKey, { value: source });
  // filter、slice 和展开数组会丢失容器标识，但仍复用原选项。
  for (const option of options) {
    if (!sourceOf(option) && Object.isExtensible(option))
      Object.defineProperty(option, sourceKey, { value: source });
  }
  return options;
}

export function choiceSource(
  options?: readonly SelectOption[],
): Source | undefined {
  if (!options) return;
  const direct = sourceOf(options);
  if (direct) return direct;
  const first = sourceOf(options[0]);
  return first && options.every((option) => sourceOf(option) === first)
    ? first
    : undefined;
}
