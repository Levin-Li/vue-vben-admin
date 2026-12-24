import type { CrudComplexGroupConfig, CrudFieldConfig } from './types';

import { applyAreaCascaderValueToRecord } from './area-cascader';

/** 最终载荷再次排除不参与字段，防止默认值、复杂映射或页面转换器补回。 */
export function omitExcludedCrudFields(
  payload: Record<string, any>,
  fields: CrudFieldConfig[],
  groups: CrudComplexGroupConfig[] = [],
  protectedKeys: string[] = [],
) {
  const excluded = new Set<string>();
  const complexParents = new Set<string>();
  for (const field of fields) {
    excluded.add(field.key);
    const group = groups.find((item) => item.key === field.complexGroupKey);
    const nestedKey = group?.fieldMappings[field.key];
    if (group && nestedKey) {
      complexParents.add(group.submitKey);
      excluded.add(`${group.submitKey}.${nestedKey}`);
    }
    if (field.type === 'area-cascader') {
      const mapped = nestedKey
        ? {
            ...field,
            areaCascader: { ...field.areaCascader, valueKey: nestedKey },
          }
        : field;
      for (const key of Object.keys(
        applyAreaCascaderValueToRecord({}, mapped, [], [], true),
      )) {
        excluded.add(group ? `${group.submitKey}.${key}` : key);
      }
    }
  }
  const excludedFieldKeys = new Set(fields.map((field) => field.key));
  for (const group of groups) {
    const keys = Object.keys(group.fieldMappings);
    if (keys.length > 0 && keys.every((key) => excludedFieldKeys.has(key)))
      excluded.add(group.submitKey);
  }
  for (const key of protectedKeys) excluded.delete(key);
  const result = { ...payload };
  function removePath(record: Record<string, any>, path: string) {
    Reflect.deleteProperty(record, path);
    const [head, ...tail] = path.split('.');
    if (
      !head ||
      tail.length === 0 ||
      !record[head] ||
      typeof record[head] !== 'object'
    )
      return;
    record[head] = Array.isArray(record[head])
      ? [...record[head]]
      : { ...record[head] };
    removePath(record[head], tail.join('.'));
  }
  for (const key of excluded) removePath(result, key);
  for (const parent of complexParents) {
    if (result[parent] && Object.keys(result[parent]).length === 0)
      Reflect.deleteProperty(result, parent);
  }
  if (Array.isArray(result.forceUpdateFields)) {
    result.forceUpdateFields = result.forceUpdateFields.filter(
      (key: string) =>
        ![...excluded].some(
          (path) => key === path || key.startsWith(`${path}.`),
        ) &&
        (!complexParents.has(key) || Object.hasOwn(result, key)),
    );
  }
  return result;
}

/** 全组织权限用户编辑组织对象时，显式更新参与提交的组织归属。 */
export function forceOrganizedObjectOrgUpdate(
  payload: Record<string, any>,
  enabled: boolean,
) {
  if (!enabled || !Object.hasOwn(payload, 'orgId')) return payload;
  const fields = Array.isArray(payload.forceUpdateFields)
    ? payload.forceUpdateFields
    : [];
  return { ...payload, forceUpdateFields: [...new Set([...fields, 'orgId'])] };
}


/** 字段覆盖启用时用显式列表表达最终策略，避免后端全局自动模式重新强制排除项。 */
export function applyCrudFieldForceUpdates(
  payload: Record<string, any>,
  fields: CrudFieldConfig[],
  configs: import('./types').CrudPageDisplayFieldConfig[],
  autoForce: boolean,
  groups: CrudComplexGroupConfig[] = [],
) {
  const overrides = new Map(configs.filter(item => typeof item.forceUpdate === 'boolean').map(item => [item.key, item.forceUpdate]));
  if (!overrides.size) return autoForce ? { ...payload, autoForceUpdateField: true } : payload;
  const result: Record<string, any> = { ...payload, autoForceUpdateField: false };
  const force = new Set<string>(Array.isArray(payload.forceUpdateFields) ? payload.forceUpdateFields : []);
  const skipped = new Set<string>();
  for (const field of fields) {
    const group = groups.find(item => item.key === field.complexGroupKey);
    // 对象作为一个请求属性整体更新，实际标记必须落在请求属性上。
    const path = group?.submitKey || field.key;
    if (!Object.hasOwn(payload, path)) continue;
    const enabled = overrides.get(field.key) ?? autoForce;
    if (enabled) force.add(path);
    else skipped.add(path);
  }
  for (const path of skipped) force.delete(path);
  // 技术参数和已剔除字段不能因转换器残留而进入强制更新列表。
  const allowed = new Set(fields.map(field => groups.find(group => group.key === field.complexGroupKey)?.submitKey || field.key));
  result.forceUpdateFields = [...force].filter(path => allowed.has(path) && Object.hasOwn(payload, path));
  return result;
}
