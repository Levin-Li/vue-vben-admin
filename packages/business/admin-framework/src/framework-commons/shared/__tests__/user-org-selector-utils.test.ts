import { describe, expect, it } from 'vitest';

import type { UserOrgSelectorLoadOrgTree } from '../user-org-selector-types';

import {
  buildUserOrgSelectorOrgTree,
  decodeUserOrgSelectorKey,
  encodeUserOrgSelectorKey,
  flattenUserOrgTreeNodes,
  getUserOrgSelectorNodeIcon,
  limitUserOrgSelectorRecords,
  matchesSelectorUser,
  selectorMatchHint,
  filteredCandidate,
  normalizeSelectorTypes,
} from '../user-org-selector-utils';

describe('组织树重复节点', () => {
  it('按组织类型及类别筛选分销节点，并保留其嵌套后代', () => {
    const tree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'root',
          type: 'Team',
          children: [
            {
              id: 'distributor',
              type: 'ChannelPartner',
              category: 'Distributor',
            },
            { id: 'other-channel', type: 'ChannelPartner', category: 'Other' },
            { id: 'missing-category', type: 'ChannelPartner' },
          ],
        },
      ],
      {
        orgTypes: ['ChannelPartner'],
        orgCategories: ['Distributor'],
        onlyShowTypeMatchNode: true,
        selectableTypes: ['org', 'user'],
      },
    );
    expect(tree[0]?.id).toBe('root');
    expect(tree[0]?.canLoadUsers).toBe(false);
    expect(tree[0]?.children?.map((node) => node.id)).toEqual(['distributor']);
    expect(tree[0]?.children?.[0]?.canLoadUsers).toBe(true);
  });
  it('平铺后代与嵌套后代同时返回时只保留树中的一份', () => {
    const child = { id: 'child', name: '子部门' };
    const tree = buildUserOrgSelectorOrgTree(
      [child, { id: 'parent', name: '父部门', children: [child] }],
      { orgTypes: [] },
    );
    expect(tree.map((node) => node.value)).toEqual(['org:parent']);
    expect(tree[0]?.children?.map((node) => node.value)).toEqual(['org:child']);
  });

  it('深度限制使嵌套后代不渲染时，仍保留授权的平铺节点', () => {
    const grandchild = { id: 'grandchild', name: '三级' };
    const child = { id: 'child', name: '二级', children: [grandchild] };
    const parent = { id: 'parent', name: '一级', children: [child] };
    const depthOne = buildUserOrgSelectorOrgTree([grandchild, child, parent], {
      orgTypes: [],
      maxLoadDeep: 1,
    });
    expect(depthOne.map((node) => node.id)).toEqual([
      'parent',
      'grandchild',
      'child',
    ]);
    const depthTwo = buildUserOrgSelectorOrgTree([grandchild, child, parent], {
      orgTypes: [],
      maxLoadDeep: 2,
    });
    expect(depthTwo.map((node) => node.id)).toEqual(['parent', 'grandchild']);
    expect(depthTwo[0]?.children?.map((node) => node.id)).toEqual(['child']);
  });

  it('类型过滤保留父级且不会重复显示', () => {
    const child = { id: 'child', name: '部门', orgType: 'Department' };
    const parent = {
      id: 'parent',
      name: '公司',
      orgType: 'Company',
      children: [child],
    };
    const tree = buildUserOrgSelectorOrgTree([child, parent], {
      orgTypes: ['Department'],
      onlyShowTypeMatchNode: true,
    });
    expect(tree.map((node) => node.id)).toEqual(['parent']);
    expect(tree[0]?.children?.map((node) => node.id)).toEqual(['child']);
  });
});

