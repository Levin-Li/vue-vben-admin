import type { CrudComplexGroupConfig, CrudFieldConfig } from './types';

import { formatAdministrativeArea } from './administrative-area-data';
import { sortFormLayoutFields } from './crud-form-layout';
import { formatCrudMoneyValue, isCrudMoneyField } from './crud-money-display';

/** 详情仅将已声明的对象字段映射为只读子字段，不改变原始响应。 */
export function flattenCrudComplexDetailRecord(
  record: unknown,
  groups: CrudComplexGroupConfig[] | undefined,
) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return record;
  }
  const source = record as Record<string, any>;
  const result: Record<string, any> = {};
  const mappedRootKeys = new Set(
    (groups || [])
      .filter((group) => !group.parentKey)
      .map((group) => group.submitKey),
  );

  for (const [key, value] of Object.entries(source)) {
    if (
      !mappedRootKeys.has(key) ||
      (value !== null && (typeof value !== 'object' || Array.isArray(value)))
    ) {
      result[key] = value;
      continue;
    }
  }

  // 每个对象组独立按完整路径读取，避免只展开根对象而遗漏后续层。
  for (const group of groups || []) {
    let value: any = source;
    for (const segment of group.submitKey.split('.')) value = value?.[segment];
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    for (const [flatKey, nestedKey] of Object.entries(group.fieldMappings)) {
      let fieldValue: any = value;
      for (const segment of nestedKey.split('.')) {
        fieldValue = fieldValue?.[segment];
      }
      result[flatKey] = fieldValue;
    }
  }
  return result;
}

/** 集合只取响应契约或实际记录字段，通用配置仅补充同名展示元数据。 */
export function resolveDetailFields(
  record: unknown,
  metadata: CrudFieldConfig[],
  declared?: CrudFieldConfig[],
  includeUndeclared = true,
) {
  // 无实际响应时，查询专用字段不作为详情契约的默认候选。
  const isDetailCandidate = (field: CrudFieldConfig) =>
    field.detail !== false &&
    !(field.search && field.form === false && field.table !== true);
  const definitions = new Map(
    [...metadata, ...(declared || [])].map((field) => [field.key, field]),
  );
  const fallbackFields = (declared?.length ? declared : metadata).filter(
    (field) => isDetailCandidate(field),
  );
  const hasRecord =
    record && typeof record === 'object' && !Array.isArray(record);
  const responseKeys = hasRecord ? Object.keys(record) : undefined;
  const preferredFields = declared?.length ? declared : metadata;
  const keys =
    responseKeys && !includeUndeclared
      ? [
          ...new Set(
            [...preferredFields, ...metadata].map((field) => field.key),
          ),
        ].filter((key) => responseKeys.includes(key))
      : responseKeys || fallbackFields.map((field) => field.key);
  return keys
    .filter((key) => includeUndeclared || definitions.has(key))
    .map((key) => definitions.get(key) || { key, label: key })
    .filter((field) => field.detail !== false);
}

/** 只返回字段名用于开发期诊断，不读取或记录响应值。 */
export function getUndeclaredDetailKeys(
  record: unknown,
  metadata: CrudFieldConfig[],
  declared?: CrudFieldConfig[],
) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return [];
  const keys = new Set(
    [...metadata, ...(declared || [])].map((field) => field.key),
  );
  return Object.keys(record).filter((key) => !keys.has(key));
}

export type DetailDisplayEntryKind = 'array' | 'json' | 'qrcode' | 'scalar';

export interface DetailDisplayEntry {
  summaryId?: string;
  summaryParts?: Array<{ disabled: boolean; id: string; label: string }>;
  field?: CrudFieldConfig;
  key: string;
  kind: DetailDisplayEntryKind;
  label: string;
  value: any;
}

function isEmptyValue(value: any) {
  return value === undefined || value === null || value === '';
}

