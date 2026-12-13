import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setCurrentGlobalDomainIds } from '../../app/global-domain-context-state';
import DataPermissionDialog from '../data-permission-dialog.vue';
import { rbacService } from '../../app/api/rbac-service';

const mocks = vi.hoisted(() => ({
  domainOptions: vi.fn().mockResolvedValue([]),
  get: vi.fn(),
  platformUser: false,
  canAccessAllOrg: false,
  explicitTenantUser: false,
  put: vi.fn(),
  superAdmin: true,
}));
let activeRoleRecords: Array<Record<string, any>> = [];
function targetCallbacks(record: Record<string, any>, type: 'role' | 'user') {
  const path = `/com.levin.oak.base/V1/api/${type === 'user' ? 'User' : 'Role'}`;
  return {
    loadTarget: async () => {
      const detail = await mocks.get(`${path}/retrieve`, {
        baseURL: '',
        params: { id: record.id },
      });
      const source = { ...record, ...detail };
      const codes = new Set(
        (Array.isArray(source.roleList) ? source.roleList : []).map(String),
      );
      const roles = activeRoleRecords.filter(
        (role) =>
          codes.has(String(role.code)) &&
          (!role.tenantId || String(role.tenantId) === String(source.tenantId)),
      );
      const inheritedScopes: Record<string, string[]> = {};
      for (const field of [
        'domainScopeList',
        'deniedDomainScopeList',
        'tenantScopeList',
        'deniedTenantScopeList',
        'orgScopeList',
        'deniedOrgScopeList',
      ])
        inheritedScopes[field] = [
          ...new Set(roles.flatMap((role) => role[field] || [])),
        ];
      return {
        canInherit: type === 'user',
        detail,
        inheritedScopes,
        label: type === 'user' ? '用户' : '角色',
      };
    },
    saveTarget: (payload: Record<string, any>) =>
      mocks.put(`${path}/update`, payload, { baseURL: '' }),
  };
}
vi.mock('@vben/runtime/hooks', () => ({
  useAppConfig: () => ({ apiURL: '/com.levin.oak.base/V1/api' }),
}));
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({
    userInfo: {
      canAccessAllOrg: mocks.canAccessAllOrg,
      ...(mocks.explicitTenantUser
        ? { tenantUser: true, platformUser: false }
        : {}),
    },
  }),
}));
vi.mock('../user-identity', () => ({
  isPlatformUser: () => mocks.superAdmin || mocks.platformUser,
  isSuperAdminUser: () => mocks.superAdmin,
  isTenantAdminUser: () => mocks.superAdmin,
}));
vi.mock('../../runtime', () => ({
  requestClient: { get: mocks.get, put: mocks.put },
}));
vi.mock('../../app/api/rbac-service', () => ({
  rbacService: {
    fetchAuthorizedOrgTree: vi.fn().mockResolvedValue([]),
    fetchAuthorizedPlatformDomainOptions: mocks.domainOptions,
  },
}));
const tenantDataScopeOptionsLoader = vi.hoisted(() =>
  vi.fn().mockResolvedValue([]),
);
vi.mock('../config-helpers', () => ({ tenantDataScopeOptionsLoader }));
vi.mock('../user-org-selector.vue', () => ({
  default: defineComponent({
    name: 'UserOrgSelectorStub',
    template:
      '<div data-testid="shared-org-tree"><slot name="org-action" :node="{ id: \'org-allowed\', name: \'已授权组织\', kind: \'org\' }" /></div>',
  }),
}));
vi.mock('ant-design-vue', () => {
  const list = Object.assign(
    defineComponent({
      name: 'ListStub',
      props: { dataSource: { default: () => [], type: Array } },
      template:
        '<div><slot v-for="item in dataSource" name="renderItem" :item="item" /></div>',
    }),
    {
      Item: defineComponent({
        name: 'ListItemStub',
        template: '<div><slot /></div>',
      }),
    },
  );
  const tabs = Object.assign(
    defineComponent({ name: 'TabsStub', template: '<div><slot /></div>' }),
    {
      TabPane: defineComponent({
        name: 'TabPaneStub',
        template: '<section><slot name="tab" /><slot /></section>',
      }),
    },
  );
  return {
    Alert: defineComponent({
      props: { message: String },
      template: '<div>{{ message }}<slot /></div>',
    }),
    Badge: defineComponent({
      props: { count: [Number, String] },
      template: '<i><slot />{{ count }}</i>',
    }),
    Button: defineComponent({
      props: { disabled: Boolean },
      emits: ['click'],
      template:
        '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
    }),
    Checkbox: defineComponent({
      name: 'CheckboxStub',
      props: { checked: Boolean, disabled: Boolean },
      emits: ['update:checked'],
      template:
        '<label><input :checked="checked" :disabled="disabled" type="checkbox" @change="$emit(\'update:checked\', !checked)" /><slot /></label>',
    }),
    Empty: Object.assign(defineComponent({ template: '<div><slot /></div>' }), {
      PRESENTED_IMAGE_SIMPLE: '',
    }),
    Input: Object.assign(defineComponent({ template: '<input />' }), {
      TextArea: defineComponent({ template: '<textarea />' }),
    }),
    List: list,
    Modal: Object.assign(
      defineComponent({
        props: {
          bodyStyle: { default: () => ({}), type: Object },
          open: Boolean,
        },
        template:
          '<div v-if="open" :data-body-height="bodyStyle?.height"><slot name="title" /><slot /><slot name="footer" /></div>',
      }),
      { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
    ),
    Spin: defineComponent({ template: '<div><slot /></div>' }),
    Select: defineComponent({
      props: {
        disabled: Boolean,
        options: { default: () => [], type: Array },
        value: { default: '', type: String },
      },
      emits: ['update:value'],
      template:
        '<select :disabled="disabled" :value="value" @change="$emit(\'update:value\', $event.target.value)"><option value="" disabled>选择匹配模式</option><option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option></select>',
    }),
    Segmented: defineComponent({
      name: 'SegmentedStub',
      props: {
        disabled: Boolean,
        options: { default: () => [], type: Array },
        value: String,
      },
      emits: ['change'],
      template:
        '<div role="radiogroup"><button v-for="option in options" :key="option.value" type="button" :disabled="disabled" :aria-pressed="value === option.value" @click="$emit(\'change\', option.value)">{{ option.label }}</button></div>',
    }),
    Tag: defineComponent({ template: '<span><slot /></span>' }),
    Tabs: tabs,
    Tooltip: defineComponent({ template: '<span><slot /></span>' }),
    TreeSelect: defineComponent({
      name: 'TreeSelectStub',
      props: { filterTreeNode: { type: Function, default: undefined } },
      template: '<div><slot /></div>',
    }),
    Switch: defineComponent({
      name: 'SwitchStub',
      props: { checked: Boolean, disabled: Boolean },
      emits: ['update:checked'],
      template:
        '<button role="switch" type="button" :disabled="disabled" :aria-checked="checked" @click="$emit(\'update:checked\', !checked)"></button>',
    }),
    message: { success: vi.fn() },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.platformUser = false;
  mocks.canAccessAllOrg = true;
  mocks.explicitTenantUser = false;
  mocks.superAdmin = true;
  mocks.put.mockResolvedValue({});
  mocks.domainOptions.mockResolvedValue([]);
  activeRoleRecords = [];
  tenantDataScopeOptionsLoader.mockResolvedValue([]);
});

it('本地只读快照不请求详情或远程候选，搜索只过滤本地数据', async () => {
  const loadTarget = vi.fn();
  const detail = { id: 'role', name: '平台角色', domainScopeList: ['_NONE_'], deniedDomainScopeList: [], orgScopeList: [], deniedOrgScopeList: [], tenantScopeList: [], deniedTenantScopeList: [] };
  const wrapper = mount(DataPermissionDialog, { props: { open: true, readOnly: true, previewPayload: { detail, orgTree: [] }, loadTarget, saveTarget: vi.fn() } });
  await flushPromises();
  const vm = (wrapper.vm.$ as unknown as { setupState: Record<string, any> }).setupState;
  await vm.searchCandidates('领域');
  expect(loadTarget).not.toHaveBeenCalled();
  expect(rbacService.fetchAuthorizedOrgTree).not.toHaveBeenCalled();
  expect(mocks.domainOptions).not.toHaveBeenCalled();
  expect(tenantDataScopeOptionsLoader).not.toHaveBeenCalled();
  wrapper.unmount();
});

it('本地快照保留已返回的租户范围并提示字段缺失', async () => {
  mocks.superAdmin = false;
  const wrapper = mount(DataPermissionDialog, { props: { open: true, readOnly: true, previewPayload: { detail: { id: 'role', name: '平台角色', tenantScopeList: ['_DEFAULT_'] }, orgTree: [] }, loadTarget: vi.fn(), saveTarget: vi.fn() } });
  await flushPromises();
  expect(wrapper.text()).toContain('用户默认租户');
  expect(wrapper.text()).toContain('列表未返回完整的数据权限');
  expect(mocks.domainOptions).not.toHaveBeenCalled();
  wrapper.unmount();
});

it('只读数据权限只展示已配置选项，禁止修改且只有取消按钮', async () => {
  mocks.get.mockResolvedValue({ id: 'role', name: '平台角色', domainScopeList: ['_NONE_'], deniedDomainScopeList: [], orgScopeList: [], deniedOrgScopeList: [] });
  const saveTarget = vi.fn();
  const wrapper = mount(DataPermissionDialog, { props: { open: true, readOnly: true, loadTarget: targetCallbacks({ id: 'role' }, 'role').loadTarget, saveTarget } });
  await flushPromises();
  expect(wrapper.text()).toContain('平台公共角色，不可编辑');
  expect(wrapper.text()).toContain('无领域');
  expect(wrapper.text()).not.toContain('全部领域');
  expect(wrapper.get('[data-testid="data-permission-footer"]').text()).toBe('取消');
  for (const control of wrapper.findAll('[role="radiogroup"] button')) expect((control.element as HTMLButtonElement).disabled).toBe(true);
  expect(saveTarget).not.toHaveBeenCalled();
  wrapper.unmount();
});

async function openDialog(
  subjectType: 'role' | 'user',
  detailOverrides: Record<string, unknown> = {},
  roleRecords: Array<Record<string, unknown>> = [],
) {
  activeRoleRecords = roleRecords;
  mocks.get.mockResolvedValue({
    id: 'subject-1',
    optimisticLock: 7,
    name: '测试主体',
    domainScopeList: ['domain-allowed'],
    deniedDomainScopeList: ['domain-denied'],
    tenantScopeList: ['tenant-allowed'],
    deniedTenantScopeList: ['tenant-denied'],
    orgScopeList: ['org-allowed|SelfAndAllChild'],
    deniedOrgScopeList: ['org-denied|SelfAndAllChild'],
    ...detailOverrides,
  });
  const wrapper = mount(DataPermissionDialog, {
    props: {
      ...targetCallbacks({ id: 'subject-1' }, subjectType),
      open: false,
    },
  });
  await wrapper.setProps({ open: true });
  await flushPromises();
  return wrapper;
}

describe('数据权限候选三档分配', () => {
  it('拥有全部组织权限的非超管可配置全部根组织', async () => {
    mocks.superAdmin = false;
    mocks.platformUser = true;
    mocks.canAccessAllOrg = true;
    const wrapper = await openDialog('role', {
      orgScopeList: [],
      deniedOrgScopeList: [],
    });
    const allow = choice(wrapper, '全部根组织', '允许');
    expect(allow?.exists()).toBe(true);
    expect(allow?.attributes('disabled')).toBeUndefined();
    await allow?.trigger('click');
    await wrapper
      .find('[data-testid="data-permission-footer"] button')
      .trigger('click');
    expect(mocks.put.mock.calls.at(-1)?.[1]).toMatchObject({
      orgScopeList: ['_ALL_ROOT_|SelfAndAllChild'],
    });
    wrapper.unmount();
  });

  it('没有全部组织权限时不提供全部根组织入口', async () => {
    mocks.superAdmin = false;
    mocks.platformUser = true;
    mocks.canAccessAllOrg = false;
    const wrapper = await openDialog('role', {
      orgScopeList: [],
      deniedOrgScopeList: [],
    });
    expect(wrapper.find('[aria-label="全部根组织访问设置"]').exists()).toBe(
      false,
    );
    wrapper.unmount();
  });

  it('租户用户隐藏租户页，保存组织范围时不提交租户字段', async () => {
    mocks.superAdmin = false;
    mocks.platformUser = false;
    mocks.canAccessAllOrg = false;
    const wrapper = await openDialog('user', {
      orgScopeList: [],
      deniedOrgScopeList: [],
    });
    expect(wrapper.find('[aria-label="自定义租户范围"]').exists()).toBe(false);
    await choice(wrapper, '用户默认组织', '允许')?.trigger('click');
    await wrapper
      .find('[data-testid="data-permission-footer"] button')
      .trigger('click');
    const payload = mocks.put.mock.calls.at(-1)?.[1];
    expect(payload.orgScopeList).toEqual(['_DEFAULT_|SelfAndAllChild']);
    expect(payload).not.toHaveProperty('tenantScopeList');
    expect(payload).not.toHaveProperty('deniedTenantScopeList');
    expect(payload.forceUpdateFields).not.toContain('tenantScopeList');
    wrapper.unmount();
  });
  it('明确为租户用户时管理员标志不显示租户页', async () => {
    mocks.superAdmin = true;
    mocks.explicitTenantUser = true;
    const wrapper = await openDialog('user');
    expect(wrapper.find('[aria-label="自定义租户范围"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('预览模式只使用预览数据并模拟保存', async () => {
    const wrapper = mount(DataPermissionDialog, {
      props: {
        open: true,
        previewPayload: {
          detail: {
            id: 'preview-role',
            domainScopeList: [],
            deniedDomainScopeList: [],
            tenantScopeList: [],
            deniedTenantScopeList: [],
            orgScopeList: [],
            deniedOrgScopeList: [],
          },
          orgTree: [],
        },
      },
    });
    await flushPromises();
    await choice(wrapper, '无领域', '允许')?.trigger('click');
    await wrapper
      .find('[data-testid="data-permission-footer"] button')
      .trigger('click');
    expect(wrapper.emitted('saved')).toHaveLength(1);
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.put).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('弹窗主体高度增加到 720px，空用户规则仍显示未设置', async () => {
    const wrapper = await openDialog('user', {
      domainScopeList: null,
      deniedDomainScopeList: null,
      tenantScopeList: null,
      deniedTenantScopeList: null,
      orgScopeList: null,
      deniedOrgScopeList: null,
    });
    expect(
      wrapper.find('[data-body-height]').attributes('data-body-height'),
    ).toBe('720px');
    expect(wrapper.find('[aria-label="全部租户访问设置"]').text()).toContain(
      '未设置',
    );
    wrapper.unmount();
  });

  it('用户继承三条角色租户规则时在简单和高级模式都还原且不改写 null', async () => {
    const wrapper = await openDialog(
      'user',
      {
        roleList: ['R_A', 'R_B'],
        tenantId: 'tenant-1',
        tenantScopeList: null,
        deniedTenantScopeList: null,
      },
      [
        {
          code: 'R_A',
          tenantId: 'tenant-1',
          tenantScopeList: ['tenant-a', 'tenant-b'],
        },
        {
          code: 'R_B',
          tenantId: 'tenant-1',
          tenantScopeList: ['tenant-b', 'tenant-c'],
        },
      ],
    );
    expect(wrapper.find('[aria-label="租户允许规则数"]').text()).toBe('3');
    expect(
      wrapper
        .find('[aria-label="tenant-a访问设置"] [aria-pressed="true"]')
        .text(),
    ).toBe('允许');
    expect(wrapper.text()).toContain('角色继承');
    await wrapper
      .find('[data-testid="data-permission-mode-switch"]')
      .trigger('click');
    expect(wrapper.text()).toContain('tenant-a');
    expect(wrapper.text()).toContain('tenant-b');
    expect(wrapper.text()).toContain('tenant-c');
    await wrapper
      .find('[data-testid="data-permission-mode-switch"]')
      .trigger('click');
    await wrapper.find('[aria-label="自定义租户范围"]').trigger('click');
    expect(wrapper.find('[aria-label="租户允许规则数"]').exists()).toBe(false);
    await wrapper.find('[aria-label="自定义租户范围"]').trigger('click');
    expect(wrapper.find('[aria-label="租户允许规则数"]').text()).toBe('3');
    expect(
      wrapper
        .find('[data-testid="data-permission-footer"] button')
        .attributes('disabled'),
    ).toBeDefined();
    expect(mocks.put).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('详情未返回角色字段时仍可从列表记录还原继承规则', async () => {
    activeRoleRecords = [
      { code: 'R_A', tenantId: 'tenant-1', tenantScopeList: ['tenant-a'] },
    ];
    mocks.get.mockResolvedValue({
      id: 'subject-1',
      optimisticLock: 7,
      tenantScopeList: null,
      deniedTenantScopeList: null,
    });
    const wrapper = mount(DataPermissionDialog, {
      props: {
        ...targetCallbacks(
          { id: 'subject-1', roleList: ['R_A'], tenantId: 'tenant-1' },
          'user',
        ),
        open: false,
      },
    });
    await wrapper.setProps({ open: true });
    await flushPromises();
    expect(wrapper.find('[aria-label="租户允许规则数"]').text()).toBe('1');
    expect(wrapper.find('[aria-label="tenant-a访问设置"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it('关联角色列表稍后加载完成时会更新继承规则回显', async () => {
    const wrapper = await openDialog('user', {
      roleList: ['R_A'],
      tenantId: 'tenant-1',
      tenantScopeList: null,
      deniedTenantScopeList: null,
    });
    expect(wrapper.find('[aria-label="租户允许规则数"]').exists()).toBe(false);
    activeRoleRecords = [
      { code: 'R_A', tenantId: 'tenant-1', tenantScopeList: ['tenant-a'] },
    ];
    await wrapper.setProps({ reloadKey: 1 });
    await flushPromises();
    expect(wrapper.find('[aria-label="租户允许规则数"]').text()).toBe('1');
    expect(wrapper.find('[aria-label="tenant-a访问设置"]').exists()).toBe(true);
    wrapper.unmount();
  });

  function choice(
    wrapper: ReturnType<typeof mount>,
    label: string,
    text: string,
  ) {
    return wrapper
      .find(`[aria-label="${label}访问设置"]`)
      .findAll('button')
      .find((button) => button.text() === text);
  }

  it('固定与动态候选共用滚动框，搜索直接展示', async () => {
    mocks.domainOptions.mockResolvedValueOnce([
      { label: '支付领域', value: 'domain-pay' },
    ]);
    tenantDataScopeOptionsLoader.mockResolvedValueOnce([
      { label: '甲租户', value: 'tenant-a' },
    ]);
    const wrapper = await openDialog('role');
    const domain = wrapper.find('section:first-of-type');
    const options = domain.find('.data-permission-options-scroll');
    expect(options.exists()).toBe(true);
    expect(options.text().indexOf('选项')).toBeLessThan(
      options.text().indexOf('支付领域'),
    );
    expect(options.find('input').exists()).toBe(true);
    expect(options.text()).not.toContain('更多领域候选项');
    expect(domain.text()).toContain('支付领域');
    await options.find('input').setValue('zfly');
    expect(domain.text()).toContain('支付领域');
    await options.find('input').setValue('domain-pay');
    expect(domain.text()).toContain('支付领域');
    await options.find('input').setValue('');
    expect(wrapper.text()).toContain('甲租户');
    expect(
      choice(wrapper, '支付领域', '未设置')?.attributes('aria-pressed'),
    ).toBe('true');
    expect(wrapper.find('[data-testid="shared-org-tree"]').exists()).toBe(true);
    const org = wrapper.find('section:nth-of-type(3)');
    expect(org.findAll('table tbody tr')).toHaveLength(3);
    expect(org.find('table').text()).not.toContain('已授权组织');
    expect(org.find('[data-testid="shared-org-tree"]').exists()).toBe(true);
    expect(org.find('[aria-label="已授权组织子组织匹配模式"]').exists()).toBe(
      true,
    );
    expect(org.text()).not.toContain('添加特殊组织规则');
    expect(org.find('[data-testid="org-special-rules"]').exists()).toBe(false);
    expect(org.text()).not.toContain('特殊组织匹配规则');
    expect(
      wrapper.find('[data-testid="data-permission-footer"]').exists(),
    ).toBe(true);
    expect(
      options.find('[data-testid="data-permission-footer"]').exists(),
    ).toBe(false);
    wrapper.unmount();
  });

  it('关闭并切换对象后不复用或回填旧范围候选', async () => {
    mocks.domainOptions.mockResolvedValueOnce([
      { label: '甲领域', value: 'a' },
    ]);
    const wrapper = await openDialog('role');
    let resolveOld!: (value: Array<{ label: string; value: string }>) => void;
    mocks.domainOptions.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    );
    await wrapper.find('section:first-of-type input').setValue('旧');
    await wrapper.setProps({ open: false });
    mocks.domainOptions.mockResolvedValueOnce([
      { label: '乙领域', value: 'b' },
    ]);
    await wrapper.setProps({
      ...targetCallbacks({ id: 'subject-2' }, 'role'),
      open: true,
    });
    await flushPromises();
    expect(wrapper.text()).toContain('乙领域');
    expect(wrapper.text()).not.toContain('甲领域');
    resolveOld([{ label: '旧领域', value: 'old' }]);
    await flushPromises();
    expect(wrapper.text()).not.toContain('旧领域');
    wrapper.unmount();
  });

  it('旧租户名称回显在切换对象后不能污染新范围', async () => {
    let resolveOld!: (value: unknown) => void;
    const oldTenant = new Promise((resolve) => {
      resolveOld = resolve;
    });
    mocks.get.mockImplementation((url: string) =>
      url.endsWith('/Tenant/list')
        ? oldTenant
        : Promise.resolve({ id: 'subject', tenantScopeList: ['same-id'] }),
    );
    const wrapper = mount(DataPermissionDialog, {
      props: {
        ...targetCallbacks({ id: 'first' }, 'role'),
        open: true,
      },
    });
    await flushPromises();
    await wrapper.setProps({ open: false });
    mocks.get.mockImplementation((url: string) =>
      Promise.resolve(
        url.endsWith('/Tenant/list')
          ? { items: [{ id: 'same-id', name: '新租户' }] }
          : { id: 'subject', tenantScopeList: ['same-id'] },
      ),
    );
    await wrapper.setProps({
      ...targetCallbacks({ id: 'second' }, 'role'),
      open: true,
    });
    await flushPromises();
    expect(wrapper.text()).toContain('新租户');
    resolveOld({ items: [{ id: 'same-id', name: '旧租户' }] });
    await flushPromises();
    expect(wrapper.text()).toContain('新租户');
    expect(wrapper.text()).not.toContain('旧租户');
    wrapper.unmount();
  });

  it('全局领域范围变更时清除旧范围候选', async () => {
    mocks.domainOptions.mockResolvedValueOnce([
      { label: '甲领域', value: 'a' },
    ]);
    const wrapper = await openDialog('role');
    expect(wrapper.text()).toContain('甲领域');
    mocks.domainOptions.mockResolvedValueOnce([
      { label: '乙领域', value: 'b' },
    ]);
    setCurrentGlobalDomainIds(['domain-next']);
    await flushPromises();
    expect(wrapper.text()).toContain('乙领域');
    expect(wrapper.text()).not.toContain('甲领域');
    wrapper.unmount();
    setCurrentGlobalDomainIds([]);
  });

  it('简单与高级模式共用一条允许禁止说明，不恢复其它常驻横幅', async () => {
    const wrapper = await openDialog('role');
    const hint = wrapper.find('[data-testid="data-permission-rule-hint"]');
    expect(hint.text()).toBe(
      '先按允许规则确定范围，再扣除禁止规则；同一数据同时命中两边时，禁止优先。例如：允许全部租户、禁止甲租户，甲租户数据仍不可访问。',
    );
    expect(
      wrapper.findAll('[data-testid="data-permission-rule-hint"]'),
    ).toHaveLength(1);
    expect(wrapper.text()).not.toContain('每个领域候选项选择');
    expect(wrapper.text()).not.toContain('每个租户候选项选择');
    expect(wrapper.text()).not.toContain('每个组织候选项选择');
    expect(wrapper.text()).toContain('匹配所有领域的数据');

    await choice(wrapper, '全部领域', '允许')?.trigger('click');
    expect(wrapper.text()).not.toContain('其它候选暂时收起');
    await wrapper
      .find('[data-testid="data-permission-mode-switch"]')
      .trigger('click');
    expect(
      wrapper.findAll('[data-testid="data-permission-rule-hint"]'),
    ).toHaveLength(1);
    expect(hint.text()).toContain('禁止优先');
    wrapper.unmount();
  });

  it('同一领域候选选择拒绝后只写入禁止列表', async () => {
    const wrapper = await openDialog('role');
    await choice(wrapper, 'domain-allowed', '禁止')?.trigger('click');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/update',
      expect.objectContaining({
        domainScopeList: [],
        deniedDomainScopeList: ['domain-allowed', 'domain-denied'],
      }),
      expect.anything(),
    );
    wrapper.unmount();
  });

  it('默认档从允许和拒绝两侧移除本项规则', async () => {
    const wrapper = await openDialog('role');
    await choice(wrapper, 'domain-allowed', '禁止')?.trigger('click');
    await choice(wrapper, 'domain-allowed', '未设置')?.trigger('click');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/update',
      expect.objectContaining({
        domainScopeList: [],
        forceUpdateFields: ['domainScopeList'],
      }),
      expect.anything(),
    );
    wrapper.unmount();
  });

  it('全部领域允许后保留逐项候选，切回未设置保留草稿', async () => {
    const wrapper = await openDialog('role');
    await choice(wrapper, '全部领域', '允许')?.trigger('click');
    const domain = wrapper.find('section:first-of-type');
    expect(domain.find('input').exists()).toBe(true);
    expect(wrapper.find('[aria-label="domain-allowed访问设置"]').exists()).toBe(
      true,
    );
    await choice(wrapper, 'domain-allowed', '禁止')?.trigger('click');
    await choice(wrapper, '全部领域', '禁止')?.trigger('click');
    expect(domain.find('input').exists()).toBe(false);
    await choice(wrapper, '全部领域', '允许')?.trigger('click');
    expect(
      choice(wrapper, 'domain-allowed', '禁止')?.attributes('aria-pressed'),
    ).toBe('true');
    await choice(wrapper, '全部领域', '未设置')?.trigger('click');
    expect(
      choice(wrapper, 'domain-allowed', '禁止')?.attributes('aria-pressed'),
    ).toBe('true');
    wrapper.unmount();
  });

  it.each([
    {
      all: '全部领域',
      item: 'domain-allowed',
      allowField: 'domainScopeList',
      denyField: 'deniedDomainScopeList',
    },
    {
      all: '全部租户',
      item: 'tenant-allowed',
      allowField: 'tenantScopeList',
      denyField: 'deniedTenantScopeList',
    },
  ])('$all 允许时可保存 $item 禁止例外', async (scope) => {
    const wrapper = await openDialog('role');
    await choice(wrapper, scope.all, '允许')?.trigger('click');
    expect(choice(wrapper, scope.item, '禁止')?.exists()).toBe(true);
    await choice(wrapper, scope.item, '禁止')?.trigger('click');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    const payload = mocks.put.mock.calls[0]?.[1] as Record<string, string[]>;
    expect(payload[scope.allowField]).toContain('_ALL_');
    expect(payload[scope.denyField]).toContain(scope.item);
    wrapper.unmount();
  });

  it('组织公共树节点使用同样的三档开关', async () => {
    const wrapper = await openDialog('role');
    expect(
      choice(wrapper, '已授权组织', '允许')?.attributes('aria-pressed'),
    ).toBe('true');
    await choice(wrapper, '已授权组织', '禁止')?.trigger('click');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/update',
      expect.objectContaining({
        orgScopeList: [],
        deniedOrgScopeList: [
          'org-allowed|SelfAndAllChild',
          'org-denied|SelfAndAllChild',
        ],
      }),
      expect.anything(),
    );
    wrapper.unmount();
  });

  it('动态组织切换匹配模式时保留允许档并写入原有规则字段', async () => {
    const wrapper = await openDialog('role');
    const mode = wrapper.find('[aria-label="已授权组织子组织匹配模式"]');
    expect((mode.element as HTMLSelectElement).value).toBe('SelfAndAllChild');
    await mode.setValue('DirectChild');
    expect(
      choice(wrapper, '已授权组织', '允许')?.attributes('aria-pressed'),
    ).toBe('true');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/update',
      expect.objectContaining({
        orgScopeList: ['org-allowed|DirectChild'],
      }),
      expect.anything(),
    );
    wrapper.unmount();
  });

  it('动态组织默认档清空并禁用匹配模式，允许档自动选择起始模式', async () => {
    const wrapper = await openDialog('role', {
      orgScopeList: [],
      deniedOrgScopeList: [],
    });
    const mode = wrapper.find('[aria-label="已授权组织子组织匹配模式"]');
    expect((mode.element as HTMLSelectElement).value).toBe('');
    expect(mode.attributes('disabled')).toBeDefined();
    expect(
      choice(wrapper, '已授权组织', '未设置')?.attributes('aria-pressed'),
    ).toBe('true');
    await choice(wrapper, '已授权组织', '允许')?.trigger('click');
    expect((mode.element as HTMLSelectElement).value).toBe('SelfAndAllChild');
    expect(mode.attributes('disabled')).toBeUndefined();
    await choice(wrapper, '已授权组织', '未设置')?.trigger('click');
    expect((mode.element as HTMLSelectElement).value).toBe('');
    expect(mode.attributes('disabled')).toBeDefined();
    expect(
      wrapper
        .findAll('button')
        .find((button) => button.text() === '保存')
        ?.attributes('disabled'),
    ).toBeDefined();
    expect(mocks.put).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('动态组织行的访问开关位于匹配模式下拉框左侧', async () => {
    const wrapper = await openDialog('role');
    const tree = wrapper.find('[data-testid="shared-org-tree"]');
    const controls = tree.findAll('[role="radiogroup"], select');
    expect(controls[0]?.attributes('role')).toBe('radiogroup');
    expect(controls[1]?.element.tagName).toBe('SELECT');
    wrapper.unmount();
  });

  it('动态组织切换匹配模式时保留拒绝档', async () => {
    const wrapper = await openDialog('role', {
      orgScopeList: [],
      deniedOrgScopeList: ['org-allowed|SelfAndAllChild'],
    });
    await wrapper
      .find('[aria-label="已授权组织子组织匹配模式"]')
      .setValue('Self');
    expect(
      choice(wrapper, '已授权组织', '禁止')?.attributes('aria-pressed'),
    ).toBe('true');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/update',
      expect.objectContaining({
        deniedOrgScopeList: ['org-allowed|Self'],
      }),
      expect.anything(),
    );
    wrapper.unmount();
  });

  it('全部根组织规则与无组织选项独立', async () => {
    const wrapper = await openDialog('role');
    await choice(wrapper, '全部根组织', '禁止')?.trigger('click');
    expect(wrapper.find('[data-testid="shared-org-tree"]').exists()).toBe(
      false,
    );
    expect(
      choice(wrapper, '无组织', '未设置')?.attributes('aria-pressed'),
    ).toBe('true');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/update',
      expect.objectContaining({
        orgScopeList: [],
        deniedOrgScopeList: ['_ALL_ROOT_|SelfAndAllChild'],
      }),
      expect.anything(),
    );
    wrapper.unmount();
  });

  it('固定组织项可切换匹配模式，未设置禁用，无组织不显示模式', async () => {
    const wrapper = await openDialog('role');
    const allMode = wrapper.find('[aria-label="全部根组织子组织匹配模式"]');
    const defaultMode = wrapper.find(
      '[aria-label="用户默认组织子组织匹配模式"]',
    );
    expect(allMode.attributes('disabled')).toBeDefined();
    expect(defaultMode.attributes('disabled')).toBeDefined();
    expect(wrapper.find('[aria-label="无组织子组织匹配模式"]').exists()).toBe(
      false,
    );

    await choice(wrapper, '全部根组织', '允许')?.trigger('click');
    expect(allMode.element.value).toBe('SelfAndAllChild');
    await allMode.setValue('Self');
    expect(wrapper.find('[data-testid="shared-org-tree"]').exists()).toBe(true);
    expect(
      choice(wrapper, '全部根组织', '允许')?.attributes('aria-pressed'),
    ).toBe('true');

    await choice(wrapper, '用户默认组织', '禁止')?.trigger('click');
    await defaultMode.setValue('DirectChild');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/update',
      expect.objectContaining({
        orgScopeList: expect.arrayContaining(['_ALL_ROOT_|Self']),
        deniedOrgScopeList: expect.arrayContaining(['_DEFAULT_|DirectChild']),
      }),
      expect.anything(),
    );

    await choice(wrapper, '用户默认组织', '未设置')?.trigger('click');
    expect(defaultMode.attributes('disabled')).toBeDefined();
    expect(defaultMode.element.value).toBe('');
    wrapper.unmount();
  });

  it('固定组织非默认匹配模式从保存值回显并保留档位', async () => {
    const wrapper = await openDialog('role', {
      orgScopeList: ['_DEFAULT_|Self'],
      deniedOrgScopeList: ['_ALL_ROOT_|SelfAndDirectChild'],
    });
    expect(
      choice(wrapper, '用户默认组织', '允许')?.attributes('aria-pressed'),
    ).toBe('true');
    expect(
      wrapper.find('[aria-label="用户默认组织子组织匹配模式"]').element.value,
    ).toBe('Self');
    expect(
      choice(wrapper, '全部根组织', '禁止')?.attributes('aria-pressed'),
    ).toBe('true');
    expect(
      wrapper.find('[aria-label="全部根组织子组织匹配模式"]').element.value,
    ).toBe('SelfAndDirectChild');
    expect(wrapper.find('[data-testid="shared-org-tree"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it('全部根组织允许时保留候选，禁止全部时收起候选', async () => {
    const wrapper = await openDialog('role');
    const mode = wrapper.find('[aria-label="全部根组织子组织匹配模式"]');
    await choice(wrapper, '全部根组织', '允许')?.trigger('click');
    await choice(wrapper, '已授权组织', '禁止')?.trigger('click');
    expect(wrapper.find('[data-testid="shared-org-tree"]').exists()).toBe(true);

    await mode.setValue('DirectChild');
    expect(wrapper.find('[data-testid="shared-org-tree"]').exists()).toBe(true);
    expect(
      choice(wrapper, '全部根组织', '允许')?.attributes('aria-pressed'),
    ).toBe('true');

    await mode.setValue('SelfAndAllChild');
    expect(wrapper.find('[data-testid="shared-org-tree"]').exists()).toBe(true);
    await choice(wrapper, '全部根组织', '禁止')?.trigger('click');
    expect(wrapper.find('[data-testid="shared-org-tree"]').exists()).toBe(
      false,
    );
    await choice(wrapper, '全部根组织', '未设置')?.trigger('click');
    expect(wrapper.find('[data-testid="shared-org-tree"]').exists()).toBe(true);
    expect(
      choice(wrapper, '已授权组织', '禁止')?.attributes('aria-pressed'),
    ).toBe('true');
    expect(mode.attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('全部根组织允许与单个组织禁止同时保存并正确回显', async () => {
    const wrapper = await openDialog('role');
    await choice(wrapper, '全部根组织', '允许')?.trigger('click');
    await choice(wrapper, '已授权组织', '禁止')?.trigger('click');
    expect(wrapper.find('[data-testid="shared-org-tree"]').exists()).toBe(true);
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/update',
      expect.objectContaining({
        orgScopeList: ['_ALL_ROOT_|SelfAndAllChild'],
        deniedOrgScopeList: [
          'org-allowed|SelfAndAllChild',
          'org-denied|SelfAndAllChild',
        ],
      }),
      expect.anything(),
    );
    wrapper.unmount();

    const reopened = await openDialog('role', {
      orgScopeList: ['_ALL_ROOT_|SelfAndAllChild'],
      deniedOrgScopeList: ['org-allowed|SelfAndAllChild'],
    });
    expect(
      choice(reopened, '全部根组织', '允许')?.attributes('aria-pressed'),
    ).toBe('true');
    expect(
      choice(reopened, '已授权组织', '禁止')?.attributes('aria-pressed'),
    ).toBe('true');
    expect(reopened.find('[data-testid="shared-org-tree"]').exists()).toBe(
      true,
    );
    reopened.unmount();
  });

  it('高级与简易模式共用待保存规则，全部根组织回显一致', async () => {
    const wrapper = await openDialog('role', {
      orgScopeList: ['_ALL_ROOT_|SelfAndAllChild'],
      deniedOrgScopeList: [],
    });
    expect(
      choice(wrapper, '全部根组织', '允许')?.attributes('aria-pressed'),
    ).toBe('true');
    expect(
      choice(wrapper, '无组织', '未设置')?.attributes('aria-pressed'),
    ).toBe('true');

    await wrapper
      .find('[data-testid="data-permission-mode-switch"]')
      .trigger('click');
    const advanced = wrapper.findAll(
      '[data-testid="data-permission-advanced"]',
    )[2];
    expect(advanced?.text()).toContain('允许列表');
    expect(advanced?.text()).toContain('全部根组织 自身及全部下级');
    expect(
      wrapper.find('[data-testid="data-permission-mode-switch"]').text(),
    ).toBe('返回简单模式');
    await wrapper
      .find('[data-testid="data-permission-mode-switch"]')
      .trigger('click');
    expect(
      choice(wrapper, '全部根组织', '允许')?.attributes('aria-pressed'),
    ).toBe('true');
    wrapper.unmount();
  });

  it('非超级管理员也能切换高级模式', async () => {
    mocks.superAdmin = false;
    mocks.platformUser = true;
    const wrapper = await openDialog('role');
    const switchMode = wrapper.find(
      '[data-testid="data-permission-mode-switch"]',
    );
    expect(switchMode.exists()).toBe(true);
    await switchMode.trigger('click');
    expect(
      wrapper.find('[data-testid="data-permission-advanced"]').exists(),
    ).toBe(true);
    wrapper.unmount();
  });

  it('非超级管理员以中文只读预设回显用户继承的全部领域', async () => {
    mocks.superAdmin = false;
    mocks.platformUser = true;
    const wrapper = await openDialog(
      'user',
      {
        roleList: ['R_ALL'],
        domainScopeList: null,
        deniedDomainScopeList: null,
      },
      [{ code: 'R_ALL', domainScopeList: ['_ALL_'] }],
    );
    const allOption = wrapper.find('[aria-label="全部领域访问设置"]');
    expect(allOption.exists()).toBe(true);
    expect(allOption.find('[aria-pressed="true"]').text()).toBe('允许');
    expect(allOption.find('button').attributes('disabled')).toBeDefined();
    expect(wrapper.find('[aria-label="_ALL_访问设置"]').exists()).toBe(false);
    expect(mocks.put).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('普通候选接口返回全量令牌时不生成可编辑的动态选项', async () => {
    mocks.superAdmin = false;
    mocks.platformUser = true;
    mocks.domainOptions.mockResolvedValueOnce([
      { label: '_ALL_', value: '_ALL_' },
    ]);
    const wrapper = await openDialog('role', {
      domainScopeList: [],
      deniedDomainScopeList: [],
    });
    expect(wrapper.find('[aria-label="_ALL_访问设置"]').exists()).toBe(false);
    expect(wrapper.find('[aria-label="全部领域访问设置"]').exists()).toBe(
      false,
    );
    wrapper.unmount();
  });

  it('标签允许与拒绝角标实时计数，零数量不显示', async () => {
    const wrapper = await openDialog('role');
    expect(wrapper.find('[aria-label="领域允许规则数"]').text()).toBe('1');
    expect(wrapper.find('[aria-label="领域禁止规则数"]').text()).toBe('1');
    expect(wrapper.find('[aria-label="租户允许规则数"]').text()).toBe('1');
    expect(wrapper.find('[aria-label="组织禁止规则数"]').text()).toBe('1');
    await choice(wrapper, 'domain-allowed', '未设置')?.trigger('click');
    expect(wrapper.find('[aria-label="领域允许规则数"]').exists()).toBe(false);
    expect(wrapper.find('[aria-label="领域禁止规则数"]').text()).toBe('1');
    await wrapper
      .find('[data-testid="data-permission-mode-switch"]')
      .trigger('click');
    expect(wrapper.find('[aria-label="领域允许规则数"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('高级模式添加领域后，简单模式立即回显同一待保存规则', async () => {
    mocks.domainOptions.mockResolvedValue([
      { label: '新领域', value: 'domain-new' },
    ]);
    const wrapper = await openDialog('role');
    await wrapper
      .find('[data-testid="data-permission-mode-switch"]')
      .trigger('click');
    const domainAdvanced = wrapper.findAll(
      '[data-testid="data-permission-advanced"]',
    )[0];
    await domainAdvanced
      ?.findAll('button')
      .find((button) => button.text() === '添加')
      ?.trigger('click');
    await flushPromises();
    const candidate = wrapper.find(
      '[data-testid="advanced-candidate-options"]',
    );
    expect(candidate.text()).toContain('新领域');
    await candidate
      .findAll('button')
      .find((button) =>
        button.element.parentElement?.textContent?.includes('新领域'),
      )
      ?.trigger('click');
    await wrapper
      .find('[data-testid="data-permission-mode-switch"]')
      .trigger('click');
    expect(choice(wrapper, '新领域', '允许')?.attributes('aria-pressed')).toBe(
      'true',
    );
    wrapper.unmount();
  });

  it('高级模式可查看存量特殊组织规则', async () => {
    const wrapper = await openDialog('role', {
      orgScopeList: ['custom|Groovy#true'],
    });
    await wrapper
      .find('[data-testid="data-permission-mode-switch"]')
      .trigger('click');
    const orgAdvanced = wrapper.findAll(
      '[data-testid="data-permission-advanced"]',
    )[2];
    expect(orgAdvanced?.text()).toContain('custom Groovy 表达式：true');
    await orgAdvanced
      ?.findAll('button')
      .find((button) => button.text() === '编辑')
      ?.trigger('click');
    expect(wrapper.text()).toContain('匹配表达式');
    const filter = wrapper
      .findComponent({ name: 'TreeSelectStub' })
      .props('filterTreeNode') as (
      keyword: string,
      node: Record<string, unknown>,
    ) => boolean;
    expect(filter('sxxt', { title: '山西心跳', value: 'org-a' })).toBe(true);
    expect(filter('org-a', { title: '山西心跳', value: 'org-a' })).toBe(true);
    wrapper.unmount();
  });

  it('高级列表的固定组织规则显示与匹配模式对应的说明', async () => {
    const wrapper = await openDialog('role', {
      orgScopeList: ['_DEFAULT_|Self'],
    });
    await wrapper
      .find('[data-testid="data-permission-mode-switch"]')
      .trigger('click');
    const orgAdvanced = wrapper.findAll(
      '[data-testid="data-permission-advanced"]',
    )[2];
    expect(orgAdvanced?.text()).toContain('用户默认组织 仅自身');
    expect(orgAdvanced?.text()).toContain('仅匹配用户默认组织自身的数据');
    wrapper.unmount();
  });

  it('隐藏存量特殊规则后，修改普通组织仍保留其规则值', async () => {
    const wrapper = await openDialog('role', {
      orgScopeList: [
        '_DEFAULT_|SelfAndAllChild',
        'custom|Groovy#true',
        'org-allowed|SelfAndAllChild',
      ],
    });
    const org = wrapper.find('section:nth-of-type(3)');
    expect(org.find('table').text()).toContain('用户默认组织');
    expect(org.find('table').text()).toContain('匹配用户默认组织');
    expect(org.find('[data-testid="org-special-rules"]').exists()).toBe(false);
    expect(org.text()).not.toContain('编辑组织匹配规则');
    await choice(wrapper, '已授权组织', '禁止')?.trigger('click');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/Role/update',
      expect.objectContaining({
        orgScopeList: ['_DEFAULT_|SelfAndAllChild', 'custom|Groovy#true'],
      }),
      expect.anything(),
    );
    wrapper.unmount();
  });

  it('用户关闭自定义时两侧范围继承角色', async () => {
    const wrapper = await openDialog('user');
    await wrapper.find('[aria-label="自定义领域范围"]').trigger('click');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();
    expect(mocks.put).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/User/update',
      expect.objectContaining({
        domainScopeList: null,
        deniedDomainScopeList: null,
      }),
      expect.anything(),
    );
    wrapper.unmount();
  });

  it('默认档仅移除该项，保留用户另一侧的 null 继承', async () => {
    mocks.get.mockResolvedValue({
      id: 'subject-1',
      optimisticLock: 7,
      domainScopeList: ['domain-allowed'],
      deniedDomainScopeList: null,
    });
    const wrapper = mount(DataPermissionDialog, {
      props: {
        ...targetCallbacks({ id: 'subject-1' }, 'user'),
        open: false,
      },
    });
    await wrapper.setProps({ open: true });
    await flushPromises();

    await choice(wrapper, 'domain-allowed', '未设置')?.trigger('click');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    await save?.trigger('click');
    await flushPromises();

    const payload = mocks.put.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload.domainScopeList).toEqual([]);
    expect(payload.forceUpdateFields).toEqual(['domainScopeList']);
    expect(payload).not.toHaveProperty('deniedDomainScopeList');
    wrapper.unmount();
  });

  it('全量档切回默认时恢复单侧继承草稿', async () => {
    mocks.get.mockResolvedValue({
      id: 'subject-1',
      optimisticLock: 7,
      domainScopeList: null,
      deniedDomainScopeList: ['domain-denied'],
    });
    const wrapper = mount(DataPermissionDialog, {
      props: {
        ...targetCallbacks({ id: 'subject-1' }, 'user'),
        open: false,
      },
    });
    await wrapper.setProps({ open: true });
    await flushPromises();

    await choice(wrapper, '全部领域', '允许')?.trigger('click');
    await choice(wrapper, '全部领域', '未设置')?.trigger('click');
    const save = wrapper
      .findAll('button')
      .find((button) => button.text() === '保存');
    expect(save?.attributes('disabled')).toBeDefined();
    expect(mocks.put).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('租户候选可继续加载且已保存项始终可见', async () => {
    const first = Array.from({ length: 50 }, (_, index) => ({
      label: `候选租户 ${index + 1}`,
      value: `tenant-${index + 1}`,
    }));
    tenantDataScopeOptionsLoader
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce([{ label: '候选租户 51', value: 'tenant-51' }]);
    const wrapper = await openDialog('role');
    expect(wrapper.text()).toContain('tenant-allowed');
    const more = wrapper
      .findAll('button')
      .find((button) => button.text() === '加载更多租户');
    await more?.trigger('click');
    await flushPromises();
    expect(tenantDataScopeOptionsLoader).toHaveBeenCalledWith('', 2);
    expect(wrapper.text()).toContain('候选租户 51');
    wrapper.unmount();
  });

  it('默认租户预设与同名真实租户按 ID 区分', async () => {
    tenantDataScopeOptionsLoader.mockResolvedValueOnce([
      { label: '默认租户', value: 'tenant-real' },
    ]);
    const wrapper = await openDialog('role');
    const tenant = wrapper.find('section:nth-of-type(2)');
    expect(tenant.find('table').text()).toContain('用户默认租户');
    expect(tenant.text()).toContain('默认租户（ID tenant-real）');
    expect(tenant.text()).toContain('平台用户匹配无租户数据');
    wrapper.unmount();
  });
});
