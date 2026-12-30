import { flushPromises, mount } from '@vue/test-utils';

import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeUserOrgSelectorKey } from '../user-org-selector-utils';
import UserOrgSelector from '../user-org-selector.vue';

const { fetchCrudList } = vi.hoisted(() => ({
  fetchCrudList: vi.fn(),
}));

vi.mock('ant-design-vue', () => ({
  message: {
    error: vi.fn(),
    warning: vi.fn(),
  },
  TreeSelect: {
    name: 'TreeSelect',
    props: [
      'allowClear',
      'disabled',
      'dropdownMatchSelectWidth',
      'loadData',
      'loading',
      'multiple',
      'popupClassName',
      'placeholder',
      'showSearch',
      'search',
      'treeCheckable',
      'treeCheckStrictly',
      'treeData',
      'treeExpandedKeys',
      'value',
      'virtual',
    ],
    template: '<div data-test="tree-select"></div>',
  },
  Tree: {
    name: 'Tree',
    props: [
      'treeData',
      'selectedKeys',
      'checkedKeys',
      'expandedKeys',
      'checkable',
      'checkStrictly',
      'selectable',
      'loadData',
    ],
    template:
      '<div data-test="inline-tree"><slot name="title" v-bind="treeData[0] || {}" /></div>',
  },
}));

vi.mock('../../api', () => ({
  fetchEnumOptions: async (name: string) =>
    name.endsWith('Org$Type')
      ? [{ value: 'ChannelPartner', label: '渠道伙伴' }]
      : [{ value: 'Staff', label: '正式员工' }],
  fetchDictOptions: async (name: string) =>
    name.endsWith('Org.category')
      ? [{ value: 'Distributor', label: '分销商' }]
      : [
          { value: 'mediaBuyer', label: '投流' },
          { value: 'content', label: '内容运营' },
        ],
  fetchCrudList,
}));

vi.mock('../../app/api/rbac-service', () => ({
  rbacService: {
    fetchAuthorizedOrgTree: vi.fn(async () => []),
  },
}));

const treeSelectStub = {
  name: 'TreeSelect',
  props: [
    'allowClear',
    'disabled',
    'filterTreeNode',
    'dropdownRender',
    'notFoundContent',
    'dropdownMatchSelectWidth',
    'loadData',
    'loading',
    'multiple',
    'popupClassName',
    'placeholder',
    'showSearch',
    'search',
    'treeCheckable',
    'treeCheckStrictly',
    'treeData',
    'treeExpandedKeys',
    'value',
    'virtual',
  ],
  template:
    '<div data-test="tree-select"><component v-if="dropdownRender" :is="dropdownRender" /><slot name="title" v-bind="treeData[0] || {}" /></div>',
};

const iconifyIconStub = {
  name: 'IconifyIcon',
  props: ['icon'],
  template: '<i :data-icon="icon" data-test="node-icon"></i>',
};

const treeStub = {
  name: 'Tree',
  props: [
    'treeData',
    'selectedKeys',
    'checkedKeys',
    'expandedKeys',
    'checkable',
    'checkStrictly',
    'selectable',
    'loadData',
  ],
  template:
    '<div data-test="inline-tree"><slot name="title" v-bind="treeData[0] || {}" /></div>',
};

function mountSelector(props: Record<string, unknown>) {
  return mount(UserOrgSelector, {
    global: {
      stubs: {
        IconifyIcon: iconifyIconStub,
        TreeSelect: treeSelectStub,
        Tree: treeStub,
      },
    },
    props,
  });
}

async function openSelector(wrapper: ReturnType<typeof mountSelector>) {
  wrapper
    .findComponent(treeSelectStub)
    .vm.$emit('dropdown-visible-change', true);
  await flushPromises();
}

