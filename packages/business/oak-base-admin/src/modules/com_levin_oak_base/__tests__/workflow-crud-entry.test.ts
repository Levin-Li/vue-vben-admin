import type { WorkflowBusinessType } from '@levin/bpm-designer';

import { flushPromises, mount } from '@vue/test-utils';
import { h, reactive } from 'vue';

import { Alert, Button, Empty, Tabs } from 'ant-design-vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import CrudPage from '../views/crud-page.vue';
import WorkflowCrudEntry from '../views/workflow-crud-entry.vue';
import {
  workflowCrudContracts,
  workflowCrudReference,
} from '../views/workflow-crud-resource';

const state = vi.hoisted(() => ({
  actor: {} as Record<string, unknown>,
  access: { accessToken: 'token', accessCodes: [] as string[] },
  catalog: vi.fn(),
  objects: vi.fn(),
  manualStarts: vi.fn(),
  hasBoundWorkflow: vi.fn(),
  boundWorkflows: vi.fn(),
  permission: vi.fn(),
}));
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({
    get userInfo() {
      return state.actor;
    },
  }),
  useAccessStore: () => state.access,
}));
vi.mock('@levin/admin-framework/framework-commons/data-attr-policy', () => ({
  isDataAttrPolicyReady: () => true,
}));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({
  useRbacAccess: () => ({ hasPermission: state.permission }),
}));
vi.mock(
  '@levin/admin-framework/framework-commons/shared/crud-permissions',
  () => ({ buildApiMethodPermissions: (_: unknown, name: string) => [name] }),
);
vi.mock('../api/workflow-runtime-service', () => ({
  workflowRuntimeService: {
    catalog: state.catalog,
    manualStarts: state.manualStarts,
    hasBoundWorkflow: state.hasBoundWorkflow,
    boundWorkflows: state.boundWorkflows,
    boundBusinessTypes: state.objects,
  },
}));
vi.mock('../api/session-directories', () => ({
  getSessionWorkflowCatalog: state.catalog,
}));
vi.mock('../views/api-module', () => ({
  OAK_BASE_API_MODULE: '/com.levin.oak.base/V1/api',
  moduleExportTemplateService: {},
}));
vi.mock(
  '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue',
  () => ({
    default: {
      props: ['config'],
      template:
        '<section><slot name="row-actions" :record="{ id: \'a1\', tenantId: \'tenant\', orgId: \'org\' }" :reload="() => {}" /><slot name="form-field-test" :disabled="true" /></section>',
    },
  }),
);
vi.mock('@levin/bpm-runtime-ui', () => ({
  WorkflowBusinessPanel: {
    name: 'WorkflowBusinessPanel',
    props: [
      'businessReference',
      'contractVersion',
      'showEligibility',
      'showHistory',
      'canStart',
      'canRetry',
    ],
    emits: ['started'],
    template: '<div>当前行流程面板</div>',
  },
}));

const capability = (businessType: string, contractVersion = 'readonly-3') =>
  ({
    businessType,
    contractVersion,
    title: '业务条件与授权审批',
    fields: {},
    defaultBinding: { identityField: 'id', titleField: 'title' },
  }) satisfies WorkflowBusinessType;
const record = { id: 'a1', tenantId: 'tenant', orgId: 'org' };
const reload = vi.fn();
function mountEntry(apiBase = '/Article', row = record) {
  return mount(WorkflowCrudEntry, {
    props: {
      config: {
        title: '业务台账',
        apiBase,
        fields: [],
        apiService: { retrieve: vi.fn() },
      },
    },
    slots: {
      default: ({ canOpen, open, supported }: any) =>
        h(
          'button',
          {
            disabled: !canOpen(row),
            onClick: () => open(row, reload),
          },
          supported ? '业务流程' : '不支持',
        ),
    },
  });
}

