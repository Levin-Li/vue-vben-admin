import {fieldHints,safeControlText} from './control-state';
// 只补充已发现控件的可见关系，不登记控件、不推断副作用，也不能改变授权。
interface Control {
  label: string;
  kind?: string;
  formFields?: string[];
  resultRegion?: string;
  guidance?: string;
  required?: boolean;
  missing?: boolean;
  invalid?: boolean;
  validation?: string;
  display?: string;
  maxLength?: number;
}
export function describeRenderedControls<T extends Control>(
  items: T[],
  elementOf: (item: T) => HTMLElement | undefined,
  rootOf: (item: T) => Element | null | undefined,
  visible: (element: HTMLElement) => boolean,
  clean: (value: string | null) => string | undefined,
) {
  const fields = new Map<Element, Set<string>>();
  for (const item of items) {
    const element = elementOf(item);
    if (!element) continue;
    const isInput = item.kind === '输入' || item.kind === '选择';
    if (isInput) {
      const form = element.closest('form,[role=form],.ant-form');
      if (form) {
        const names = fields.get(form) ?? new Set<string>();
        names.add(item.label);
        fields.set(form, names);
      }
      if (
        element.hasAttribute('required') ||
        element.getAttribute('aria-required') === 'true' ||
        element
          .closest('.ant-form-item')
          ?.querySelector('.ant-form-item-required')
      )
        item.required = true;
      const hints = fieldHints(element);
      if (hints?.required) item.required = true;
      if (!item.guidance && hints?.help) item.guidance = safeControlText(hints.help);
      if (item.required && item.display === '') item.missing = true;
      const wrapper = element.closest('.ant-form-item');
      const error = wrapper?.querySelector<HTMLElement>('.ant-form-item-explain-error');
      if (element.getAttribute('aria-invalid') === 'true' || (error && visible(error))) item.invalid = true;
      if (error && visible(error)) item.validation = safeControlText(error.innerText?.trim());
      const limit = element.getAttribute('maxlength');
      if (limit && /^\d{1,6}$/.test(limit))
        item.maxLength = Math.min(item.maxLength ?? 500, Number(limit));
    }
    const hint = clean(element.getAttribute('title'));
    if (!item.guidance && hint && hint !== item.label) item.guidance = hint;
  }
  for (const item of items) {
    if (item.kind && item.kind !== '点击' && item.kind !== '按钮') continue;
    const element = elementOf(item);
    if (!element) continue;
    const form = element.closest('form,[role=form],.ant-form');
    const names = form && fields.get(form);
    if (names?.size) item.formFields = [...names].slice(0, 12);
    const id = element.getAttribute('aria-controls');
    if (!id || /\s/.test(id)) continue;
    const target = element.ownerDocument.getElementById(id);
    if (
      !target ||
      !(rootOf(item) ?? form)?.contains(target) ||
      !target.matches(
        '[role=region],[role=table],[role=grid],[role=status],table',
      ) ||
      !visible(target)
    )
      continue;
    const region = clean(target.getAttribute('aria-label'));
    if (region) item.resultRegion = region;
  }
}
