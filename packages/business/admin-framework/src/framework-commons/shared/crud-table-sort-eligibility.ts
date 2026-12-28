import type { CrudFieldConfig, CrudFieldType } from './types';

export interface CrudSortTarget {
  label: string;
  permissionFields?: string[];
  stringLength?: null | number;
  value: string;
}

const backendScalarTypes = new Set<CrudFieldType>([
  'code',
  'css',
  'cron',
  'org-tree-select',
  'user-tree-select',
  'tenant',
  'textarea',
  'date',
  'datetime',
  'number',
  'select',
  'switch',
  'text',
  'time',
]);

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
    backendScalarTypes.has(field.type || 'text')
  );
}

/** 有效排序能力默认开启；显式配置和当前权限仍由调用方约束。 */
export function isCrudTableFieldSortable(
  field: CrudFieldConfig,
  uiSortable?: boolean,
  target?: CrudSortTarget,
): boolean {
  return canSortCrudTableField(field, target) && uiSortable !== false;
}
