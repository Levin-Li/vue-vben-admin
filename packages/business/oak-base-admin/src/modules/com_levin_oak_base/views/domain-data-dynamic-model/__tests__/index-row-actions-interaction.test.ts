/* eslint-disable vue/one-component-per-file -- 局部控件替身只负责触发管理页公开的行操作与弹窗按钮。 */
import type { DataModelDefinition } from '../../../api/data-model-service';

import { flushPromises, shallowMount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import ModelPage from '../index.vue';

const mocks = vi.hoisted(() => ({
  preview: vi.fn(),
  sync: vi.fn(),
  setModelEnabled: vi.fn(),
  deleteModel: vi.fn(),
  getDefinition: vi.fn(),
  saveFields: vi.fn(),
  reload: vi.fn(),
  notifyError: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  routerReplace: vi.fn(),
  invalidateCachedRouteViews: vi.fn(),
  setIsAccessChecked: vi.fn(),
}));

vi.mock('../../../api/data-model-service', () => ({
  dataModelService: {
    preview: mocks.preview,
    sync: mocks.sync,
    setModelEnabled: mocks.setModelEnabled,
    deleteModel: mocks.deleteModel,
    getDefinition: mocks.getDefinition,
    saveFields: mocks.saveFields,
  },
}));
vi.mock('../../api-module', () => ({
  confidentialLevelOptionsLoader: () => Promise.resolve([]),
}));
vi.mock('@levin/admin-framework/framework-commons/app/api', () => ({
  notifyApiErrorOnce: mocks.notifyError,
}));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({
  useRbacAccess: () => ({ hasPermission: () => true }),
}));
vi.mock(
  '@levin/admin-framework/framework-commons/shared/crud-permissions',
  () => ({
    buildApiMethodPermissions: (_service: unknown, method: string) => method,
  }),
);
vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({ userInfo: { id: 'sa', roles: ['R_PLATFORM_SA'] } }),
  useAccessStore: () => ({ setIsAccessChecked: mocks.setIsAccessChecked }),
  useTabbarStore: () => ({
    invalidateCachedRouteViews: mocks.invalidateCachedRouteViews,
  }),
}));
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRouter: () => ({
    currentRoute: { value: { fullPath: '/clob/V1/DomainDataDynamicModel' } },
    replace: mocks.routerReplace,
  }),
}));
vi.mock('../model-metadata', async () => {
  const { ref } = await import('vue');
  return { useModelMetadataContext: () => ref('same-user') };
});
vi.mock('../definition-crud-adapter', () => ({
  definitionCrudConfig: (options: Record<string, unknown>) => options,
}));
vi.mock('ant-design-vue', async (original) => ({
  ...(await original<typeof import('ant-design-vue')>()),
  message: {
    error: mocks.error,
    success: mocks.success,
    warning: mocks.warning,
  },
}));

let status: DataModelDefinition['status'] = 'Draft';

const record = (): DataModelDefinition =>
  ({
    key: 'invoice',
    version: 4,
    status,
    enabled: true,
    syncedVersion: 4,
    fields: [],
  }) as unknown as DataModelDefinition;

const CrudStub = defineComponent({
  props: { config: { type: Object, required: true } },
  setup(props, { expose }) {
    expose({ reload: mocks.reload });
    return () =>
      h(
        'div',
        (
          (
            props.config as {
              rowActions: Array<{
                handler: (row: DataModelDefinition) => unknown;
                label: string;
                visible?: (row: DataModelDefinition) => boolean;
              }>;
            }
          ).rowActions || []
        )
          .filter((action) => !action.visible || action.visible(record()))
          .map((action) =>
            h(
              'button',
              { onClick: () => action.handler(record()) },
              action.label,
            ),
          ),
      );
  },
});

const ModalStub = defineComponent({
  props: {
    open: Boolean,
    title: { type: String, default: '' },
    okButtonProps: { type: Object, default: () => ({}) },
  },
  emits: ['ok'],
  setup(props, { emit, slots }) {
    return () =>
      props.open
        ? h('div', { 'data-modal': props.title }, [
            h(
              'button',
              {
                disabled: Boolean(
                  (props.okButtonProps as { disabled?: boolean }).disabled,
                ),
                onClick: () => emit('ok'),
              },
              '确认弹窗',
            ),
            slots.default?.(),
            slots.footer?.(),
          ])
        : null;
  },
});

function mountPage() {
  return shallowMount(ModelPage, {
    global: {
      stubs: {
        DynamicCrudPage: CrudStub,
        AModal: ModalStub,
        AButton: {
          template: '<button><slot /></button>',
        },
        ASelect: { inheritAttrs: false, render: () => null },
      },
    },
  });
}

async function clickRowAction(
  wrapper: ReturnType<typeof mountPage>,
  label: string,
) {
  const button = wrapper
    .findAll('button')
    .find((item) => item.text() === label);
  if (!button) throw new Error(`找不到行操作：${label}`);
  await button.trigger('click');
  await flushPromises();
}

beforeEach(() => {
  status = 'Draft';
  vi.clearAllMocks();
  mocks.reload.mockResolvedValue(undefined);
  mocks.routerReplace.mockResolvedValue(undefined);
  mocks.invalidateCachedRouteViews.mockResolvedValue(undefined);
});

