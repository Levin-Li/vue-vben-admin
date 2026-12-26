import type { CrudFieldConfig } from './types';

/** 公共 CRUD 的单行输入去掉首尾空白；多行文本域保留原始内容。 */
export function isCrudSingleLineTextInputField(
  field: Pick<CrudFieldConfig, 'type'>,
) {
  const type = field.type;
  return type === undefined || type === 'text' || type === 'password';
}

/** 空文本转 null 的范围包括单行文本、密码和多行文本域。 */
export function isCrudTextValueField(field: Pick<CrudFieldConfig, 'type'>) {
  return isCrudSingleLineTextInputField(field) || field.type === 'textarea';
}

export function trimCrudSingleLineInputValue(value: string) {
  return value.trim();
}

/** 字段覆盖优先，其次页面默认，未配置时默认开启。 */
export function resolveCrudTextInputSetting(
  fieldValue: boolean | undefined,
  pageValue: boolean | undefined,
) {
  return fieldValue ?? pageValue ?? true;
}