function isPrimitiveDetailValue(value: any) {
  return (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

function isPrimitiveArrayValue(value: any) {
  return (
    Array.isArray(value) && value.every((item) => isPrimitiveDetailValue(item))
  );
}

function normalizeOptionValue(value: any) {
  if (value === undefined || value === null) {
    return '';
  }

  return String(value);
}

function formatBooleanValue(value: boolean) {
  return value ? '是' : '否';
}

function formatDateLikeValue(value: string) {
  return value.replace('T', ' ');
}

function isDateLikeText(value: any) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value);
}

function getOptionLabel(field: CrudFieldConfig | undefined, value: any) {
  const options = field?.options || [];
  const normalizedValue = normalizeOptionValue(value);
  const matched = options.find(
    (item) => normalizeOptionValue(item.value) === normalizedValue,
  );

  return matched?.label;
}

function getEntryLabel(key: string, field?: CrudFieldConfig) {
  if (field?.label) {
    return field.label;
  }

  const keyLabelMap: Record<string, string> = {
    id: 'ID',
    name: '名称',
  };

  if (keyLabelMap[key]) {
    return keyLabelMap[key];
  }

  return key
    .replaceAll(/([A-Z])/g, ' $1')
    .replace(/^./, (value) => value.toUpperCase());
}

function getEntryKind(
  field: CrudFieldConfig | undefined,
  value: any,
): DetailDisplayEntryKind {
  if (field?.type === 'qrcode') {
    return 'qrcode';
  }

  if (field?.type === 'json') {
    return 'json';
  }

  if (Array.isArray(value)) {
    return 'array';
  }

  return 'scalar';
}

export function isEmptyDetailValue(
  value: any,
  field?: CrudFieldConfig,
): boolean {
  if (isEmptyValue(value) || (typeof value === 'string' && !value.trim()))
    return true;
  if (Array.isArray(value)) return value.length === 0;
  if (value && typeof value === 'object')
    return Object.keys(value).length === 0;
  if (field?.type === 'json' && typeof value === 'string') {
    try {
      return isEmptyDetailValue(JSON.parse(value));
    } catch {
      return false;
    }
  }
  return false;
}

function shouldShowDetailValue(
  field: CrudFieldConfig | undefined,
  value: any,
  showEmptyValues: boolean,
) {
  if (field?.type === 'json')
    return showEmptyValues || !isEmptyDetailValue(value, field);
  if (Array.isArray(value))
    return (
      isPrimitiveArrayValue(value) && (showEmptyValues || value.length > 0)
    );
  if (value && typeof value === 'object') return false;
  return showEmptyValues || !isEmptyDetailValue(value, field);
}

function formatScalarValue(field: CrudFieldConfig | undefined, value: any) {
  if (isEmptyValue(value)) {
    return '-';
  }

  const optionLabel = getOptionLabel(field, value);
  if (optionLabel) {
    return optionLabel;
  }

  if (typeof value === 'boolean') {
    return formatBooleanValue(value);
  }

  if (field?.type === 'switch') {
    return value ? '是' : '否';
  }

  if (
    field &&
    (field.type === 'area-cascader' ||
      field.key === 'areaCode' ||
      field.key === 'regionCode' ||
      /区域编码|行政编码|城市编码|区县编码/.test(field.label))
  ) {
    try {
      return formatAdministrativeArea(value);
    } catch {
      return String(value);
    }
  }

  if (field?.type === 'datetime' || field?.type === 'date') {
    return formatDateLikeValue(String(value));
  }

  if (isDateLikeText(value)) {
    return formatDateLikeValue(value);
  }

  // 金额详情与列表共用四位分组规则，保留原始十进制精度。
  if (isCrudMoneyField(field)) {
    return formatCrudMoneyValue(field, value);
  }

  return String(value);
}

