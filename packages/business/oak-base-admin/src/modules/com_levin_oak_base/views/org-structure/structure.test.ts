import { describe, expect, it } from 'vitest';
import {
  flatRows,
  parentCandidates,
  hierarchyDepths,
  memberScope,
  pathDepth,
  runLimited,
} from './structure';
describe('组织机构', () => {
  it('层级跨页计算，缺失父节点不当作根', () => {
    const depths = hierarchyDepths([
      {
        id: 'a',
        children: [
          { id: 'b', parentId: 'a', children: [{ id: 'c', parentId: 'b' }] },
        ],
      },
      { id: 'x', parentId: 'hidden' },
    ]);
    expect([...depths]).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ]);
  });
  it('组织和租户缺一不可', () => {
    expect(memberScope({ id: 'a' })).toBeUndefined();
    expect(memberScope({ id: 'a', tenantId: 't' })).toEqual({
      orgId: 'a',
      tenantId: 't',
    });
  });
  it('限制并发并停止过期任务', async () => {
    let pending = 0,
      peak = 0,
      started = 0;
    await runLimited(
      [1, 2, 3, 4, 5],
      async () => {
        started++;
        peak = Math.max(peak, ++pending);
        await Promise.resolve();
        pending--;
      },
      () => started < 3,
    );
    expect(peak).toBe(3);
    expect(started).toBe(3);
  });
});

it('校验路径尾节点和父节点，不将业务级别当作深度', () => {
  expect(
    pathDepth({ id: 'c', parentId: 'b', nodePath: '/a/b/c/', level: 'VIP' }),
  ).toBe(3);
  expect(pathDepth({ id: 'c', nodePath: '/a/b/' })).toBeUndefined();
  expect(
    pathDepth({ id: 'c', parentId: 'x', nodePath: '/a/b/c/' }),
  ).toBeUndefined();
});

it('组织作为独立分页行保留父级，附带子节点不会产生二次嵌套展示', () => {
  const child = {
    id: 'child',
    parentId: 'root',
    parent: { name: '总部' },
    children: [],
  };
  const parent = { id: 'root', children: [child] };
  expect(flatRows([parent, child])).toEqual([
    { id: 'root' },
    { id: 'child', parentId: 'root', parent: { name: '总部' } },
  ]);
  expect(parent.children).toHaveLength(1);
});

it('上级筛选候选单层化，继承授权树租户并排除其它租户', () => {
  const nodes = [
    { id: 'a', tenantId: 't', children: [{ id: 'b', parentId: 'a' }] },
    { id: 'c', tenantId: 'other' },
  ];
  expect(parentCandidates(nodes, 't')).toEqual([
    { id: 'a', tenantId: 't' },
    { id: 'b', parentId: 'a', tenantId: 't' },
  ]);
});