describe('userOrgSelector', () => {
  beforeEach(() => {
    fetchCrudList.mockReset();
    fetchCrudList.mockResolvedValue({ items: [] });
  });

  it('查询树的全部节点清空多选，不返回虚拟记录', async () => {
    const wrapper = mountSelector({
      allLabel: '全部所属组织',
      multiple: true,
      selectableTypes: ['org'],
      orgLoadApi: async () => [{ id: 'root', name: '集团' }],
    });
    await openSelector(wrapper);
    const tree = wrapper.findComponent(treeSelectStub);
    const [all, org] = tree.props('treeData') as any[];
    expect(all.title).toBe('全部所属组织');
    tree.vm.$emit('change', [org.value, { value: all.value }]);
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[]]);
    expect(wrapper.emitted('update:selectedRecords')?.at(-1)).toEqual([[]]);
    wrapper.unmount();
  });

  it('组织树延迟加载完成后展开当前拼音搜索命中的路径', async () => {
    let finishTree!: (items: Record<string, any>[]) => void;
    const orgLoadApi = vi.fn(
      () =>
        new Promise<Record<string, any>[]>((resolve) => {
          finishTree = resolve;
        }),
    );
    const wrapper = mountSelector({ selectableTypes: ['org'], orgLoadApi });
    const tree = wrapper.findComponent(treeSelectStub);
    tree.vm.$emit('dropdown-visible-change', true);
    await wrapper.vm.$nextTick();
    tree.vm.$emit('search', 'xzb');
    finishTree([
      { id: 'root', name: '集团', children: [{ id: 'dept', name: '行政部' }] },
    ]);
    await flushPromises();
    expect(tree.props('treeExpandedKeys')).toContain(
      encodeUserOrgSelectorKey('org', 'root'),
    );
    wrapper.unmount();
  });

  it('搜索等待正在加载的授权组织树并丢弃已过期的搜索', async () => {
    let finishTree!: (items: Record<string, any>[]) => void;
    const orgLoadApi = vi.fn(
      () =>
        new Promise<Record<string, any>[]>((resolve) => {
          finishTree = resolve;
        }),
    );
    const userSearchApi = vi.fn(async ({ keyword }: { keyword: string }) => [
      { id: 'user', name: `${keyword}用户` },
    ]);
    const wrapper = mountSelector({
      selectableTypes: ['user'],
      orgLoadApi,
      userSearchApi,
    });
    const tree = wrapper.findComponent(treeSelectStub);
    tree.vm.$emit('dropdown-visible-change', true);
    await wrapper.vm.$nextTick();
    vi.useFakeTimers();
    tree.vm.$emit('search', '旧');
    await vi.advanceTimersByTimeAsync(300);
    tree.vm.$emit('search', '新');
    await vi.advanceTimersByTimeAsync(300);
    expect(userSearchApi).not.toHaveBeenCalled();
    finishTree([{ id: 'org', name: '组织' }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(orgLoadApi).toHaveBeenCalledTimes(1);
    expect(userSearchApi).toHaveBeenCalledTimes(1);
    expect(userSearchApi).toHaveBeenCalledWith({ orgId: 'org', keyword: '新' });
    vi.useRealTimers();
    wrapper.unmount();
  });

  it('组织范围变化时丢弃正在加载的旧组织树', async () => {
    let finishOld!: (items: Record<string, any>[]) => void;
    const orgLoadApi = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Record<string, any>[]>((resolve) => {
            finishOld = resolve;
          }),
      )
      .mockResolvedValueOnce([{ id: 'new', name: '新组织' }]);
    const wrapper = mountSelector({
      selectableTypes: ['user'],
      rootOrgIdList: ['old'],
      orgLoadApi,
    });
    const tree = wrapper.findComponent(treeSelectStub);
    tree.vm.$emit('dropdown-visible-change', true);
    await wrapper.vm.$nextTick();
    await wrapper.setProps({ rootOrgIdList: ['new'] });
    finishOld([{ id: 'old', name: '旧组织' }]);
    await flushPromises();
    expect(orgLoadApi).toHaveBeenCalledTimes(2);
    expect((tree.props('treeData') as any[]).map((item) => item.id)).toEqual([
      'new',
    ]);
    wrapper.unmount();
  });

  it('搜索未展开的授权组织并丢弃过期结果', async () => {
    let finishOld!: (value: Record<string, any>[]) => void;
    const userSearchApi = vi.fn(({ keyword }: { keyword: string }) =>
      keyword === '旧'
        ? new Promise<Record<string, any>[]>((resolve) => {
            finishOld = resolve;
          })
        : Promise.resolve([
            { id: 'new', name: 'Alice' },
            { id: 'bad', name: '新越权', orgId: 'other' },
          ]),
    );
    const wrapper = mountSelector({
      selectableTypes: ['user'],
      orgLoadApi: async () => [{ id: 'org', name: '组织' }],
      userSearchApi,
    });
    await openSelector(wrapper);
    vi.useFakeTimers();
    const tree = wrapper.findComponent(treeSelectStub);
    tree.vm.$emit('search', '旧');
    await vi.advanceTimersByTimeAsync(300);
    expect(userSearchApi).toHaveBeenCalledWith({ orgId: 'org', keyword: '旧' });
    tree.vm.$emit('search', ' Alice ');
    await vi.advanceTimersByTimeAsync(300);
    expect(userSearchApi).toHaveBeenCalledWith({
      orgId: 'org',
      keyword: 'Alice',
    });
    finishOld([{ id: 'old', name: '旧用户' }]);
    await vi.advanceTimersByTimeAsync(0);
    const data = tree.props('treeData') as any[];
    expect(data[0].children.map((item: any) => item.id)).toEqual(['new']);
    vi.useRealTimers();
    wrapper.unmount();
  });

  it('defers organization loading until the user opens the selector', async () => {
    const orgLoadApi = vi.fn(async () => []);
    const wrapper = mountSelector({ orgLoadApi });

    await flushPromises();
    expect(orgLoadApi).not.toHaveBeenCalled();

    await openSelector(wrapper);
    expect(orgLoadApi).toHaveBeenCalledTimes(1);

    await openSelector(wrapper);
    expect(orgLoadApi).toHaveBeenCalledTimes(1);
  });

  it('only loads an initial organization ID when explicitly requested', async () => {
    const orgLoadApi = vi.fn(async () => [{ id: 'org-1', name: '总部' }]);
    const wrapper = mountSelector({
      loadOnInitialValue: true,
      modelValue: 'org-1',
      orgLoadApi,
      selectableTypes: ['org'],
      valueMode: 'id',
    });

    await flushPromises();
    expect(orgLoadApi).toHaveBeenCalledTimes(1);
    expect(wrapper.findComponent(treeSelectStub).props('treeData')).toEqual([
      expect.objectContaining({ id: 'org-1', title: '总部' }),
    ]);
    expect(wrapper.findComponent(treeSelectStub).props('value')).toBe(
      encodeUserOrgSelectorKey('org', 'org-1'),
    );
    await openSelector(wrapper);
    expect(orgLoadApi).toHaveBeenCalledTimes(1);
    wrapper
      .findComponent(treeSelectStub)
      .vm.$emit('change', encodeUserOrgSelectorKey('org', 'org-1'));
    expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toBe('org-1');
  });

  it('loads when a query default organization arrives after mount', async () => {
    const orgLoadApi = vi.fn(async () => [{ id: 'org-1', name: '总部' }]);
    const wrapper = mountSelector({
      loadOnInitialValue: true,
      orgLoadApi,
      selectableTypes: ['org'],
    });
    await flushPromises();
    expect(orgLoadApi).not.toHaveBeenCalled();

    await wrapper.setProps({ modelValue: 'org-1' });
    await flushPromises();
    expect(orgLoadApi).toHaveBeenCalledTimes(1);
    expect(wrapper.findComponent(treeSelectStub).props('treeData')).toEqual([
      expect.objectContaining({ id: 'org-1', title: '总部' }),
    ]);
  });

  it('手机内嵌模式直接显示搜索与候选树，并沿用原有选中记录', async () => {
    const orgLoadApi = vi.fn(async () => [{ id: 'org-1', name: '总部' }]);
    const wrapper = mountSelector({ inline: true, orgLoadApi });

    await flushPromises();

    expect(orgLoadApi).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-test="tree-select"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="inline-tree"]').exists()).toBe(true);

    const search = wrapper.get('input[type="search"]');
    await search.setValue('总部');
    expect(wrapper.findComponent(treeStub).props('treeData')).toEqual([
      expect.objectContaining({ id: 'org-1' }),
    ]);

    wrapper
      .findComponent(treeStub)
      .vm.$emit('select', [encodeUserOrgSelectorKey('org', 'org-1')]);
    await flushPromises();
    expect(wrapper.emitted('update:selectedRecords')?.at(-1)?.[0]).toEqual([
      expect.objectContaining({ id: 'org-1', kind: 'org' }),
    ]);
  });

  it('自动展开已设置组织节点的祖先路径', async () => {
    const orgLoadApi = vi.fn(async () => [
      {
        id: 'root',
        name: '总部',
        children: [
          {
            id: 'branch',
            name: '研发中心',
            children: [{ id: 'leaf', name: '项目组' }],
          },
          {
            id: 'other-branch',
            name: '运营中心',
            children: [{ id: 'other-leaf', name: '运营组' }],
          },
        ],
      },
    ]);
    const wrapper = mountSelector({
      autoExpandOrgIds: ['leaf'],
      inline: true,
      orgLoadApi,
      selectableTypes: ['org'],
    });
    await flushPromises();
    expect(wrapper.findComponent(treeStub).props('expandedKeys')).toEqual(
      expect.arrayContaining([
        encodeUserOrgSelectorKey('org', 'root'),
        encodeUserOrgSelectorKey('org', 'branch'),
      ]),
    );
    await wrapper.setProps({ autoExpandOrgIds: ['leaf', 'other-leaf'] });
    expect(wrapper.findComponent(treeStub).props('expandedKeys')).toContain(
      encodeUserOrgSelectorKey('org', 'other-branch'),
    );
  });

  it('节点操作模式复用公共组织树并关闭内置选择', async () => {
    const wrapper = mount(UserOrgSelector, {
      global: {
        stubs: {
          IconifyIcon: iconifyIconStub,
          Tree: treeStub,
          TreeSelect: treeSelectStub,
        },
      },
      props: {
        actionOnly: true,
        inline: true,
        orgLoadApi: vi.fn(async () => [{ id: 'org-1', name: '总部' }]),
      },
      slots: {
        'org-action': ({ node }: { node: { name: string } }) => node.name,
      },
    });
    await flushPromises();

    expect(wrapper.findComponent(treeStub).props('checkable')).toBe(false);
    expect(wrapper.findComponent(treeStub).props('selectable')).toBe(false);
    expect(wrapper.find('[data-test="inline-tree"]').text()).toContain('总部');
  });

  it('组织独立勾选保留父级，处理带标签的多选、取消和清空', async () => {
    const wrapper = mountSelector({
      selectableTypes: ['org'],
      multiple: true,
      maxSelectCount: 0,
      orgCheckStrictly: true,
      orgLoadApi: vi.fn(async () => [
        { id: 'root', name: '公司' },
        { id: 'child', name: '部门', parentId: 'root' },
      ]),
    });
    await openSelector(wrapper);
    const tree = wrapper.findComponent(treeSelectStub);
    expect(tree.props('treeCheckStrictly')).toBe(true);
    const parent = {
      value: encodeUserOrgSelectorKey('org', 'root'),
      label: '公司',
    };
    const child = {
      value: encodeUserOrgSelectorKey('org', 'child'),
      label: '部门',
    };
    for (const [values, ids] of [
      [[parent], ['root']],
      [
        [parent, child],
        ['root', 'child'],
      ],
      [[child], ['child']],
      [[], []],
    ]) {
      tree.vm.$emit('change', values);
      await flushPromises();
      expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toEqual(ids);
    }
    await wrapper.setProps({ inline: true });
    expect(wrapper.findComponent(treeStub).props('checkStrictly')).toBe(true);
    await wrapper.setProps({ orgCheckStrictly: false });
    expect(wrapper.findComponent(treeStub).props('checkStrictly')).toBe(false);
    wrapper.unmount();
  });

  it('手机内嵌多选仍遵守选择数量上限', async () => {
    const wrapper = mountSelector({
      inline: true,
      maxSelectCount: 2,
      multiple: true,
      orgLoadApi: vi.fn(async () => [
        { id: 'org-1', name: '组织一' },
        { id: 'org-2', name: '组织二' },
        { id: 'org-3', name: '组织三' },
      ]),
    });
    await flushPromises();

    wrapper
      .findComponent(treeStub)
      .vm.$emit('check', [
        encodeUserOrgSelectorKey('org', 'org-1'),
        encodeUserOrgSelectorKey('org', 'org-2'),
        encodeUserOrgSelectorKey('org', 'org-3'),
      ]);
    await flushPromises();

    expect(wrapper.emitted('update:selectedRecords')?.at(-1)?.[0]).toHaveLength(
      2,
    );
  });

  it('keeps unloaded lazy org nodes expandable and marks empty nodes as leaf after load attempt', async () => {
    const orgLoadApi = vi.fn(async ({ parentOrgId }) => {
      if (!parentOrgId) {
        return [
          {
            id: 'root',
            name: 'Root',
          },
        ];
      }

      return [];
    });

    const wrapper = mountSelector({
      allowSelectUser: false,
      mode: 'org',
      orgLoadApi,
      orgLoadMode: 'lazy',
    });

    await openSelector(wrapper);

    let treeData = wrapper
      .findComponent(treeSelectStub)
      .props('treeData') as any[];
    expect(treeData[0]).toMatchObject({
      id: 'root',
      isLeaf: false,
      loadAttempted: false,
    });

    await wrapper.findComponent(treeSelectStub).props('loadData')({
      key: encodeUserOrgSelectorKey('org', 'root'),
    });
    await openSelector(wrapper);

    treeData = wrapper.findComponent(treeSelectStub).props('treeData') as any[];
    expect(orgLoadApi).toHaveBeenCalledTimes(2);
    expect(treeData[0]).toMatchObject({
      hasChildren: false,
      isLeaf: true,
      loadAttempted: true,
    });
    expect(treeData[0].children).toEqual([]);
  });

  it('preserves assembled OrgInfo descendants when expanding existing organizations', async () => {
    const tenantId = 'tenant-1';
    const orgLoadApi = vi.fn(async () => [
      {
        id: 'root',
        name: 'Default department',
        tenantId,
        nodeData: null,
        children: [
          {
            id: 'child',
            name: 'Department',
            tenantId,
            nodeData: null,
            children: [{ id: 'team', name: 'Team', tenantId, children: [] }],
          },
        ],
      },
    ]);
    const wrapper = mountSelector({
      orgLoadApi,
      orgLoadMode: 'all',
      selectableTypes: ['org'],
      showTenantNodes: true,
      valueMode: 'record',
    });
    await openSelector(wrapper);
    const tree = wrapper.findComponent(treeSelectStub);
    for (const id of ['root', 'child']) {
      await tree.props('loadData')({
        key: encodeUserOrgSelectorKey('org', id),
      });
      await flushPromises();
    }
    const tenant = (tree.props('treeData') as any[])[0];
    const root = tenant.children[0];
    const child = root.children[0];
    expect(tenant).toMatchObject({ kind: 'tenant', selectable: false });
    expect(root).toMatchObject({
      id: 'root',
      hasChildren: true,
      isLeaf: false,
    });
    expect(child).toMatchObject({
      id: 'child',
      hasChildren: true,
      isLeaf: false,
    });
    expect(child.children[0]).toMatchObject({
      id: 'team',
      tenantId,
      selectable: true,
    });
    expect(orgLoadApi).toHaveBeenCalledTimes(1);
    expect(fetchCrudList).not.toHaveBeenCalled();
    tree.vm.$emit('change', encodeUserOrgSelectorKey('org', 'team'));
    await flushPromises();
    expect(wrapper.emitted('update:selectedRecords')?.at(-1)?.[0]).toEqual([
      expect.objectContaining({ id: 'team', tenantId, kind: 'org' }),
    ]);
  });

  it('loads lazy organization children once and records parent context', async () => {
    const orgLoadApi = vi.fn(async ({ parentOrgId }) => {
      if (!parentOrgId) {
        return [
          {
            id: 'root',
            name: 'Root',
          },
        ];
      }

      return [
        {
          id: 'child',
          name: 'Child',
        },
      ];
    });

    const wrapper = mountSelector({
      allowSelectUser: false,
      mode: 'org',
      orgLoadApi,
      orgLoadMode: 'lazy',
    });

    await openSelector(wrapper);

    await wrapper.findComponent(treeSelectStub).props('loadData')({
      key: encodeUserOrgSelectorKey('org', 'root'),
    });
    await flushPromises();
    await wrapper.findComponent(treeSelectStub).props('loadData')({
      key: encodeUserOrgSelectorKey('org', 'root'),
    });
    await flushPromises();

    const treeData = wrapper
      .findComponent(treeSelectStub)
      .props('treeData') as any[];
    expect(orgLoadApi).toHaveBeenCalledTimes(2);
    expect(orgLoadApi.mock.calls[1]?.[0]).toMatchObject({
      depth: 2,
      parentOrgId: 'root',
    });
    expect(treeData[0]).toMatchObject({
      hasChildren: true,
      isLeaf: false,
      loadAttempted: true,
    });
    expect(treeData[0].children?.[0]).toMatchObject({
      id: 'child',
      isLeaf: false,
      loadAttempted: false,
    });
  });

  it('loads users for the expanded organization without inheriting global context', async () => {
    fetchCrudList.mockResolvedValue({
      items: [{ id: 'user-1', name: 'User 1' }],
    });
    const wrapper = mountSelector({
      mode: 'both',
      orgLoadApi: vi.fn(async () => [{ id: 'org-1', name: 'Org 1' }]),
    });

    await openSelector(wrapper);
    await wrapper.findComponent(treeSelectStub).props('loadData')({
      key: encodeUserOrgSelectorKey('org', 'org-1'),
    });
    await flushPromises();

    expect(fetchCrudList).toHaveBeenCalledWith(
      '/User/list',
      expect.objectContaining({ enable: true, orgId: 'org-1' }),
      '',
      { globalUserOrgContext: { orgIds: ['org-1'] } },
    );
    const treeData = wrapper
      .findComponent(treeSelectStub)
      .props('treeData') as any[];
    expect(treeData[0]?.children).toEqual([
      expect.objectContaining({ id: 'user-1', kind: 'user' }),
    ]);
  });

  it('softens only disabled organization node titles', async () => {
    const orgLoadApi = vi.fn(async () => [{ id: 'org-1', name: 'Org 1' }]);
    const disabledWrapper = mountSelector({
      allowSelectUser: false,
      mode: 'user',
      orgLoadApi,
      selectableTypes: ['user'],
    });
    const selectableWrapper = mountSelector({
      mode: 'org',
      orgLoadApi,
    });

    await openSelector(disabledWrapper);
    await openSelector(selectableWrapper);

    expect(
      disabledWrapper.get('.user-org-selector__disabled-org-title').text(),
    ).toBe('Org 1');
    expect(
      selectableWrapper.find('.user-org-selector__disabled-org-title').exists(),
    ).toBe(false);
  });

  it('shows organization icons before titles by default and supports hiding them', async () => {
    const orgLoadApi = vi.fn(async () => [
      { id: 'company-1', name: '总部', type: 'Company' },
    ]);
    const defaultWrapper = mountSelector({
      allowSelectUser: false,
      mode: 'org',
      orgLoadApi,
    });
    const textOnlyWrapper = mountSelector({
      allowSelectUser: false,
      mode: 'org',
      orgLoadApi,
      showNodeIcons: false,
    });

    await openSelector(defaultWrapper);
    await openSelector(textOnlyWrapper);

    const icon = defaultWrapper.get('.user-org-selector__node-icon');
    expect(icon.element.nextElementSibling?.textContent).toBe('总部');
    expect(defaultWrapper.get('.user-org-selector__node-title').text()).toBe(
      '总部',
    );
    expect(textOnlyWrapper.find('.user-org-selector__node-icon').exists()).toBe(
      false,
    );
  });

  it('uses a bounded scrolling popup so deep organization titles stay on one line', async () => {
    const wrapper = mountSelector({
      allowSelectUser: false,
      mode: 'org',
      orgLoadApi: vi.fn(async () => [
        { id: 'org-1', name: '这是一个层级很深的组织名称' },
      ]),
    });

    await openSelector(wrapper);

    const treeSelect = wrapper.findComponent(treeSelectStub);
    expect(treeSelect.props()).toMatchObject({
      dropdownMatchSelectWidth: false,
      popupClassName: expect.stringContaining('user-org-selector__dropdown'),
      virtual: false,
    });
    expect(wrapper.html()).toContain('这是一个层级很深的组织名称');
  });

  it('expands matching organization paths and highlights the search keyword', async () => {
    const wrapper = mountSelector({
      allowSelectUser: false,
      mode: 'org',
      orgLoadApi: vi.fn(async () => [
        {
          children: [
            {
              children: [{ id: 'team', name: '搜索目标团队' }],
              id: 'department',
              name: '研发中心',
            },
          ],
          id: 'root',
          name: '集团总部',
        },
      ]),
    });

    await openSelector(wrapper);

    const treeSelect = wrapper.findComponent(treeSelectStub);
    const filter = treeSelect.props('filterTreeNode') as (
      input: string,
      node: { title: string },
    ) => boolean;
    expect(filter('ssmbtd', { title: '搜索目标团队' })).toBe(true);
    expect(filter('不存在', { title: '搜索目标团队' })).toBe(false);
    treeSelect.vm.$emit('search', 'ssmbtd');
    await flushPromises();
    expect(treeSelect.props('treeExpandedKeys')).toContain(
      encodeUserOrgSelectorKey('org', 'department'),
    );
    treeSelect.vm.$emit('search', '目标');
    await flushPromises();

    expect(treeSelect.props('treeExpandedKeys')).toEqual([
      encodeUserOrgSelectorKey('org', 'root'),
      encodeUserOrgSelectorKey('org', 'department'),
    ]);

    treeSelect.vm.$emit('search', '集团');
    await flushPromises();
    expect(wrapper.get('mark').text()).toBe('集团');

    treeSelect.vm.$emit('search', '');
    await flushPromises();
    expect(treeSelect.props('treeExpandedKeys')).toEqual([]);
  });

  it('keeps the dropdown minimum width at the current trigger width within the viewport', () => {
    const source = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/user-org-selector.vue',
      'utf8',
    );

    expect(source.replace(/\s+/g, '').replaceAll(',)', ')')).toContain(
      "popup.style.setProperty('min-width',`${viewportToLayout(Math.min(trigger.width,widthLimit))}px`,'important');",
    );
  });
});

