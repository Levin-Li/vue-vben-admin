import { describe, expect, it } from 'vitest';

import {
  buildParentTreeOptions,
  collectMenuSubtreeIds,
  filterMenuRows,
  flattenMenuRows,
  indexMenuTree,
  normalizeMenuTree,
} from '../menu-tree-utils';

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('缺少测试数据');
  return value;
}

it('上级菜单选择器优先显示菜单标签而不是内部名称', () => {
  const nodes = buildParentTreeOptions([
    { id: 'customer', name: '_clob_V1_Customer', label: '客户', children: [] },
  ] as any);
  expect(nodes[0]?.title).toBe('客户');
});

describe('菜单虚拟树的数据完整性', () => {
  const tree = () =>
    normalizeMenuTree([
      {
        id: 'root',
        name: '根',
        children: [
          { id: 'b', name: '乙', orderCode: 20 },
          {
            id: 'a',
            name: '甲',
            orderCode: 10,
            children: [{ id: 'leaf', name: '末级' }],
          },
        ],
      },
    ]);
  it('平铺保留层级ID及顺序，不携带共享children或修改原树', () => {
    const source = tree();
    const before = JSON.stringify(source);
    const flat = flattenMenuRows(source);
    expect(flat.map((row) => [row.id, row.parentId])).toEqual([
      ['root', ''],
      ['a', 'root'],
      ['leaf', 'a'],
      ['b', 'root'],
    ]);
    expect(
      flat.every(
        (row) =>
          !Object.hasOwn(row, 'children') && !Object.hasOwn(row, 'parent'),
      ),
    ).toBe(true);
    required(flat[0]).name = '表格副本';
    expect(JSON.stringify(source)).toBe(before);
  });
  it('兄弟索引只共享本层集合，首尾和子树仍完整', () => {
    const index = indexMenuTree(tree());
    expect(index.positions.get('a')?.index).toBe(0);
    expect(index.positions.get('b')?.index).toBe(1);
    expect(index.positions.get('a')?.siblings).toBe(
      index.positions.get('b')?.siblings,
    );
    expect(index.positions.get('leaf')?.siblings.map((row) => row.id)).toEqual([
      'leaf',
    ]);
    expect(collectMenuSubtreeIds(required(index.byId.get('root')))).toEqual([
      'leaf',
      'a',
      'b',
      'root',
    ]);
  });
  it('数据重新排序后索引更新，缺少ID的节点不获得移动资格', () => {
    const source = tree();
    required(required(source[0]).children?.[1]).orderCode = 0;
    const index = indexMenuTree([...source, { name: '无ID' }]);
    expect(index.positions.get('b')?.index).toBe(0);
    expect(index.positions.has('')).toBe(false);
  });
});

describe('授权菜单的名称或 ID 组合筛选', () => {
  const rows = [
    { id: 'root', name: '系统' },
    { id: '00123', name: '区域', parentId: 'root' },
    { id: 'admin-X', name: '用户管理', parentId: 'root' },
    { id: 'other', name: '设置', parentId: 'root' },
  ];
  it('按拼音、名称、长字符串标识混合匹配并保留祖先', () => {
    expect(filterMenuRows(rows, 'yhgl，001	001')).toEqual(rows.slice(0, 3));
    expect(filterMenuRows(rows, '区域 admin-x')).toEqual(rows.slice(0, 3));
    expect(filterMenuRows(rows, '系统')).toEqual([rows[0]]);
    expect(filterMenuRows(rows, '不可见')).toEqual([]);
    expect(filterMenuRows(rows, ' ， ')).toBe(rows);
  });
});

it('内部路由名不遮挡菜单标签和独立标题的中文、简拼及全拼',()=>{
  const item={id:'u',name:'_clob_V1_User',label:'用户管理',pageTitle:'用户资料管理'};
  for(const key of ['用户管理','yhgl','yonghuguanli','yhzlgl','_clob_V1_User']) {
    expect(filterMenuRows([item],key)).toEqual([item]);
  }
});
