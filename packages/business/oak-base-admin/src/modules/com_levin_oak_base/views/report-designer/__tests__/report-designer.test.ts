import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, KeepAlive, nextTick, reactive, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  capabilities: vi.fn(), acquireEditLease: vi.fn(), renewEditLease: vi.fn(), releaseEditLease: vi.fn(),
  getDraft: vi.fn(), catalog: vi.fn(), saveDraft: vi.fn(), push: vi.fn(), previewPage: vi.fn(),
  previewQuery: vi.fn(), datasetPage: vi.fn(), datasetQuery: vi.fn(), canEdit: true, canCatalog: true,
}));
const route = reactive({ query: { reportId: 'report-1' } });
const userInfo = reactive({ id: 'actor', isSuperAdmin: false });
const accessState = reactive({ accessCodes: [] as string[], accessToken: 'session-one' });
const orgRevision = ref(0);
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: state.push }),
  onBeforeRouteLeave: vi.fn(), onBeforeRouteUpdate: vi.fn() }));
vi.mock('../../../api/report-definition-management-service', () => ({
  ReportDefinitionManagementService: class { constructor() { return state; } },
}));
vi.mock('../../../api/report-preview-service', () => ({ ReportPreviewService: class {
  page = state.previewPage; query = state.previewQuery; datasetPage = state.datasetPage; datasetQuery = state.datasetQuery;
} }));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => ({ userInfo }),
  useAccessStore: () => accessState }));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({ useRbacAccess: () => ({ hasPermission: (permissions: string[]) =>
  (!permissions.includes('acquireEditLease') || state.canEdit) && (!permissions.includes('catalog') || state.canCatalog) }) }));
vi.mock('@levin/admin-framework/framework-commons/app/global-org-context-state', async (original) => ({
  ...(await original<typeof import('@levin/admin-framework/framework-commons/app/global-org-context-state')>()),
  get globalOrgContextRevision() { return orgRevision; },
}));
vi.mock('@levin/admin-framework/framework-commons/shared/crud-permissions', () => ({ buildApiMethodPermissions: (_service: unknown, method: string) => [method] }));
vi.mock('@levin/admin-framework/framework-commons/app/api', () => ({
  notifyApiErrorOnce: vi.fn(), getApiErrorMessage: (error: { msg?: string }) => error?.msg || '发生服务器异常',
}));
vi.mock('../../report-center/report-design', () => ({ newReportDesign: () => ({ title: '', components: [] }), validateReportDesign: () => [] }));

import Designer from '../index.vue';

