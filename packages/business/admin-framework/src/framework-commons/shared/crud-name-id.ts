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
    return existing ? fields.filter((field) => field.key !== nameIdKey) : fields;
  }
  if (existing?.search === false) return fields;
  const combined: CrudFieldConfig = {
    label: '名称或 ID',
    searchOrder: -101,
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
      .map((field) =>
        field.search &&
        separate.has(field.key) &&
        field.defaultHidden?.query === undefined &&
        !combined.defaultHidden?.query
          ? { ...field, defaultHidden: { ...field.defaultHidden, query: true } }
          : field,
      ),
  ];
}
