import type { CrudPageDisplayConfig } from './types';

type AnyRecord = Record<string, any>;

function isRecord(value: unknown): value is AnyRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function itemKey(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  return typeof value.key === 'string' && value.key ? value.key : undefined;
}

function hasKeyedItems(value: unknown): value is AnyRecord[] {
  return Array.isArray(value) && value.some((item) => itemKey(item) !== undefined);
}

function mergeArray(base: AnyRecord[] | undefined, patch: AnyRecord[]): AnyRecord[] {
  if (!hasKeyedItems(base) || !hasKeyedItems(patch)) return patch.map(cloneValue);
  const patchByKey = new Map(patch.map((item) => [itemKey(item), item]));
  const merged = (base ?? []).map((item) => {
    const key = itemKey(item);
    const override = key === undefined ? undefined : patchByKey.get(key);
    if (!override) return cloneValue(item);
    patchByKey.delete(key);
    return mergeValue(item, override) as AnyRecord;
  });
  for (const item of patch) {
    const key = itemKey(item);
    if (key !== undefined && patchByKey.has(key)) merged.push(cloneValue(item));
  }
  return merged;
}

function cloneValue<T>(value: T): T {
  if (Array.isArray(value)) return value.map(cloneValue) as T;
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneValue(item)]),
    ) as T;
  }
  return value;
}

function mergeValue(base: unknown, patch: unknown): unknown {
  if (patch === undefined) return cloneValue(base);
  if (Array.isArray(patch)) {
    return mergeArray(Array.isArray(base) ? (base as AnyRecord[]) : undefined, patch);
  }
  if (isRecord(patch)) {
    const result: AnyRecord = { ...(isRecord(base) ? cloneValue(base) : {}) };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      result[key] = mergeValue(isRecord(base) ? base[key] : undefined, value);
    }
    return result;
  }
  return patch;
}

/** 系统级基础 + 子页面增量覆盖；子页面覆盖优先，未设置项继续继承。 */
export function mergeDisplaySettings(
  base: CrudPageDisplayConfig | undefined,
  override: Partial<CrudPageDisplayConfig> | undefined,
): CrudPageDisplayConfig {
  return mergeValue(base ?? {}, override ?? {}) as CrudPageDisplayConfig;
}

function diffArray(base: AnyRecord[] | undefined, current: AnyRecord[]): AnyRecord[] | undefined {
  if (base === current) return undefined;
  if (!hasKeyedItems(base) || !hasKeyedItems(current)) {
    return JSON.stringify(base) === JSON.stringify(current) ? undefined : cloneValue(current);
  }
  const baseByKey = new Map((base ?? []).map((item) => [itemKey(item), item]));
  const diff: AnyRecord[] = [];
  for (const item of current) {
    const key = itemKey(item);
    if (key === undefined) continue;
    const previous = baseByKey.get(key);
    if (!previous) {
      diff.push(cloneValue(item));
      continue;
    }
    const changed = diffValue(previous, item);
    if (changed !== undefined) diff.push({ key, ...(changed as AnyRecord) });
  }
  return diff.length ? diff : undefined;
}

function diffValue(base: unknown, current: unknown): unknown {
  if (base === current) return undefined;
  if (Array.isArray(current)) {
    return diffArray(Array.isArray(base) ? (base as AnyRecord[]) : undefined, current);
  }
  if (isRecord(current) && isRecord(base)) {
    const changed: AnyRecord = {};
    for (const [key, value] of Object.entries(current)) {
      const difference = diffValue(base[key], value);
      if (difference !== undefined) changed[key] = difference;
    }
    return Object.keys(changed).length ? changed : undefined;
  }
  return cloneValue(current);
}

/** 与系统级基准比较，只返回不同的覆盖项和新增项。 */
export function diffDisplaySettings(
  base: CrudPageDisplayConfig | undefined,
  current: CrudPageDisplayConfig,
): Partial<CrudPageDisplayConfig> | undefined {
  return diffValue(base ?? {}, current) as Partial<CrudPageDisplayConfig> | undefined;
}
