import type { DataAttrPolicy } from '../data-attr-policy';

import { describe, expect, it } from 'vitest';

import { sparseDataAttrPolicy } from '../../../../../../scripts/sparse-data-attr-contract.mjs';
import {
  assertDataAttrInput,
  fieldAllowed,
  pruneDataAttrInput,
} from '../data-attr-policy';

const base: DataAttrPolicy = {
  id: 'sparse',
  operation: 'test:api::write',
  methods: ['POST'],
  pathPatterns: ['/sparse'],
  restricted: true,
  groups: [{ id: 'private', name: '隐私', allowed: false }],
  requestRoots: [{ location: 'body', nodeId: 'root', parameterIndex: 0 }],
  responseRoot: 'root',
  viewRoots: { request: ['root'], response: ['root'] },
  nodes: {
    root: {
      kind: 'object',
      selectorNodeId: 'root',
      fields: [
        { name: 'ordinary', wireName: 'ordinary', nodeId: 'value' },
        { name: 'details', wireName: 'details', nodeId: 'nested' },
        { name: 'plainMap', wireName: 'plainMap', nodeId: 'map' },
        {
          name: 'privateMap',
          wireName: 'privateMap',
          groupIds: ['private'],
          nodeId: 'map',
        },
        { name: 'typedList', wireName: 'typedList', nodeId: 'nestedArray' },
        {
          name: 'forceUpdateFields',
          wireName: 'forceUpdateFields',
          nodeId: 'array',
        },
      ],
    },
    nested: {
      kind: 'object',
      fields: [
        {
          name: 'secret',
          wireName: 'secret',
          aliases: ['legacy_secret'],
          groupIds: ['private'],
          nodeId: 'value',
        },
        { name: 'normal', wireName: 'normal', nodeId: 'value' },
      ],
    },
    array: { kind: 'array', elementNodeId: 'value' },
    nestedArray: { kind: 'array', elementNodeId: 'nested' },
    map: { kind: 'map', valueNodeId: 'value' },
    value: { kind: 'value' },
  },
};

describe('字段权限图精简', () => {
  it('删除无关标量，保留受控路径、动态别名和选择器', () => {
    const compact = sparseDataAttrPolicy(base) as DataAttrPolicy;
    expect(
      compact.nodes.root?.fields?.map((field) => field.name),
    ).not.toContain('ordinary');
    expect(
      compact.nodes.root?.fields?.map((field) => field.name),
    ).not.toContain('plainMap');
    expect(compact.nodes.root?.fields?.map((field) => field.name)).toContain(
      'privateMap',
    );
    expect(compact.nodes.root?.fields?.map((field) => field.name)).toContain(
      'typedList',
    );
    const privateMap = compact.nodes.root?.fields?.find(
      (field) => field.name === 'privateMap',
    );
    if (!privateMap) throw new Error('缺少受控 Map');
    expect(compact.nodes[privateMap.nodeId]?.kind).toBe('value');
    expect(compact.nodes.map).toBeUndefined();
    expect(compact.nodes.nested?.fields?.map((field) => field.name)).toEqual([
      'secret',
    ]);
    for (const allowed of [false, true]) {
      const full = structuredClone(base);
      const sparse = structuredClone(compact);
      full.groups.forEach((group) => {
        group.allowed = allowed;
      });
      sparse.groups.forEach((group) => {
        group.allowed = allowed;
      });
      for (const path of [
        'ordinary',
        'plainMap.anything',
        'privateMap.anything',
        'typedList.secret',
        'details.normal',
        'details.secret',
        'details.legacy_secret',
      ]) {
        expect(fieldAllowed(sparse, 'input', path), path).toBe(
          fieldAllowed(full, 'input', path),
        );
      }
      const input = {
        ordinary: 'x',
        plainMap: { arbitrary: 'x' },
        privateMap: { arbitrary: 's' },
        typedList: [{ secret: 's', normal: 'n' }],
        details: { normal: 'n', legacy_secret: 's' },
        forceUpdateFields: ['details.secret', 'ordinary'],
      };
      expect(JSON.stringify(pruneDataAttrInput(sparse, input))).toBe(
        JSON.stringify(pruneDataAttrInput(full, input)),
      );
      if (allowed) {
        expect(() => assertDataAttrInput(sparse, input)).not.toThrow();
        expect(() => assertDataAttrInput(full, input)).not.toThrow();
      } else {
        expect(() => assertDataAttrInput(sparse, input)).toThrow();
        expect(() => assertDataAttrInput(full, input)).toThrow();
      }
    }
  });

  it('受控递归和互相引用有限生成，无受控字段的循环类型被移除', () => {
    const cyclic: DataAttrPolicy = {
      ...base,
      nodes: {
        root: {
          kind: 'object',
          fields: [
            { name: 'controlled', wireName: 'controlled', nodeId: 'a' },
            {
              name: 'ordinaryCycle',
              wireName: 'ordinaryCycle',
              nodeId: 'free',
            },
          ],
        },
        a: {
          kind: 'object',
          fields: [
            { name: 'next', wireName: 'next', nodeId: 'b' },
            {
              name: 'secret',
              wireName: 'secret',
              groupIds: ['private'],
              nodeId: 'value',
            },
          ],
        },
        b: {
          kind: 'object',
          fields: [{ name: 'back', wireName: 'back', nodeId: 'a' }],
        },
        free: {
          kind: 'object',
          fields: [{ name: 'self', wireName: 'self', nodeId: 'free' }],
        },
        value: { kind: 'value' },
      },
    };
    const compact = sparseDataAttrPolicy(cyclic) as DataAttrPolicy;
    expect(Object.keys(compact.nodes).toSorted()).toEqual([
      '__data_attr_unrestricted_value',
      'a',
      'b',
      'root',
    ]);
    expect(compact.nodes.root?.fields?.map((field) => field.name)).toEqual([
      'controlled',
    ]);
    expect(compact.nodes.b?.fields?.[0]?.nodeId).toBe('a');
    for (const path of [
      'controlled.secret',
      'controlled.next.back.secret',
      'ordinaryCycle.self',
    ])
      expect(fieldAllowed(compact, 'input', path)).toBe(
        fieldAllowed(cyclic, 'input', path),
      );
  });

  it('按实际区域大小写规则保留与受控字段冲突的名称', () => {
    const localized: DataAttrPolicy = {
      ...base,
      nodes: {
        root: {
          kind: 'object',
          caseInsensitive: true,
          locale: 'tr',
          fields: [
            {
              name: 'İ',
              wireName: 'İ',
              groupIds: ['private'],
              nodeId: 'value',
            },
            { name: 'i', wireName: 'i', nodeId: 'value' },
          ],
        },
        value: { kind: 'value' },
      },
    };
    const compact = sparseDataAttrPolicy(localized) as DataAttrPolicy;
    expect(compact.nodes.root?.fields?.map((field) => field.name)).toEqual([
      'İ',
      'i',
    ]);
  });

  it('仅当导出名称实际匹配时压缩蛇形规则', () => {
    const source: DataAttrPolicy = {
      ...base,
      nodes: {
        root: {
          kind: 'object',
          fields: [
            {
              name: 'phoneNumber',
              wireName: 'phone_number',
              groupIds: ['private'],
              nodeId: 'value',
            },
          ],
        },
        value: { kind: 'value' },
      },
    };
    const compact = sparseDataAttrPolicy(source);
    expect(compact.nodes.root.wireNameRule).toBe('snake');
    expect(compact.nodes.root.fields[0].wireName).toBeUndefined();
  });
});
