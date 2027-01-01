import { flushPromises, mount } from '@vue/test-utils';
import { message, Modal } from 'ant-design-vue';
import { defineComponent, h, KeepAlive, onDeactivated, onMounted, reactive, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ denied: [] as string[], approveAndOnline: vi.fn(), onlineVersions: vi.fn(), page: vi.fn(), query: vi.fn(), capabilities: vi.fn(), reviewPage: vi.fn(), reviewQuery: vi.fn(),
  submitReview: vi.fn(), approveReview: vi.fn(), rejectReview: vi.fn(), deleteDraft: vi.fn(), history: vi.fn(), rollbackPublished: vi.fn(), offline: vi.fn(), online: vi.fn(), getDraft: vi.fn() }));
const accessState = reactive({ accessCodes: [] as string[], accessToken: 'session-one' });
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => ({ userInfo: { id: 'reviewer' } }), useAccessStore: () => accessState }));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({ useRbacAccess: () => ({ hasPermission: (methods: string[] | string) => [methods].flat().some(method => !state.denied.includes(method)) }) }));
vi.mock('@levin/admin-framework/framework-commons/shared/crud-permissions', () => ({ buildApiMethodPermissions: (_service: unknown, method: string) => [method] }));
vi.mock('../../../api/report-definition-management-service', () => ({ ReportDefinitionManagementService: class { constructor() { return state; } } }));
vi.mock('../../../api/report-preview-service', () => ({ ReportPreviewService: class { constructor() { return state; } } }));
vi.mock('../../../api/report-menu-service', () => ({ ReportMenuService: class {} }));
vi.mock('../report-crud-config', () => ({ createReportCrudConfig: () => ({ rowActions: [] }) }));

import Page from '../index.vue';
import { createReportCrudAdapter } from '../report-crud-adapter';

