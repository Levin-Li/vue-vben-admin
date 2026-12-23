import type { CrudFieldConfig, CrudFieldType } from './types';

export interface CrudSortTarget {
  label: string;
  stringLength?: null | number;
  value: string;
}

const backendScalarTypes = new Set<CrudFieldType>([
  'date',
  'datetime',
  'number',
  'select',
  'switch',
  'text',
  'time',
]);

const defaultSemanticKeys =
  /(?:^|[._])(?:name|type|category|time|date)$|(?:Name|Type|Category|Time|Date|At)$/;
const defaultSemanticLabels = /(?:名称|类型|类别|时间|日期)$/;

/** 静态能力：UI 设置只能调整有明确后端排序字段的列。 */
export function canSortCrudTableField(
  field: CrudFieldConfig,
  target?: CrudSortTarget,
): boolean {
  if (
    !target ||
    field.sortable === false ||
    field.key === '__tenant' ||
    field.key === '__actions'
  ) {
    return false;
  }

  if (field.sortField?.trim()) return true;

  return (
    field.hasBackingField !== false &&
    field.complexValue !== true &&
    typeof field.tableValue !== 'function' &&
    backendScalarTypes.has(field.type || 'text')
  );
}

const descriptiveKey =
  /(?:^|[._])(?:desc|description|remarks?|notes?|memo|content|body|summary|details?)$|(?:Desc|Description|Remarks?|Notes?|Memo|Content|Body|Summary|Details?)$/;
const descriptiveLabel = /(?:描述|备注|说明|正文|内容|详情|摘要)$/;

/** 长度是独立的默认条件，不能覆盖其他语义或显式配置。 */
export function isCrudTableFieldSortable(
  field: CrudFieldConfig,
  uiSortable?: boolean,
  target?: CrudSortTarget,
): boolean {
  if (!canSortCrudTableField(field, target)) return false;
  if (uiSortable !== undefined) return uiSortable;
  if (field.sortable === true || field.sortField?.trim()) return true;

  const length = target?.stringLength;
  if (
    (field.type ?? 'text') === 'text' &&
    typeof length === 'number' &&
    Number.isInteger(length) &&
    length > 0 &&
    length <= 128 &&
    !descriptiveKey.test(field.key) &&
    !descriptiveLabel.test(field.label)
  )
    return true;
  if (['date', 'datetime', 'time'].includes(field.type || '')) return true;
  if (
    defaultSemanticKeys.test(field.key) ||
    defaultSemanticLabels.test(field.label)
  ) {
    return true;
  }

  return (
    field.loadOptions?.optionSource === 'enum' ||
    field.loadOptions?.optionSource === 'dictionary' ||
    (field.type === 'select' &&
      !field.loadOptions &&
      !field.remoteSearch &&
      Boolean(field.options?.length))
  );
}
