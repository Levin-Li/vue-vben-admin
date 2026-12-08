import type { CrudFieldConfig } from '../types';

import { describe, expect, it } from 'vitest';

import {
  getCrudFieldJsonSchemaInput,
  getJsonSchemaSourceInput,
  getJsonValueJsonSchemaInput,
  hasCrudFieldJsonSchema,
  isCrudFieldJsonSchemaInline,
  resolveJsonSchemaSource,
} from '../json-schema-source';

describe('json schema source', () => {
  it('reads schema metadata from supported field property names', () => {
    expect(
      getCrudFieldJsonSchemaInput({
        '@JsonSchema': 'class:com.example.User',
        key: 'exInfo',
        label: '扩展信息',
        type: 'json',
      }),
    ).toBe('class:com.example.User');

    expect(
      getCrudFieldJsonSchemaInput({
        JsonSchema: 'url:/schema/ex-info.json',
        key: 'exInfo',
        label: '扩展信息',
        type: 'json',
      }),
    ).toBe('url:/schema/ex-info.json');

    expect(
      getCrudFieldJsonSchemaInput({
        jsonSchema: { properties: { name: { type: 'string' } } },
        key: 'exInfo',
        label: '扩展信息',
        type: 'json',
      }),
    ).toEqual({ properties: { name: { type: 'string' } } });

    expect(
      getCrudFieldJsonSchemaInput({
        '@Jsonschema': 'class:com.example.Profile',
        key: 'exInfo',
        label: '扩展信息',
        type: 'json',
      }),
    ).toBe('class:com.example.Profile');
  });

  it('resolves class url and inline schema formats', () => {
    expect(resolveJsonSchemaSource('class:com.example.User')).toEqual({
      kind: 'java-type',
      typeGenericStr: 'com.example.User',
    });

    expect(resolveJsonSchemaSource('url:/schema/ex-info.json')).toEqual({
      kind: 'url',
      url: '/schema/ex-info.json',
    });

    expect(
      resolveJsonSchemaSource(
        '{"type":"object","properties":{"enabled":{"type":"boolean"}}}',
      ),
    ).toEqual({
      kind: 'inline',
      schema: {
        properties: {
          enabled: {
            type: 'boolean',
          },
        },
        type: 'object',
      },
    });
  });

  it('reads schema metadata from the json object value when field metadata is absent', () => {
    const field: CrudFieldConfig = {
      key: 'exInfo',
      label: '扩展信息',
      type: 'json',
    };
    const value = {
      '@JsonSchema': 'class:com.example.ExInfo',
      enabled: true,
    };

    expect(getJsonValueJsonSchemaInput(value)).toBe('class:com.example.ExInfo');
    expect(getJsonSchemaSourceInput(field, value)).toBe(
      'class:com.example.ExInfo',
    );
    expect(hasCrudFieldJsonSchema(field, value)).toBe(true);
  });

  it('uses explicit field schema metadata before json value metadata', () => {
    const field: CrudFieldConfig = {
      '@JsonSchema': 'class:com.example.FieldConfig',
      key: 'exInfo',
      label: '扩展信息',
      type: 'json',
    };

    expect(
      getJsonSchemaSourceInput(field, {
        JsonSchema: 'url:/schema/ex-info.json',
      }),
    ).toBe('class:com.example.FieldConfig');
  });

  it('resolves object source shorthand formats', () => {
    expect(resolveJsonSchemaSource({ class: 'com.example.User' })).toEqual({
      kind: 'java-type',
      typeGenericStr: 'com.example.User',
    });

    expect(resolveJsonSchemaSource({ url: '/schema/ex-info.json' })).toEqual({
      kind: 'url',
      url: '/schema/ex-info.json',
    });
  });

  it('uses popup mode by default and inline mode only when explicitly configured', () => {
    const popupField: CrudFieldConfig = {
      '@JsonSchema': '{"type":"object"}',
      key: 'exInfo',
      label: '扩展信息',
      type: 'json',
    };
    const inlineField: CrudFieldConfig = {
      JsonSchema: '{"type":"object"}',
      JsonSchemaMode: 'inline',
      key: 'exInfo',
      label: '扩展信息',
      type: 'json',
    };

    expect(hasCrudFieldJsonSchema(popupField)).toBe(true);
    expect(isCrudFieldJsonSchemaInline(popupField)).toBe(false);
    expect(isCrudFieldJsonSchemaInline(inlineField)).toBe(true);
  });

  it('treats blank schema metadata as absent', () => {
    expect(
      hasCrudFieldJsonSchema({
        '@JsonSchema': '  ',
        key: 'exInfo',
        label: '扩展信息',
        type: 'json',
      }),
    ).toBe(false);
  });

  const referenceField: CrudFieldConfig = {
    jsonSchema: ':configDataEditor',
    key: 'configData',
    label: '配置数据',
    type: 'json',
  };

  it('resolves an explicit editor reference separately for each record', () => {
    for (const source of [
      'class:com.example.TaskConfig',
      'url:/schema/task-config.json',
      { properties: { enabled: { type: 'boolean' } }, type: 'object' },
    ]) {
      const record = { configDataEditor: source };
      expect(getJsonSchemaSourceInput(referenceField, null, record)).toEqual(
        source,
      );
      expect(hasCrudFieldJsonSchema(referenceField, null, record)).toBe(true);
    }
    expect(
      hasCrudFieldJsonSchema(referenceField, null, { configDataEditor: '' }),
    ).toBe(false);
  });

  it.each([undefined, null, '', '   ', 'unknown', ':anotherEditor', [], 42])(
    'ignores an unusable referenced editor: %j',
    (source) => {
      const record = { configDataEditor: source };
      expect(
        getJsonSchemaSourceInput(referenceField, undefined, record),
      ).toBeUndefined();
      expect(hasCrudFieldJsonSchema(referenceField, undefined, record)).toBe(
        false,
      );
    },
  );

  it('does not use unresolved references or infer an editor from other fields', () => {
    for (const record of [
      undefined,
      {},
      { anotherEditor: 'class:com.example.TaskConfig' },
      Object.create({ configDataEditor: 'class:com.example.TaskConfig' }),
    ]) {
      expect(
        getJsonSchemaSourceInput(referenceField, undefined, record),
      ).toBeUndefined();
      expect(hasCrudFieldJsonSchema(referenceField, undefined, record)).toBe(
        false,
      );
    }
  });

  it.each([
    '__proto__',
    'prototype',
    'constructor',
    'nested.editor',
    'editor()',
    '',
    ' configDataEditor',
  ])('rejects unsafe or non-field references: %s', (key) => {
    const field = { ...referenceField, jsonSchema: `:${key}` };
    const record = { [key]: 'class:com.example.TaskConfig' };
    expect(getJsonSchemaSourceInput(field, undefined, record)).toBeUndefined();
    expect(hasCrudFieldJsonSchema(field, undefined, record)).toBe(false);
  });

  it('uses the explicit reference before generic embedded schema metadata', () => {
    const value = {
      '@JsonSchema': 'class:com.example.EmbeddedConfig',
      configDataEditor: 'class:com.example.ContentConfig',
    };
    expect(
      getJsonSchemaSourceInput(referenceField, value, {
        configDataEditor: 'class:com.example.RecordConfig',
      }),
    ).toBe('class:com.example.RecordConfig');
    expect(
      getJsonSchemaSourceInput(referenceField, JSON.stringify(value)),
    ).toBe('class:com.example.ContentConfig');
    expect(hasCrudFieldJsonSchema(referenceField, value)).toBe(true);
  });

  it('reads the referenced property from JSON field content when the sibling is unusable', () => {
    const value = { configDataEditor: 'url:/schema/content.json' };

    for (const record of [
      undefined,
      {},
      { configDataEditor: '' },
      { configDataEditor: 'unknown' },
    ]) {
      expect(getJsonSchemaSourceInput(referenceField, value, record)).toBe(
        'url:/schema/content.json',
      );
      expect(
        getJsonSchemaSourceInput(referenceField, JSON.stringify(value), record),
      ).toBe('url:/schema/content.json');
    }
  });

  it('only falls back to embedded schema when explicitly enabled and no reference is configured', () => {
    const field = { ...referenceField, jsonSchemaFallbackToEmbedded: true };
    const value = { '@JsonSchema': 'class:com.example.EmbeddedConfig' };
    expect(getJsonSchemaSourceInput(field, value, {})).toBe(
      'class:com.example.EmbeddedConfig',
    );
    expect(
      getJsonSchemaSourceInput(field, value, { configDataEditor: '' }),
    ).toBe('class:com.example.EmbeddedConfig');
    expect(
      getJsonSchemaSourceInput(field, value, { configDataEditor: 'unknown' }),
    ).toBeUndefined();
    expect(
      getJsonSchemaSourceInput(field, value, {
        configDataEditor: 'class:com.example.Preferred',
      }),
    ).toBe('class:com.example.Preferred');
  });

  it('does not replace an unresolved explicit reference with generic metadata', () => {
    const value = { '@JsonSchema': 'class:com.example.EmbeddedConfig' };

    expect(getJsonSchemaSourceInput(referenceField, value)).toBeUndefined();
    expect(hasCrudFieldJsonSchema(referenceField, value)).toBe(false);
  });

  it('keeps ordinary explicit schema sources independent of the record', () => {
    for (const source of [
      'class:com.example.TaskConfig',
      'url:/schema/task-config.json',
      '{"type":"object"}',
    ]) {
      const field = { ...referenceField, jsonSchema: source };
      expect(getJsonSchemaSourceInput(field, null, {})).toBe(source);
      expect(hasCrudFieldJsonSchema(field, null, {})).toBe(true);
    }
    expect(
      hasCrudFieldJsonSchema({ ...referenceField, jsonSchema: 'unknown' }),
    ).toBe(false);
  });

  it('显式类名、URL 和内联 Schema 优先于 JSON 中的编辑器', () => {
    const embedded = {
      '@JsonSchema': {
        type: 'object',
        properties: { fromData: { type: 'string' } },
      },
    };
    for (const source of [
      'class:com.example.TaskConfig',
      'url:/schema/task-config.json',
      { type: 'object', properties: { fromPage: { type: 'string' } } },
    ]) {
      const field = { ...referenceField, jsonSchema: source };
      expect(getJsonSchemaSourceInput(field, embedded)).toEqual(source);
      expect(getJsonSchemaSourceInput(field, JSON.stringify(embedded))).toEqual(
        source,
      );
    }
  });

  it('非空无效显式来源不会被 JSON 元数据覆盖', () => {
    const field = { ...referenceField, jsonSchema: 'unknown' };
    const value = {
      '@JsonSchema': {
        type: 'object',
        properties: { name: { type: 'string' } },
      },
    };
    expect(hasCrudFieldJsonSchema(field, value)).toBe(false);
  });

  it('没有显式配置时使用 JSON 内的编辑器值', () => {
    const field = {
      key: 'exInfo',
      label: '扩展信息',
      type: 'json' as const,
      jsonSchemaEditor: true,
    };
    const schema = {
      type: 'object',
      properties: { name: { title: '名称', type: 'string' } },
    };
    expect(getJsonSchemaSourceInput(field, { '@JsonSchema': schema })).toEqual(
      schema,
    );
    expect(
      getJsonSchemaSourceInput(
        field,
        JSON.stringify({ '@JsonSchema': schema }),
      ),
    ).toEqual(schema);
    expect(hasCrudFieldJsonSchema(field, { '@JsonSchema': schema })).toBe(true);
  });
});
