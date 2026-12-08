import type { CrudFieldConfig } from './types';

import { normalizeJsonSchemaObject } from './json-schema-form';

export type JsonSchemaSourceInput =
  | null
  | Record<string, any>
  | string
  | undefined;

export type JsonSchemaSource =
  | {
      kind: 'inline';
      schema: Record<string, any>;
    }
  | {
      kind: 'java-type';
      typeGenericStr: string;
    }
  | {
      kind: 'url';
      url: string;
    };

function getSchemaInputFromRecord(record: Record<string, any>) {
  return (
    record['@JsonSchema'] ??
    record['@Jsonschema'] ??
    record['@jsonschema'] ??
    record.JsonSchema ??
    record.Jsonschema ??
    record.jsonSchema ??
    record['@jsonSchema']
  );
}

function parseObjectRecord(value: any) {
  if (typeof value === 'string') {
    const text = value.trim();

    if (!text) {
      return undefined;
    }

    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, any>)
        : undefined;
    } catch {
      return undefined;
    }
  }

  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : undefined;
}

export function getCrudFieldJsonSchemaInput(field: CrudFieldConfig) {
  return getSchemaInputFromRecord(
    field as CrudFieldConfig & Record<string, any>,
  );
}

export function hasJsonSchemaSourceInput(
  input: JsonSchemaSourceInput,
): input is Record<string, any> | string {
  if (typeof input === 'string') {
    return input.trim().length > 0;
  }

  return !!input && typeof input === 'object';
}

export function getJsonValueJsonSchemaInput(value: any) {
  const record = parseObjectRecord(value);
  return record ? getSchemaInputFromRecord(record) : undefined;
}

export function getJsonSchemaSourceInput(
  field: CrudFieldConfig,
  value?: any,
  record?: Record<string, any>,
) {
  const fieldInput = getCrudFieldJsonSchemaInput(field);

  if (typeof fieldInput === 'string' && fieldInput.trim().startsWith(':')) {
    const fieldKey = fieldInput.trim().slice(1);

    // 显式引用只允许安全的单层属性名，不解析路径或表达式。
    if (
      !/^[A-Z_$][\w$]*$/i.test(fieldKey) ||
      ['__proto__', 'constructor', 'prototype'].includes(fieldKey)
    ) {
      return undefined;
    }

    // 同层属性优先；无有效来源时才读取被注解字段的 JSON 内容。
    const valueRecord = parseObjectRecord(value);
    let hasConfiguredReference = false;
    for (const sourceRecord of [record, valueRecord]) {
      if (
        sourceRecord &&
        Object.prototype.hasOwnProperty.call(sourceRecord, fieldKey)
      ) {
        const sourceInput = sourceRecord[fieldKey];
        hasConfiguredReference ||= hasJsonSchemaSourceInput(sourceInput);
        if (resolveJsonSchemaSource(sourceInput)) {
          return sourceInput;
        }
      }
    }

    if (field.jsonSchemaFallbackToEmbedded && !hasConfiguredReference) {
      return getJsonValueJsonSchemaInput(value);
    }
    return undefined;
  }

  // 显式配置的来源始终优先；非空但无效时保持失败关闭，不被数据覆盖。
  if (hasJsonSchemaSourceInput(fieldInput)) {
    return fieldInput;
  }

  // 未配置来源时使用 JSON 内容中的自描述编辑器。
  const valueInput = getJsonValueJsonSchemaInput(value);
  if (hasJsonSchemaSourceInput(valueInput)) {
    return valueInput;
  }

  return undefined;
}

export function hasCrudFieldJsonSchema(
  field: CrudFieldConfig,
  value?: any,
  record?: Record<string, any>,
) {
  return !!resolveJsonSchemaSource(
    getJsonSchemaSourceInput(field, value, record),
  );
}

export function isCrudFieldJsonSchemaInline(field: CrudFieldConfig) {
  const rawField = field as CrudFieldConfig & Record<string, any>;

  return (
    rawField.jsonSchemaInline === true ||
    rawField.JsonSchemaInline === true ||
    rawField.JsonschemaInline === true ||
    rawField['@JsonSchemaInline'] === true ||
    rawField['@JsonschemaInline'] === true ||
    rawField.jsonSchemaMode === 'inline' ||
    rawField.JsonSchemaMode === 'inline' ||
    rawField.JsonschemaMode === 'inline' ||
    rawField['@JsonSchemaMode'] === 'inline'
  );
}

export function resolveJsonSchemaSource(
  input: JsonSchemaSourceInput,
): JsonSchemaSource | undefined {
  if (!hasJsonSchemaSourceInput(input)) {
    return undefined;
  }

  if (typeof input === 'string') {
    const text = input.trim();
    const prefix = text.slice(0, 6).toLowerCase();
    if (prefix === 'class:') {
      const typeGenericStr = text.slice(6).trim();
      return typeGenericStr && !/[\r\n\u2028\u2029]/.test(typeGenericStr)
        ? { kind: 'java-type', typeGenericStr }
        : undefined;
    }
    if (text.slice(0, 4).toLowerCase() === 'url:') {
      const url = text.slice(4).trim();
      return url && !/[\r\n\u2028\u2029]/.test(url)
        ? { kind: 'url', url }
        : undefined;
    }

    const schema = normalizeJsonSchemaObject(text);
    return schema ? { kind: 'inline', schema } : undefined;
  }

  const explicitKind = String(input?.kind || '').toLowerCase();

  if (
    explicitKind === 'java-type' ||
    explicitKind === 'class' ||
    explicitKind === 'type'
  ) {
    const typeGenericStr = String(
      input.typeGenericStr ||
        input.className ||
        input.class ||
        input.type ||
        '',
    ).trim();

    return typeGenericStr
      ? {
          kind: 'java-type',
          typeGenericStr,
        }
      : undefined;
  }

  if (explicitKind === 'url') {
    const url = String(input.url || '').trim();
    return url ? { kind: 'url', url } : undefined;
  }

  if (typeof input.url === 'string' && input.url.trim()) {
    return {
      kind: 'url',
      url: input.url.trim(),
    };
  }

  const typeGenericStr = String(
    input.typeGenericStr || input.className || input.class || '',
  ).trim();

  if (typeGenericStr) {
    return {
      kind: 'java-type',
      typeGenericStr,
    };
  }

  const schema = normalizeJsonSchemaObject(input);
  return schema ? { kind: 'inline', schema } : undefined;
}
