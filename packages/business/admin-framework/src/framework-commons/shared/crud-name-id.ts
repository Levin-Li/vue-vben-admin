import type { CrudFieldConfig } from './types';

export const nameIdKey = 'containsNameOrIdList';

export function nameIdValues(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return [
    ...new Set(
      values
        .flatMap((item) => String(item ?? '').split(/[，,\s]+/u))
        .filter(Boolean),
    ),
  ];
}

export function withNameIdQuery(fields: CrudFieldConfig[], supported: boolean) {
  const existing = fields.find((field) => field.key === nameIdKey);
  if (!supported) {
    return existing
      ? fields.filter((field) => field.key !== nameIdKey)
      : fields;
  }
  if (existing?.search === false) return fields;
  // 仅调整组合查询的默认顺序，不改变列表和编辑字段顺序。
  const tenants = new Set(['tenantId', 'tenantIdList', 'tenantIds']);
  const orgs = new Set(['orgId', 'orgIdList', 'orgIds']);
  const lastOrder = (keys: Set<string>, fallback: number) =>
    Math.max(
      fallback,
      ...fields
        .filter((f) => f.search && keys.has(f.key))
        .map((f) => f.searchOrder ?? fallback),
    );
  const orgOrder = Math.max(-190, lastOrder(tenants, -200) + 1);
  const nameOrder = Math.max(-101, lastOrder(orgs, orgOrder) + 1);
  const combined: CrudFieldConfig = {
    label: '名称或 ID',
    searchOrder: nameOrder,
    placeholder: '输入名称或 ID，可粘贴多项',
    ...existing,
    key: nameIdKey,
    search: true,
    type: 'tags',
    table: false,
    detail: false,
    form: false,
    export: false,
  };
  const separate = new Set(['containsId', 'containsName', 'id', 'name']);
  return [
    combined,
    ...fields
      .filter((field) => field !== existing)
      .map((field) => {
        if (field.search && field.searchOrder === undefined) {
          if (tenants.has(field.key)) return { ...field, searchOrder: -200 };
          if (orgs.has(field.key)) return { ...field, searchOrder: orgOrder };
        }
        return field.search &&
          separate.has(field.key) &&
          field.defaultHidden?.query === undefined &&
          !combined.defaultHidden?.query
          ? { ...field, defaultHidden: { ...field.defaultHidden, query: true } }
          : field;
      }),
  ];
}