it('四类筛选提示各自使用真实枚举或字典，清除后不再显示旧条件', async () => {
  const wrapper = mountSelector({
    orgTypes: ['ChannelPartner'],
    orgCategories: ['Distributor'],
    userTypes: ['mediaBuyer'],
    userCategories: ['Staff'],
    showMatchHint: true,
  });
  await flushPromises();
  expect(wrapper.find('div.w-full').attributes('title')).toBe(
    '组织类型 = 渠道伙伴\n组织类别 = 分销商\n用户类型 = 投流\n账号类别 = 正式员工',
  );
  await wrapper.setProps({ userTypes: [], userCategories: [] });
  await flushPromises();
  expect(wrapper.find('div.w-full').attributes('title')).toBe(
    '组织类型 = 渠道伙伴\n组织类别 = 分销商',
  );
  await wrapper.setProps({ showMatchHint: false });
  expect(wrapper.find('div.w-full').attributes('title')).toBeUndefined();
});

it('新范围不等待旧目录，迟到结果不覆盖新树', async () => {
  let finish!: (data: Record<string, any>[]) => void;
  const orgLoadApi = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce([{ id: 'new', type: 'B', name: '新范围' }]);
  const wrapper = mountSelector({
    orgLoadApi,
    orgTypes: ['A'],
    onlyShowTypeMatchNode: true,
  });
  await openSelector(wrapper);
  await wrapper.setProps({ orgTypes: ['B'] });
  await flushPromises();
  const items = () =>
    wrapper.findComponent(treeSelectStub).props('treeData') as any[];
  expect(items().map((n) => n.id)).toEqual(['new']);
  finish([{ id: 'old', type: 'A', name: '旧范围' }]);
  await flushPromises();
  expect(items().map((n) => n.id)).toEqual(['new']);
});