describe('user-org-selector-utils', () => {
  it('maps users and organization types to stable node icons', () => {
    expect(getUserOrgSelectorNodeIcon({ kind: 'tenant' })).toBe(
      'lucide:landmark',
    );
    expect(getUserOrgSelectorNodeIcon({ kind: 'user' })).toBe(
      'lucide:user-round',
    );
    expect(getUserOrgSelectorNodeIcon({ kind: 'org', type: 'Company' })).toBe(
      'lucide:building-2',
    );
    expect(
      getUserOrgSelectorNodeIcon({ kind: 'org', type: 'ExternalOrg' }),
    ).toBe('lucide:handshake');
    expect(getUserOrgSelectorNodeIcon({ kind: 'org', type: 'Unknown' })).toBe(
      'lucide:network',
    );
  });

  it('exposes a mockable org tree loader contract for public component demos', async () => {
    const loadOrgTree: UserOrgSelectorLoadOrgTree = async ({
      selectableTypes,
      orgTypes,
    }) => [
      {
        id: `${selectableTypes?.join('-')}-${orgTypes.join('-') || 'all'}`,
        name: '测试组织',
      },
    ];

    await expect(
      loadOrgTree({
        depth: 1,
        maxLoadDeep: 0,
        selectableTypes: ['org', 'user'],
        onlyLeafNode: false,
        onlyNotLeafNode: false,
        onlyShowTypeMatchNode: false,
        orgLoadMode: 'all',
        orgTypes: ['Dept'],
        rootOrgIdList: [],
      }),
    ).resolves.toEqual([
      {
        id: 'org-user-Dept',
        name: '测试组织',
      },
    ]);
  });

  it('preserves explicitly disabled organization nodes while retaining their children', () => {
    const tree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'parent',
          name: '父组织',
          disabled: true,
          children: [{ id: 'child', name: '子组织' }],
        },
      ],
      { orgTypes: [], selectableTypes: ['org'] },
    );
    expect(tree[0]).toMatchObject({
      id: 'parent',
      disabled: true,
      selectable: false,
    });
    expect(tree[0]?.children?.[0]).toMatchObject({
      id: 'child',
      disabled: false,
      selectable: true,
    });
  });

  it('prunes non-matching leaves by default and keeps their useful ancestors disabled', () => {
    const tree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'root',
          name: 'Root',
          type: 'Company',
          children: [
            {
              id: 'dept',
              name: 'Dept',
              type: 'Department',
            },
          ],
        },
        {
          id: 'other',
          name: 'Other',
          type: 'Company',
        },
      ],
      {
        selectableTypes: ['org'],
        orgTypes: ['Department'],
      },
    );

    expect(tree).toHaveLength(1);
    expect(tree[0]?.id).toBe('root');
    expect(tree[0]?.disabled).toBe(true);
    expect(tree[0]?.children?.[0]?.id).toBe('dept');
    expect(tree[0]?.children?.[0]?.disabled).toBe(false);
  });

  it('only shows type-matched nodes when onlyShowTypeMatchNode is enabled', () => {
    const tree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'root',
          name: 'Root',
          orgType: 'Company',
          children: [
            {
              id: 'dept',
              name: 'Dept',
              orgType: 'Department',
            },
          ],
        },
        {
          id: 'other',
          name: 'Other',
          orgType: 'Company',
        },
      ],
      {
        selectableTypes: ['org'],
        onlyShowTypeMatchNode: true,
        orgTypes: ['Department'],
      },
    );

    expect(tree.map((item) => item.id)).toEqual(['root']);
    expect(tree[0]?.disabled).toBe(true);
    expect(tree[0]?.children?.[0]?.id).toBe('dept');
    expect(tree[0]?.children?.[0]?.disabled).toBe(false);
  });

  it('applies leaf and non-leaf organization selection constraints', () => {
    const leafOnlyTree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'root',
          name: 'Root',
          children: [{ id: 'leaf', name: 'Leaf' }],
        },
      ],
      {
        selectableTypes: ['org'],
        onlyLeafNode: true,
        orgTypes: [],
      },
    );

    expect(leafOnlyTree[0]?.disabled).toBe(true);
    expect(leafOnlyTree[0]?.children?.[0]?.disabled).toBe(false);

    const nonLeafOnlyTree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'root',
          name: 'Root',
          children: [{ id: 'leaf', name: 'Leaf' }],
        },
      ],
      {
        selectableTypes: ['org'],
        onlyNotLeafNode: true,
        orgTypes: [],
      },
    );

    expect(nonLeafOnlyTree[0]?.disabled).toBe(false);
    expect(nonLeafOnlyTree[0]?.children?.[0]?.disabled).toBe(true);
  });

  it('limits built organization depth without treating unloaded nodes as selectable leaf nodes', () => {
    const tree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'root',
          name: 'Root',
          hasChildren: true,
          children: [
            {
              id: 'child',
              name: 'Child',
              hasChildren: true,
              children: [{ id: 'grandchild', name: 'Grandchild' }],
            },
          ],
        },
      ],
      {
        maxLoadDeep: 1,
        selectableTypes: ['org'],
        onlyLeafNode: true,
        orgTypes: [],
      },
    );

    expect(tree).toHaveLength(1);
    expect(tree[0]?.children).toEqual([]);
    expect(tree[0]?.disabled).toBe(true);
  });

  it('keeps lazy org nodes expandable before the component has attempted loading', () => {
    const tree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'root',
          name: 'Root',
        },
      ],
      {
        allowSelectOrg: true,
        allowSelectUser: false,
        selectableTypes: ['org'],
        orgLoadMode: 'lazy',
        orgTypes: [],
      },
    );

    expect(tree[0]?.hasChildren).toBe(false);
    expect(tree[0]?.isLeaf).toBe(false);
    expect(tree[0]?.loadAttempted).toBe(false);
    expect(tree[0]?.disabled).toBe(false);
  });

  it('does not allow unknown lazy nodes as leaf-only selections before loading is attempted', () => {
    const tree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'root',
          name: 'Root',
        },
      ],
      {
        allowSelectOrg: true,
        allowSelectUser: false,
        selectableTypes: ['org'],
        onlyLeafNode: true,
        orgLoadMode: 'lazy',
        orgTypes: [],
      },
    );

    expect(tree[0]?.isLeaf).toBe(false);
    expect(tree[0]?.disabled).toBe(true);
  });

  it('marks matching org nodes as user-loadable in user mode', () => {
    const tree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'dept',
          name: 'Dept',
          type: 'Department',
        },
      ],
      {
        selectableTypes: ['user'],
        orgTypes: ['Department'],
      },
    );

    expect(tree[0]?.disabled).toBe(true);
    expect(tree[0]?.canLoadUsers).toBe(true);
    expect(tree[0]?.isLeaf).toBe(false);
  });

  it('normalizes type filters and encodes tree keys', () => {
    expect(normalizeSelectorTypes(['', 'Department'])).toEqual(['Department']);

    const key = encodeUserOrgSelectorKey('user', 'a/b');
    expect(decodeUserOrgSelectorKey(key)).toEqual({
      id: 'a/b',
      kind: 'user',
    });
  });

  it('limits selector records using maxSelectCount semantics', () => {
    const records = [
      { id: 'org-1', kind: 'org' as const, name: 'Org 1' },
      { id: 'user-1', kind: 'user' as const, name: 'User 1' },
      { id: 'org-2', kind: 'org' as const, name: 'Org 2' },
    ];

    expect(limitUserOrgSelectorRecords(records, 0)).toEqual({
      limited: false,
      records,
    });
    expect(limitUserOrgSelectorRecords(records, 1)).toEqual({
      limited: true,
      records: [records[2]],
    });
    expect(limitUserOrgSelectorRecords(records, 2)).toEqual({
      limited: true,
      records: records.slice(0, 2),
    });
  });

  it('flattens nested tree nodes for lookup caches', () => {
    const tree = buildUserOrgSelectorOrgTree(
      [
        {
          id: 'root',
          name: 'Root',
          children: [{ id: 'dept', name: 'Dept' }],
        },
      ],
      {
        selectableTypes: ['org', 'user'],
        orgTypes: [],
      },
    );

    expect(flattenUserOrgTreeNodes(tree).map((item) => item.id)).toEqual([
      'root',
      'dept',
    ]);
  });
});

it('同时校验用户类型和类别，兼容按条件查询的最小投影', () => {
  const user = {
    id: 'u',
    kind: 'user' as const,
    name: 'U',
    type: 'A',
    raw: { category: 'B' },
  };
  expect(matchesSelectorUser(user, ['A'], ['B'])).toBe(true);
  expect(matchesSelectorUser(user, ['A'], ['C'])).toBe(false);
  expect(matchesSelectorUser(user, ['D'], ['B'])).toBe(false);
  expect(matchesSelectorUser({ ...user, raw: {} }, ['A'], ['B'])).toBe(false);
  expect(
    matchesSelectorUser(
      {
        ...user,
        type: undefined,
        raw: { [filteredCandidate]: { inType: ['A'], inCategory: ['B'] } },
      },
      ['A'],
      ['B'],
    ),
  ).toBe(true);
  expect(
    selectorMatchHint(['ChannelPartner'], ['Distributor'], [], [], {
      orgTypes: { ChannelPartner: '渠道伙伴' },
      orgCategories: { Distributor: '分销商' },
    }),
  ).toBe('组织类型 = 渠道伙伴\n组织类别 = 分销商');
});
