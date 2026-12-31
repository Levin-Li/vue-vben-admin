vi.mock('../../report-center/report-save-simulation',()=>({checkBeforeSave:vi.fn(async()=>true)}));
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, KeepAlive, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Modal, message } from 'ant-design-vue';

const api = vi.hoisted(() => ({ list: vi.fn(), draft: vi.fn(), create: vi.fn(), createBasic: vi.fn(), updateBasic: vi.fn(), save: vi.fn(), submit: vi.fn(),
  approve: vi.fn(), reject: vi.fn(), offline: vi.fn(), online: vi.fn(), history: vi.fn(), restore: vi.fn(), delete: vi.fn(), createLocalCatalog: vi.fn(), updateLocalCatalog: vi.fn(), siteTenantViewAvailable: vi.fn() }));
const permissions = vi.hoisted(() => ({ deleteAllowed: true, metadataPresent: true }));
const listErrors = vi.hoisted(() => [] as Error[]);
const access = reactive({ accessToken: 'one', accessCodes: [] as string[], denied: [] as string[] });
const user = reactive({ userInfo: { id: 'u1' } });
vi.mock('../../../api/report-shared-dataset-service', () => ({ reportSharedDatasetService: api }));
vi.mock('@vben/runtime/stores', () => ({ useAccessStore: () => access, useUserStore: () => user }));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({ useRbacAccess: () => ({ hasPermission: (value: string) =>
  !access.denied.includes(value) && (value !== 'delete' || permissions.deleteAllowed) }) }));
vi.mock('@levin/admin-framework/framework-commons/shared/crud-permissions', () => ({ buildApiMethodPermissions: (_: unknown, name: string) => name === 'delete' && !permissions.metadataPresent ? [] : [name] }));
import Page from '../index.vue';
import { setCurrentGlobalOrgId, setGlobalUserOrgContextEnabled } from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { resetReportTenantView, setReportTenantView } from '../../../api/report-request-service';

