import { isSensitiveField, protectedInput } from './agent-field-policy';

// 关联仅供描述和收紧字段保护，不能凭模板属性获得操作授权。
type Hints = {
  fieldLabel?: string;
  help?: string;
  required?: boolean;
  fieldKey?: string;
};
const owners = new WeakMap<HTMLElement, Hints>();
export function bindFieldHints(el: HTMLElement, hints?: Hints) {
  if (hints) owners.set(el, hints);
  else owners.delete(el);
}
export function fieldHints(el: HTMLElement) {
  let result: Hints | undefined;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const hints = owners.get(node);
    if (hints) {
      result ??= {};
      result.fieldKey ??= hints.fieldKey;
      result.fieldLabel ??= hints.fieldLabel;
      result.help ??= hints.help;
      result.required ||= hints.required;
    }
    if (node.matches('form,[role=dialog],main')) break;
  }
  return result;
}

const unsafeText =
  /[<>@]|https?:|\d{9}|[\w-]{32}|Bearer |sk-[a-z0-9]|密码|密钥|令牌|证件|口令|验证码|手机号|邮箱|银行卡|私钥|凭据|password|credential|secret|token|cookie|session|authorization|captcha|api.?key/i;
export function safeControlText(value: unknown) {
  return typeof value === 'string' &&
    value.length <= 120 &&
    !unsafeText.test(value)
    ? value
    : undefined;
}

export function restrictedField(el: HTMLElement, label?: string) {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const owner = owners.get(node);
    if (owner && protectedInput(el, owner.fieldKey, owner.fieldLabel))
      return true;
    if (node.matches('form,[role=dialog],main')) break;
  }
  const block = el.closest('[data-crud-form-field],[data-query-item]');
  return (
    !!el.closest(
      '[data-sensitive=true],[data-encrypted=true],[data-agent-exclude]',
    ) ||
    protectedInput(
      el,
      label,
      block?.getAttribute('data-crud-form-field'),
      block?.getAttribute('data-query-item'),
    )
  );
}

// 只取用户看到的普通标量。下拉框的搜索文字、内部标识、复杂编辑器和隐藏字段不作为值。
export function ordinaryDisplay(el: HTMLElement, label: string) {
  if (
    restrictedField(el, label) ||
    isSensitiveField(label) ||
    el.closest(
      '[data-crud-form-field],[data-query-item],.ant-select,.monaco-editor,.cm-editor,[contenteditable]',
    ) ||
    !el.matches('textarea,input') ||
    ![
      'text',
      'textarea',
      'search',
      'number',
      'date',
      'datetime-local',
      'time',
      'month',
    ].includes((el as HTMLInputElement).type) ||
    el.matches('[role=combobox],[aria-autocomplete]') ||
    /(?:^|[_-])id$|[a-z]Id$|^id$/i.test(el.getAttribute('name') ?? '') ||
    /id(s)?$/i.test(fieldHints(el)?.fieldKey ?? '') ||
    /^(?:姓名|身份证|手机号|地址|id)$|标识$/i.test(label) ||
    /username|address|name|bday|organization|transaction|postal/i.test(
      el.getAttribute('autocomplete') ?? '',
    ) ||
    el.ownerDocument.defaultView
      ?.getComputedStyle(el)
      .getPropertyValue?.('-webkit-text-security')
      ?.match(/^(disc|circle|square)$/)
  )
    return;
  return safeControlText((el as HTMLInputElement).value);
}