it('保留组织路径，只有类型和类别均匹配的组织能加载人员', async () => {
  const userLoadApi = vi.fn(async () => [{ id: 'p', name: '成员' }]);
  const wrapper = mountSelector({
    orgTypes: ['ChannelPartner'],
    orgCategories: ['Distributor'],
    onlyShowTypeMatchNode: true,
    selectableTypes: ['user'],
    userLoadApi,
    orgLoadApi: async () => [
      {
        id: 'root',
        type: 'Company',
        children: [
          { id: 'op', type: 'ChannelPartner', category: 'Distributor' },
          { id: 'other', type: 'ChannelPartner', category: 'Other' },
        ],
      },
    ],
  });
  await openSelector(wrapper);
  const tree = wrapper.findComponent(treeSelectStub);
  expect(tree.props('treeData')[0].children.map((v: any) => v.id)).toEqual([
    'op',
  ]);
  await tree.props('loadData')({ key: 'org:root' });
  expect(userLoadApi).not.toHaveBeenCalled();
  await tree.props('loadData')({ key: 'org:op' });
  expect(userLoadApi).toHaveBeenCalledWith(
    expect.objectContaining({ orgId: 'op', userTypes: [], userCategories: [] }),
  );
  expect(tree.props('treeData')[0].children[0].children[0].id).toBe('p');
});

