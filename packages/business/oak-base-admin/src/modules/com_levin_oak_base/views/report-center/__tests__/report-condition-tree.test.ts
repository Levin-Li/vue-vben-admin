import { describe, expect, it } from 'vitest';
import { conditionGroup, conditionLeaf, readConditionTree, removeConditionNode, uniqueQueryAliases, wordInitials, writeConditionTree } from '../report-condition-tree';

describe('统一条件树', () => {
  it('单条件组不拆除，组及单条件取反可往返', () => {
    const leaf = conditionLeaf({ groupPath: undefined as string | undefined, key: 'first' });
    leaf.not = true;
    const child = conditionGroup([leaf], 'OR'); child.not = true;
    const root = conditionGroup([child]);
    const parsed = readConditionTree(writeConditionTree(root));
    const group = parsed.children[0]!;
    expect(group.kind).toBe('group');
    if (group.kind !== 'group') throw new Error('组不应被拆除');
    expect(group.logic).toBe('OR'); expect(group.not).toBe(true);
    expect(group.children).toHaveLength(1); expect(group.children[0]!.not).toBe(true);
  });
  it('仅删除组原位提升子项，保留顺序和子项状态', () => {
    const a = conditionLeaf({ key: 'a' }); const b = conditionLeaf({ key: 'b' }); b.not = true;
    const child = conditionGroup([a, b], 'OR'); child.not = true;
    const tail = conditionLeaf({ key: 'tail' }); const root = conditionGroup([child, tail]);
    expect(removeConditionNode(root, child.id, true)).toBe(true);
    expect(root.children).toEqual([a, b, tail]); expect(b.not).toBe(true); expect(a.not).toBe(false);
    expect(removeConditionNode(root, root.id, true)).toBe(false);
  });
  it('空组和取反的空组均不生成条件', () => {
    expect(writeConditionTree(conditionGroup())).toEqual([]);
    const empty=conditionGroup();empty.not=true;expect(writeConditionTree(conditionGroup([empty]))).toEqual([]);
  });
  it('读取旧的并且或路径，保留原始行对象', () => {
    const a = { groupPath: 'A1/O2', key: 'a' }; const b = { groupPath: 'A1/O2', key: 'b' };
    const result = writeConditionTree(readConditionTree([a, b]));
    expect(result).toEqual([a, b]); expect(result[0]).toBe(a);
  });
});

describe('自动首字母别名', () => {
  it('支持驼峰、多个词、缩写和重名编号', () => {
    expect(wordInitials('SalesOrder')).toBe('so'); expect(wordInitials('order_item')).toBe('oi');
    expect(wordInitials('HTTPAccessLog')).toBe('hal');
    expect(uniqueQueryAliases([{key:'root',name:'SalesOrder'},{key:'c1',name:'Customer'},{key:'c2',name:'Customer'}]))
      .toEqual({root:'so',c1:'c',c2:'c_1'});
  });
});

it('校验时保留滚动时间条件原始结构，实际修改时才写入组路径', () => {
  const rows = [{ name: 'createTime', groupPath: undefined as string | undefined }];
  const root = readConditionTree(rows);
  writeConditionTree(root, false);
  expect(rows[0]?.groupPath).toBeUndefined();
  writeConditionTree(root);
  expect(rows[0]?.groupPath).toBe('A1');
});