describe('原业务页通用流程入口', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.actor = reactive({ id: 'actor', tenantId: 'tenant' });
    state.access = reactive({ accessToken: 'token', accessCodes: [] });
    state.permission.mockReturnValue(true);
    state.catalog.mockResolvedValue([capability('Article')]);
    state.objects.mockResolvedValue(['com.example.Article']);
    state.hasBoundWorkflow.mockResolvedValue(true);
    state.boundWorkflows.mockResolvedValue([]);
    state.manualStarts.mockResolvedValue({
      items: [],
      hasMore: false,
      pageIndex: 1,
    });
  });

  it('实体没有关联流程时隐藏入口，列表不查询流程实例', async () => {
    state.hasBoundWorkflow.mockResolvedValue(false);
    const wrapper = mountEntry();
    await flushPromises();
    expect(state.hasBoundWorkflow).toHaveBeenCalledWith('com.example.Article');
    expect(wrapper.text()).toContain('不支持');
    expect(wrapper.find('button').attributes('disabled')).toBeDefined();
    expect(state.manualStarts).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('存在同名实体时不猜测关联', async () => {
    state.objects.mockResolvedValue(['a.Article', 'b.Article']);
    const wrapper = mountEntry();
    await flushPromises();
    expect(state.hasBoundWorkflow).not.toHaveBeenCalled();
    expect(wrapper.find('button').attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('动态模型按明确实体键和模型详情授权显示流程入口', async () => {
    state.catalog.mockResolvedValue([]);
    state.objects.mockResolvedValue(['data-model:expense']);
    const mountDynamic = (canReadRecord: boolean) =>
      mount(WorkflowCrudEntry, {
        props: {
          config: {
            title: '动态记录',
            apiBase: '/DataModel/expense',
            fields: [],
          },
          stateBusinessType: 'data-model:expense',
          canReadRecord,
        },
        slots: {
          default: ({ canOpen, supported }: any) =>
            h(
              'button',
              { disabled: !canOpen(record) },
              supported ? '业务流程' : '不支持',
            ),
        },
      });
    const allowed = mountDynamic(true);
    await flushPromises();
    expect(allowed.get('button').attributes('disabled')).toBeUndefined();
    const denied = mountDynamic(false);
    await flushPromises();
    expect(denied.get('button').attributes('disabled')).toBeDefined();
    allowed.unmount();
    denied.unmount();
  });

  it.each([
    [1, false, true],
    [1, true, false],
    [2, false, false],
  ] as const)(
    '单据有 %i 个事项、还有下一页 %s 时仅在确定唯一时预选',
    async (count, hasMore, selected) => {
      state.catalog.mockResolvedValue([]);
      state.objects.mockResolvedValue(['data-model:expense']);
      state.manualStarts.mockResolvedValue({
        items: Array.from({ length: count }, (_, i) => ({
          purposeKey: `apply${i}`,
          definitionName: `报销申请${i}`,
          businessType: 'data-model:expense',
          contractVersion: 'task-graph-v5',
        })),
        hasMore,
        pageIndex: 1,
      });
      const wrapper = mount(WorkflowCrudEntry, {
        props: {
          config: { title: '报销', apiBase: '/DataModel/expense', fields: [] },
          stateBusinessType: 'data-model:expense',
          canReadRecord: true,
        },
        slots: {
          default: ({ open }: any) =>
            h('button', { onClick: () => open(record, reload) }, '查看'),
        },
      });
      await flushPromises();
      await wrapper.get('button').trigger('click');
      await flushPromises();
      expect(
        wrapper.findComponent({ name: 'WorkflowBusinessPanel' }).exists(),
      ).toBe(selected);
      expect(reload).not.toHaveBeenCalled();
      wrapper.unmount();
    },
  );

  it('按当前记录一次加载关联流程并使用标签切换', async () => {
    state.catalog.mockResolvedValue([]);
    state.objects.mockResolvedValue(['com.example.Address']);
    state.boundWorkflows.mockResolvedValue([
      {
        businessType: 'com.example.Address',
        contractVersion: 'task-graph-v5',
        purposeKey: 'def1',
        definitionName: '地址审批',
      },
      {
        businessType: 'com.example.Address',
        contractVersion: 'state-graph-v4',
        purposeKey: 'def2',
        definitionName: '地址复核',
      },
    ]);
    const wrapper = mountEntry('/Address');
    await flushPromises();
    expect(state.boundWorkflows).not.toHaveBeenCalled();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(state.boundWorkflows).toHaveBeenCalledOnce();
    expect(state.boundWorkflows).toHaveBeenCalledWith({
      businessId: 'a1',
      tenantId: 'tenant',
      orgId: 'org',
      businessType: 'com.example.Address',
    });
    const tabs = wrapper.findComponent(Tabs);
    expect(tabs.exists()).toBe(true);
    expect(
      wrapper
        .findComponent({ name: 'WorkflowBusinessPanel' })
        .props('contractVersion'),
    ).toBe('task-graph-v5');
    tabs.vm.$emit('update:activeKey', 'def2');
    await flushPromises();
    expect(
      wrapper
        .findComponent({ name: 'WorkflowBusinessPanel' })
        .props('contractVersion'),
    ).toBe('state-graph-v4');
    wrapper.unmount();
  });

  it('关联流程请求失败时显示重试而不是空结果', async () => {
    state.catalog.mockResolvedValue([]);
    state.objects.mockResolvedValue(['com.example.Address']);
    state.boundWorkflows.mockRejectedValue(new Error('网络异常'));
    const wrapper = mountEntry('/Address');
    await flushPromises();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.findComponent(Alert).props('message')).toBe(
      '流程加载失败，请重试',
    );
    expect(wrapper.findComponent(Empty).exists()).toBe(false);
    state.boundWorkflows.mockResolvedValue([]);
    const retry = wrapper
      .findAllComponents(Button)
      .find((button) => button.attributes('data-testid') === 'workflow-retry');
    expect(retry).toBeDefined();
    await retry?.trigger('click');
    await flushPromises();
    expect(state.boundWorkflows).toHaveBeenCalledTimes(2);
    expect(wrapper.findComponent(Empty).props('description')).toBe(
      '暂无可查看的已发布流程',
    );
    wrapper.unmount();
  });

  it('仅有历史权限时仍可加载关联流程，但不能发起', async () => {
    state.catalog.mockResolvedValue([]);
    state.objects.mockResolvedValue(['com.example.Address']);
    state.permission.mockImplementation(
      ([method]: string[]) =>
        !['eligibility', 'manualStarts', 'start'].includes(method ?? ''),
    );
    state.boundWorkflows.mockResolvedValue([
      {
        businessType: 'com.example.Address',
        contractVersion: 'task-graph-v5',
        purposeKey: 'def1',
        definitionName: '地址审批',
      },
    ]);
    const wrapper = mountEntry('/Address');
    await flushPromises();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(state.boundWorkflows).toHaveBeenCalledOnce();
    const panel = wrapper.findComponent({ name: 'WorkflowBusinessPanel' });
    expect(panel.props('showHistory')).toBe(true);
    expect(panel.props('canStart')).toBe(false);
    wrapper.unmount();
  });

  it('目录映射支持专用User/EContract和同名已登记资源，未知资源和专用样例不重复接入', () => {
    const catalog = [
      'Article',
      'ChannelPartner',
      'SupplierPartner',
      'user-state',
      'electronic-contract',
    ].map((type) => capability(type));
    for (const resource of [
      'Article',
      'ChannelPartner',
      'SupplierPartner',
      'User',
      'EContract',
    ]) {
      expect(workflowCrudContracts(`/${resource}`, catalog)).toHaveLength(1);
    }
    expect(workflowCrudContracts('/Tenant', catalog)).toEqual([]);
    expect(
      workflowCrudContracts('/WorkflowRequest', [
        capability('workflow-request'),
      ]),
    ).toEqual([]);
    expect(workflowCrudContracts('/Article/list', catalog)).toEqual([]);
  });

  it('公共CRUD原页保留既有具名扩展并追加业务流程行入口', async () => {
    const wrapper = mount(CrudPage, {
      props: {
        config: {
          apiBase: '/Article',
          title: '资讯',
          fields: [],
          apiService: { retrieve: vi.fn() },
        },
      },
      slots: {
        'row-actions': ({ record }: any) => h('span', `既有操作:${record.id}`),
        'form-field-test': ({ disabled }: any) =>
          h('span', `既有表单:${disabled}`),
      },
    });
    await flushPromises();
    expect(wrapper.text()).toContain('既有操作:a1');
    expect(wrapper.text()).toContain('既有表单:true');
    const trigger = wrapper
      .findAll('button')
      .find((button) => button.text() === '业务流程');
    expect(trigger).toBeDefined();
    if (!trigger) throw new Error('缺少业务流程行操作');
    await trigger.trigger('click');
    await flushPromises();
    expect(
      wrapper
        .findComponent({ name: 'WorkflowBusinessPanel' })
        .props('businessReference').businessId,
    ).toBe('a1');
    wrapper.unmount();
  });

  it('普通主体仅补本人租户，平台主体缺行归属或跨租户引用时隐藏入口', () => {
    expect(
      workflowCrudReference(record, 'id', 'Article', { id: 'redacted-user' }),
    ).toEqual({
      businessId: 'a1',
      businessType: 'Article',
      tenantId: 'tenant',
      orgId: 'org',
    });
    expect(
      workflowCrudReference(
        { id: 'a1', orgId: 'org' },
        'id',
        'Article',
        state.actor,
      ),
    ).toEqual({
      businessId: 'a1',
      businessType: 'Article',
      tenantId: 'tenant',
      orgId: 'org',
    });
    expect(
      workflowCrudReference(
        { ...record, tenantId: 'other' },
        'id',
        'Article',
        state.actor,
      ),
    ).toBeUndefined();
    expect(
      workflowCrudReference({ id: 'a1', orgId: 'org' }, 'id', 'Article', {
        superAdmin: true,
      }),
    ).toBeUndefined();
    expect(
      workflowCrudReference(
        { ...record, orgId: '' },
        'id',
        'Article',
        state.actor,
      ),
    ).toBeUndefined();
  });

  it('按真实行引用打开固定契约面板，操作后刷新原列表，多契约默认最新并可选择', async () => {
    state.catalog.mockResolvedValue([
      capability('Article', 'readonly-1'),
      capability('Article', 'readonly-3'),
    ]);
    const wrapper = mountEntry();
    await flushPromises();
    await wrapper.find('button').trigger('click');
    await flushPromises();
    const panel = wrapper.findComponent({ name: 'WorkflowBusinessPanel' });
    expect(panel.props('businessReference')).toEqual({
      businessId: 'a1',
      businessType: 'Article',
      tenantId: 'tenant',
      orgId: 'org',
      contractVersion: 'readonly-3',
    });
    expect(panel.props('showHistory')).toBe(true);
    panel.vm.$emit('started', {});
    await flushPromises();
    expect(reload).toHaveBeenCalledOnce();
    const selector = wrapper.findComponent(Tabs);
    expect(selector.exists()).toBe(true);
    selector.vm.$emit('update:activeKey', 'readonly-1');
    await flushPromises();
    expect(
      wrapper
        .findComponent({ name: 'WorkflowBusinessPanel' })
        .props('businessReference').contractVersion,
    ).toBe('readonly-1');
    wrapper.unmount();
  });

  it('历史与发起分别消费当前权限；撤权清除已打开的业务面板', async () => {
    state.permission.mockImplementation(
      ([method]: string[]) => method !== 'start' && method !== 'eligibility',
    );
    const wrapper = mountEntry();
    await flushPromises();
    await wrapper.find('button').trigger('click');
    await flushPromises();
    const panel = wrapper.findComponent({ name: 'WorkflowBusinessPanel' });
    expect(panel.props('showHistory')).toBe(true);
    expect(panel.props('showEligibility')).toBe(false);
    expect(panel.props('canStart')).toBe(false);
    state.permission.mockReturnValue(false);
    state.access.accessCodes = ['revoked'];
    await flushPromises();
    expect(
      wrapper.findComponent({ name: 'WorkflowBusinessPanel' }).exists(),
    ).toBe(false);
    expect(wrapper.find('button').attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('未知资源不显示入口；切换主体丢弃迟到的旧目录响应', async () => {
    let resolve!: (value: WorkflowBusinessType[]) => void;
    state.catalog.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const wrapper = mountEntry('/Tenant');
    state.actor.id = 'other-actor';
    state.catalog.mockResolvedValue([]);
    await flushPromises();
    resolve([capability('Tenant')]);
    await flushPromises();
    expect(wrapper.text()).not.toContain('业务流程');
    expect(wrapper.find('button').attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });
});