it('逐层剪掉已确认无匹配后代的懒加载分支，保留尚未核实的同级', async () => {
  const wrapper = mountSelector({
    selectableTypes: ['org'],
    orgLoadMode: 'lazy',
    orgTypes: ['Team'],
    onlyShowTypeMatchNode: true,
    orgLoadApi: async ({ parentOrgId }: { parentOrgId?: string }) => {
      if (!parentOrgId)
        return [
          { id: 'root', type: 'Company' },
          { id: 'other', type: 'Company', hasChildren: true },
        ];
      if (parentOrgId === 'root') return [{ id: 'child', type: 'Department' }];
      if (parentOrgId === 'other')
        return [{ id: 'team', type: 'Team', isLeaf: true }];
      return [{ id: 'leaf', type: 'Branch', isLeaf: true }];
    },
  });
  await openSelector(wrapper);
  const tree = wrapper.findComponent(treeSelectStub);
  const ids = () => tree.props('treeData').map((item: any) => item.id);
  expect(ids()).toEqual(['root', 'other']);
  for (const id of ['root', 'child'])
    await tree.props('loadData')({ key: 'org:' + id });
  await flushPromises();
  expect(ids()).toEqual(['other']);
  await tree.props('loadData')({ key: 'org:other' });
  await flushPromises();
  expect(tree.props('treeData')[0].children[0]).toMatchObject({
    id: 'team',
    selectable: true,
    canLoadUsers: false,
  });
});

