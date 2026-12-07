import type { DataAttrStaticPolicy } from '../data-attr-policy';

import { describe, expect, it, vi } from 'vitest';

import {
  fieldAllowed,
  initializeDataAttrFieldGrants,
  loadDataAttrPolicy,
  readDataAttrLocalPolicies,
  registerDataAttrStaticIndex,
} from '../data-attr-policy';

const policy: DataAttrStaticPolicy = {
  id: 'lazy-fixture',
  operation: 'fixture:resource::read',
  methods: ['GET'],
  pathPatterns: ['/lazy-fixture/{id}'],
  restricted: true,
  groups: [{ id: 'private', name: '隐私', authorizable: true }],
  requestRoots: [],
  responseRoot: 'root',
  viewRoots: { request: [], response: ['root'] },
  nodes: {
    root: {
      kind: 'object',
      fields: [
        {
          name: 'secret',
          wireName: 'secret',
          groupIds: ['private'],
          nodeId: 'value',
        },
      ],
    },
    value: { kind: 'value' },
  },
};

describe('控制器字段契约按需加载', () => {
  it('同步索引登记后按需加载，合并并发请求并保持字段授权', async () => {
    const load = vi.fn(async () => ({ version: 1, policies: [policy] }));
    registerDataAttrStaticIndex(
      {
        version: 1,
        policies: [
          {
            id: policy.id,
            operation: policy.operation,
            methods: policy.methods,
            pathPatterns: policy.pathPatterns,
            restricted: true,
            shard: 'fixture-controller',
          },
        ],
      },
      { 'fixture-controller': load },
    );
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    expect(load).not.toHaveBeenCalled();
    expect(() =>
      readDataAttrLocalPolicies({ method: 'GET', path: '/lazy-fixture/1' }),
    ).toThrow('尚未加载');
    const [first, second] = await Promise.all([
      loadDataAttrPolicy('GET', '/lazy-fixture/1'),
      loadDataAttrPolicy('GET', '/lazy-fixture/2'),
    ]);
    expect(load).toHaveBeenCalledOnce();
    expect(fieldAllowed(first, 'output', 'secret')).toBe(false);
    expect(second.id).toBe(first.id);
    initializeDataAttrFieldGrants({
      version: 1,
      allowed: [{ operation: policy.operation || '', groupKeys: ['private'] }],
    });
    expect(
      fieldAllowed(
        await loadDataAttrPolicy('GET', '/lazy-fixture/1'),
        'output',
        'secret',
      ),
    ).toBe(true);
  });

  it('分片损坏时拒绝策略读取并允许重试，不能按未声明放行', async () => {
    const broken = {
      ...policy,
      id: 'lazy-broken',
      pathPatterns: ['/lazy-broken'],
    };
    const load = vi
      .fn()
      .mockResolvedValueOnce({ version: 1, policies: [] })
      .mockResolvedValueOnce({ version: 1, policies: [broken] });
    registerDataAttrStaticIndex(
      {
        version: 1,
        policies: [
          {
            id: broken.id,
            operation: broken.operation,
            methods: broken.methods,
            pathPatterns: broken.pathPatterns,
            restricted: true,
            shard: 'broken-controller',
          },
        ],
      },
      { 'broken-controller': load },
    );
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    await expect(loadDataAttrPolicy('GET', '/lazy-broken')).rejects.toThrow(
      '不完整',
    );
    await expect(
      loadDataAttrPolicy('GET', '/lazy-broken'),
    ).resolves.toMatchObject({ id: broken.id });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('加载期间切换身份时拒绝旧请求', async () => {
    const pendingPolicy = {
      ...policy,
      id: 'lazy-pending',
      pathPatterns: ['/lazy-pending'],
    };
    let resolve!: (contract: {
      policies: DataAttrStaticPolicy[];
      version: number;
    }) => void;
    const load = () =>
      new Promise<{ policies: DataAttrStaticPolicy[]; version: number }>(
        (done) => {
          resolve = done;
        },
      );
    registerDataAttrStaticIndex(
      {
        version: 1,
        policies: [
          {
            id: pendingPolicy.id,
            operation: pendingPolicy.operation,
            methods: pendingPolicy.methods,
            pathPatterns: pendingPolicy.pathPatterns,
            restricted: true,
            shard: 'pending-controller',
          },
        ],
      },
      { 'pending-controller': load },
    );
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    const result = loadDataAttrPolicy('GET', '/lazy-pending');
    await Promise.resolve();
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    resolve({ version: 1, policies: [pendingPolicy] });
    await expect(result).rejects.toThrow('已变化');
  });

  it('不同控制器同一路径的受限声明必须加载全部候选并拒绝歧义', async () => {
    const a = {
      ...policy,
      id: 'lazy-ambiguity-a',
      pathPatterns: ['/lazy-ambiguity'],
    };
    const b = {
      ...policy,
      id: 'lazy-ambiguity-b',
      pathPatterns: ['/lazy-ambiguity'],
    };
    const first = vi.fn(async () => ({ version: 1, policies: [a] }));
    const second = vi.fn(async () => ({ version: 1, policies: [b] }));
    registerDataAttrStaticIndex(
      {
        version: 1,
        policies: [a, b].map((item, index) => ({
          id: item.id,
          operation: item.operation,
          methods: item.methods,
          pathPatterns: item.pathPatterns,
          restricted: true,
          shard: `ambiguity-${index}`,
        })),
      },
      { 'ambiguity-0': first, 'ambiguity-1': second },
    );
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    await expect(loadDataAttrPolicy('GET', '/lazy-ambiguity')).rejects.toThrow(
      '不唯一',
    );
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });

  it('无分组的重复路径按索引原始顺序选择，不受加载顺序影响', async () => {
    const a = {
      ...policy,
      id: 'lazy-order-a',
      pathPatterns: ['/lazy-order'],
      restricted: false,
      groups: [],
    };
    const b = {
      ...policy,
      id: 'lazy-order-b',
      pathPatterns: ['/lazy-order'],
      restricted: false,
      groups: [],
    };
    const simpleNodes = { root: { kind: 'value' as const } };
    const one = { ...a, nodes: simpleNodes };
    const two = { ...b, nodes: simpleNodes };
    registerDataAttrStaticIndex(
      {
        version: 1,
        policies: [one, two].map((item, index) => ({
          id: item.id,
          operation: item.operation,
          methods: item.methods,
          pathPatterns: item.pathPatterns,
          restricted: false,
          shard: `order-${index}`,
        })),
      },
      {
        'order-0': async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
          return { version: 1, policies: [one] };
        },
        'order-1': async () => ({ version: 1, policies: [two] }),
      },
    );
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    const orderedPolicy = await loadDataAttrPolicy('GET', '/lazy-order');
    expect(orderedPolicy.id).toBe(one.id);
  });

  it('按生成规则还原真实字段名并保留显式别名', async () => {
    const named = {
      ...policy,
      id: 'lazy-names',
      pathPatterns: ['/lazy-names'],
      nodes: {
        root: {
          kind: 'object' as const,
          wireNameRule: 'snake',
          fields: [
            {
              name: 'phoneNumber',
              aliases: ['old_phone'],
              groupIds: ['private'],
              nodeId: 'value',
            },
          ],
        },
        value: { kind: 'value' as const },
      },
    };
    registerDataAttrStaticIndex(
      {
        version: 1,
        policies: [
          {
            id: named.id,
            operation: named.operation,
            methods: named.methods,
            pathPatterns: named.pathPatterns,
            restricted: true,
            shard: 'names-controller',
          },
        ],
      },
      {
        'names-controller': async () => ({
          version: 1,
          policies: [named as unknown as DataAttrStaticPolicy],
        }),
      },
    );
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    const loaded = await loadDataAttrPolicy('GET', '/lazy-names');
    expect(loaded.nodes.root?.fields?.[0]?.wireName).toBe('phone_number');
    for (const name of ['phoneNumber', 'phone_number', 'old_phone'])
      expect(fieldAllowed(loaded, 'output', name)).toBe(false);
  });
});