describe('报表审核预览', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.denied = [];
    accessState.accessToken = 'session-one';
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.reviewPage.mockResolvedValue({ title: '待审报表', components: [], parameters: [], layout: 'GRID', background: {} });
    state.history.mockResolvedValue([{ revision: 1, draftVersion: 2, baseline: true, recordedAt: '2026-11-30T08:23:45' }]);
    state.offline.mockResolvedValue(undefined);
    state.getDraft.mockResolvedValue({ flowLogs: [{ occurTime: '2026-11-29 10:00', operator: '审核人', action: '审核通过', beforeStatus: 'AuditPending', afterStatus: 'Approved', remark: '同意' }] });
  });

  function openList() {
    return mount(Page, { global: { stubs: {
      DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
      ReportRuntimeView: { name: 'PreviewRuntime', props: ['page', 'query'], template: '<div>{{page.title}}</div>' },
      AAlert: true,
      AModal: { props: ['open', 'okText'], emits: ['ok'], template: `<div v-if="open"><slot /><slot name="footer"/><button v-if="okText" @click="$emit('ok')">{{okText}}</button></div>` },
      AButton: { props: ['disabled'], emits: ['click'], template: `<button :disabled="disabled" @click="$emit('click')"><slot /></button>` },
      ATextarea: { props: ['value'], emits: ['update:value'], template: `<textarea :value="value" @input="$emit('update:value', $event.target.value)" />` },
    } } });
  }
  const target = { reportId: 'report-1', optimisticLock: 7, definitionVersion: 3, publishedVersion: 2 };
  const expected = { reportId: 'report-1', expectedLock: 7, expectedDefinitionVersion: 3 };
  function action(wrapper: ReturnType<typeof openList>, name: string) {
    return (wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any)
      .rowActions.find((row: any) => row.displayKey === 'report:' + name);
  }
  async function click(wrapper: ReturnType<typeof openList>, label: string) {
    await wrapper.findAll('button').find(button => button.text() === label)!.trigger('click');
    await flushPromises();
  }

  it.each([
    ['服务端固定拒绝', { response: { status: 400, data: { httpStatusCode: 400, msg: '报表配置无效或无权操作，请检查配置' } } }, '恢复被拒绝：报表配置无效或无权操作，请刷新后检查'],
    ['已解包固定拒绝', { httpStatusCode: 400, msg: '报表配置无效或无权操作，请检查配置' }, '恢复被拒绝：报表配置无效或无权操作，请刷新后检查'],
    ['测试宿主固定拒绝', { response: { data: { httpStatusCode: 400, msg: '报表配置无效或无权操作，请检查配置' } } }, '恢复被拒绝：报表配置无效或无权操作，请刷新后检查'],
    ['服务端错误不泄露', { response: { status: 400, data: { httpStatusCode: 400, msg: '包含敏感细节' } } }, '恢复结果未确认，请刷新列表核对状态后重试'],
    ['状态矛盾时保守处理', { response: { status: 503, data: { httpStatusCode: 400, msg: '报表配置无效或无权操作，请检查配置' } } }, '恢复结果未确认，请刷新列表核对状态后重试'],
    ['版本冲突或未知错误', new Error('HTTP 409'), '恢复结果未确认，请刷新列表核对状态后重试'],
  ])('恢复失败时关闭窗口且不自动重试：%s', async (_label, failure, expectedMessage) => {
    state.rollbackPublished.mockRejectedValueOnce(failure);
    const error = vi.spyOn(message, 'error').mockImplementation(() => ({}) as any);
    const wrapper = openList();
    try {
      await flushPromises();
      await action(wrapper, 'history').handler(target);
      await click(wrapper, '回滚到此版本');
      await click(wrapper, '确认回滚');
      expect(state.rollbackPublished).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledWith(expectedMessage);
      expect(wrapper.text()).not.toContain('当前草稿不会被覆盖');
    } finally { wrapper.unmount(); error.mockRestore(); }
  });

  it('历史版本按授权预览，只在确认来源和目标后切换线上版本', async () => {
    state.history.mockResolvedValue([{ revision: 2, online: true, recordedAt: '2026-12-01T11:00:00' }, { revision: 1, changeDescription: '按季度统计',
      recordedAt: '2026-11-30T08:23:45', operator: 'fixture-user' }]);
    state.page.mockResolvedValue({ title: '历史预览' });
    state.rollbackPublished.mockResolvedValue(undefined);
    const wrapper = openList();
    try {
      await flushPromises();
      await action(wrapper, 'history').handler(target);
      await flushPromises();
      expect(wrapper.text()).toContain('按季度统计');
      expect(wrapper.text()).toContain('fixture-user');
      expect(wrapper.text()).not.toContain('2026-11-30T08:23:45');
      expect(wrapper.get('[aria-label="回滚到此版本 V2 · 2026-12-01 11:00:00.000"]').attributes('disabled')).toBeDefined();
      await wrapper.get('[aria-label="预览 V1 · 2026-11-30 08:23:45.000"]').trigger('click');
      await flushPromises();
      const preview = { ...expected, historyRevision: 1 };
      expect(state.page).toHaveBeenCalledWith(preview);
      const query = wrapper.getComponent({ name: 'PreviewRuntime' }).props('query') as (id: string, params: object) => Promise<unknown>;
      await query('chart', {});
      expect(state.query).toHaveBeenCalledWith(preview, 'chart', {}, undefined);
      await wrapper.get('[aria-label="回滚到此版本 V1 · 2026-11-30 08:23:45.000"]').trigger('click');
      expect(wrapper.text()).toContain('从 V2 · 2026-12-01 11:00:00.000 切换到 V1 · 2026-11-30 08:23:45.000');
      expect(state.rollbackPublished).not.toHaveBeenCalled();
      await click(wrapper, '确认回滚');
      expect(state.rollbackPublished).toHaveBeenCalledWith(expected, 1);
    } finally { wrapper.unmount(); }
  });

  it('发布上线排除当前版本，多选默认最新，单选直接上线，无候选不请求', async () => {
    const wrapper = openList();
    try {
      await flushPromises();
      const online = action(wrapper, 'online');
      const current = { revision: 1, online: true };
      state.onlineVersions.mockResolvedValueOnce([current, { revision: 2 }, { revision: 3, recordedAt: '2026-12-01T11:00:00' }])
        .mockResolvedValueOnce([current, { revision: 2 }]).mockResolvedValueOnce([current]);
      const pending = online.handler(target);
      await flushPromises();
      expect(wrapper.findAll('input[type="radio"]')).toHaveLength(2);
      expect(wrapper.get('input:checked').element.closest('label')?.textContent).toContain('2026-12-01 11:00:00.000');
      expect(state.online).not.toHaveBeenCalled();
      await click(wrapper, '发布上线');
      await pending;
      expect(state.online).toHaveBeenCalledWith(expected, 3);
      await online.handler(target);
      expect(state.online).toHaveBeenCalledWith(expected, 2);
      await online.handler(target);
      expect(state.online).toHaveBeenCalledTimes(2);
    } finally { wrapper.unmount(); }
  });

  it('列表提审要求变更说明并绑定已保存版本', async () => {
    const wrapper = openList();
    try {
      await flushPromises();
      const pending = action(wrapper, 'submit-review').handler({ ...target, menuBound: true });
      await flushPromises();
      await wrapper.get('textarea').setValue('   ');
      await click(wrapper, '提交审核');
      expect(state.submitReview).not.toHaveBeenCalled();
      await wrapper.get('textarea').setValue(' 按季度统计 ');
      await click(wrapper, '提交审核');
      await pending;
      expect(state.submitReview).toHaveBeenCalledWith(expected, '按季度统计');
    } finally { wrapper.unmount(); }
  });

  it('打回必须提供意见，审核并上线只调用联合接口', async () => {
    const confirm = vi.spyOn(Modal, 'confirm').mockReturnValue({ destroy: vi.fn(), update: vi.fn() } as any);
    const wrapper = openList();
    try {
      await flushPromises();
      await action(wrapper, 'review').handler({ ...target, changeDescription: '按季度统计', baseVersion: 1 });
      expect(wrapper.text()).toContain('按季度统计');
      await click(wrapper, '打回');
      expect(confirm).not.toHaveBeenCalled();
      await wrapper.get('textarea').setValue(' 补齐数据 ');
      await click(wrapper, '打回');
      await (confirm.mock.calls[0]![0] as any).onOk();
      expect(state.rejectReview).toHaveBeenCalledWith(expected, '补齐数据');
      await action(wrapper, 'review').handler(target);
      await click(wrapper, '审核并上线');
      await (confirm.mock.calls[1]![0] as any).onOk();
      expect(state.approveAndOnline).toHaveBeenCalledWith(expected, '');
      expect(state.approveReview).not.toHaveBeenCalled();
      expect(state.online).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); confirm.mockRestore(); }
  });

  it('审核、真实预览和上线按动作授权，只有审核权时仍可独立审核', async () => {
    state.denied = ['online', 'rollbackPublished', 'reviewPage', 'page'];
    const wrapper = openList();
    try {
      await flushPromises();
      await action(wrapper, 'review').handler(target);
      expect(state.reviewPage).not.toHaveBeenCalled();
      expect(wrapper.text()).toContain('审核通过');
      expect(wrapper.text()).not.toContain('审核并上线');
      await action(wrapper, 'history').handler(target);
      await flushPromises();
      expect(wrapper.find('[aria-label^="回滚到此版本 "]').exists()).toBe(false);
      expect(wrapper.find('[aria-label^="预览 "]').exists()).toBe(false);
    } finally { wrapper.unmount(); }
  });

  it('标准管理页从后台返回时重新加载列表，首次打开不重复加载', async () => {
    let mounts = 0;
    let reloads = 0;
    let deactivations = 0;
    const showing = ref(true);
    const crud = defineComponent({ name: 'DynamicCrudPage', props: ['config'], setup(_props, { expose }) {
      const formValue = ref('');
      onMounted(() => { mounts += 1; });
      onDeactivated(() => { deactivations += 1; });
      expose({ reload: () => { reloads += 1; } });
      return () => h('input', { value: formValue.value,
        onInput: (event: Event) => { formValue.value = (event.target as HTMLInputElement).value; } });
    } });
    const host = defineComponent({ setup: () => () => h(KeepAlive, null, () => showing.value ? h(Page) : null) });
    const wrapper = mount(host, { global: { stubs: {
      DynamicCrudPage: crud, ReportRuntimeView: true, AAlert: true, AModal: true, ATable: true, AButton: true, ATextarea: true,
    } } });
    await flushPromises();
    expect(mounts).toBe(1);
    expect(reloads).toBe(0);
    await wrapper.get('input').setValue('尚未提交');
    showing.value = false;
    await flushPromises();
    expect(deactivations).toBe(1);
    expect(wrapper.find('input').exists()).toBe(false);
    showing.value = true;
    await flushPromises();
    expect(mounts).toBe(1);
    expect(reloads).toBe(1);
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('尚未提交');
    wrapper.unmount();
  });

  it('缓存期间身份变化不会重建后台列表，返回时才重建', async () => {
    let mounts = 0;
    const showing = ref(true);
    const crud = defineComponent({ name: 'DynamicCrudPage', props: ['config'], setup() {
      onMounted(() => { mounts += 1; }); return () => h('div', '报表列表');
    } });
    const host = defineComponent({ setup: () => () => h(KeepAlive, null, () => showing.value ? h(Page) : null) });
    const wrapper = mount(host, { global: { stubs: {
      DynamicCrudPage: crud, ReportRuntimeView: true, AAlert: true, AModal: true, ATable: true, AButton: true, ATextarea: true,
    } } });
    await flushPromises(); expect(mounts).toBe(1);
    showing.value = false; await flushPromises();
    accessState.accessToken = 'another-session'; await flushPromises();
    expect(mounts).toBe(1);
    showing.value = true; await flushPromises();
    expect(mounts).toBe(2);
    wrapper.unmount();
  });

  it('列表收到名称与描述组合时显示审核入口，未知状态不显示', async () => {
    const wrapper = mount(Page, { global: { stubs: {
      DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
      ReportRuntimeView: true, AAlert: true, AModal: true, ATable: true, AButton: true, ATextarea: true,
    } } });
    await flushPromises();
    const adapter = createReportCrudAdapter({ list: vi.fn().mockResolvedValue({ items: [
      { reportId: 'report-1', draftReviewStatus: 'AuditPending-待审核' },
      { reportId: 'report-2', draftReviewStatus: 'AuditPending-错误' },
    ], totals: 2 }) } as any);
    const rows = (await adapter.list!({})).items;
    const config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
    const action = config.rowActions.find((item: any) => item.displayKey === 'report:review');
    expect(action.visible(rows[0])).toBe(true);
    expect(action.visible(rows[1])).toBe(false);
    wrapper.unmount();
  });

  it('从列表固定待审版本加载预览，并以相同版本查询组件', async () => {
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true, selectedTenantOperations: { review: true } });
    const wrapper = mount(Page, { global: { stubs: {
      DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
      ReportRuntimeView: { name: 'ReviewRuntime', props: ['page', 'query', 'targetTenantId'], template: '<button data-query :data-tenant="targetTenantId" @click="query(\'component\', {})">{{ page.title }}</button>' },
      AAlert: true, AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
      ATable: true, AButton: true, ATextarea: true,
    } } });
    await flushPromises();
    const config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
    const action = config.rowActions.find((item: any) => item.displayKey === 'report:review');
    const record = { reportId: 'report-1', optimisticLock: 7, definitionVersion: 3, draftReviewStatus: 'AuditPending' };
    expect(action.visible(record)).toBe(true);
    expect(action.visible({ ...record, draftReviewStatus: 'Draft' })).toBe(false);
    await action.handler(record); await flushPromises();
    const version = { reportId: 'report-1', expectedLock: 7, expectedDefinitionVersion: 3 };
    expect(state.reviewPage).toHaveBeenCalledWith(version);
    await wrapper.get('[data-query]').trigger('click');
    expect(state.reviewQuery).toHaveBeenCalledWith(version, 'component', {});
    expect(wrapper.get('[data-query]').attributes('data-tenant')).toBeUndefined();
    const previous = wrapper.getComponent({ name: 'ReviewRuntime' }).props('query') as (id: string, params: object) => Promise<unknown>;
    await action.handler({ ...record, __selectedTenant: 'tenant-A' }); await flushPromises();
    await expect(previous('component', {})).rejects.toThrow('审核预览已关闭');
    expect(state.reviewQuery).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-query]').attributes('data-tenant')).toBe('tenant-A');
    expect(state.reviewPage).toHaveBeenLastCalledWith({ ...version, tenantId: 'tenant-A' });
    await expect(action.handler({ ...record, optimisticLock: undefined })).rejects.toThrow('版本不可用');
    wrapper.unmount();
  });

  it('快速切换报表时旧审核预览不能覆盖最新选择', async () => {
    let finishOld!: (value: object) => void;
    state.reviewPage.mockReset()
      .mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }))
      .mockResolvedValueOnce({ title: '新报表预览', components: [], parameters: [], layout: 'GRID', background: {} });
    const wrapper = mount(Page, { global: { stubs: {
      DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
      ReportRuntimeView: { props: ['page', 'query'], template: '<button data-query @click="query(\'component\', {})">{{ page.title }}</button>' },
      AAlert: true, AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
      ATable: true, AButton: true, ATextarea: true,
    } } });
    await flushPromises();
    const config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
    const action = config.rowActions.find((item: any) => item.displayKey === 'report:review');
    const first = action.handler({ reportId: 'report-1', optimisticLock: 1, definitionVersion: 2 });
    await action.handler({ reportId: 'report-2', optimisticLock: 3, definitionVersion: 4 });
    finishOld({ title: '旧报表预览', components: [], parameters: [], layout: 'GRID', background: {} });
    await first; await flushPromises();
    expect(wrapper.text()).toContain('新报表预览');
    expect(wrapper.text()).not.toContain('旧报表预览');
    await wrapper.get('[data-query]').trigger('click');
    expect(state.reviewQuery).toHaveBeenCalledWith({ reportId: 'report-2', expectedLock: 3, expectedDefinitionVersion: 4 }, 'component', {});
    wrapper.unmount();
  });

  it('切换到历史版本后忽略迟到的审核预览', async () => {
    let finishOld!: (value: object) => void;
    state.reviewPage.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
    const wrapper = mount(Page, { global: { stubs: {
      DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
      ReportRuntimeView: { props: ['page'], template: '<div data-preview>{{ page.title }}</div>' },
      AAlert: true, AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
      ATable: { props: ['dataSource'], template: '<div data-history>{{ dataSource.length }}</div>' }, AButton: true, ATextarea: true,
    } } });
    await flushPromises();
    const config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
    const first = config.rowActions.find((item: any) => item.displayKey === 'report:review')
      .handler({ reportId: 'report-1', optimisticLock: 1, definitionVersion: 2 });
    await config.rowActions.find((item: any) => item.displayKey === 'report:history')
      .handler({ reportId: 'report-2', optimisticLock: 3, definitionVersion: 4 });
    finishOld({ title: '旧报表预览', components: [], parameters: [], layout: 'GRID', background: {} });
    await first; await flushPromises();
    expect(wrapper.get('[role="listitem"]').text()).toContain('2026-11-30 08:23:45.000');
    expect(wrapper.find('[data-preview]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('旧审核完成时不会关闭后来打开的历史版本', async () => {
    let finishApproval!: () => void;
    state.approveReview.mockReturnValueOnce(new Promise<void>((resolve) => { finishApproval = resolve; }));
    let confirmation: any;
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation((options: any) => {
      confirmation = options;
      return { destroy: vi.fn(), update: vi.fn() } as any;
    });
    try {
      const wrapper = mount(Page, { global: { stubs: {
        DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
        ReportRuntimeView: { props: ['page'], template: '<div>{{ page.title }}</div>' },
        AAlert: true, AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
        ATable: { props: ['dataSource'], template: '<div data-history>{{ dataSource.length }}</div>' },
        AButton: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' }, ATextarea: true,
      } } });
      await flushPromises();
      const config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
      await config.rowActions.find((item: any) => item.displayKey === 'report:review')
        .handler({ reportId: 'report-1', optimisticLock: 1, definitionVersion: 2 });
      await flushPromises();
      await wrapper.findAll('button').find((item) => item.text() === '审核通过')!.trigger('click');
      const pending = confirmation.onOk();
      await config.rowActions.find((item: any) => item.displayKey === 'report:history')
        .handler({ reportId: 'report-2', optimisticLock: 3, definitionVersion: 4 });
      finishApproval(); await pending; await flushPromises();
      expect(wrapper.get('[role="listitem"]').text()).toContain('2026-11-30 08:23:45.000');
      expect(state.approveReview).toHaveBeenCalledWith({ reportId: 'report-1', expectedLock: 1, expectedDefinitionVersion: 2 }, '');
      wrapper.unmount();
    } finally { confirm.mockRestore(); }
  });

  it.each(['rejected', 'unknown', 'stale'])('审核请求出错时只处理当前版本并避免未捕获异常 %s', async (mode) => {
    let fail!: (error: unknown) => void;
    state.approveReview.mockReturnValueOnce(new Promise<void>((_, reject) => { fail = reject; }));
    const confirm = vi.spyOn(Modal, 'confirm').mockReturnValue({ destroy: vi.fn(), update: vi.fn() } as any);
    const error = vi.spyOn(message, 'error').mockImplementation(() => undefined as any);
    const wrapper = mount(Page, { global: { stubs: {
      DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
      ReportRuntimeView: { props: ['page'], template: '<div data-review>{{ page.title }}</div>' },
      AAlert: true, AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' }, ATable: true,
      AButton: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' },
      ATextarea: { props: ['value'], emits: ['update:value'], template: '<textarea :value="value" @input="$emit(\'update:value\', $event.target.value)" />' },
    } } });
    try {
      await flushPromises();
      const config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
      await config.rowActions.find((item: any) => item.displayKey === 'report:review')
        .handler({ reportId: 'report-1', optimisticLock: 1, definitionVersion: 2 });
      await flushPromises();
      await wrapper.get('textarea').setValue('核对部门人数');
      await wrapper.findAll('button').find((item) => item.text() === '审核通过')!.trigger('click');
      const pending = (confirm.mock.calls[0]![0] as any).onOk();
      if (mode === 'stale') { accessState.accessToken = 'session-two'; await flushPromises(); }
      fail(mode === 'rejected' ? { httpStatusCode: 400, msg: '报表配置无效或无权操作，请检查配置' } : new Error('timeout'));
      await expect(pending).resolves.toBeUndefined();
      await flushPromises();
      if (mode === 'rejected') {
        expect(error).toHaveBeenCalledWith(expect.stringContaining('审核被拒绝'));
        expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('核对部门人数');
      } else if (mode === 'unknown') {
        expect(error).toHaveBeenCalledWith(expect.stringContaining('审核结果未确认'));
        expect(wrapper.find('[data-review]').exists()).toBe(false);
      } else expect(error).not.toHaveBeenCalled();
      expect(state.approveReview).toHaveBeenCalledTimes(1);
    } finally { wrapper.unmount(); confirm.mockRestore(); error.mockRestore(); }
  });

  it('重复确认只发送一次审核请求', async () => {
    let finish!: () => void;
    state.approveReview.mockReset().mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const confirmations: any[] = [];
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation((options: any) => {
      confirmations.push(options); return { destroy: vi.fn(), update: vi.fn() } as any;
    });
    try {
      const wrapper = mount(Page, { global: { stubs: {
        DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
        ReportRuntimeView: { props: ['page'], template: '<div>{{ page.title }}</div>' },
        AAlert: true, AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' }, ATable: true,
        AButton: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' }, ATextarea: true,
      } } });
      await flushPromises();
      const config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
      await config.rowActions.find((item: any) => item.displayKey === 'report:review')
        .handler({ reportId: 'report-1', optimisticLock: 1, definitionVersion: 2 });
      await flushPromises();
      const button = wrapper.findAll('button').find((item) => item.text() === '审核通过')!;
      await button.trigger('click'); await button.trigger('click');
      expect(confirmations).toHaveLength(2);
      const first = confirmations[0].onOk();
      await confirmations[1].onOk();
      expect(state.approveReview).toHaveBeenCalledTimes(1);
      finish(); await first;
      wrapper.unmount();
    } finally { confirm.mockRestore(); }
  });

  it('普通状态动作进行中拒绝重复提交', async () => {
    let finish!: () => void;
    state.offline.mockReset().mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const wrapper = mount(Page, { global: { stubs: {
      DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
      AAlert: true, AModal: true, ATable: true, AButton: true, ATextarea: true,
    } } });
    await flushPromises();
    const config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
    const action = config.rowActions.find((item: any) => item.displayKey === 'report:offline');
    const record = { reportId: 'report-1', optimisticLock: 1, definitionVersion: 2, publishedOnline: true };
    const first = action.handler(record);
    await action.handler(record);
    expect(state.offline).toHaveBeenCalledTimes(1);
    finish(); await first;
    wrapper.unmount();
  });

  it('旧会话请求结束不会解除新会话的提交状态', async () => {
    let finishOld!: () => void;
    let finishNew!: () => void;
    state.approveReview.mockReset()
      .mockReturnValueOnce(new Promise<void>((resolve) => { finishOld = resolve; }))
      .mockReturnValueOnce(new Promise<void>((resolve) => { finishNew = resolve; }));
    const confirmations: any[] = [];
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation((options: any) => {
      confirmations.push(options); return { destroy: vi.fn(), update: vi.fn() } as any;
    });
    try {
      const wrapper = mount(Page, { global: { stubs: {
        DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
        ReportRuntimeView: { props: ['page'], template: '<div>{{ page.title }}</div>' },
        AAlert: true, AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' }, ATable: true,
        AButton: { props: ['loading'], emits: ['click'], template: '<button :data-loading="loading" @click="$emit(\'click\')"><slot /></button>' }, ATextarea: true,
      } } });
      await flushPromises();
      let config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
      await config.rowActions.find((item: any) => item.displayKey === 'report:review')
        .handler({ reportId: 'report-1', optimisticLock: 1, definitionVersion: 2 });
      await flushPromises();
      await wrapper.findAll('button').find((item) => item.text() === '审核通过')!.trigger('click');
      const oldRequest = confirmations[0].onOk();
      accessState.accessToken = 'session-two'; await flushPromises();
      config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
      await config.rowActions.find((item: any) => item.displayKey === 'report:review')
        .handler({ reportId: 'report-2', optimisticLock: 3, definitionVersion: 4 });
      await flushPromises();
      await wrapper.findAll('button').find((item) => item.text() === '审核通过')!.trigger('click');
      const newRequest = confirmations[1].onOk(); await flushPromises();
      finishOld(); await oldRequest; await flushPromises();
      expect(wrapper.findAll('button').find((item) => item.text() === '审核通过')!.attributes('data-loading')).toBe('true');
      finishNew(); await newRequest; wrapper.unmount();
    } finally { confirm.mockRestore(); }
  });

  it('历史和下线动作携带列表读取的乐观锁和定义版本', async () => {
    const wrapper = mount(Page, { global: { stubs: {
      DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
      AAlert: true, AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
      ATable: true, AButton: true, ATextarea: true,
    } } });
    await flushPromises();
    const config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
    const record = { reportId: 'report-1', optimisticLock: 7, definitionVersion: 3, publishedVersion: 2, publishedOnline: true };
    const history = config.rowActions.find((item: any) => item.displayKey === 'report:history');
    const offline = config.rowActions.find((item: any) => item.displayKey === 'report:offline');
    expect(history.visible(record)).toBe(true);
    expect(offline.visible(record)).toBe(true);
    expect(offline.flowFormFields).toEqual([]);
    expect(config.rowActions.find((item: any) => item.displayKey === 'report:online').flowFormFields).toEqual(['historyRevision']);
    expect(config.rowActions.find((item: any) => item.displayKey === 'report:submit-review').flowFormFields).toEqual(['changeDescription']);
    const remove = config.rowActions.find((item: any) => item.displayKey === 'report:delete');
    expect(remove.flowFormFields).toEqual([]);
    expect(remove.visible({ ...record, draftReviewStatus: 'Draft' })).toBe(false);
    expect(remove.visible({ ...record, draftReviewStatus: 'Draft', publishedVersion: null })).toBe(true);
    expect(remove.visible({ ...record, draftReviewStatus: 'AuditPending', publishedVersion: null })).toBe(false);
    await history.handler(record);
    expect(state.history).toHaveBeenCalledWith('report-1');
    await offline.handler(record);
    expect(state.offline).toHaveBeenCalledWith({ reportId: 'report-1', expectedLock: 7, expectedDefinitionVersion: 3 });
    wrapper.unmount();
  });

  it('操作日志按中文状态显示审核记录', async () => {
    const wrapper = mount(Page, { global: { stubs: {
      DynamicCrudPage: { name: 'DynamicCrudPage', props: ['config'], template: '<div />' },
      AAlert: true, AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
      ATimeline: { template: '<div><slot /></div>' }, ATimelineItem: { template: '<div><slot /></div>' },
      ATable: true, AButton: true, ATextarea: true,
    } } });
    await flushPromises();
    const config = wrapper.findComponent({ name: 'DynamicCrudPage' }).props('config') as any;
    await config.rowActions.find((item: any) => item.displayKey === 'report:logs').handler({ reportId: 'report-1' });
    await flushPromises();
    expect(wrapper.text()).toContain('待审核 → [审核通过] → 审核通过');
    expect(wrapper.text()).toContain('同意');
    expect(wrapper.text()).not.toContain('AuditPending');
    wrapper.unmount();
  });
});