it('切换条件后丢弃旧人员请求及失效的展开标记', async () => {
  let resolve!: (items: any[]) => void;
  const userLoadApi = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValueOnce([{ id: 'new', type: 'B' }]);
  const wrapper = mountSelector({
    orgLoadApi: async () => [{ id: 'org' }],
    selectableTypes: ['user'],
    userLoadApi,
    userTypes: ['A'],
  });
  await openSelector(wrapper);
  const tree = wrapper.findComponent(treeSelectStub);
  const stale = tree.props('loadData')({ key: 'org:org' });
  await wrapper.setProps({ userTypes: ['B'] });
  await flushPromises();
  await tree.props('loadData')({ key: 'org:org' });
  resolve([{ id: 'old', type: 'B' }]);
  await stale;
  await flushPromises();
  expect(
    tree.props('treeData')[0].children.map((item: any) => item.id),
  ).toEqual(['new']);
});

it('默认分段压缩，切换时保留展开、搜索和选中，重开沿用且不恢复无效分支', async () => {
  const chain: Record<string, any>[] = [];
  for (let i = 11; i > 0; --i)
    chain.unshift({
      id: String(i),
      name: '层' + i,
      type: [2, 7, 11].includes(i) ? 'ok' : 'other',
      children: chain.slice(0, 1),
    });
  const orgLoadApi = vi.fn(async () => [
    chain[0],
    { id: 'empty', children: [{ id: 'branch', children: [{ id: 'bad' }] }] },
  ]);
  const wrapper = mountSelector({
    orgLoadApi,
    orgTypes: ['ok'],
    selectableTypes: ['org'],
    onlyShowTypeMatchNode: false,
    modelValue: '7',
  });
  await openSelector(wrapper);
  const tree = wrapper.findComponent(treeSelectStub);
  function path() {
    const nodes = [];
    let level = tree.props('treeData');
    while (level?.length) {
      expect(level).toHaveLength(1);
      nodes.push(level[0]);
      level = level[0].children;
    }
    return nodes;
  }
  expect(path().map((n) => n.id)).toEqual(['1', '2', '3', '7', '8', '11']);
  expect(
    path()
      .filter((n) => n.selectable)
      .map((n) => n.id),
  ).toEqual(['2', '7', '11']);
  expect(path()[2].pathTitle).toBe('层3 → 层4 → 层5 → 层6');
  tree.vm.$emit('search', '层11');
  await flushPromises();
  const toggle = () => wrapper.get('[aria-label="压缩层级"]');
  await toggle().trigger('click');
  expect(path()).toHaveLength(11);
  expect(tree.props('treeExpandedKeys')).toContain('org:5');
  expect(tree.props('value')).toBe('org:7');
  tree.vm.$emit('dropdown-visible-change', false);
  await openSelector(wrapper);
  expect(toggle().attributes('aria-pressed')).toBe('false');
  await toggle().trigger('click');
  expect(path()).toHaveLength(6);
  expect(orgLoadApi).toHaveBeenCalledTimes(1);
});