const stubs = {
  Page: { template: '<div><slot /></div>' },
  AButton: { props: ['disabled'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  AAlert: { props: ['message'], template: '<div>{{ message }}</div>' },
  ASpin: { props: ['spinning'], template: '<div><slot /></div>' },
  AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
  ReportDesignEditor: { props: ['modelValue', 'disabled'], emits: ['update:modelValue', 'preview-saved-dataset'],
    template: '<button data-editor :disabled="disabled" @click="$emit(\'update:modelValue\', { title: \'修改\', components: [] })">设计</button>' },
  ReportRuntimeView: { props: ['page', 'query'], template: '<div data-preview>{{ page.title }}</div>' },
};
const initial = { reportId: 'report-1', name: '测试报表', orgId: 'org', optimisticLock: 1,
  definitionVersion: 2, draft: { title: '原设计', components: [] } };

describe('独立报表设计页面', () => {
  beforeEach(() => {
    vi.clearAllMocks(); route.query.reportId = 'report-1'; userInfo.isSuperAdmin = false; orgRevision.value = 0; accessState.accessToken = 'session-one'; state.canEdit = true; state.canCatalog = true;
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: false });
    state.acquireEditLease.mockResolvedValue('lease-1'); state.renewEditLease.mockResolvedValue(true);
    state.releaseEditLease.mockResolvedValue(true); state.getDraft.mockReset().mockResolvedValue(initial);
    state.catalog.mockResolvedValue({ sources: [], relations: [] }); state.saveDraft.mockResolvedValue(undefined);
  });

  it('打开时获取租约，保存设计时提交原版本并在离开时释放', async () => {
    state.getDraft.mockResolvedValueOnce(initial).mockResolvedValue({ ...initial, optimisticLock: 2, definitionVersion: 3 });
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(state.acquireEditLease).toHaveBeenCalledWith('report-1');
    await wrapper.get('[data-editor]').trigger('click');
    await wrapper.findAll('button').find((item) => item.text() === '保存设计')!.trigger('click');
    await flushPromises();
    expect(state.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ reportId: 'report-1', leaseId: 'lease-1',
      expectedLock: 1, expectedDefinitionVersion: 2, design: { title: '修改', components: [] } }));
    wrapper.unmount();
    expect(state.releaseEditLease).toHaveBeenCalledWith('report-1', 'lease-1');
  });

  it('被占用时仍可查看已保存设计但不能修改或保存', async () => {
    state.acquireEditLease.mockRejectedValueOnce(new Error('占用'));
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain('当前仅供查看');
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    expect(wrapper.findAll('button').find((item) => item.text() === '保存设计')!.attributes('disabled')).toBeDefined();
    expect(state.saveDraft).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('只有查看权限时不申请租约并显示只读设计', async () => {
    state.canEdit = false;
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(state.acquireEditLease).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('当前账号无权修改报表设计，设计仅供查看');
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    expect(wrapper.findAll('button').find((item) => item.text() === '保存设计')!.attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('没有目录权限时仍可查看设计且不会占用租约', async () => {
    state.canCatalog = false;
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(state.catalog).not.toHaveBeenCalled();
    expect(state.acquireEditLease).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('无数据源目录权限');
    expect(wrapper.text()).toContain('测试报表');
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('明确区分编辑占用与写入能力关闭', async () => {
    state.acquireEditLease.mockRejectedValueOnce({ msg: '报表设计正在被其他人占用，请稍后重试' });
    const occupied = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(occupied.text()).toContain('报表设计正在被其他人占用，当前仅供查看');
    occupied.unmount();
    state.capabilities.mockResolvedValueOnce({ writeEnabled: false, savedPreviewEnabled: false });
    const unavailable = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(unavailable.text()).toContain('当前报表写入暂不可用，设计仅供查看');
    unavailable.unmount();
  });

  it('能力检查失败时仍读取已授权设计，但不获取租约', async () => {
    state.capabilities.mockRejectedValueOnce(new Error('不可用'));
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain('测试报表');
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    expect(state.acquireEditLease).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('续期失效时保留未保存设计并阻止再次保存', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      state.renewEditLease.mockResolvedValue(false);
      const wrapper = mount(Designer, { global: { stubs } });
      await flushPromises();
      await wrapper.get('[data-editor]').trigger('click');
      await vi.advanceTimersByTimeAsync(30_000);
      await flushPromises();
      expect(state.renewEditLease).toHaveBeenCalledWith('report-1', 'lease-1');
      expect(state.releaseEditLease).toHaveBeenCalledWith('report-1', 'lease-1');
      expect(wrapper.text()).toContain('请保留内容并重新打开');
      expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
      expect(wrapper.findAll('button').find((item) => item.text() === '保存设计')!.attributes('disabled')).toBeDefined();
      expect(state.saveDraft).not.toHaveBeenCalled();
      expect((wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue') as { title: string }).title).toBe('修改');
      wrapper.unmount();
    } finally { vi.useRealTimers(); }
  });

  it('续期请求超时后保留设计并停止编辑', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      state.renewEditLease.mockRejectedValueOnce(new Error('timeout'));
      const wrapper = mount(Designer, { global: { stubs } });
      await flushPromises();
      await wrapper.get('[data-editor]').trigger('click');
      await vi.advanceTimersByTimeAsync(30_000);
      await flushPromises();
      expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
      expect(wrapper.text()).toContain('请保留内容并重新打开');
      expect((wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue') as { title: string }).title).toBe('修改');
      expect(state.saveDraft).not.toHaveBeenCalled();
      wrapper.unmount();
    } finally { vi.useRealTimers(); }
  });

  it('续期调用长时间没有结果时及时停止编辑，迟到的成功不会恢复编辑', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    try {
      let completeRenew!: (value: boolean) => void;
      state.renewEditLease.mockReturnValueOnce(new Promise<boolean>((resolve) => { completeRenew = resolve; }));
      const wrapper = mount(Designer, { global: { stubs } });
      await flushPromises();
      await wrapper.get('[data-editor]').trigger('click');
      await vi.advanceTimersByTimeAsync(40_000);
      expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
      expect(wrapper.text()).toContain('请保留内容并重新打开');
      expect((wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue') as { title: string }).title).toBe('修改');
      completeRenew(true);
      await nextTick();
      expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
      expect(state.saveDraft).not.toHaveBeenCalled();
      wrapper.unmount();
    } finally { vi.useRealTimers(); }
  });

  it('无未保存修改时返回缓存页面，等待旧租约释放后重新加载并获取租约', async () => {
    const active = ref(true);
    let finishRelease!: (value: boolean) => void;
    state.releaseEditLease.mockReturnValueOnce(new Promise<boolean>((resolve) => { finishRelease = resolve; }));
    state.acquireEditLease.mockResolvedValueOnce('lease-1').mockResolvedValue('lease-2');
    const host = defineComponent({ setup: () => () => h(KeepAlive, null, () => active.value ? h(Designer) : null) });
    const wrapper = mount(host, { global: { stubs } });
    await flushPromises();
    expect(state.acquireEditLease).toHaveBeenCalledTimes(1);
    active.value = false;
    await flushPromises();
    expect(state.releaseEditLease).toHaveBeenCalledWith('report-1', 'lease-1');
    active.value = true;
    await flushPromises();
    expect(state.acquireEditLease).toHaveBeenCalledTimes(1);
    finishRelease(true);
    await flushPromises();
    expect(state.acquireEditLease).toHaveBeenCalledTimes(2);
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });

  it('有未保存修改时返回缓存页面，保留画布并保持只读', async () => {
    const active = ref(true);
    const host = defineComponent({ setup: () => () => h(KeepAlive, null, () => active.value ? h(Designer) : null) });
    const wrapper = mount(host, { global: { stubs } });
    await flushPromises();
    await wrapper.get('[data-editor]').trigger('click');
    active.value = false;
    await flushPromises();
    active.value = true;
    await flushPromises();
    expect(state.acquireEditLease).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    expect((wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue') as { title: string }).title).toBe('修改');
    expect(wrapper.text()).toContain('请保留内容并重新打开');
    expect(wrapper.text()).not.toContain('无法取得或续期设计占用');
    wrapper.unmount();
  });

  it('保存仍在途时切换标签，即使画布未改动也不得自动解锁', async () => {
    const active = ref(true);
    let finishSave!: () => void;
    state.saveDraft.mockReturnValueOnce(new Promise<void>((resolve) => { finishSave = resolve; }));
    const host = defineComponent({ setup: () => () => h(KeepAlive, null, () => active.value ? h(Designer) : null) });
    const wrapper = mount(host, { global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '保存设计')!.trigger('click');
    expect(state.saveDraft).toHaveBeenCalledTimes(1);
    active.value = false;
    await flushPromises();
    active.value = true;
    await flushPromises();
    expect(state.acquireEditLease).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    finishSave();
    await flushPromises();
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('请保留内容并重新打开');
    wrapper.unmount();
  });

  it('后台期间切换会话后返回，废弃旧画布并重新加载', async () => {
    const active = ref(true);
    const host = defineComponent({ setup: () => () => h(KeepAlive, null, () => active.value ? h(Designer) : null) });
    const wrapper = mount(host, { global: { stubs } });
    await flushPromises();
    await wrapper.get('[data-editor]').trigger('click');
    active.value = false;
    await flushPromises();
    state.getDraft.mockResolvedValue({ ...initial, name: '新会话报表', draft: { title: '新会话设计', components: [] } });
    accessState.accessToken = 'session-two';
    active.value = true;
    await flushPromises();
    expect(wrapper.text()).toContain('新会话报表');
    expect((wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue') as { title: string }).title).toBe('新会话设计');
    expect(state.acquireEditLease).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it('后台期间切换组织范围后返回，不展示旧范围画布', async () => {
    const active = ref(true);
    const host = defineComponent({ setup: () => () => h(KeepAlive, null, () => active.value ? h(Designer) : null) });
    const wrapper = mount(host, { global: { stubs } });
    await flushPromises();
    await wrapper.get('[data-editor]').trigger('click');
    active.value = false;
    await flushPromises();
    state.getDraft.mockResolvedValue({ ...initial, name: '新组织报表', draft: { title: '新组织设计', components: [] } });
    orgRevision.value += 1;
    active.value = true;
    await flushPromises();
    expect(wrapper.text()).toContain('新组织报表');
    expect((wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue') as { title: string }).title).toBe('新组织设计');
    expect(state.acquireEditLease).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it('释放请求迟迟未完成时，有限等待后继续加载', async () => {
    const active = ref(true);
    state.acquireEditLease.mockResolvedValueOnce('lease-1').mockRejectedValueOnce(new Error('设计占用尚未释放'));
    const host = defineComponent({ setup: () => () => h(KeepAlive, null, () => active.value ? h(Designer) : null) });
    const wrapper = mount(host, { global: { stubs } });
    await flushPromises();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      state.releaseEditLease.mockReturnValueOnce(new Promise<boolean>(() => {}));
      active.value = false;
      await nextTick();
      active.value = true;
      await nextTick();
      expect(state.acquireEditLease).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(3000);
      await flushPromises();
      expect(state.acquireEditLease).toHaveBeenCalledTimes(2);
      expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
      expect(wrapper.text()).toContain('当前仅供查看');
      wrapper.unmount();
    } finally { vi.useRealTimers(); }
  });

  it('等待旧租约释放时切换报表，只加载最新报表', async () => {
    const active = ref(true);
    let finishRelease!: (value: boolean) => void;
    state.releaseEditLease.mockReturnValueOnce(new Promise<boolean>((resolve) => { finishRelease = resolve; }));
    state.getDraft.mockImplementation(async (id: string) => ({ ...initial, reportId: id, name: id }));
    const host = defineComponent({ setup: () => () => h(KeepAlive, null, () => active.value ? h(Designer) : null) });
    const wrapper = mount(host, { global: { stubs } });
    await flushPromises();
    active.value = false;
    await flushPromises();
    active.value = true;
    await flushPromises();
    route.query.reportId = 'report-2';
    await flushPromises();
    finishRelease(true);
    await flushPromises();
    expect(state.acquireEditLease.mock.calls.map(([id]) => id)).toEqual(['report-1', 'report-2']);
    expect(wrapper.text()).toContain('report-2');
    wrapper.unmount();
  });

  it('切换报表后释放迟到的旧租约且不覆盖新报表', async () => {
    let finishFirst!: (value: string) => void;
    state.acquireEditLease.mockReset().mockImplementation((id: string) => id === 'report-1'
      ? new Promise<string>((resolve) => { finishFirst = resolve; }) : Promise.resolve('lease-2'));
    state.getDraft.mockImplementation(async (id: string) => ({ ...initial, reportId: id, name: id }));
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    route.query.reportId = 'report-2';
    await flushPromises();
    expect(wrapper.text()).toContain('report-2');
    finishFirst('late-lease');
    await flushPromises();
    expect(state.releaseEditLease).toHaveBeenCalledWith('report-1', 'late-lease');
    expect(wrapper.text()).toContain('report-2');
    wrapper.unmount();
    expect(state.releaseEditLease).toHaveBeenCalledWith('report-2', 'lease-2');
  });

  it('加载中切换到无效标识时结束加载并丢弃旧请求', async () => {
    let finishCapabilities!: (value: object) => void;
    state.capabilities.mockReturnValueOnce(new Promise((resolve) => { finishCapabilities = resolve; }));
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(wrapper.getComponent(stubs.ASpin).props('spinning')).toBe(true);
    route.query.reportId = '';
    await flushPromises();
    expect(wrapper.getComponent(stubs.ASpin).props('spinning')).toBe(false);
    expect(wrapper.text()).toContain('请从报表管理进入设计页面');
    finishCapabilities({ writeEnabled: true, savedPreviewEnabled: true });
    await flushPromises();
    expect(state.acquireEditLease).not.toHaveBeenCalled();
    expect(state.getDraft).not.toHaveBeenCalled();
    expect(wrapper.getComponent(stubs.ASpin).props('spinning')).toBe(false);
    wrapper.unmount();
  });

  it('切换报表时关闭预览并丢弃迟到的旧预览', async () => {
    userInfo.isSuperAdmin = true;
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.getDraft.mockImplementation(async (id: string) => ({ ...initial, reportId: id, name: id }));
    let finishPreview!: (value: object) => void;
    state.previewPage.mockReturnValue(new Promise((resolve) => { finishPreview = resolve; }));
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '预览已保存草稿')!.trigger('click');
    await flushPromises();
    route.query.reportId = 'report-2';
    await flushPromises();
    finishPreview({ title: '旧报表预览', parameters: [], components: [] });
    await flushPromises();
    expect(wrapper.text()).toContain('report-2');
    expect(wrapper.text()).not.toContain('旧报表预览');
    expect(wrapper.find('[data-preview]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('数据集预览按是否存在绑定组件选择对应查询', async () => {
    userInfo.isSuperAdmin = true;
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.getDraft.mockResolvedValue({ ...initial, draft: { title: '原设计', components: [
      { id: 'chart', dataset: 'data', bindings: { period: 'date' } },
    ] } });
    state.previewPage.mockResolvedValue({ title: '组件预览', parameters: [{ key: 'date' }], components: [{ id: 'chart' }] });
    state.datasetPage.mockResolvedValue({ title: '数据集预览', parameters: [], components: [] });
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('preview-saved-dataset', 'data');
    await flushPromises();
    const query = wrapper.getComponent(stubs.ReportRuntimeView).props('query') as (id: string, parameters: Record<string, string>) => unknown;
    await query('chart', { date: '2026' });
    expect(state.previewQuery).toHaveBeenCalledWith(expect.objectContaining({ reportId: 'report-1' }), 'chart', { date: '2026' });
    expect(state.datasetQuery).not.toHaveBeenCalled();
    wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('preview-saved-dataset', 'other');
    await flushPromises();
    const datasetQuery = wrapper.getComponent(stubs.ReportRuntimeView).props('query') as (id: string, parameters: Record<string, string>) => unknown;
    await datasetQuery('ignored', { period: '2026' });
    expect(state.datasetQuery).toHaveBeenCalledWith(expect.objectContaining({ reportId: 'report-1' }), 'other', { period: '2026' });
    wrapper.unmount();
  });

  it('组织范围变化时关闭已显示预览并重新获取租约', async () => {
    userInfo.isSuperAdmin = true;
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.previewPage.mockResolvedValue({ title: '旧组织预览', parameters: [], components: [] });
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '预览已保存草稿')!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('旧组织预览');
    orgRevision.value += 1;
    await flushPromises();
    expect(wrapper.text()).not.toContain('旧组织预览');
    expect(state.releaseEditLease).toHaveBeenCalledWith('report-1', 'lease-1');
    expect(state.acquireEditLease).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it('相同账号重新登录时废弃旧预览和租约', async () => {
    userInfo.isSuperAdmin = true;
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.previewPage.mockResolvedValue({ title: '旧会话预览', parameters: [], components: [] });
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '预览已保存草稿')!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('旧会话预览');
    accessState.accessToken = 'session-two';
    await flushPromises();
    expect(wrapper.text()).not.toContain('旧会话预览');
    expect(state.releaseEditLease).toHaveBeenCalledWith('report-1', 'lease-1');
    expect(state.acquireEditLease).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it('旧会话保存完成不能解除新会话的保存状态', async () => {
    let finishOld!: () => void;
    let finishNew!: () => void;
    state.saveDraft.mockReset()
      .mockImplementationOnce(() => new Promise<void>((resolve) => { finishOld = resolve; }))
      .mockImplementationOnce(() => new Promise<void>((resolve) => { finishNew = resolve; }));
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    await wrapper.get('[data-editor]').trigger('click');
    await wrapper.findAll('button').find((item) => item.text() === '保存设计')!.trigger('click');
    accessState.accessToken = 'session-two';
    await flushPromises();
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeUndefined();
    await wrapper.get('[data-editor]').trigger('click');
    await wrapper.findAll('button').find((item) => item.text() === '保存设计')!.trigger('click');
    expect(state.saveDraft).toHaveBeenCalledTimes(2);
    finishOld();
    await flushPromises();
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    state.getDraft.mockResolvedValue({ ...initial, optimisticLock: 2, definitionVersion: 3 });
    finishNew();
    await flushPromises();
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
});