export function formatDetailJsonText(value: any) {
  if (isEmptyValue(value)) {
    return '';
  }

  if (typeof value === 'string') {
    return value;
  }

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function formatDetailDisplayValue(entry: DetailDisplayEntry) {
  if (entry.kind === 'json') {
    return formatDetailJsonText(entry.value);
  }

  if (Array.isArray(entry.value)) {
    return entry.value
      .map((item) => formatScalarValue(entry.field, item))
      .join(', ');
  }

  return formatScalarValue(entry.field, entry.value);
}

export function isDetailJsonValue(entry: DetailDisplayEntry | undefined) {
  return entry?.kind === 'json';
}

export function buildDetailDisplayEntries(
  data: Record<string, any>,
  fields: CrudFieldConfig[],
  allFields: CrudFieldConfig[] = fields,
  showEmptyValues = true,
  includeUndeclared = true,
  fieldsAlreadyOrdered = false,
) {
  const configuredKeys = new Set(allFields.map((field) => field.key));
  const fieldMap = new Map(fields.map((field) => [field.key, field]));
  const fieldOrderMap = new Map(
    (fieldsAlreadyOrdered ? fields : sortFormLayoutFields(fields)).map(
      (field, index) => [field.key, index],
    ),
  );

  // 已配置却不可见的字段不能退回为无配置字段展示。
  return Object.entries(data)
    .filter(([key]) =>
      includeUndeclared
        ? !configuredKeys.has(key) || fieldMap.has(key)
        : fieldMap.has(key),
    )
    .map(([key, value], index) => {
      const field = fieldMap.get(key);
      const displayValue = field?.detailFormatter
        ? field.detailFormatter(value)
        : value;
      return {
        field,
        index,
        key,
        kind: field?.detailFormatter
          ? 'scalar'
          : getEntryKind(field, displayValue),
        label: getEntryLabel(key, field),
        order: fieldOrderMap.get(key) ?? fields.length + index,
        value: displayValue,
      };
    })
    .filter((entry) =>
      shouldShowDetailValue(entry.field, entry.value, showEmptyValues),
    )
    .toSorted((a, b) => a.order - b.order)
    .map(
      ({ field, key, kind, label, value }) =>
        ({
          field,
          key,
          kind,
          label,
          value,
        }) satisfies DetailDisplayEntry,
    );
}

export function isLargeDetailDisplayField(
  field: CrudFieldConfig | undefined,
  value: unknown,
) {
  if (!field) return !!value && typeof value === 'object';
  return !!(
    field.fullRow ||
    field.span === -1 ||
    [
      'textarea',
      'string-array',
      'tags',
      'code',
      'css',
      'html',
      'json',
      'qrcode',
    ].includes(field.type || '')
  );
}
export function detailDrawerData(
  entries: DetailDisplayEntry[],
  hideEmpty: boolean,
  collapsed: Record<string, boolean> = {},
  expanded: Record<string, boolean> = {},
) {
  const groups = new Map<string, DetailDisplayEntry[]>();
  for (const entry of entries) {
    if (hideEmpty && isEmptyDetailValue(entry.value, entry.field)) continue;
    const group = entry.field?.displayGroup;
    const key = group?.key || '__ungrouped';
    const list = groups.get(key) || [];
    list.push(entry);
    groups.set(key, list);
  }
  const fields: CrudFieldConfig[] = [];
  const content = Object.create(null) as Record<
    string,
    import('./detail-drawer-layout').DetailLayoutContent
  >;
  let sectionOverhead = 0,
    groupIndex = 0;
  for (const items of groups.values()) {
    const group = items[0]?.field?.displayGroup;
    sectionOverhead += (group?.title ? 24 : 0) + (groupIndex++ ? 24 : 0);
    if (
      collapsed[group?.key || '__ungrouped'] ??
      group?.defaultExpanded === false
    )
      continue;
    items.forEach((entry, index) => {
      fields.push({
        ...entry.field,
        key: entry.key,
        label: entry.label,
        fullRow: isLargeDetailDisplayField(entry.field, entry.value),
        layoutNewRow: index === 0 || entry.field?.layoutNewRow,
      });
      content[entry.key] = {
        text:
          entry.kind === 'json'
            ? formatDetailJsonText(entry.value)
            : formatDetailDisplayValue(entry),
        imageCount:
          entry.field?.type === 'image' &&
          !isEmptyDetailValue(entry.value, entry.field)
            ? Array.isArray(entry.value)
              ? entry.value.length
              : 1
            : 0,
        expanded: expanded[entry.key],
      };
    });
  }
  return { fields, content, sectionOverhead };
}
