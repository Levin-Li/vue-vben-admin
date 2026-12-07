import type {
  DataAttrTypedContract,
  DataAttrTypeShard,
} from '../data-attr-policy';

import { createHash } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import {
  materializeDataAttrTypeShard,
  validatePolicy,
} from '../data-attr-policy';

const digest = (node: object) =>
  createHash('sha256').update(JSON.stringify(node)).digest('hex');
const typeId = 'a'.repeat(32);
const firstVersion = '1'.repeat(64);
const secondVersion = '2'.repeat(64);
const firstRef = `${typeId}:${firstVersion}`;
const secondRef = `${typeId}:${secondVersion}`;
const recursive = {
  kind: 'object' as const,
  fields: [
    {
      name: 'secret',
      wireName: 'secret',
      groupIds: ['private'],
      nodeId: firstRef,
    },
  ],
};
const other = {
  kind: 'object' as const,
  fields: [
    {
      name: '其他',
      wireName: '其他',
      groupIds: ['private'],
      nodeId: secondRef,
    },
  ],
};
const first = {
  id: 'one',
  operation: 'test:one::read',
  methods: ['GET'],
  pathPatterns: ['/one'],
  restricted: true,
  groups: [{ id: 'private', name: '隐私', authorizable: true }],
  requestRoots: [],
  responseRoot: firstRef,
  viewRoots: { request: [], response: [firstRef] },
};

describe('字段权限类型引用', () => {
  it('跨接口复用同类型声明，保留不同结构版本和递归引用', async () => {
    const shard: DataAttrTypeShard = {
      version: 1,
      typeId,
      variants: {
        [firstVersion]: { node: recursive, checksum: digest(recursive) },
        [secondVersion]: { node: other, checksum: digest(other) },
      },
    };
    const loader = vi.fn(async () => shard);
    const data: DataAttrTypedContract = {
      version: 1,
      policies: [
        first,
        {
          ...first,
          id: 'two',
          responseRoot: secondRef,
          viewRoots: { request: [], response: [secondRef] },
        },
      ],
    };
    const result = await materializeDataAttrTypeShard(
      data,
      { [typeId]: loader },
      { [typeId]: digest(shard) },
    );
    expect(loader).toHaveBeenCalledOnce();
    expect(result.policies[0]?.nodes[firstRef]?.fields?.[0]?.name).toBe(
      'secret',
    );
    expect(result.policies[1]?.nodes[secondRef]?.fields?.[0]?.name).toBe(
      '其他',
    );
    for (const policy of result.policies)
      validatePolicy({
        ...policy,
        operation: policy.operation || '',
        groups: policy.groups.map((group) => ({ ...group, allowed: false })),
      });
  });

  it('缺少类型或版本时拒绝，不能把未加载字段当普通字段', async () => {
    await expect(
      materializeDataAttrTypeShard({ version: 1, policies: [first] }, {}, {}),
    ).rejects.toThrow('加载器缺失');
    const empty: DataAttrTypeShard = { version: 1, typeId, variants: {} };
    await expect(
      materializeDataAttrTypeShard(
        { version: 1, policies: [first] },
        {
          [typeId]: async () => empty,
        },
        { [typeId]: digest(empty) },
      ),
    ).rejects.toThrow('版本缺失');
  });

  it('拒绝类型标识存在但内容被篡改的分片', async () => {
    const tampered: DataAttrTypeShard = {
      version: 1,
      typeId,
      variants: {
        [firstVersion]: { node: other, checksum: digest(recursive) },
      },
    };
    await expect(
      materializeDataAttrTypeShard(
        { version: 1, policies: [first] },
        {
          [typeId]: async () => tampered,
        },
        { [typeId]: digest(tampered) },
      ),
    ).rejects.toThrow('校验失败');
    await expect(
      materializeDataAttrTypeShard(
        { version: 1, policies: [first] },
        {
          [typeId]: async () => tampered,
        },
        { [typeId]: '0'.repeat(64) },
      ),
    ).rejects.toThrow('分片校验失败');
  });
});