it('保留有效分叉和共享引用，悬停可查看被压缩的层级', async () => {
  const hit = { id: 'hit', type: 'ok' };
  const wrapper = mountSelector({
    orgTypes: ['ok'],
    selectableTypes: ['org'],
    orgLoadApi: async () => [
      {
        id: 'a',
        name: '华东',
        children: [
          {
            id: 'b',
            name: '销售部',
            children: [
              {
                id: 'branch',
                children: [
                  { id: 'c', children: [{ id: 'shared', children: [hit] }] },
                  {
                    id: 'd',
                    children: [
                      { id: 'shared', children: [hit] },
                      { id: 'alt', type: 'ok' },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  });
  await openSelector(wrapper);
  const root = wrapper.findComponent(treeSelectStub).props('treeData')[0];
  expect(
    wrapper.get('.user-org-selector__node-title').attributes('title'),
  ).toBe('华东 → 销售部');
  expect(root.children[0].id).toBe('branch');
  expect(root.children[0].children.map((n: any) => n.id)).toEqual(['c', 'd']);
  expect(root.children[0].children[0].children[0].id).toBe('shared');
});

it.each([true, false])(
  '两种初始模式始终递归剪枝，全空时显示实际条件 %s',
  async (compressUnmatchedNodes) => {
    const wrapper = mountSelector({
      orgTypes: ['ChannelPartner'],
      orgCategories: ['Distributor'],
      selectableTypes: ['org'],
      compressUnmatchedNodes,
      onlyShowTypeMatchNode: false,
      orgLoadApi: async () => [
        { id: 'a', children: [{ id: 'b', children: [{ id: 'c' }] }] },
      ],
    });
    await openSelector(wrapper);
    const tree = wrapper.findComponent(treeSelectStub);
    expect(tree.props('treeData')).toEqual([]);
    expect(tree.props('notFoundContent').children[0].children).toBe('无匹配的数据');
    expect(tree.props('notFoundContent').props.title).toBeUndefined();
    expect(wrapper.find('.user-org-selector__tools').exists()).toBe(false);
    expect(tree.props('notFoundContent').children[1].children).toBe(
      '匹配条件：组织类型 = 渠道伙伴；组织类别 = 分销商',
    );
    tree.vm.$emit('search', '不存在');
    await flushPromises();
    expect(tree.props('notFoundContent').children[0].children).toBe('无搜索结果');
  },
);

it('仅选人员时剪掉已加载且无匹配用户的组织，空提示逐行列出条件', async () => {
  const wrapper = mountSelector({
    selectableTypes: ['user'],
    userTypes: ['mediaBuyer', 'content'],
    userCategories: ['Staff'],
    orgLoadApi: async () => [{ id: 'a', children: [{ id: 'b' }] }],
    userLoadApi: async () => [{ id: 'bad', type: 'Other' }],
  });
  await openSelector(wrapper);
  const tree = wrapper.findComponent(treeSelectStub);
  for (const key of ['org:a', 'org:b']) await tree.props('loadData')({ key });
  await flushPromises();
  expect(tree.props('treeData')).toEqual([]);
  expect(tree.props('notFoundContent').children[1].children).toBe(
    '匹配条件：用户类型 = 投流 或 内容运营；账号类别 = 正式员工',
  );
});

it('父组件重新创建同值条件数组不会重复请求', async () => {
  const orgLoadApi = vi.fn(async () => [{ id: 'a', type: 'Company' }]);
  const conditions = () => ({
    orgTypes: ['Company'],
    selectableTypes: ['org' as const],
    rootOrgIdList: ['root'],
  });
  const wrapper = mountSelector({ ...conditions(), orgLoadApi });
  await openSelector(wrapper);
  await wrapper.setProps(conditions());
  await flushPromises();
  expect(orgLoadApi).toHaveBeenCalledTimes(1);
});

// 两种呈现共用空状态，已选回显和“全部”不能使压缩工具栏重新出现。
it.each([false, true])('空候选直接显示原因且没有条件悬停，内嵌模式 %s', async (inline) => {
  const wrapper = mountSelector({
    inline,
    showMatchHint: true,
    allLabel: '全部',
    modelValue: 'old',
    orgTypes: ['ChannelPartner'],
    orgCategories: ['Distributor'],
    selectableTypes: ['org'],
    orgLoadApi: async () => [],
  });
  if (inline) await flushPromises();
  else await openSelector(wrapper);
  const empty = wrapper.get('[role="status"]');
  expect(empty.get('.user-org-selector__empty-text').text()).toBe('无匹配的数据');
  expect(empty.get('.user-org-selector__empty-conditions').text()).toBe(
    '匹配条件：组织类型 = 渠道伙伴；组织类别 = 分销商',
  );
  expect(empty.attributes('title')).toBeUndefined();
  expect(wrapper.find('[title*="组织类型"]').exists()).toBe(false);
  expect(wrapper.find('[aria-label="压缩层级"]').exists()).toBe(false);
  expect(wrapper.find('.user-org-selector__tools').exists()).toBe(false);
});

// 搜索没有结果时隐藏开关，清空搜索后恢复，原压缩设置不丢失。
it.each([false, true])('当前搜索无结果隐藏压缩层级，内嵌模式 %s', async (inline) => {
  const wrapper = mountSelector({
    inline,
    orgTypes: ['ChannelPartner'],
    selectableTypes: ['org'],
    orgLoadApi: async () => [{ id: 'hit', name: '渠道甲', type: 'ChannelPartner' }],
  });
  if (inline) await flushPromises();
  else await openSelector(wrapper);
  const search = async (value: string) => {
    if (inline) await wrapper.get('input[type="search"]').setValue(value);
    else wrapper.findComponent(treeSelectStub).vm.$emit('search', value);
    await flushPromises();
  };
  expect(wrapper.get('[aria-label="压缩层级"]').text()).toBe('压缩层级');
  await search('不存在');
  expect(wrapper.find('[aria-label="压缩层级"]').exists()).toBe(false);
  expect(wrapper.find('.user-org-selector__tools').exists()).toBe(false);
  await search('');
  expect(wrapper.get('[aria-label="压缩层级"]').attributes('aria-pressed')).toBe('true');
});

// 尚未完成或失败的请求不能被解释成“无匹配”，也不提供无用的压缩操作。
it.each([false, true])('加载中和失败保持独立状态，内嵌模式 %s', async (inline) => {
  let rejectLoad!: (error: Error) => void;
  const wrapper = mountSelector({
    inline,
    orgTypes: ['ChannelPartner'],
    selectableTypes: ['org'],
    orgLoadApi: () => new Promise((_, reject) => { rejectLoad = reject; }),
  });
  if (inline) await flushPromises();
  else await openSelector(wrapper);
  const emptyNode = () => wrapper.findComponent(treeSelectStub).props('notFoundContent');
  if (inline) expect(wrapper.get('[role="status"]').text()).toBe('正在加载…');
  else expect(emptyNode().children[0].children).toBe('正在加载…');
  expect(wrapper.find('[aria-label="压缩层级"]').exists()).toBe(false);
  // 下拉事件的既有 Promise 错误交由 Vue 错误处理器接收，断言其失败状态。
  const onError = vi.fn();
  wrapper.vm.$.appContext.config.errorHandler = onError;
  rejectLoad(new Error('候选加载失败'));
  await flushPromises();
  if (inline) expect(wrapper.get('[role="status"]').text()).toBe('加载失败，请重试');
  else expect(emptyNode().children[0].children).toBe('加载失败，请重试');
  expect(wrapper.find('[aria-label="压缩层级"]').exists()).toBe(false);
  expect(wrapper.find('.user-org-selector__empty-conditions').exists()).toBe(false);
  expect(onError).toHaveBeenCalledTimes(inline ? 0 : 1);
});
