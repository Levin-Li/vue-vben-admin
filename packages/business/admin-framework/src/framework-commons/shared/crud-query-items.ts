import type { CrudFieldConfig } from './types';

import { isCrudBooleanField } from './crud-boolean-display';

export type SearchFieldItem =
  | {
      endKey: string;
      format: 'date' | 'datetime' | 'time';
      key: string;
      kind: 'range';
      label: string;
      queryKey?: string;
      startKey: string;
    }
  | { field: CrudFieldConfig; key: string; kind: 'field' };

const RANGE_PREFIX_PAIRS: Array<[string, string]> = [
  ['gte', 'lte'],
  ['gt', 'lt'],
  ['start', 'end'],
  ['begin', 'end'],
  ['from', 'to'],
];
const RANGE_SUFFIX_PAIRS: Array<[string, string]> = [['After', 'Before']];

function getRangePrefixPair(key: string) {
  return RANGE_PREFIX_PAIRS.find(([startPrefix, endPrefix]) => {
    const prefixes = [startPrefix, endPrefix];
    return prefixes.some((prefix) => key.startsWith(prefix));
  });
}

function getRangeSuffixPair(key: string) {
  return RANGE_SUFFIX_PAIRS.find(([startSuffix, endSuffix]) =>
    [startSuffix, endSuffix].some(
      (suffix) => key.length > suffix.length && key.endsWith(suffix),
    ),
  );
}

function isRangeDateField(field: CrudFieldConfig) {
  return (
    (field.type === 'date' ||
      field.type === 'datetime' ||
      field.type === 'time') &&
    !!(getRangePrefixPair(field.key) || getRangeSuffixPair(field.key))
  );
}

function getRangePartnerKey(key: string) {
  const pair = getRangePrefixPair(key);
  if (pair) {
    const [startPrefix, endPrefix] = pair;
    if (key.startsWith(startPrefix)) {
      return `${endPrefix}${key.slice(startPrefix.length)}`;
    }

    if (key.startsWith(endPrefix)) {
      return `${startPrefix}${key.slice(endPrefix.length)}`;
    }
  }

  const suffixPair = getRangeSuffixPair(key);
  if (suffixPair) {
    const [startSuffix, endSuffix] = suffixPair;
    if (key.endsWith(startSuffix)) {
      return `${key.slice(0, -startSuffix.length)}${endSuffix}`;
    }

    if (key.endsWith(endSuffix)) {
      return `${key.slice(0, -endSuffix.length)}${startSuffix}`;
    }
  }

  return '';
}

function isRangeStartKey(key: string) {
  const pair = getRangePrefixPair(key);
  if (pair) return key.startsWith(pair[0]);
  const suffixPair = getRangeSuffixPair(key);
  return !!suffixPair && key.endsWith(suffixPair[0]);
}

function getRangeBaseLabel(label: string) {
  return label
    .replace(/开始$/, '')
    .replace(/结束$/, '')
    .replace(/起始$/, '')
    .replace(/截止$/, '')
    .replace(/[起止]$/, '')
    .trim();
}

export function buildCrudQueryItems(
  fields: CrudFieldConfig[],
): SearchFieldItem[] {
  const fieldMap = new Map(fields.map((field) => [field.key, field]));
  const visited = new Set<string>();
  const items: SearchFieldItem[] = [];

  for (const field of fields) {
    if (visited.has(field.key)) {
      continue;
    }

    if (isRangeDateField(field)) {
      const partnerKey = getRangePartnerKey(field.key);
      const partnerField = fieldMap.get(partnerKey);

      if (
        partnerField &&
        partnerField.type === field.type &&
        isRangeDateField(partnerField)
      ) {
        const startKey = isRangeStartKey(field.key)
          ? field.key
          : partnerField.key;
        const endKey = isRangeStartKey(field.key)
          ? partnerField.key
          : field.key;
        const label = getRangeBaseLabel(field.label || partnerField.label);

        const queryKey = field.rangeQueryKey && field.rangeQueryKey === partnerField.rangeQueryKey
          ? field.rangeQueryKey : undefined;
        items.push({
          endKey,
          format: field.type as 'date' | 'datetime' | 'time',
          key: `${startKey}__${endKey}`,
          kind: 'range',
          label,
          ...(queryKey ? { queryKey } : {}),
          startKey,
        });

        visited.add(startKey);
        visited.add(endKey);
        continue;
      }
    }

    items.push({
      field,
      key: field.key,
      kind: 'field',
    });
    visited.add(field.key);
  }

  return items;
}

/** 范围参数保留 ISO 日期中的连字符；空端点表示单侧范围。 */
export function serializeCrudBetweenRange(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  const [start, end] = value.map((part) => typeof part === 'string' ? part : '');
  if (!start && !end) return undefined;
  return `${start || ''},${end || ''}`;
}

/** 将拆开的范围端点转换为控制器声明的范围参数。调用前后均需校验输入权限。 */
export function normalizeCrudBetweenParams(
  params: Record<string, unknown>,
  fields: CrudFieldConfig[],
): void {
  for (const item of buildCrudQueryItems(fields)) {
    if (item.kind !== 'range' || !item.queryKey) continue;
    const start = params[item.startKey];
    const end = params[item.endKey];
    const between = serializeCrudBetweenRange([start, end]);
    if (between === undefined) continue;
    if (params[item.queryKey] !== undefined)
      throw new Error('查询时间范围不能与独立起止条件同时设置');
    params[item.queryKey] = between;
    delete params[item.startKey];
    delete params[item.endKey];
  }
}

type QueryLabelSource = string | CrudFieldConfig;

export function allQueryLabel(field: QueryLabelSource) {
  if (typeof field !== 'string' && field.emptyQueryLabel?.trim()) return field.emptyQueryLabel.trim();
  if (typeof field !== 'string' && isCrudBooleanField(field)) {
    return field.label.trim();
  }
  const label = typeof field === 'string' ? field : field.label;
  return '全部' + label.trim().replace(/^(?:全部)?(?:所属|归属)(?=.)|^全部(?=.)/u,'');
}

/** 空字符串只用作查询菜单的清空入口，不进入业务选项缓存。 */
export function queryOptions<T extends { value?: unknown }>(
  field: QueryLabelSource,
  options: T[],
  addAllOption = false,
) {
  const choices = options.filter((option) => option.value !== '');
  if (!hasQueryAllOption(field, addAllOption)) return choices;
  return [
    { label: allQueryLabel(field), value: '' },
    ...choices,
  ];
}

export function querySelection(value: unknown) {
  return value === '' || (Array.isArray(value) && value.includes(''))
    ? undefined
    : value;
}

/** 自定义标题是字段级显式意图，优先于查询总开关。 */
export function hasQueryAllOption(field: QueryLabelSource, enabled = false) {
  if (typeof field !== 'string' && field.emptyQueryLabel?.trim()) return true;
  return enabled && (typeof field === 'string' || !isCrudBooleanField(field));
}
