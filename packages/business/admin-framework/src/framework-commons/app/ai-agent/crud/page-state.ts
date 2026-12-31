import { safeControlText } from '../../../shared/control-state';
import {
  isSensitiveField,
  protectedInput,
} from '../../../shared/agent-field-policy';
import type { CrudFieldConfig } from '../../../shared/types';
import { publicField, summary } from './fields';

type Option = { label?: unknown; value?: unknown; disabled?: boolean };
export interface ObservedField {
  key: string;
  label: string;
  type?: string;
  rendered?: boolean;
  // 只解释当前展示条件，不授予控件引用。
  presentation?: 'other-step' | 'compact' | 'collapsed' | 'not-mounted';
  step?: number;
  writable?: boolean;
  sortable?: boolean;
  required?: boolean;
  missing?: boolean;
  maxLength?: number;
  options?: string[];
  moreOptions?: boolean;
  guidance?: string;
  display?: string | number | boolean;
  previous?: string | number | boolean;
}
export interface PageState {
  view: 'create' | 'edit' | 'detail' | 'list';
  mode?: string;
  step?: number;
  steps?: number;
  fields: ObservedField[];
  fieldCount: number;
  collapsedQuery?: { labels: string[]; total: number; next?: number };
  next?: number;
}

// 不把内部选项值、外键或未取得的标签当作用户看到的文字。
export function fieldDisplay(
  field: CrudFieldConfig,
  value: unknown,
  options: Option[] = [],
) {
  if (!publicField(field) || field.complexValue || field.type === 'json')
    return;
  if (field.type === 'select') {
    if (value == null || value === '') return '';
    const labels = (Array.isArray(value) ? value : [value]).map((item) => {
      const hits = options.filter((o) => o.value === item);
      return hits.length === 1 ? safeControlText(hits[0]?.label) : undefined;
    });
    if (labels.every((label) => label !== undefined))
      return safeControlText(labels.join('、'));
    return;
  }
  const result = summary(field, value);
  return typeof result === 'string' ? safeControlText(result) : result;
}

// 组件拥有字段与真实表单容器。只读前景内该容器的当前字段，不搜索其他表单的同名项。
export function formElements(container: HTMLElement, foreground: HTMLElement) {
  if (!container.isConnected || !foreground.contains(container)) return;
  const owners = new Map<string, HTMLElement | undefined>();
  for (const box of container.querySelectorAll<HTMLElement>(
    '[data-crud-form-field]',
  )) {
    const key = box.dataset.crudFormField;
    if (
      !key ||
      !box.getClientRects().length ||
      box.closest(
        '[hidden],[inert],[aria-hidden=true],[data-agent-exclude],[data-sensitive=true],[data-encrypted=true]',
      )
    )
      continue;
    let visible = true;
    for (let el: HTMLElement | null = box; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (
        style.visibility !== 'visible' ||
        style.display === 'none' ||
        style.opacity === '0'
      ) {
        visible = false;
        break;
      }
      if (el === foreground) break;
    }
    if (
      !visible ||
      isSensitiveField(key) ||
      [...box.querySelectorAll<HTMLElement>('input,textarea,select')].some(
        (input) => protectedInput(input, key),
      )
    )
      continue;
    owners.set(key, owners.has(key) ? undefined : box);
  }
  return owners;
}

export function pageWindow(
  view: PageState['view'],
  fields: ObservedField[],
  offset: number,
): PageState {
  const end = offset + 16;
  return {
    view,
    fieldCount: fields.length,
    fields: fields.slice(offset, end),
    next: fields.length > end ? end : undefined,
  };
}