const stubs = {
  DynamicCrudPage: defineComponent({
    props: ['config'],
    setup(props, { expose, slots }) {
      let active = true;
      const reload = async () => { try { await props.config.apiService.list({ pageIndex: 1, pageSize: 20 }); } catch (error) { if (active) listErrors.push(error as Error); } };
      onBeforeUnmount(() => { active = false; });
      expose({ reload }); onMounted(() => void reload());
      return () => h('div', [props.config.allowCreate ? h('button', '新增') : null, slots['toolbar-extra']?.({ isListOperationVisible: () => true })]);
    },
  }),
  AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
  AButton: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' },
  AInput: { template: '<input />' }, ATable: { template: '<div><slot /></div>' }, ASpace: { template: '<div><slot /></div>' },
  UserOrgSelector: true,
  ReportDesignEditor: { name: 'ReportDesignEditor', props: ['modelValue', 'allowExternalDataSources', 'externalDatabaseTypes', 'externalSourceProvider', 'externalContextKey'], methods: { openDataset: vi.fn(), isDatasetEditing: () => false }, template: '<div />' },
};
describe('共享数据集管理页面', () => {
  beforeEach(() => {
    setGlobalUserOrgContextEnabled(true);
    vi.clearAllMocks(); listErrors.length = 0; resetReportTenantView(); access.accessToken = 'one'; access.accessCodes = []; access.denied = []; setCurrentGlobalOrgId(undefined); permissions.deleteAllowed = true; permissions.metadataPresent = true;
    api.list.mockResolvedValue({ items: [], totals: 0 });
    api.createLocalCatalog.mockResolvedValue({ sources: [{ id: 'users', title: '用户', fields: [] }], conditionSources: [], relations: [] });
    api.updateLocalCatalog.mockResolvedValue({ sources: [{ id: 'users', title: '用户', fields: [] }], conditionSources: [], relations: [] });
    api.create.mockResolvedValue('new-id');
    api.delete.mockResolvedValue(undefined);
    api.siteTenantViewAvailable.mockResolvedValue(true);
  });
  it('会话失效后历史入口不读取草稿和历史数据', async () => {
    const wrapper = mount(Page, { global: { stubs } });
    try {
      await flushPromises();
      access.accessToken = '';
      const vm = wrapper.vm as unknown as { showHistory: (row: unknown) => Promise<void> };
      await vm.showHistory({ id: 'd1' });
      expect(api.draft).not.toHaveBeenCalled();
      expect(api.history).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); }
  });

  it('标准管理页不提供独立报表视角切换', async () => {
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    expect(wrapper.text()).not.toContain('当前站点租户');
    expect(wrapper.text()).not.toContain('平台公共');
    expect(wrapper.findComponent(stubs.DynamicCrudPage).exists()).toBe(true);
    wrapper.unmount(); resetReportTenantView();
  });
  it('将数据集查询条件交给服务端并保留组织多选', async () => {
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const config = wrapper.findComponent(stubs.DynamicCrudPage).props('config');
    for (const key of ['tenantId', '__tenant']) {
      expect(config.fields.find((field: { key: string }) => field.key === key))
        .toMatchObject({ visibleForPlatformUser: true });
    }
    expect(config.fields.find((field: { key: string }) => field.key === 'orgIdList'))
      .toMatchObject({ type: 'org-tree-select', multiple: true, orgCheckStrictly: true });
    for (const key of ['orgIdList', 'name', 'inDraftReviewStatus', 'publishedOnline'])
      expect(config.fields.find((field: { key: string }) => field.key === key)?.search).toBe(true);
    for (const key of ['id', 'idList', 'definitionVersion', 'publishedVersion', 'submittedDefinitionVersion',
      'creator', 'orderCode', 'enable', 'editable', 'remark'])
      expect(config.fields.find((field: { key: string }) => field.key === key)?.search, key).not.toBe(true);
    expect(config.fields.find((field: { key: string }) => field.key === 'draftReviewStatus')?.search).not.toBe(true);
    expect(config.fields.find((field: { key: string }) => field.key === 'notInDraftReviewStatus')?.search).not.toBe(true);
    expect(config.fields.find((field: { key: string }) => field.key === 'gteCreateTime')?.rangeQueryKey).toBe('betweenCreateTime');
    await config.apiService.list({ pageIndex: 1, pageSize: 20, name: '数据集', draftReviewStatus: 'Published', orgIdList: ['org'] });
    expect(api.list).toHaveBeenLastCalledWith({ pageIndex: 1, pageSize: 20, publishedOnly: false,
      name: '数据集', draftReviewStatus: 'Published', orgIdList: ['org'] }, true);
    wrapper.unmount();
  });
  it('跨页读取遇到短页或重复记录时拒绝返回不完整列表', async () => {
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const config = wrapper.findComponent(stubs.DynamicCrudPage).props('config');
    const first = Array.from({ length: 100 }, (_, i) => ({ id: `dataset-${i}` }));
    api.list.mockResolvedValueOnce({ items: first.slice(0, 99), totals: 101 });
    await expect(config.apiService.list({ pageIndex: 1, pageSize: 101 })).rejects.toThrow('数据集列表已变化');
    api.list.mockResolvedValueOnce({ items: first, totals: 101 }).mockResolvedValueOnce({ items: [first[0]], totals: 101 });
    await expect(config.apiService.list({ pageIndex: 1, pageSize: 101 })).rejects.toThrow('数据集列表已变化');
    api.list.mockResolvedValueOnce({ items: first, totals: 101 }).mockResolvedValueOnce({ items: [{ id: 'dataset-100' }], totals: 101 });
    expect((await config.apiService.list({ pageIndex: 1, pageSize: 101 })).items).toHaveLength(101);
    wrapper.unmount();
  });
  it('导出成功或失败不覆盖当前数据集的租户归属', async () => {
    api.list.mockResolvedValue({ items: [{ id: 'visible', tenantId: 'tenant-a' }], totals: 1 });
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const config = wrapper.findComponent(stubs.DynamicCrudPage).props('config');
    api.list.mockResolvedValueOnce({ items: [{ id: 'exported', tenantId: 'tenant-b' }], totals: 1 });
    await config.apiService.listForExport({ pageIndex: 1, pageSize: 2000 });
    api.draft.mockResolvedValue({ id: 'visible' });
    await config.apiService.retrieve({ id: 'visible' });
    expect(api.draft).toHaveBeenLastCalledWith('visible', 'tenant-a');
    api.list.mockRejectedValueOnce(new Error('导出失败'));
    await expect(config.apiService.listForExport({ pageIndex: 1, pageSize: 2000 })).rejects.toThrow('导出失败');
    await config.apiService.retrieve({ id: 'visible' });
    expect(api.draft).toHaveBeenLastCalledWith('visible', 'tenant-a');
    wrapper.unmount();
  });
  it('大页普通列表仍更新当前数据集租户', async () => {
    api.list.mockResolvedValue({ items: [{ id: 'visible', tenantId: 'tenant-a' }], totals: 1 });
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const config = wrapper.findComponent(stubs.DynamicCrudPage).props('config');
    await config.apiService.list({ pageIndex: 1, pageSize: 500 });
    api.draft.mockResolvedValue({ id: 'visible' });
    await config.apiService.retrieve({ id: 'visible' });
    expect(api.draft).toHaveBeenLastCalledWith('visible', 'tenant-a');
    wrapper.unmount();
  });
  it('列表刷新后迟到的导出不能覆盖新的租户归属', async () => {
    api.list.mockResolvedValue({ items: [], totals: 0 });
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const config = wrapper.findComponent(stubs.DynamicCrudPage).props('config');
    let finish!: (value: unknown) => void;
    api.list.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce({ items: [{ id: 'visible', tenantId: 'tenant-new' }], totals: 1 });
    const exporting = config.apiService.listForExport({ pageIndex: 1, pageSize: 2000 });
    await config.apiService.list({ pageIndex: 1, pageSize: 20 });
    finish({ items: [{ id: 'visible', tenantId: 'tenant-old' }], totals: 1 });
    await expect(exporting).rejects.toThrow('数据集列表已变化');
    api.draft.mockResolvedValue({ id: 'visible' });
    await config.apiService.retrieve({ id: 'visible' });
    expect(api.draft).toHaveBeenLastCalledWith('visible', 'tenant-new');
    wrapper.unmount();
  });
  it('新增记录不在当前页时只提示一次，导出不消耗提示', async () => {
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const config = wrapper.findComponent(stubs.DynamicCrudPage).props('config');
    const warning = vi.spyOn(message, 'warning').mockImplementation(() => ({}) as any);
    try {
      api.createBasic.mockResolvedValueOnce('new-id');
      api.list.mockResolvedValue({ items: [], totals: 0 });
      await config.apiService.create({ name: '新数据集' });
      await config.apiService.listForExport({});
      expect(warning).not.toHaveBeenCalled();
      await config.apiService.list({});
      await config.apiService.list({});
      expect(warning).toHaveBeenCalledOnce();
      expect(warning).toHaveBeenCalledWith(expect.stringContaining('按名称查询'));
    } finally { warning.mockRestore(); wrapper.unmount(); }
  });
  it('基本信息使用公共 CRUD 并传递租户、组织和版本', async () => {
    api.createBasic.mockResolvedValue('new-id'); api.updateBasic.mockResolvedValue(undefined);
    api.draft.mockResolvedValue({ id: 'd1', optimisticLock: 2, definitionVersion: 3 });
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const config = wrapper.findComponent(stubs.DynamicCrudPage).props('config');
    expect(config.allowCreate).toBe(true); expect(config.allowEdit).toBe(true); expect(config.allowRetrieve).toBe(true);
    expect(config.briefFields.create).toEqual(['tenantId', 'orgId']);
    expect(config.followCreatedTenant).toBe(true);
    api.createBasic.mockResolvedValueOnce('');
    await expect(config.apiService.create({ name: '数据集' })).rejects.toThrow('未能确认');
    await expect(config.apiService.create({ name: '数据集', tenantId: 'tenant', orgId: 'org' })).resolves.toBe('new-id');
    expect(api.createBasic).toHaveBeenCalledWith({ name: '数据集', tenantId: 'tenant', orgId: 'org' });
    await config.apiService.update({ id: 'd1', name: '新名称', optimisticLock: 2, definitionVersion: 3, tenantId: 'tenant' });
    expect(api.updateBasic).toHaveBeenCalledWith({ id: 'd1', name: '新名称', expectedLock: 2, expectedDefinitionVersion: 3, tenantId: 'tenant' });
    api.updateBasic.mockClear(); api.draft.mockResolvedValue({ id: 'd1', optimisticLock: 3, definitionVersion: 4 });
    await expect(config.apiService.update({ id: 'd1', name: '过期修改', optimisticLock: 2, tenantId: 'tenant' })).rejects.toThrow('数据集已被修改');
    expect(api.updateBasic).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('身份变化后旧能力响应不能重新开放站点视角', async () => {
    let finish!: (value: boolean) => void;
    api.siteTenantViewAvailable.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    api.siteTenantViewAvailable.mockResolvedValue(false);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    access.accessToken = 'different-user'; await flushPromises();
    finish(true); await flushPromises();
    expect(wrapper.text()).not.toContain('当前站点租户');
    wrapper.unmount();
  });
  it('缓存页离开时清除旧范围，返回时重新获取权限与列表', async () => {
    const visible = ref(true);
    const other = defineComponent({ render: () => h('div', '其他页面') });
    expect(setReportTenantView(true, true)).toBe(true);
    api.list.mockResolvedValueOnce({ items: [{ id: 'old', name: '旧范围' }], totals: 1 });
    const host = defineComponent({ render: () => h(KeepAlive, null, { default: () => visible.value ? h(Page) : h(other) }) });
    const wrapper = mount(host, { global: { stubs } }); await flushPromises();
    const vm = wrapper.findComponent(Page).vm as unknown as { rows: unknown[] };
    expect(vm.rows).toHaveLength(1);
    visible.value = false; await flushPromises();
    expect(vm.rows).toHaveLength(0);
    expect(wrapper.text()).not.toContain('当前站点租户视角可查看');
    api.siteTenantViewAvailable.mockResolvedValue(false);
    api.list.mockRejectedValue(new Error('权限已撤销'));
    visible.value = true; await flushPromises();
    expect(vm.rows).toHaveLength(0);
    expect(wrapper.text()).not.toContain('当前站点租户');
    expect(wrapper.text()).not.toContain('新增');
    expect(api.siteTenantViewAvailable.mock.calls.length).toBeGreaterThanOrEqual(2);
    access.accessToken = 'new-public-user'; await flushPromises();
    expect(wrapper.text()).toContain('新增');
    wrapper.unmount();
  });
  it('缓存页离开后丢弃迟到的列表与能力响应', async () => {
    const visible = ref(true);
    const other = defineComponent({ render: () => h('div', '其他页面') });
    let finishList!: (value: unknown) => void; let finishCapability!: (value: boolean) => void;
    api.list.mockReturnValueOnce(new Promise((resolve) => { finishList = resolve; }));
    api.siteTenantViewAvailable.mockReturnValueOnce(new Promise((resolve) => { finishCapability = resolve; }));
    const host = defineComponent({ render: () => h(KeepAlive, null, { default: () => visible.value ? h(Page) : h(other) }) });
    const wrapper = mount(host, { global: { stubs } }); await flushPromises();
    const vm = wrapper.findComponent(Page).vm as unknown as { rows: unknown[] };
    visible.value = false; await flushPromises();
    finishList({ items: [{ id: 'old', name: '旧范围' }], totals: 1 }); finishCapability(true); await flushPromises();
    expect(vm.rows).toHaveLength(0);
    api.siteTenantViewAvailable.mockResolvedValue(false);
    visible.value = true; await flushPromises();
    expect(vm.rows).toHaveLength(0); expect(wrapper.text()).not.toContain('当前站点租户');
    wrapper.unmount();
  });
  it('普通公共视角下列表不可用时仍保留单独授权的创建能力', async () => {
    api.siteTenantViewAvailable.mockResolvedValue(false);
    api.list.mockRejectedValueOnce(new Error('没有列表权限'));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    expect(wrapper.text()).toContain('新增');
    wrapper.unmount();
  });
  it('缓存期间主动切回公共视角后，旧站点阻断不影响独立创建权限', async () => {
    expect(setReportTenantView(true, true)).toBe(true);
    const visible = ref(true); const other = defineComponent({ render: () => h('div', '其他页面') });
    const host = defineComponent({ render: () => h(KeepAlive, null, { default: () => visible.value ? h(Page) : h(other) }) });
    const wrapper = mount(host, { global: { stubs } }); await flushPromises();
    visible.value = false; await flushPromises();
    expect(setReportTenantView(false, true)).toBe(true);
    api.list.mockRejectedValue(new Error('没有列表权限'));
    visible.value = true; await flushPromises();
    expect(wrapper.text()).toContain('新增');
    wrapper.unmount();
  });
  it('公共列表接收当前错误并忽略离开后的迟到错误', async () => {
    let fail!: (reason: Error) => void;
    api.list.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject; }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    access.accessToken = 'new-user'; await flushPromises();
    fail(new Error('旧请求失败')); await flushPromises();
    expect(listErrors).toHaveLength(0);
    api.list.mockRejectedValueOnce(new Error('当前请求失败'));
    const vm = wrapper.vm as unknown as { crudConfig: { apiService: { list: (params: unknown) => Promise<unknown> } } };
    await expect(vm.crudConfig.apiService.list({ pageIndex: 1, pageSize: 20 })).rejects.toThrow('当前请求失败');
    wrapper.unmount();
  });
  it('范围切换后丢弃迟到的保存成功和失败', async () => {
    const draft = { id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 1,
      supportEvents: ['编辑'], definition: { id: 'dataset1', root: 'users', relations: [],
        fields: [{ source: 'users', name: 'name', aggregation: 'NONE' }], filters: [] } };
    api.draft.mockResolvedValue(draft);
    const errors = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
    const success = vi.spyOn(message, 'success').mockImplementation(() => undefined as never);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { openDesign: (row: unknown) => Promise<void>; saveDraft: () => Promise<void>; selected: unknown };
    await vm.openDesign({ id: 'd1' }); await flushPromises();
    let finish!: () => void;
    api.save.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const pending = vm.saveDraft(); await flushPromises(); setCurrentGlobalOrgId('new-org'); finish(); await pending; await flushPromises();
    expect(api.draft).toHaveBeenCalledTimes(1); expect(vm.selected).toBeUndefined(); expect(success).not.toHaveBeenCalled();
    await vm.openDesign({ id: 'd1' }); await flushPromises();
    let reject!: (reason: Error) => void;
    api.save.mockReturnValueOnce(new Promise<void>((_resolve, fail) => { reject = fail; }));
    const failing = vm.saveDraft(); await flushPromises(); setCurrentGlobalOrgId('newer-org'); reject(new Error('late')); await failing; await flushPromises();
    expect(errors).not.toHaveBeenCalled(); wrapper.unmount(); errors.mockRestore(); success.mockRestore();
  });
  it('关闭编辑或选择其他草稿后不应用迟到的保存结果', async () => {
    const draft = { id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 1,
      supportEvents: ['编辑'], definition: { id: 'dataset1', root: 'users', relations: [],
        fields: [{ source: 'users', name: 'name', aggregation: 'NONE' }], filters: [] } };
    api.draft.mockImplementation(async (id: string) => id === 'd1' ? draft : { ...draft, id, name: '另一个' });
    const success = vi.spyOn(message, 'success').mockImplementation(() => undefined as never);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { openDesign: (row: unknown) => Promise<void>; detail: (row: unknown) => Promise<void>;
      saveDraft: () => Promise<void>; closeEditor: () => void; selected: { id: string } };
    await vm.openDesign({ id: 'd1' }); await flushPromises();
    let finish!: () => void; api.save.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const closed = vm.saveDraft(); await flushPromises(); vm.closeEditor(); finish(); await closed;
    expect(api.draft).toHaveBeenCalledTimes(1); expect(success).not.toHaveBeenCalled();
    await vm.openDesign({ id: 'd1' }); await flushPromises();
    api.save.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const switched = vm.saveDraft(); await flushPromises(); await vm.detail({ id: 'd2' }); finish(); await switched;
    expect(vm.selected.id).toBe('d2'); expect(success).not.toHaveBeenCalled();
    wrapper.unmount(); success.mockRestore();
  });
  it('数据集设计弹窗等待外部目录结束后再允许保存', async () => {
    const draft = { id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 2,
      supportEvents: ['编辑'], definition: { id: 'dataset1', root: 'users', relations: [],
        fields: [{ source: 'users', name: 'name', aggregation: 'NONE' }], filters: [] } };
    api.draft.mockResolvedValue(draft);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { openDesign: (row: unknown) => Promise<void>; saveDraft: () => Promise<void> };
    await vm.openDesign(draft); await flushPromises();
    const editor = wrapper.getComponent(stubs.ReportDesignEditor);
    editor.vm.$emit('external-loading', true);
    await vm.saveDraft(); expect(api.save).not.toHaveBeenCalled();
    editor.vm.$emit('external-loading', false);
    await vm.saveDraft(); expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'd1', expectedDefinitionVersion: 2 }));
    wrapper.unmount();
  });
  it('编辑草稿缺少展示字段时不提交，并在权限变化时关闭编辑器', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 1,
      supportEvents: ['编辑'], definition: { id: 'dataset1', root: 'users', relations: [], fields: [], filters: [] } });
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { openDesign: (row: unknown) => Promise<void>; saveDraft: () => Promise<void>; editing: boolean; editDesign: unknown };
    await vm.openDesign({ id: 'd1' }); await flushPromises();
    expect(vm.editing).toBe(true);
    await vm.saveDraft(); expect(api.save).not.toHaveBeenCalled();
    access.accessCodes = ['changed']; await flushPromises();
    expect(vm.editing).toBe(false); expect(vm.editDesign).toBeUndefined();
    wrapper.unmount();
  });
  it('编辑目录缺少可用 PostgreSQL 能力时不开放外部来源', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 1,
      supportEvents: ['编辑'], definition: { id: 'dataset1', root: 'users', relations: [], fields: [], filters: [] } });
    for (const capability of [{}, { sharedExternalAvailable: false, sharedExternalTypes: ['PostgreSQL'] },
      { sharedExternalAvailable: true, sharedExternalTypes: ['MySQL'] },
      { sharedExternalAvailable: true, sharedExternalTypes: 'PostgreSQL' }]) {
      api.updateLocalCatalog.mockResolvedValue({ sources: [{ id: 'users', title: '用户', fields: [] }], conditionSources: [], relations: [], ...capability });
      const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
      await (wrapper.vm as unknown as { openDesign: (row: unknown) => Promise<void> }).openDesign({ id: 'd1' }); await flushPromises();
      expect(wrapper.findComponent({ name: 'ReportDesignEditor' }).props('allowExternalDataSources')).toBe(false);
      wrapper.unmount();
    }
  });
  it('条件目录缺失时不打开编辑器，避免丢弃既有条件', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 1,
      supportEvents: ['编辑'], definition: { id: 'dataset1', root: 'users', relations: [], fields: [], filters: [] } });
    api.updateLocalCatalog.mockResolvedValue({ sources: [{ id: 'users', title: '用户', fields: [] }], relations: [] });
    const error = vi.spyOn(message, 'error').mockImplementation(() => undefined as any);
    const wrapper = mount(Page, { global: { stubs } });
    await flushPromises();
    await (wrapper.vm as unknown as { openDesign: (row: unknown) => Promise<void> }).openDesign({ id: 'd1' });
    await flushPromises();
    expect(wrapper.findComponent({ name: 'ReportDesignEditor' }).exists()).toBe(false);
    expect(error).toHaveBeenCalledWith('无法打开数据集编辑器');
    error.mockRestore();
    wrapper.unmount();
  });
  it('切换组织后丢弃迟到的编辑目录', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 1,
      supportEvents: ['编辑'], definition: { id: 'dataset1', root: 'users', relations: [], fields: [], filters: [] } });
    let finish!: (value: unknown) => void;
    api.updateLocalCatalog.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { openDesign: (row: unknown) => Promise<void>; editing: boolean };
    const pending = vm.openDesign({ id: 'd1' }); await flushPromises(); setCurrentGlobalOrgId('changed-org');
    finish({ sources: [{ id: 'users' }], relations: [] }); await pending; await flushPromises();
    expect(vm.editing).toBe(false); wrapper.unmount();
  });
  it('编辑使用修改用途的能力和目录权限，撤权期间的迟到响应不能打开编辑器', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 1, supportEvents: ['编辑'],
      definition: { id: 'dataset1', root: 'users', relations: [], fields: [], filters: [] } });
    api.updateLocalCatalog.mockResolvedValue({ sources: [{ id: 'users', title: '用户', fields: [] }], conditionSources: [], relations: [],
      sharedExternalAvailable: true, sharedExternalTypes: ['PostgreSQL'] });
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; editDraft: (draft: unknown) => Promise<void>; selected: unknown; editing: boolean };
    await vm.detail({ id: 'd1' }); await vm.editDraft(vm.selected); await flushPromises();
    expect(api.updateLocalCatalog).toHaveBeenCalled(); expect(api.createLocalCatalog).not.toHaveBeenCalled();
    const editor = wrapper.findComponent({ name: 'ReportDesignEditor' });
    expect(editor.props('allowExternalDataSources')).toBe(true);
    access.denied = ['updateDesignSources']; await flushPromises();
    expect(editor.props('allowExternalDataSources')).toBe(false);
    wrapper.unmount();

    access.denied = [];
    let finish!: (value: unknown) => void;
    api.updateLocalCatalog.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const pendingWrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const pendingVm = pendingWrapper.vm as unknown as typeof vm;
    await pendingVm.detail({ id: 'd1' }); const pending = pendingVm.editDraft(pendingVm.selected);
    access.denied = ['save']; finish({ sources: [{ id: 'users' }], relations: [], sharedExternalAvailable: true, sharedExternalTypes: ['PostgreSQL'] });
    await pending; await flushPromises();
    expect(pendingVm.editing).toBe(false);
    pendingWrapper.unmount();
  });
  it('先点流程再点设计，迟到的旧详情不能让新设计写入其他租户', async () => {
    let finish!: (value: unknown) => void;
    const latest = { id: 'new', tenantId: 'tenant-b', name: '新数据集', optimisticLock: 7, definitionVersion: 9,
      definition: { id: 'dataset1', root: 'users', fields: [{ source: 'users', name: 'name', aggregation: 'NONE' }], relations: [], filters: [] } };
    api.draft.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockResolvedValue(latest);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; openDesign: (row: unknown) => Promise<void>;
      saveDraft: () => Promise<void>; editing: boolean; selected: { id: string } };
    const old = vm.detail({ id: 'old', tenantId: 'tenant-a' });
    await vm.openDesign(latest);
    finish({ ...latest, id: 'old', tenantId: 'tenant-a', name: '旧数据集', optimisticLock: 1 }); await old;
    expect(vm.editing).toBe(true);
    expect(vm.selected.id).toBe('new');
    await vm.saveDraft();
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'new', tenantId: 'tenant-b',
      expectedLock: 7, expectedDefinitionVersion: 9, name: '新数据集' }));
    wrapper.unmount();
  });
  it('设计请求晚于历史或流程返回时忽略旧草稿和旧错误', async () => {
    const latest = { id: 'new', name: '新记录', optimisticLock: 2, definitionVersion: 3, supportEvents: ['删除'] };
    api.history.mockResolvedValue([{ revision: 3 }]);
    const errors = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; openDesign: (row: unknown) => Promise<void>;
      showHistory: (row: unknown) => Promise<void>; selected: { id: string }; historyOpen: boolean; editing: boolean };
    try {
      let finish!: (value: unknown) => void;
      api.draft.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockResolvedValue(latest);
      const old = vm.openDesign({ id: 'old' }); await vm.showHistory(latest);
      finish({ ...latest, id: 'old' }); await old;
      expect(vm.selected.id).toBe('new'); expect(vm.historyOpen).toBe(true); expect(vm.editing).toBe(false);
      expect(api.updateLocalCatalog).not.toHaveBeenCalled();
      let fail!: (reason: Error) => void;
      api.draft.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject; }));
      const pending = vm.openDesign({ id: 'old' }); await vm.detail(latest);
      fail(new Error('旧请求')); await pending;
      expect(vm.historyOpen).toBe(false); expect(errors).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); errors.mockRestore(); }
  });
  it('选择另一租户时立即废弃删除确认，拒绝与列表归属不符的详情', async () => {
    const old = { id: 'd1', tenantId: 'a', optimisticLock: 1, definitionVersion: 1, supportEvents: ['删除'] };
    let finish!: (value: unknown) => void;
    api.draft.mockResolvedValueOnce(old).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const errors = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; confirmDelete: (row: unknown) => void;
      selected: { id: string }; openDesign: (row: unknown) => Promise<void> };
    try {
      await vm.detail(old);
      vm.confirmDelete(vm.selected);
      const pending = vm.openDesign({ id: 'd2', tenantId: 'b' });
      await confirm.mock.calls[0]![0].onOk?.(() => {});
      expect(api.delete).not.toHaveBeenCalled();
      finish({ ...old, id: 'd2' }); await pending;
      expect(vm.selected.id).toBe('d1');
      expect(errors).toHaveBeenCalledWith('读取数据集失败');
      expect(api.updateLocalCatalog).not.toHaveBeenCalled();
    } finally { confirm.mockRestore(); errors.mockRestore(); wrapper.unmount(); }
  });
  it('删除需服务端事件和权限，确认后只提交可信版本', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: ['删除'], definition: {} });
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; confirmDelete: (draft: unknown) => void; selected: unknown };
    await vm.detail({ id: 'd1' }); vm.confirmDelete(vm.selected);
    expect(confirm).toHaveBeenCalledTimes(1);
    await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(api.delete).toHaveBeenCalledWith({ id: 'd1', expectedLock: 4, expectedDefinitionVersion: 7 });
    expect(vm.selected).toBeUndefined();
    confirm.mockRestore(); wrapper.unmount();
  });
  it.each([false, true])('删除目标租户数据集时携带同一归属及版本，平台用户 %s', async (platformUser) => {
    Object.assign(user.userInfo, { platformUser });
    api.draft.mockResolvedValue({ id: 'd1', tenantId: 'tenant-1', name: '数据集', optimisticLock: 4, definitionVersion: 7, supportEvents: ['删除'], definition: {} });
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    try {
      const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; confirmDelete: (draft: unknown) => void; selected: unknown };
      await vm.detail({ id: 'd1', tenantId: 'tenant-1' }); vm.confirmDelete(vm.selected);
      expect(confirm.mock.calls[0]![0].title).toBe('删除数据集“数据集”？');
      const text = String(confirm.mock.calls[0]![0].content);
      expect(text).toContain('定义版本：7。');
      expect(text.includes('所属租户：tenant-1。')).toBe(platformUser);
      expect(api.delete).not.toHaveBeenCalled();
      await confirm.mock.calls[0]![0].onOk?.(() => {});
      expect(api.delete).toHaveBeenCalledWith({ id: 'd1', tenantId: 'tenant-1', expectedLock: 4, expectedDefinitionVersion: 7 });
    } finally { confirm.mockRestore(); wrapper.unmount(); Reflect.deleteProperty(user.userInfo, 'platformUser'); }
  });
  it('未开放事件或无权限不展示删除，重复确认只发送一次', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: [], definition: {} });
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; confirmDelete: (draft: unknown) => void; selected: any };
    await vm.detail({ id: 'd1' }); await flushPromises();
    expect(wrapper.text()).not.toContain('删除数据集'); vm.confirmDelete(vm.selected); expect(confirm).not.toHaveBeenCalled();
    vm.selected.supportEvents = ['删除']; permissions.deleteAllowed = false; vm.confirmDelete(vm.selected); expect(confirm).not.toHaveBeenCalled();
    permissions.deleteAllowed = true; let finish!: () => void;
    api.delete.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    vm.confirmDelete(vm.selected); const onOk = confirm.mock.calls[0]![0].onOk!;
    const first = onOk(() => {}); const second = onOk(() => {});
    expect(api.delete).toHaveBeenCalledTimes(1); finish(); await first; await second;
    confirm.mockRestore(); wrapper.unmount();
  });
  it('删除权限元数据缺失时不展示或执行删除', async () => {
    permissions.metadataPresent = false;
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: ['删除'], definition: {} });
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; confirmDelete: (draft: unknown) => void; selected: unknown };
    await vm.detail({ id: 'd1' }); await flushPromises();
    expect(wrapper.text()).not.toContain('删除数据集'); vm.confirmDelete(vm.selected); expect(confirm).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled(); confirm.mockRestore(); wrapper.unmount();
  });
  it('确认期间撤权或切换组织不得删除旧对象', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: ['删除'], definition: {} });
    const destroy = vi.fn();
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; confirmDelete: (draft: unknown) => void; selected: unknown };
    await vm.detail({ id: 'd1' }); vm.confirmDelete(vm.selected);
    permissions.deleteAllowed = false; await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(api.delete).not.toHaveBeenCalled();
    permissions.deleteAllowed = true; vm.confirmDelete(vm.selected); destroy.mockClear(); setCurrentGlobalOrgId('other-org');
    expect(destroy).toHaveBeenCalledTimes(1);
    await confirm.mock.calls[1]![0].onOk?.(() => {});
    expect(api.delete).not.toHaveBeenCalled();
    confirm.mockRestore(); wrapper.unmount();
  });
  it('删除冲突保留详情并显示安全提示，迟到响应不污染新范围', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: ['删除'], definition: {} });
    const failure = { response: { data: { msg: '共享数据集已被报表使用，不能删除', detailMsg: 'secret' } } };
    api.delete.mockRejectedValueOnce(failure);
    const error = vi.spyOn(message, 'error').mockImplementation(() => ({}) as any);
    const success = vi.spyOn(message, 'success').mockImplementation(() => ({}) as any);
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; confirmDelete: (draft: unknown) => void; selected: unknown };
    await vm.detail({ id: 'd1' }); vm.confirmDelete(vm.selected); await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(vm.selected).toBeTruthy(); expect(JSON.stringify(error.mock.calls)).toContain('数据集已被报表使用');
    expect(JSON.stringify(error.mock.calls)).not.toContain('secret');
    let finish!: () => void; api.delete.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    vm.confirmDelete(vm.selected); const pending = confirm.mock.calls[1]![0].onOk?.(() => {});
    setCurrentGlobalOrgId('another-org'); finish(); await pending;
    expect(success).not.toHaveBeenCalled();
    error.mockRestore(); success.mockRestore(); confirm.mockRestore(); wrapper.unmount();
  });
  it('重新打开同一版本的详情后，旧删除结果不能关闭新详情', async () => {
    api.draft.mockImplementation(async () => ({ id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: ['删除'], definition: {} }));
    let finish!: () => void; api.delete.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const success = vi.spyOn(message, 'success').mockImplementation(() => ({}) as any);
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; confirmDelete: (draft: unknown) => void; selected: unknown };
    await vm.detail({ id: 'd1' }); vm.confirmDelete(vm.selected);
    const pending = confirm.mock.calls[0]![0].onOk?.(() => {});
    vm.selected = undefined; await vm.detail({ id: 'd1' }); finish(); await pending;
    expect(vm.selected).toBeTruthy(); expect(success).not.toHaveBeenCalled();
    success.mockRestore(); confirm.mockRestore(); wrapper.unmount();
  });
  it('站点删除依赖服务端事件，切换视角后旧确认失效', async () => {
    expect(setReportTenantView(true, true)).toBe(true);
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: ['删除'], definition: {} });
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; confirmDelete: (draft: unknown) => void; selected: unknown };
    await vm.detail({ id: 'd1' }); await flushPromises(); expect(wrapper.text()).toContain('删除数据集');
    vm.confirmDelete(vm.selected); resetReportTenantView(); await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(api.delete).not.toHaveBeenCalled(); confirm.mockRestore(); wrapper.unmount();
  });
  it('站点视角查看共享草稿并可新建租户共享草稿', async () => {
    expect(setReportTenantView(true, true)).toBe(true);
    const wrapper = mount(Page, { global: { stubs: { ...stubs, AAlert: { props: ['message'], template: '<div>{{ message }}</div>' } } } });
    await flushPromises();
    expect(wrapper.text()).not.toContain('当前站点租户视角');
    expect(api.list).toHaveBeenCalledWith({ pageIndex: 1, pageSize: 20, publishedOnly: false }, true);
    expect(wrapper.text()).toContain('新增');
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; showHistory: (row: unknown) => Promise<void> };
    api.draft.mockResolvedValue({ id: 'd1', name: '只读样本', optimisticLock: 1, definitionVersion: 1, supportEvents: [], definition: { fields: [{ name: 'name', title: '用户名称', aggregation: 'NONE' }], filters: [] } });
    await vm.detail({ id: 'd1' }); await flushPromises();
    expect(api.draft).toHaveBeenCalledWith('d1', undefined); expect(wrapper.text()).toContain('只读样本');
    expect(wrapper.text()).toContain('用户名称'); expect(wrapper.text()).toContain('筛选条件：0 条');
    expect(wrapper.text()).not.toContain('编辑草稿');
    await vm.showHistory({ id: 'd1' }); expect(api.history).not.toHaveBeenCalled();
    wrapper.unmount(); resetReportTenantView();
  });
  it('组织变更后丢弃旧范围列表响应', async () => {
    let finish!: (value: unknown) => void;
    api.list.mockReset().mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockResolvedValue({ items: [], totals: 0 });
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    setCurrentGlobalOrgId('other-org'); await flushPromises();
    finish({ items: [{ id: 'old', name: '旧组织数据集' }], totals: 1 }); await flushPromises();
    expect((wrapper.vm as unknown as { rows: unknown[] }).rows).toEqual([]);
    wrapper.unmount();
  });
  it('可以编辑已加载的响应式数据集草稿', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 1, supportEvents: ['编辑'],
      definition: { id: 'dataset1', root: 'users', relations: [], fields: [{ source: 'users', name: 'name', aggregation: 'NONE' }], filters: [] } });
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; editDraft: (draft: unknown) => Promise<void>; selected: unknown; editing: boolean };
    await vm.detail({ id: 'd1' }); await vm.editDraft(vm.selected);
    expect(api.updateLocalCatalog).toHaveBeenCalled(); expect(api.createLocalCatalog).not.toHaveBeenCalled();
    expect(vm.editing).toBe(true);
    wrapper.unmount();
  });
  it('站点编辑只接受服务端返回的编辑动作并保留版本', async () => {
    expect(setReportTenantView(true, true)).toBe(true);
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 1, supportEvents: ['编辑'],
      definition: { id: 'dataset1', root: 'users', relations: [], fields: [{ source: 'users', name: 'name', aggregation: 'NONE' }], filters: [] } });
    api.save.mockResolvedValue(undefined);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; editDraft: (draft: unknown) => Promise<void>; saveDraft: () => Promise<void>; selected: unknown; editing: boolean; editName: string };
    await vm.detail({ id: 'd1' }); await vm.editDraft(vm.selected);
    expect(vm.editing).toBe(true); vm.editName = '已修改'; await vm.saveDraft();
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'd1', expectedLock: 1, expectedDefinitionVersion: 1, name: '已修改' }));
    wrapper.unmount(); resetReportTenantView();
  });
  it('流程提交的迟到成功和失败不会影响新选中记录', async () => {
    const draft = { id: 'd1', name: '原草稿', optimisticLock: 1, definitionVersion: 1, supportEvents: ['提交审核'] };
    api.draft.mockImplementation(async (id: string) => id === 'd1' ? draft : { ...draft, id, name: '新草稿' });
    const errors = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
    const success = vi.spyOn(message, 'success').mockImplementation(() => undefined as never);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; run: (action: string, draft: unknown) => Promise<void>; selected: { id: string } };
    await vm.detail({ id: 'd1' }); let finish!: () => void;
    api.submit.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const pending = vm.run('submit', vm.selected); await vm.detail({ id: 'd2' }); finish(); await pending;
    expect(vm.selected.id).toBe('d2'); expect(api.draft).toHaveBeenCalledTimes(2); expect(success).not.toHaveBeenCalled();
    await vm.detail({ id: 'd1' }); let reject!: (reason: Error) => void;
    api.submit.mockReturnValueOnce(new Promise<void>((_resolve, fail) => { reject = fail; }));
    const failing = vm.run('submit', vm.selected); setCurrentGlobalOrgId('other-org'); reject(new Error('late')); await failing;
    expect(errors).not.toHaveBeenCalled(); wrapper.unmount(); errors.mockRestore(); success.mockRestore();
  });
  it('关闭再重开同一草稿后旧流程确认不得操作', async () => {
    const draft = { id: 'd1', name: '共享', optimisticLock: 1, definitionVersion: 1, supportEvents: ['审核通过'] };
    api.draft.mockImplementation(async () => ({ ...draft }));
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; confirmAction: (action: string, draft: unknown, title: string) => void; selected: unknown };
    await vm.detail({ id: 'd1' }); vm.confirmAction('approve', vm.selected, '确认');
    await vm.detail({ id: 'd1' }); await confirm.mock.calls[0]![0].onOk?.(() => {});
    expect(api.approve).not.toHaveBeenCalled(); wrapper.unmount(); confirm.mockRestore();
  });
  it('站点审核仅发送服务端返回的动作', async () => {
    expect(setReportTenantView(true, true)).toBe(true);
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 2, definitionVersion: 3, supportEvents: ['提交审核'],
      definition: { id: 'dataset1', root: 'users', relations: [], fields: [], filters: [] } });
    api.submit.mockResolvedValue(undefined);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; run: (action: string, draft: unknown) => Promise<void>; selected: unknown };
    await vm.detail({ id: 'd1' }); await vm.run('approve', vm.selected); expect(api.approve).not.toHaveBeenCalled();
    await vm.run('submit', vm.selected);
    expect(api.submit).toHaveBeenCalledWith(expect.objectContaining({ id: 'd1', expectedLock: 2, expectedDefinitionVersion: 3 }));
    wrapper.unmount(); resetReportTenantView();
  });
  it('站点上下线和历史恢复依赖服务端返回的动作', async () => {
    expect(setReportTenantView(true, true)).toBe(true);
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 2, definitionVersion: 3,
      supportEvents: ['下线', '查看历史', '恢复历史'], definition: { id: 'dataset1', root: 'users', relations: [], fields: [], filters: [] } });
    api.offline.mockResolvedValue(undefined); api.history.mockResolvedValue([{ revision: 1 }]); api.restore.mockResolvedValue(undefined);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; run: (action: string, draft: unknown) => Promise<void>; showHistory: (row: unknown) => Promise<void>; restore: (revision: number) => Promise<void>; selected: unknown };
    await vm.detail({ id: 'd1' }); await vm.run('online', vm.selected); expect(api.online).not.toHaveBeenCalled();
    await vm.run('offline', vm.selected); expect(api.offline).toHaveBeenCalled();
    await vm.showHistory(vm.selected); expect(api.history).toHaveBeenCalledWith('d1', undefined);
    await vm.restore(1); expect(api.restore).toHaveBeenCalledWith(expect.objectContaining({ id: 'd1', historyRevision: 1 }));
    wrapper.unmount(); resetReportTenantView();
  });
  it('切换记录后不展示迟到历史，也不应用迟到恢复结果', async () => {
    const draft = { id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: [], definition: {} };
    api.draft.mockImplementation(async (id: string) => ({ ...draft, id }));
    const errors = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
    const success = vi.spyOn(message, 'success').mockImplementation(() => undefined as never);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { detail: (row: unknown) => Promise<void>; showHistory: (row: unknown) => Promise<void>;
      restore: (revision: number) => Promise<void>; selected: { id: string }; historyOpen: boolean };
    let finishHistory!: (value: unknown) => void;
    api.history.mockReturnValueOnce(new Promise((resolve) => { finishHistory = resolve; }));
    const pendingHistory = vm.showHistory({ id: 'd1' }); await flushPromises(); await vm.detail({ id: 'd2' });
    finishHistory([{ revision: 1 }]); await pendingHistory; expect(vm.selected.id).toBe('d2'); expect(vm.historyOpen).toBe(false);
    api.history.mockResolvedValue([{ revision: 1 }]); await vm.showHistory({ id: 'd1' });
    let finishRestore!: () => void; api.restore.mockReturnValueOnce(new Promise<void>((resolve) => { finishRestore = resolve; }));
    const pendingRestore = vm.restore(1); await vm.detail({ id: 'd2' }); finishRestore(); await pendingRestore;
    expect(vm.selected.id).toBe('d2'); expect(success).not.toHaveBeenCalled();
    await vm.showHistory({ id: 'd1' }); let fail!: (reason: Error) => void;
    api.restore.mockReturnValueOnce(new Promise<void>((_resolve, reject) => { fail = reject; }));
    const failing = vm.restore(1); setCurrentGlobalOrgId('other-org'); fail(new Error('late')); await failing;
    expect(errors).not.toHaveBeenCalled(); wrapper.unmount(); errors.mockRestore(); success.mockRestore();
  });
  it('重开同一草稿的历史后旧恢复确认不得执行', async () => {
    api.draft.mockImplementation(async () => ({ id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: [], definition: {} }));
    api.history.mockResolvedValue([{ revision: 2 }]);
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { showHistory: (row: unknown) => Promise<void>; confirmRestore: (revision: number) => void };
    await vm.showHistory({ id: 'd1' }); vm.confirmRestore(2); await vm.showHistory({ id: 'd1' });
    await confirm.mock.calls[0]![0].onOk?.(() => {}); expect(api.restore).not.toHaveBeenCalled();
    wrapper.unmount(); confirm.mockRestore();
  });
  it('历史恢复使用当前数据集的乐观锁和定义版本', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: [], definition: {} });
    api.history.mockResolvedValue([{ revision: 2 }]); api.restore.mockResolvedValue(undefined);
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { showHistory: (row: unknown) => Promise<void>; restore: (revision: number) => Promise<void> };
    await vm.showHistory({ id: 'd1' });
    await vm.restore(2);
    expect(api.restore).toHaveBeenCalledWith({ id: 'd1', expectedLock: 4, expectedDefinitionVersion: 7, historyRevision: 2 });
    wrapper.unmount();
  });
  it('确认恢复期间切换组织不会操作旧范围的数据集', async () => {
    api.draft.mockResolvedValue({ id: 'd1', name: '共享', optimisticLock: 4, definitionVersion: 7, supportEvents: [], definition: {} });
    api.history.mockResolvedValue([{ revision: 2 }]);
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(() => ({ destroy() {}, update() {} }));
    const wrapper = mount(Page, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { showHistory: (row: unknown) => Promise<void>; confirmRestore: (revision: number) => void };
    await vm.showHistory({ id: 'd1' }); vm.confirmRestore(2);
    const options = confirm.mock.calls[0]![0];
    setCurrentGlobalOrgId('other-org');
    await options.onOk?.(() => {});
    expect(api.restore).not.toHaveBeenCalled();
    confirm.mockRestore(); wrapper.unmount();
  });
});