describe('领域数据动态模型管理页行操作', () => {
  it('仅填显示名称即可新增，自动生成的字段名在再次编辑时保持不变', async () => {
    mocks.getDefinition.mockResolvedValue(record());
    mocks.saveFields.mockResolvedValue({ ...record(), version: 5 });
    const wrapper = mountPage();
    await clickRowAction(wrapper, '字段管理');
    const vm = wrapper.vm as unknown as {
      editField: (index?: number) => void;
      rowDraft: { title: string; key: string; name: string };
      saveFieldRow: () => void;
    };
    vm.editField();
    vm.rowDraft.title = '采购物品';
    const key = vm.rowDraft.key;
    expect(key).toMatch(/^[a-z][a-z0-9_]{0,47}$/);
    vm.saveFieldRow();
    vm.editField(0);
    expect(vm.rowDraft.key).toBe(key);
    vm.saveFieldRow();
    vm.editField();
    vm.rowDraft.title = '采购数量';
    expect(vm.rowDraft.key).not.toBe(key);
    vm.saveFieldRow();
    await clickRowAction(wrapper, '保存草稿');
    await flushPromises();
    expect(mocks.saveFields).toHaveBeenCalledWith(
      expect.objectContaining({
        fields: [
          expect.objectContaining({ key, name: key, title: '采购物品' }),
          expect.objectContaining({ title: '采购数量' }),
        ],
      }),
    );
  });

  it('结构预览有风险时仅显示风险，且不会调用同步接口', async () => {
    mocks.preview.mockResolvedValue({
      definitionVersion: 4,
      fingerprint: 'sha-risk',
      risks: ['删除字段会丢失数据'],
      sql: ['ALTER TABLE invoice DROP COLUMN amount'],
    });
    const wrapper = mountPage();
    await clickRowAction(wrapper, '检查变更');

    expect(mocks.preview).toHaveBeenCalledWith('invoice');
    expect(wrapper.get('details').element.hasAttribute('open')).toBe(false);
    expect(wrapper.get('details').text()).toContain('ALTER TABLE');
    expect(wrapper.get('li').text()).toContain('删除字段会丢失数据');
    const modal = wrapper
      .findAllComponents(ModalStub)
      .find((item) => item.props('title') === '检查变更');
    if (!modal) throw new Error('未打开结构预览弹窗');
    modal.vm.$emit('ok');
    await flushPromises();
    expect(mocks.sync).not.toHaveBeenCalled();
  });

  it('安全预览也不能直接同步绕过审核', async () => {
    mocks.preview.mockResolvedValue({
      definitionVersion: 4,
      fingerprint: 'sha-safe',
      risks: [],
      sql: ['CREATE TABLE invoice'],
    });
    mocks.sync.mockResolvedValue(undefined);
    const wrapper = mountPage();
    await clickRowAction(wrapper, '检查变更');
    await wrapper.find('[data-modal="检查变更"] button').trigger('click');
    await flushPromises();

    expect(mocks.sync).not.toHaveBeenCalled();
    expect(mocks.reload).not.toHaveBeenCalled();
  });

  it('待审核的模型只允许查看内容与审核，不提供修改或启停', () => {
    status = 'Review';
    const wrapper = mountPage();
    const labels = wrapper.findAll('button').map((button) => button.text());
    expect(labels).toContain('审核');
    expect(labels).toContain('页面预览');
    for (const label of [
      '提交审核',
      '启用/禁用',
      '设计',
      '字段管理',
      '删除定义',
    ])
      expect(labels).not.toContain(label);
  });

  it('连续保存字段仍停留编辑并采用服务端返回的新并发版本', async () => {
    mocks.getDefinition.mockResolvedValue(record());
    mocks.saveFields.mockResolvedValue({ ...record(), version: 5 });
    const wrapper = mountPage();
    await clickRowAction(wrapper, '字段管理');
    await clickRowAction(wrapper, '保存草稿');
    expect(wrapper.find('[data-modal="模型字段管理"]').exists()).toBe(true);
    await clickRowAction(wrapper, '保存草稿');
    expect(mocks.saveFields).toHaveBeenLastCalledWith(
      expect.objectContaining({ expectedVersion: 5 }),
    );
  });

  it('启停行操作仅翻转目标状态并刷新列表', async () => {
    mocks.setModelEnabled.mockResolvedValue(undefined);
    const wrapper = mountPage();
    await clickRowAction(wrapper, '启用/禁用');

    expect(mocks.setModelEnabled).toHaveBeenCalledWith('invoice', false);
    expect(mocks.reload).toHaveBeenCalled();
    expect(mocks.success).toHaveBeenCalledWith('模型已禁用');
  });

  it('删除定义失败时保留导航且显示接口错误', async () => {
    const failure = new Error('表内仍有记录');
    mocks.deleteModel.mockRejectedValue(failure);
    const wrapper = mountPage();
    await clickRowAction(wrapper, '删除定义');

    expect(mocks.deleteModel).toHaveBeenCalledWith('invoice', 4);
    expect(mocks.notifyError).toHaveBeenCalledWith(failure);
    expect(mocks.routerReplace).not.toHaveBeenCalled();
    expect(mocks.reload).not.toHaveBeenCalled();
  });

  it('字段保存失败时保持编辑弹窗，提示错误且不刷新列表', async () => {
    const failure = new Error('定义版本冲突');
    mocks.getDefinition.mockResolvedValue(record());
    mocks.saveFields.mockRejectedValue(failure);
    const wrapper = mountPage();
    await clickRowAction(wrapper, '字段管理');
    await clickRowAction(wrapper, '保存草稿');
    await flushPromises();

    expect(mocks.getDefinition).toHaveBeenCalledWith('invoice');
    expect(mocks.saveFields).toHaveBeenCalledWith({
      key: 'invoice',
      expectedVersion: 4,
      fields: [],
      permissionGroups: [],
    });
    expect(mocks.notifyError).toHaveBeenCalledWith(failure);
    expect(wrapper.find('[data-modal="模型字段管理"]').exists()).toBe(true);
    expect(mocks.reload).not.toHaveBeenCalled();
  });
});
