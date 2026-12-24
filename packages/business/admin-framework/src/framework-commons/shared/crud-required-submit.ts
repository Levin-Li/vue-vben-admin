import type { CrudDisplaySubmitMode } from './crud-page-display';
import type { CrudFieldConfig, CrudPageDisplayFieldConfig } from './types';

import {
  findMatchingCrudChoiceOption,
  normalizeCrudChoiceOptions,
} from './crud-choice-value';
import { serializeCrudFieldValue } from './crud-field-value';
import { isCrudFormFieldRequired } from './crud-form-field-visibility';
import { getDisplaySubmitMode } from './crud-page-display';

// 源字段决定接口必填；展示设置新增的必填标记不能冒充接口约束。
export function isRequiredSubmitField(
  field: CrudFieldConfig | undefined,
  view: string,
) {
  return (
    !!field &&
    (view === 'create' || view === 'edit') &&
    isCrudFormFieldRequired(field, view)
  );
}

export function isMissingRequiredValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

// 类型转换与已声明的校验共同判断，不按字段名称猜测业务约束。
export function requiredSubmitValueError(
  field: CrudFieldConfig,
  value: unknown,
  state: Record<string, any> = {},
) {
  if (isMissingRequiredValue(value)) return '缺少合法必填值';
  try {
    const serialized = serializeCrudFieldValue(field, value);
    const values = Array.isArray(serialized) ? serialized : [serialized];
    if (values.some(isMissingRequiredValue)) return '包含空值';
    if (
      (field.valueType === 'boolean' || field.type === 'switch') &&
      values.some((item) => typeof item !== 'boolean')
    )
      return '必须为布尔值';
    if (
      (field.multiple ||
        field.type === 'string-array' ||
        field.type === 'tags') &&
      !Array.isArray(value)
    )
      return '必须为数组';
    if (field.type === 'json' && typeof value === 'string') JSON.parse(value);
    const options =
      field.options && normalizeCrudChoiceOptions(field, field.options);
    if (
      options?.length &&
      values.some((item) => !findMatchingCrudChoiceOption(field, item, options))
    )
      return '不在允许选项中';
    return field.validator?.(serialized, { ...state, [field.key]: serialized });
  } catch {
    return '格式或取值不符合字段要求';
  }
}

export function requiredSubmitModeError(
  field: CrudFieldConfig | undefined,
  config: CrudPageDisplayFieldConfig,
  view: string,
  state: Record<string, any> = {},
  mode = getDisplaySubmitMode(config),
) {
  if (!isRequiredSubmitField(field, view)) return undefined;
  if (mode === 'hidden-omit') return '接口必填字段必须提交，不能选择不提交';
  if (mode === 'display-submit') return undefined;
  const error = requiredSubmitValueError(
    field!,
    config.defaultValue?.value,
    state,
  );
  return error ? `请先设置合法默认值：${error}` : undefined;
}

export function requiredSubmitHidden(
  field: CrudFieldConfig,
  config: CrudPageDisplayFieldConfig,
  view: string,
) {
  return (
    isRequiredSubmitField(field, view) &&
    getDisplaySubmitMode(config) === 'disabled-submit'
  );
}

export const displaySubmitFilters: Array<{
  label: string;
  value: 'all' | CrudDisplaySubmitMode;
}> = [
  { label: '全部提交方式', value: 'all' },
  { label: '展示提交', value: 'display-submit' },
  { label: '隐藏提交', value: 'hidden-submit' },
  { label: '置灰提交', value: 'disabled-submit' },
  { label: '不提交', value: 'hidden-omit' },
];
