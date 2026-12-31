import type { SelectOption } from '../api';

import { cloneVNode, isVNode } from 'vue';

/** 仅供已知枚举入口调用：拆分最后一组完整括号，名称自身括号及完整说明保留。 */
export function normalizeEnumOption(option: SelectOption): SelectOption {
  const fullLabel = String(option.enumFullLabel ?? option.label).trim();
  let label = fullLabel;
  let description = String(
    option.enumDescription ?? option.description ?? '',
  ).trim();
  const pairs: Record<string, string> = { ')': '(', '）': '（' };
  const stack: string[] = [];
  for (let index = fullLabel.length - 1; index >= 0; index--) {
    const char = fullLabel[index]!;
    if (pairs[char]) stack.push(pairs[char]!);
    else if (char === '(' || char === '（') {
      if (stack.pop() !== char) break;
      if (!stack.length && index > 0) {
        const suffix = fullLabel.slice(index + 1, -1).trim();
        if (!description || description === suffix) {
          description ||= suffix;
          label = fullLabel.slice(0, index).trim();
        }
        break;
      }
    } else if (!stack.length) break;
  }
  if (!description || !label) return option;
  return {
    ...option,
    label,
    enumDescription: description,
    enumFullLabel: fullLabel,
    'data-enum-description': description,
  };
}

/** 说明查找只读取已声明元数据，不按普通文本或字段名猜测。 */
export function getEnumValueDescription(
  options: readonly SelectOption[] | undefined,
  value: unknown,
): string | undefined {
  const values = Array.isArray(value) ? value : [value];
  const descriptions = values.flatMap((item) => {
    if (item == null || (typeof item === 'string' && !item.trim())) return [];
    const option = options?.find(
      (option) =>
        option.value === item || String(option.value) === String(item),
    );
    const description = getOptionDescription(option);
    return option && description ? [`${option.label}：${description}`] : [];
  });
  return descriptions.length ? descriptions.join('\n') : undefined;
}

function getOptionDescription(option: SelectOption | undefined): string {
  return String(
    option?.enumDescription ?? option?.description ?? option?.remark ?? '',
  ).trim();
}

const installed = new WeakSet<object>();
/** 全局导入的选择器共用增强；只为根节点附加说明，保留原组件全部逻辑和插槽。 */
export function installEnumSelectMetadata(component: any) {
  if (installed.has(component) || typeof component.setup !== 'function') return;
  installed.add(component);
  const setup = component.setup;
  component.setup = function (props: any, context: any) {
    const render = setup(props, context);
    if (typeof render !== 'function') return render;
    return function (this: unknown, ...args: unknown[]) {
      const node = render.apply(this, args);
      const rawValues: unknown[] = Array.isArray(props.value) ? props.value : [props.value];
      const values = rawValues.map((value) =>
        value && typeof value === 'object' && 'value' in value ? value.value : value,
      );
      const options: SelectOption[] = props.options || [];
      const selected = options.filter(
        (option) =>
          getOptionDescription(option) &&
          values.some((value) => value === option.value),
      );
      return isVNode(node) && selected.length
        ? cloneVNode(node, {
            'data-levin-enum-selected': JSON.stringify(
              selected.map((option) => ({
                label: option.label,
                description: getOptionDescription(option),
              })),
            ),
          })
        : node;
    };
  };
}
