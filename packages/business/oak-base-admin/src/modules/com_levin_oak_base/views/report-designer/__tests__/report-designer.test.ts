vi.mock('../../report-center/report-simulation-engine',()=>({simulate:vi.fn(async()=>[])}));
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, KeepAlive, nextTick, reactive, ref } from 'vue';
import { message } from 'ant-design-vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  startDraft: vi.fn(), designVersions: vi.fn(), submitReview: vi.fn(), saveAndSubmit: vi.fn(),
  history: vi.fn(), rollbackPublished: vi.fn(),
  capabilities: vi.fn(), designCapabilities: vi.fn(), acquireEditLease: vi.fn(), renewEditLease: vi.fn(), releaseEditLease: vi.fn(),
  getDraft: vi.fn(), catalog: vi.fn(), designCatalog: vi.fn(), designDataSources: vi.fn(), designDataSourceMetadata: vi.fn(), saveDraft: vi.fn(), push: vi.fn(), previewPage: vi.fn(),
  workingPage: vi.fn(), workingQuery: vi.fn(), previewQuery: vi.fn(), datasetPage: vi.fn(), datasetQuery: vi.fn(), canEdit: true, canPreview: true, canSubmit: true, canCatalog: true, canDesignCatalog: true,
  sharedList: vi.fn(), sharedPublished: vi.fn(), sharedCopy: vi.fn(), canShare: true, canReadShared: true,
}));
const route = reactive<{ query: { reportId: string; tenantId?: string } }>({ query: { reportId: 'report-1' } });
const userInfo = reactive({ id: 'actor', isSuperAdmin: false });
const accessState = reactive({ accessCodes: [] as string[], accessToken: 'session-one' });
const orgRevision = ref(0);
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: state.push }),
  onBeforeRouteLeave: vi.fn(), onBeforeRouteUpdate: vi.fn() }));
vi.mock('../../../api/report-definition-management-service', () => ({
  ReportDefinitionManagementService: class { constructor() { return state; } },
}));
vi.mock('../../../api/report-preview-service', () => ({ ReportPreviewService: class {
  workingPage = state.workingPage; workingQuery = state.workingQuery; page = state.previewPage; query = state.previewQuery; datasetPage = state.datasetPage; datasetQuery = state.datasetQuery;
} }));
vi.mock('../../../api/report-shared-dataset-service', () => ({ reportSharedDatasetService: {
  list: state.sharedList, published: state.sharedPublished, copyFromReport: state.sharedCopy,
} }));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => ({ userInfo }),
  useAccessStore: () => accessState }));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({ useRbacAccess: () => ({ hasPermission: (permissions: string[]) =>
  (!permissions.includes('acquireEditLease') || state.canEdit) && (!permissions.includes('catalog') || state.canCatalog)
    && (!permissions.includes('submitReview') || state.canSubmit)
    && (!permissions.includes('page') || state.canPreview)
    && (!permissions.includes('designCatalog') || state.canDesignCatalog)
    && (!permissions.includes('copyFromReport') || state.canShare)
    && (!permissions.includes('published') && !permissions.includes('list') || state.canReadShared) }) }));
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
import { resetReportTenantView, setReportTenantView } from '../../../api/report-request-service';

const stubs = {
  ATooltip: { template: '<span><slot/></span>' },
  Page: { template: '<div><slot /></div>' },
  AButton: { props: ['disabled'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  AAlert: { props: ['message'], template: '<div>{{ message }}</div>' },
  ASpin: { props: ['spinning'], template: '<div><slot /></div>' },
  AModal: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
  ReportDesignEditor: { props: ['modelValue', 'disabled', 'allowSharedDatasets', 'allowShareDataset', 'allowSavedDataPreview', 'allowExternalDataSources', 'externalSourceProvider'], emits: ['external-loading', 'update:modelValue', 'preview-saved-dataset', 'share-dataset', 'copy-shared-dataset', 'close-shared-dataset'],
    template: '<div><button data-editor :disabled="disabled" @click="$emit(\'update:modelValue\', { title: \'修改\', components: [] })">设计</button><slot name="shared-datasets" :finish="() => {}"/></div>' },
  ReportRuntimeView: { props: ['page', 'query', 'targetTenantId'], template: '<div data-preview>{{ page.title }}</div>' },
};
const initial = { reportId: 'report-1', name: '测试报表', orgId: 'org', optimisticLock: 1,
  definitionVersion: 2, draft: { title: '原设计', components: [] } };

describe('独立报表设计页面', () => {
  beforeEach(() => {
    vi.clearAllMocks(); route.query.reportId = 'report-1'; delete route.query.tenantId; userInfo.isSuperAdmin = false; orgRevision.value = 0; accessState.accessToken = 'session-one'; state.canEdit = true; state.canPreview = true; state.canSubmit = true; state.canCatalog = true; state.canDesignCatalog = true; state.canShare = true; state.canReadShared = true;
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: false });
    state.designCapabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.acquireEditLease.mockResolvedValue('lease-1'); state.renewEditLease.mockResolvedValue(true);
    state.releaseEditLease.mockResolvedValue(true); state.getDraft.mockReset().mockResolvedValue(initial);
    state.catalog.mockResolvedValue({ sources: [], conditionSources: [], relations: [] }); state.designCatalog.mockResolvedValue({ sources: [], conditionSources: [], relations: [] }); state.saveDraft.mockResolvedValue(undefined);
    state.sharedCopy.mockResolvedValue('shared-id'); state.sharedList.mockResolvedValue({ items: [], totals: 0 });
  });

  const versionStubs = {
    ASelect: { props: ['options'], emits: ['dropdownVisibleChange','select'],
      template: `<div><button data-open @click="$emit('dropdownVisibleChange', true)">历史版本</button>
        <button v-for="o in options" :key="o.value" :data-vno="o.value" @click="$emit('select', o.value)">{{o.label}}</button></div>` },
    ...stubs,
    AModal: { props: ['open', 'okText'], emits: ['ok'], template: `<div v-if="open"><header><slot name="title"/></header><slot/><footer><slot name="footer"/></footer><button v-if="okText" @click="$emit('ok')">{{okText}}</button></div>` },
    ATextarea: { props: ['value'], emits: ['update:value'], template: `<textarea :value="value" @input="$emit('update:value', $event.target.value)" />` },
  };
  const approved = [
    { revision: 1, recordedAt: '2026-11-30T08:23:45', online: true },
    { revision: 2, recordedAt: '2026-12-01T11:00:00' },
  ];

  it.each([false, true])('已有正式版本时选基础版本，确认前不写入或占用，确认 %s', async confirmed => {
    state.getDraft.mockResolvedValueOnce({ ...initial, draft: null, hasDraft: false, latestApprovedVersion: 2,
      draftReviewStatus: 'Approved' }).mockResolvedValueOnce({ ...initial, hasDraft: true, draftReviewStatus: 'Draft',
      baseVersion: 2, baseApprovedAt: approved[1]!.recordedAt });
    state.designVersions.mockResolvedValueOnce(approved);
    const wrapper = mount(Designer, { global: { stubs: versionStubs } });
    try {
      await flushPromises();
      expect(state.startDraft).not.toHaveBeenCalled();
      expect(state.acquireEditLease).not.toHaveBeenCalled();
      expect(wrapper.get('input:checked').element.closest('label')?.textContent).toContain('2026-12-01 11:00:00.000');
      expect(wrapper.text()).toContain('V2 · 2026-12-01 11:00:00.000');
      await wrapper.findAll('button').find(item => item.text() === (confirmed ? '开始设计' : '取消'))!.trigger('click');
      await flushPromises();
      if (confirmed) {
        expect(state.startDraft).toHaveBeenCalledWith({ reportId: 'report-1', expectedLock: 1, expectedDefinitionVersion: 2 }, 2);
        expect(wrapper.text()).not.toContain('基于 V2 · 2026-12-01 11:00:00.000');
        expect(wrapper.get('[data-editor]').exists()).toBe(true);
        expect(state.acquireEditLease).toHaveBeenCalledTimes(1);
      } else {
        expect(state.startDraft).not.toHaveBeenCalled();
        expect(state.acquireEditLease).not.toHaveBeenCalled();
        expect(state.push).toHaveBeenCalledWith('/clob/V1/ReportDefinition');
      }
    } finally { wrapper.unmount(); }
  });

  it('待审草稿只读，不申请占用或再次提审', async () => {
    state.getDraft.mockResolvedValueOnce({ ...initial, hasDraft: true, draftReviewStatus: 'AuditPending-待审核',
      changeDescription: '修订日期条件' });
    const wrapper = mount(Designer, { global: { stubs: versionStubs } });
    try {
      await flushPromises();
      expect(state.acquireEditLease).not.toHaveBeenCalled();
      expect(wrapper.text()).toContain('修订日期条件');
      expect(wrapper.text()).not.toContain('提交审核');
      expect(wrapper.text()).not.toContain('保存+提审');
      expect(wrapper.findAll('button').some(button => button.text() === '保存')).toBe(false);
      expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    } finally { wrapper.unmount(); }
  });

  it.each([true, false])('提审前要求说明，成功后释放并返回管理列表，有未保存变更 %s', async changed => {
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.getDraft.mockResolvedValueOnce({ ...initial, hasDraft: true, draftReviewStatus: 'AuditRejected',
      rejectionReason: '请修订日期条件', menuId: 'menu' });
    const wrapper = mount(Designer, { global: { stubs: versionStubs } });
    try {
      await flushPromises();
      expect(wrapper.text()).toContain('请修订日期条件');
      expect(wrapper.findAll('.report-designer-actions button').map(button => button.text()).slice(-3))
        .toEqual(['保存', '保存+预览', '保存+提审']);
      if (changed) await wrapper.get('[data-editor]').trigger('click');
      const button = () => wrapper.findAll('button').filter(item => item.text() === '保存+提审').at(-1)!;
      await button().trigger('click');
      expect(button().attributes('disabled')).toBeDefined();
      await wrapper.get('textarea').setValue('  修改日期 ');
      await button().trigger('click');
      await flushPromises();
      expect(state.saveDraft).not.toHaveBeenCalled();
      if (changed) {
        expect(state.saveAndSubmit).toHaveBeenCalledWith(expect.objectContaining({ changeDescription: '修改日期', leaseId: 'lease-1',
          expectedDefinitionVersion: 2, expectedLock: 1, design: { title: '修改', components: [] } }));
        expect(state.submitReview).not.toHaveBeenCalled();
      } else {
        expect(state.submitReview).toHaveBeenCalledWith({ reportId: 'report-1', expectedLock: 1, expectedDefinitionVersion: 2 }, '修改日期');
        expect(state.saveAndSubmit).not.toHaveBeenCalled();
      }
      expect(state.releaseEditLease).toHaveBeenCalledTimes(1);
      expect(state.push).toHaveBeenCalledWith('/clob/V1/ReportDefinition');
    } finally { wrapper.unmount(); }
  });

  it('下拉才查历史，切换只读并返回不丢失草稿与撤销栈', async () => {
    state.history.mockResolvedValueOnce(approved);
    state.capabilities.mockResolvedValue({writeEnabled:true,savedPreviewEnabled:true});
    state.getDraft.mockResolvedValueOnce({ ...initial, latestApprovedVersion:2, onlineVersion:1 });
    state.previewPage.mockResolvedValueOnce({title:'历史内容',components:[]});
    const wrapper = mount(Designer, {global:{stubs:versionStubs}});
    try {
      await flushPromises();
      await wrapper.get('[data-editor]').trigger('click');
      expect(state.history).not.toHaveBeenCalled();
      await wrapper.get('[data-open]').trigger('click'); await flushPromises();
      expect(state.history).toHaveBeenCalledTimes(1);
      expect(state.previewPage).not.toHaveBeenCalled();
      await wrapper.get('[data-vno="2"]').trigger('click'); await flushPromises();
      expect(state.previewPage).toHaveBeenCalledWith(expect.objectContaining({historyRevision:2}));
      expect(wrapper.get('[aria-label="只读历史版本"]').text()).toContain('历史内容');
      expect(wrapper.text()).not.toContain('回滚到此版本');
      const click = async (label:string) => {
        await wrapper.findAll('button').find(item=>item.text()===label)!.trigger('click');
        await flushPromises();
      };
      expect(wrapper.text()).not.toContain('返回当前设计');
      expect(wrapper.get('[data-vno]').attributes('data-vno')).toBe('current');
      await click('当前设计');
      const title=()=>wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue').title;
      expect(title()).toBe('修改');
      await click('撤销'); expect(title()).toBe(initial.draft.title);
      await click('重做'); expect(title()).toBe('修改');
      expect(state.getDraft).toHaveBeenCalledTimes(1);
      expect(state.rollbackPublished).not.toHaveBeenCalled();
      expect(state.saveDraft).not.toHaveBeenCalled();
    } finally {wrapper.unmount();}
  });

  it('返回当前设计后迟到的历史响应不能覆盖画布', async () => {
    state.history.mockResolvedValueOnce(approved);
    state.capabilities.mockResolvedValue({writeEnabled:true,savedPreviewEnabled:true});
    state.getDraft.mockResolvedValueOnce({...initial, latestApprovedVersion:2});
    let finish!: (value: unknown) => void;
    state.previewPage.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    const wrapper=mount(Designer,{global:{stubs:versionStubs}});
    try {
      await flushPromises();
      await wrapper.get('[data-editor]').trigger('click');
      await wrapper.get('[data-open]').trigger('click'); await flushPromises();
      await wrapper.get('[data-vno="1"]').trigger('click'); await flushPromises();
      state.history.mockImplementationOnce(() => new Promise(() => {}));
      await wrapper.get('[data-open]').trigger('click'); await flushPromises();
      await wrapper.get('[data-vno="current"]').trigger('click');
      finish({title:'迟到的快照',components:[]}); await flushPromises();
      expect(wrapper.find('[aria-label="只读历史版本"]').exists()).toBe(false);
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue').title).toBe('修改');
      expect(state.saveDraft).not.toHaveBeenCalled();
    } finally {wrapper.unmount();}
  });

  it('没有正式版本时不显示历史下拉', async () => {
    state.capabilities.mockResolvedValue({writeEnabled:true,savedPreviewEnabled:true});
    const wrapper = mount(Designer, {global:{stubs:versionStubs}});
    try {
      await flushPromises();
      expect(wrapper.find('[data-open]').exists()).toBe(false);
      expect(state.history).not.toHaveBeenCalled();
    } finally {wrapper.unmount();}
  });

  it('浏览器离开只释放当前锁一次，返回缓存页重新获取', async () => {
    const wrapper = mount(Designer, {global:{stubs}});
    try {
      await flushPromises();
      window.dispatchEvent(new Event('pagehide'));
      window.dispatchEvent(new Event('pagehide'));
      await flushPromises();
      expect(state.releaseEditLease).toHaveBeenCalledTimes(1);
      expect(state.releaseEditLease).toHaveBeenCalledWith('report-1','lease-1');
      window.dispatchEvent(new Event('pageshow'));
      await flushPromises();
      expect(state.acquireEditLease).toHaveBeenCalledTimes(2);
    } finally { wrapper.unmount(); }
  });
  it('刷新只保护未保存草稿，撤销和卸载后解除',async()=>{
    const wrapper=mount(Designer,{global:{stubs}});
    const leave=()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}));
    try{
      await flushPromises();
      expect(leave()).toBe(true);
      await wrapper.get('[data-editor]').trigger('click');
      await flushPromises();
      expect(leave()).toBe(false);
      await wrapper.findAll('button').find(b=>b.text()==='撤销')!.trigger('click');
      expect(leave()).toBe(true);
    }finally{wrapper.unmount()}
    expect(leave()).toBe(true);
  });
  it('同次会话两次保存都能撤销和重做，撤销不写入，关闭重开只读取最后保存内容', async () => {
    let stored = initial;
    state.getDraft.mockImplementation(async () => stored);
    state.saveDraft.mockImplementation(async ({ design }) => {
      stored = { ...stored, draft: design, definitionVersion: stored.definitionVersion + 1, optimisticLock: stored.optimisticLock + 1 };
    });
    const wrapper = mount(Designer, { global: { stubs } });
    const editor = () => wrapper.getComponent(stubs.ReportDesignEditor);
    const button = (name: string) => wrapper.findAll('button').find(item => item.text() === name)!;
    const edit = async (title: string) => {
      editor().vm.$emit('update:modelValue', { title, components: [] });
      await flushPromises();
    };
    try {
      await flushPromises();
      for (const title of ['第一次保存', '第二次保存']) {
        await edit(title);
        await button('保存').trigger('click');
        await flushPromises();
      }
      expect(button('保存').attributes('disabled')).toBeDefined();
      await button('撤销').trigger('click');
      expect(editor().props('modelValue').title).toBe('第一次保存');
      await button('撤销').trigger('click');
      expect(editor().props('modelValue').title).toBe('原设计');
      await button('重做').trigger('click');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true }));
      await flushPromises();
      expect(editor().props('modelValue').title).toBe('第二次保存');
      expect(button('保存').attributes('disabled')).toBeDefined();
      for (let i = 0; i < 45; i++) await edit('编辑' + i);
      for (let i = 0; i < 40; i++) await button('撤销').trigger('click');
      expect(editor().props('modelValue').title).toBe('第二次保存');
      await button('撤销').trigger('click');
      expect(editor().props('modelValue').title).toBe('第一次保存');
      expect(state.saveDraft).toHaveBeenCalledTimes(2);
      expect(stored.draft.title).toBe('第二次保存');
    } finally { wrapper.unmount(); }
    const reopened = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      expect(reopened.getComponent(stubs.ReportDesignEditor).props('modelValue').title).toBe('第二次保存');
      for (const label of ['撤销', '重做']) {
        expect(reopened.findAll('button').find(item => item.text() === label)!.attributes('disabled')).toBeDefined();
      }
      expect(state.saveDraft).toHaveBeenCalledTimes(2);
    } finally { reopened.unmount(); }
  });

  it('新草稿保存中和回读失败时均不打开预览或模拟', async () => {
    state.getDraft.mockResolvedValueOnce({ ...initial, draft: null });
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      const disabled = () => expect(wrapper.get('[aria-label="保存+预览"]').attributes('disabled')).toBeDefined();
      expect(wrapper.get('[aria-label="保存+预览"]').attributes('disabled')).toBeUndefined();
      await wrapper.get('[data-editor]').trigger('click');
      let reject!: (cause: Error) => void;
      state.getDraft.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
      await wrapper.get('[aria-label="保存+预览"]').trigger('click');
      await flushPromises();
      disabled();
      reject(new Error('回读失败'));
      await flushPromises();
      disabled();
      expect(state.previewPage).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); }
  });

  it('外部已更新版本时不预览与当前画布不一致的草稿', async () => {
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      state.getDraft.mockResolvedValueOnce({ ...initial, definitionVersion: 3, optimisticLock: 2 });
      await wrapper.findAll('button').find(b => b.text() === '保存+预览')!.trigger('click');
      await flushPromises();
      expect(state.previewPage).not.toHaveBeenCalled();
      expect(wrapper.get('[aria-label="保存+预览"]').attributes('disabled')).toBeDefined();
    } finally { wrapper.unmount(); }
  });

  it('撤销重做保持本地，预览前必须保存并回读版本', async () => {
    state.capabilities.mockResolvedValue({writeEnabled:true,savedPreviewEnabled:true});
    state.workingPage.mockResolvedValue({ title:'未保存的预览',components:[] });
    const wrapper = mount(Designer,{global:{stubs}});
    try {
      await flushPromises();
      await wrapper.get('[data-editor]').trigger('click');
      await flushPromises();
      const click = async (name:string) => wrapper.findAll('button').find(b=>b.text()===name)!.trigger('click');
      await click('撤销');
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue').title).not.toBe('修改');
      await click('重做');
      state.getDraft.mockResolvedValue({...initial,optimisticLock:2,definitionVersion:3,draft:{title:'修改',components:[]}});
      expect(wrapper.text()).not.toContain('分辨率模拟');
      expect(wrapper.text()).not.toContain('预览整张报表（示例数据）');
      expect(wrapper.get('[aria-label="保存+预览"]').attributes('disabled')).toBeUndefined();
      state.previewPage.mockResolvedValue({ title: '真实预览', components: [] });
      await click('保存+预览');
      await flushPromises();
      expect(state.saveDraft).toHaveBeenCalledTimes(1);
      expect(state.getDraft).toHaveBeenCalledTimes(2);
      expect(state.submitReview).not.toHaveBeenCalled();
      expect(state.saveAndSubmit).not.toHaveBeenCalled();
      expect(wrapper.text()).toContain('真实预览');
      expect(state.workingPage).not.toHaveBeenCalled();
      expect(state.saveDraft).toHaveBeenCalledWith(expect.objectContaining({reportId:'report-1',design:expect.objectContaining({title:'修改'})}));
      expect(state.previewPage).toHaveBeenCalledWith(expect.objectContaining({expectedDefinitionVersion:3}));
    } finally { wrapper.unmount(); }
  });

  it('无修改时保存+预览不写入，预览目录失败不打开空窗口', async () => {
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.previewPage.mockRejectedValueOnce(new Error('没有预览权限')).mockResolvedValueOnce({title:'真实数据',components:[]});
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      const preview = wrapper.get('[aria-label="保存+预览"]');
      const saveOnly = wrapper.findAll('button').find(item => item.text() === '保存')!;
      expect(saveOnly.attributes('disabled')).toBeDefined();
      await preview.trigger('click');
      await flushPromises();
      expect(wrapper.find('[data-preview]').exists()).toBe(false);
      await preview.trigger('click');
      await flushPromises();
      expect(wrapper.text()).toContain('真实数据');
      expect(state.saveDraft).not.toHaveBeenCalled();
      expect(state.previewPage).toHaveBeenLastCalledWith({ reportId:'report-1', expectedDefinitionVersion:2, expectedLock:1 });
    } finally { wrapper.unmount(); }
  });

  it('保存+预览写入被拒时保留编辑，不调用真实查询或提审', async () => {
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.saveDraft.mockRejectedValueOnce({ httpStatusCode: 400, msg: '报表配置无效或无权操作，请检查配置' });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      await wrapper.get('[data-editor]').trigger('click');
      await wrapper.get('[aria-label="保存+预览"]').trigger('click');
      await flushPromises();
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue').title).toBe('修改');
      expect(state.previewPage).not.toHaveBeenCalled();
      expect(state.submitReview).not.toHaveBeenCalled();
      expect(state.saveAndSubmit).not.toHaveBeenCalled();
      expect(state.releaseEditLease).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); }
  });

  it.each(['same', 'source', 'relation', 'field'])('保存+预览仅接受系统来源等价写法，拒绝来源、关联和字段变化 %s', async mode => {
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    const dataset = { id: 'data', root: 'users', fields: [{ name:'name' }], relations: [], filters: [], scopeConditions: [] };
    const draft = { ...initial.draft, datasets: [{ ...dataset, dataSourceId: '__system__', externalRelations: [] }] };
    state.getDraft.mockResolvedValueOnce({ ...initial, draft });
    const difference = mode === 'source' ? { dataSourceId: 'external-1' }
      : mode === 'relation' ? { externalRelations: [{ leftSource: 'users' }] }
      : mode === 'field' ? { fields: [{ name: 'email' }] } : {};
    state.getDraft.mockResolvedValueOnce({ ...initial, optimisticLock: 2, definitionVersion: 3,
      draft: { ...draft, title: '修改', datasets: [{ ...dataset, ...difference }] } });
    state.previewPage.mockResolvedValue({ title: '预览结果', components: [] });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('update:modelValue', { ...draft, title:'修改' });
      await flushPromises();
      await wrapper.get('[aria-label="保存+预览"]').trigger('click');
      await flushPromises();
      expect(state.saveDraft).toHaveBeenCalledTimes(1);
      expect(state.previewPage).toHaveBeenCalledTimes(mode === 'same' ? 1 : 0);
      expect(wrapper.find('[data-preview]').exists()).toBe(mode === 'same');
      if (mode !== 'same') expect(wrapper.text()).toContain('请保留内容并重新打开');
    } finally { wrapper.unmount(); }
  });

  it('保存+预览校验回读内容，锁和版本正确但内容不符也不打开',async()=>{
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      state.getDraft.mockResolvedValueOnce({ ...initial, optimisticLock: 2, definitionVersion: 3 });
      await wrapper.get('[data-editor]').trigger('click');
      await wrapper.get('[aria-label="保存+预览"]').trigger('click');
      await flushPromises();
      expect(state.previewPage).not.toHaveBeenCalled();
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue').title).toBe('修改');
      expect(wrapper.text()).toContain('请保留内容并重新打开');
    } finally { wrapper.unmount(); }
  });

  it.each(['success', 'failure', 'cancel', 'pending', 'permission', 'local', 'expired'])('只允许从有效整页预览提交同一份草稿 %s', async mode => {
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.canSubmit = mode !== 'permission';
    state.getDraft.mockResolvedValue({ ...initial, hasDraft: true, menuId: 'menu',
      draftReviewStatus: mode === 'pending' ? 'AuditPending' : 'Draft' });
    state.previewPage.mockResolvedValue({ title:'整页预览', components:[] });
    state.datasetPage.mockResolvedValue({ title:'局部预览', components:[] });
    const wrapper = mount(Designer, { global: { stubs: versionStubs } });
    try {
      await flushPromises();
      if (mode === 'local') wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('preview-saved-dataset','dataset');
      else await wrapper.get(mode === 'pending' ? '[aria-label="预览"]' : '[aria-label="保存+预览"]').trigger('click');
      await flushPromises();
      expect(wrapper.find('[data-preview]').exists()).toBe(true);
      if (mode === 'expired') {
        wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('update:modelValue', { ...initial.draft, title:'新修改' });
        await flushPromises();
      }
      const entry = wrapper.find('header button');
      if (['permission','pending','local','expired'].includes(mode)) {
        expect(entry.exists()).toBe(false);
        return;
      }
      await entry.trigger('click');
      if (mode === 'failure') state.submitReview.mockRejectedValueOnce({ httpStatusCode: 400, msg:'报表配置无效或无权操作，请检查配置' });
      if (mode !== 'cancel') await wrapper.get('textarea').setValue('核对整页');
      await wrapper.findAll('footer button').find(item => item.text() === (mode === 'cancel' ? '取消' : '提交审核'))!.trigger('click');
      await flushPromises();
      expect(state.saveDraft).not.toHaveBeenCalled();
      expect(state.saveAndSubmit).not.toHaveBeenCalled();
      if (mode === 'cancel') expect(state.submitReview).not.toHaveBeenCalled();
      else expect(state.submitReview).toHaveBeenCalledWith({ reportId:'report-1', expectedLock:1, expectedDefinitionVersion:2 }, '核对整页');
      expect(wrapper.find('[data-preview]').exists()).toBe(mode !== 'success');
      expect(state.releaseEditLease).toHaveBeenCalledTimes(mode === 'success' ? 1 : 0);
      expect(state.push).toHaveBeenCalledTimes(mode === 'success' ? 1 : 0);
    } finally { wrapper.unmount(); }
  });

  it('外部来源提供者将所选租户传给来源和元数据接口', async () => {
    route.query.tenantId = 'tenant-a';
    state.designDataSources.mockResolvedValue([]); state.designDataSourceMetadata.mockResolvedValue({ dataSourceId: 'source', tables: [] });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      const provider = wrapper.getComponent(stubs.ReportDesignEditor).props('externalSourceProvider');
      await provider.list(); await provider.metadata('source');
      expect(state.designDataSources).toHaveBeenCalledWith('tenant-a');
      expect(state.designDataSourceMetadata).toHaveBeenCalledWith('source', 'tenant-a');
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('allowExternalDataSources')).toBe(false);
    } finally { wrapper.unmount(); }
  });

  it('所选租户的设计读取、租约及保存使用同一租户范围', async () => {
    route.query.tenantId = 'tenant-1';
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.previewPage.mockResolvedValue({ title: '预览', components: [] });
    state.getDraft.mockResolvedValueOnce({...initial,tenantId:'tenant-1'}).mockResolvedValue({
      ...initial, tenantId:'tenant-1', optimisticLock:2, definitionVersion:3, draft:{title:'修改',components:[]},
    });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      expect(state.acquireEditLease).toHaveBeenCalledWith('report-1', 'tenant-1');
      expect(state.getDraft).toHaveBeenCalledWith('report-1', 'tenant-1');
      expect(state.designCatalog).toHaveBeenCalledWith('tenant-1');
      expect(state.catalog).not.toHaveBeenCalled();
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('allowSavedDataPreview')).toBe(true);
      await wrapper.get('[data-editor]').trigger('click');
      await (wrapper.vm as unknown as { save: () => Promise<void> }).save();
      expect(state.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ reportId: 'report-1', tenantId: 'tenant-1', leaseId: 'lease-1' }));
      expect(state.getDraft).toHaveBeenLastCalledWith('report-1', 'tenant-1');
      await wrapper.findAll('button').find((button) => button.text() === '保存+预览')!.trigger('click');
      await flushPromises();
      expect(state.previewPage).toHaveBeenCalledWith({ reportId: 'report-1', expectedLock: 2, expectedDefinitionVersion: 3, tenantId: 'tenant-1' });
      expect(wrapper.getComponent(stubs.ReportRuntimeView).props('targetTenantId')).toBe('tenant-1');
      state.datasetPage.mockResolvedValue({ title: '单数据集', parameters: [], components: [] });
      wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('preview-saved-dataset', 'standalone');
      await flushPromises();
      expect(wrapper.getComponent(stubs.ReportRuntimeView).props('targetTenantId')).toBe('tenant-1');
      expect(state.datasetPage).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-1' }), 'standalone');
    } finally { wrapper.unmount(); }
  });

  it('所选租户缺少共享能力时不能使用站点权限替代', async () => {
    route.query.tenantId = 'tenant-1';
    state.capabilities.mockResolvedValue({ writeEnabled: true, siteLocalSharedEnabled: true });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      const editor = wrapper.getComponent(stubs.ReportDesignEditor);
      expect(editor.props('allowSharedDatasets')).toBe(false);
      editor.vm.$emit('copy-shared-dataset'); await flushPromises();
      expect(state.sharedList).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); }
  });

  it('所选租户的共享引用读取带目标租户', async () => {
    route.query.tenantId = 'tenant-1';
    state.capabilities.mockResolvedValue({ writeEnabled: true, siteLocalSharedEnabled: false, selectedTenantOperations: { shared: true } });
    state.getDraft.mockResolvedValue({ ...initial, draft: { title: '原设计', components: [], datasets: [] } });
    state.sharedList.mockResolvedValue({ items: [{ id: 'shared', name: '用户数据' }], totals: 1 });
    state.sharedPublished.mockResolvedValue({ id: 'shared', name: '用户数据', publishedVersion: 2,
      definition: { id: 's', root: 'users', relations: [], fields: [], filters: [] } });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('copy-shared-dataset'); await flushPromises();
      expect(state.sharedList).toHaveBeenCalledWith({ pageIndex: 1, pageSize: 20, publishedOnly: true, tenantId: 'tenant-1' });
      await wrapper.findAll('button').find((item) => item.text() === '引用')!.trigger('click'); await flushPromises();
      expect(state.sharedPublished).toHaveBeenCalledWith('shared', 'tenant-1');
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue').datasets[0]).toMatchObject({ sharedDatasetId: 'shared', sharedDatasetVersion: 2 });
    } finally { wrapper.unmount(); }
  });

  it('身份失效强制切回公共视角时丢弃旧视角在途草稿', async () => {
    let finish!: (value: unknown) => void;
    expect(setReportTenantView(true, true)).toBe(true);
    state.getDraft.mockReset().mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockResolvedValue(initial);
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    resetReportTenantView(); await flushPromises();
    finish({ ...initial, name: '旧站点草稿' }); await flushPromises();
    expect(wrapper.text()).not.toContain('旧站点草稿');
    wrapper.unmount();
  });
  it('站点视角开放本地草稿及数据集预览但不开放共享引用', async () => {
    expect(setReportTenantView(true, true)).toBe(true);
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true }); userInfo.isSuperAdmin = true;
    const wrapper = mount(Designer, { global: { stubs } }); await flushPromises();
    const editor = wrapper.getComponent(stubs.ReportDesignEditor);
    expect(editor.props('allowSharedDatasets')).toBe(false);
    expect(editor.props('allowShareDataset')).toBe(true);
    expect(editor.props('allowSavedDataPreview')).toBe(true);
    expect(wrapper.text()).toContain('数据集引用暂不可用');
    expect(wrapper.text()).toContain('保存+预览');
    wrapper.unmount(); resetReportTenantView();
  });
  it('站点共享引用需要服务端能力，并使用已发布版本', async () => {
    expect(setReportTenantView(true, true)).toBe(true);
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true, siteLocalSharedEnabled: true });
    state.getDraft.mockResolvedValue({ ...initial, draft: { title: '原设计', components: [], datasets: [] } });
    state.sharedList.mockResolvedValue({ items: [{ id: 'shared', name: '共享数据' }], totals: 1 });
    state.sharedPublished.mockResolvedValue({ id: 'shared', name: '共享数据', publishedVersion: 2,
      definition: { id: 's', root: 'users', relations: [], fields: [], filters: [] } });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('allowSharedDatasets')).toBe(true);
      wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('copy-shared-dataset'); await flushPromises();
      await wrapper.findAll('button').find((item) => item.text() === '引用')!.trigger('click'); await flushPromises();
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue').datasets[0]).toMatchObject({ sharedDatasetId: 'shared', sharedDatasetVersion: 2 });
    } finally { wrapper.unmount(); resetReportTenantView(); }
  });
  it('外部数据集未完成验收时，即使收到能力提示也不开放入口', async () => {
    state.capabilities.mockResolvedValue({ writeEnabled: true, externalDatasetAvailable: true });
    const wrapper = mount(Designer, { global: { stubs } }); await flushPromises();
    expect(wrapper.getComponent(stubs.ReportDesignEditor).props('allowExternalDataSources')).toBe(false);
    wrapper.unmount();
  });
  it('普通报表设计者可预览已保存草稿，仅查看者不可预览', async () => {
    userInfo.isSuperAdmin = false;
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    const designer = mount(Designer, { global: { stubs } }); await flushPromises();
    expect(designer.text()).toContain('保存+预览');
    expect(designer.getComponent(stubs.ReportDesignEditor).props('allowSavedDataPreview')).toBe(true);
    designer.unmount();
    state.canEdit = false;
    const previewer = mount(Designer, { global: { stubs } }); await flushPromises();
    expect(previewer.get('[aria-label="预览"]').text()).toBe('预览');
    expect(previewer.text()).not.toContain('保存+预览');
    expect(previewer.get('[data-editor]').attributes('disabled')).toBeDefined();
    previewer.unmount();
    state.canPreview = false;
    const viewer = mount(Designer, { global: { stubs } }); await flushPromises();
    expect(viewer.find('[aria-label="预览"]').exists()).toBe(false);
    expect(viewer.text()).not.toContain('保存+预览');
    expect(viewer.getComponent(stubs.ReportDesignEditor).props('allowSavedDataPreview')).toBe(false);
    viewer.unmount();
  });

  it('打开缺少默认范围的旧数据集可直接另存，手动修改条件后仍须先保存', async () => {
    const dataset = { id: 'legacy', title: '组织人数', root: 'users', relations: [], fields: [], filters: [] };
    state.getDraft.mockResolvedValue({ ...initial, draft: { ...initial.draft, datasets: [dataset] } });
    state.catalog.mockResolvedValue({ sources: [{ id: 'users', scopeCapabilities: { tenant: true, organization: true } }],
      conditionSources: [], relations: [] });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      const editor = wrapper.getComponent(stubs.ReportDesignEditor);
      const current = editor.props('modelValue').datasets[0];
      expect(current.scopeConditions).toEqual([
        { source: 'users', kind: 'TENANT', enabled: true },
        { source: 'users', kind: 'ORGANIZATION', enabled: true },
      ]);
      expect(dataset).not.toHaveProperty('scopeConditions');
      const vm = wrapper.vm as unknown as { confirmShare: () => Promise<void> };
      editor.vm.$emit('share-dataset', 'legacy');
      await vm.confirmShare();
      expect(state.sharedCopy).toHaveBeenCalledWith(expect.objectContaining({ expectedDefinitionVersion: 2, datasetId: 'legacy' }));
      expect(state.saveDraft).not.toHaveBeenCalled();
      current.scopeConditions[1].enabled = false;
      editor.vm.$emit('share-dataset', 'legacy');
      await vm.confirmShare();
      expect(state.sharedCopy).toHaveBeenCalledTimes(1);
    } finally { wrapper.unmount(); }
  });

  it('另存为共享使用已保存报表的版本，拒绝未保存草稿', async () => {
    const dataset = { id: 'dataset1', title: '用户', root: 'users', relations: [], fields: [], filters: [] };
    state.getDraft.mockResolvedValue({ ...initial, draft: { title: '原设计', components: [], datasets: [dataset] } });
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('share-dataset', 'dataset1');
    await flushPromises();
    expect(state.sharedCopy).not.toHaveBeenCalled();
    const vm = wrapper.vm as unknown as { shareName: string; confirmShare: () => Promise<void> };
    expect(vm.shareName).toBe('用户'); vm.shareName = '共享用户'; await vm.confirmShare();
    expect(state.sharedCopy).toHaveBeenCalledWith({ reportId: 'report-1', expectedLock: 1, expectedDefinitionVersion: 2, datasetId: 'dataset1', name: '共享用户' });
    await wrapper.get('[data-editor]').trigger('click');
    wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('share-dataset', 'dataset1');
    await flushPromises();
    expect(state.sharedCopy).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('平台选择租户后可将已保存的数据集另存到原报表范围', async () => {
    route.query.tenantId = 'tenant-1';
    const dataset = { id: 'dataset1', title: '订单', root: 'orders', relations: [], fields: [], filters: [] };
    state.getDraft.mockResolvedValue({ ...initial, draft: { title: '原设计', components: [], datasets: [dataset] } });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('share-dataset', 'dataset1');
      await flushPromises();
      await (wrapper.vm as unknown as { confirmShare: () => Promise<void> }).confirmShare();
      expect(state.sharedCopy).toHaveBeenCalledWith({
        reportId: 'report-1', datasetId: 'dataset1', name: '订单', tenantId: 'tenant-1',
        expectedLock: 1, expectedDefinitionVersion: 2,
      });
    } finally { wrapper.unmount(); }
  });

  it('站点视角另存共享仍提交已保存的报表版本', async () => {
    expect(setReportTenantView(true, true)).toBe(true);
    const dataset = { id: 'dataset1', title: '用户', root: 'users', relations: [], fields: [], filters: [] };
    state.getDraft.mockResolvedValue({ ...initial, draft: { title: '原设计', components: [], datasets: [dataset] } });
    const wrapper = mount(Designer, { global: { stubs } }); await flushPromises();
    wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('share-dataset', 'dataset1'); await flushPromises();
    const vm = wrapper.vm as unknown as { shareName: string; confirmShare: () => Promise<void> };
    vm.shareName = '站点共享'; await vm.confirmShare();
    expect(state.sharedCopy).toHaveBeenCalledWith(expect.objectContaining({ reportId: 'report-1', expectedLock: 1, expectedDefinitionVersion: 2, datasetId: 'dataset1', name: '站点共享' }));
    wrapper.unmount(); resetReportTenantView();
  });

  it('另存名称为空或权限失效时拒绝，取消重开后不接受旧请求结果', async () => {
    const dataset = { id: 'dataset1', title: '用户', root: 'users', relations: [], fields: [], filters: [] };
    state.getDraft.mockResolvedValue({ ...initial, draft: { title: '原设计', components: [], datasets: [dataset] } });
    let finish!: (id: string) => void;
    state.sharedCopy.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const wrapper = mount(Designer, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { shareName: string; shareTarget?: string; shareBusy: boolean;
      confirmShare: () => Promise<void>; closeShare: () => void };
    wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('share-dataset', 'dataset1'); await flushPromises();
    vm.shareName = '  '; await vm.confirmShare(); expect(state.sharedCopy).not.toHaveBeenCalled();
    vm.shareName = '共享用户'; state.canEdit = false; await vm.confirmShare(); expect(state.sharedCopy).not.toHaveBeenCalled();
    state.canEdit = true; state.canShare = false; await vm.confirmShare(); expect(state.sharedCopy).not.toHaveBeenCalled();
    state.canShare = true; const pending = vm.confirmShare(); await vm.confirmShare();
    expect(state.sharedCopy).toHaveBeenCalledTimes(1); expect(vm.shareBusy).toBe(true);
    vm.closeShare(); wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('share-dataset', 'dataset1'); await flushPromises();
    finish('old-id'); await pending; await flushPromises();
    expect(vm.shareTarget).toBe('dataset1'); expect(vm.shareBusy).toBe(false);
    wrapper.unmount();
  });
  it('共享权限在提交后撤销时，不显示迟到的成功提示', async () => {
    const dataset = { id: 'dataset1', title: '用户', root: 'users', relations: [], fields: [], filters: [] };
    state.getDraft.mockResolvedValue({ ...initial, draft: { title: '原设计', components: [], datasets: [dataset] } });
    let finish!: (id: string) => void;
    state.sharedCopy.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const success = vi.spyOn(message, 'success').mockImplementation(() => undefined as never);
    const wrapper = mount(Designer, { global: { stubs } }); await flushPromises();
    const vm = wrapper.vm as unknown as { confirmShare: () => Promise<void>; shareTarget?: string };
    wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('share-dataset', 'dataset1'); await flushPromises();
    const pending = vm.confirmShare(); state.canShare = false; finish('created'); await pending;
    expect(success).not.toHaveBeenCalled(); expect(vm.shareTarget).toBe('dataset1');
    wrapper.unmount(); success.mockRestore();
  });

  it('组织切换后丢弃旧范围的共享数据集响应', async () => {
    const base = { ...initial, draft: { title: '原设计', components: [], datasets: [] } };
    state.getDraft.mockResolvedValue(base);
    state.sharedList.mockResolvedValue({ items: [{ id: 'shared', name: '共享数据' }], totals: 1 });
    let finish!: (value: unknown) => void;
    state.sharedPublished.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('copy-shared-dataset');
    await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '引用')!.trigger('click');
    orgRevision.value++;
    await flushPromises();
    finish({ id: 'shared', publishedVersion: 1, definition: { id: 's', root: 'users', relations: [], fields: [], filters: [] } });
    await flushPromises();
    expect(wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue').datasets).toEqual([]);
    expect(wrapper.text()).not.toContain('共享数据');
    wrapper.unmount();
  });
  it.each(['edit', 'shared'] as const)('共享定义读取中失去 %s 权限时不修改设计', async (revoked) => {
    state.getDraft.mockResolvedValue({ ...initial, draft: { title: '原设计', components: [], datasets: [] } });
    state.sharedList.mockResolvedValue({ items: [{ id: 'shared', name: '共享数据' }], totals: 1 });
    let finish!: (value: unknown) => void;
    state.sharedPublished.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const wrapper = mount(Designer, { global: { stubs } }); await flushPromises();
    wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('copy-shared-dataset'); await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '复制')!.trigger('click');
    if (revoked === 'edit') state.canEdit = false; else state.canReadShared = false;
    finish({ id: 'shared', name: '共享数据', publishedVersion: 1, definition: { id: 's', root: 'users', relations: [], fields: [], filters: [] } });
    await flushPromises();
    expect(wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue').datasets).toEqual([]);
    wrapper.unmount();
  });
  it('关闭来源菜单后忽略翻页响应，再次打开只显示新目录', async () => {
    let resolvePage!: (value: unknown) => void;
    state.sharedList.mockResolvedValueOnce({ items: [{ id: 'one', name: '第一项' }], totals: 21 })
      .mockReturnValueOnce(new Promise(resolve => { resolvePage = resolve; }));
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      const editor = wrapper.getComponent(stubs.ReportDesignEditor);
      editor.vm.$emit('copy-shared-dataset');
      await flushPromises();
      expect(wrapper.text()).toContain('第一项');
      expect(wrapper.find('button[aria-label="引用 第一项"]').exists()).toBe(true);
      expect(wrapper.find('button[aria-label="复制 第一项"]').exists()).toBe(true);
      await wrapper.findAll('button').find(item => item.text() === '下一页')!.trigger('click');
      expect(state.sharedList).toHaveBeenLastCalledWith({ pageIndex: 2, pageSize: 20, publishedOnly: true });
      editor.vm.$emit('close-shared-dataset');
      editor.vm.$emit('copy-shared-dataset');
      resolvePage({ items: [{ id: 'late', name: '旧目录' }], totals: 21 });
      await flushPromises();
      expect(wrapper.text()).not.toContain('旧目录');
      expect(wrapper.text()).toContain('暂无可用的已发布数据集');
    } finally { wrapper.unmount(); }
  });

  it('共享列表读取中失去权限时不打开旧列表', async () => {
    state.getDraft.mockResolvedValue({ ...initial, draft: { title: '原设计', components: [], datasets: [] } });
    let finish!: (value: unknown) => void;
    state.sharedList.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const wrapper = mount(Designer, { global: { stubs } }); await flushPromises();
    wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('copy-shared-dataset');
    state.canReadShared = false; finish({ items: [{ id: 'shared', name: '迟到的共享数据' }], totals: 1 });
    await flushPromises(); expect(wrapper.text()).not.toContain('迟到的共享数据'); wrapper.unmount();
  });

  it('外部目录未返回时不触发保存或预览，加载结束后仍可保存原版本', async () => {
    state.getDraft.mockResolvedValueOnce(initial).mockResolvedValue({ ...initial, optimisticLock: 2, definitionVersion: 3 });
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    const editor = wrapper.getComponent(stubs.ReportDesignEditor);
    await wrapper.get('[data-editor]').trigger('click');
    editor.vm.$emit('external-loading', true); await flushPromises();
    expect(wrapper.findAll('button').find((item) => item.text() === '保存')!.attributes('disabled')).toBeDefined();
    const vm = wrapper.vm as unknown as { save: () => Promise<void>; preview: () => Promise<void> };
    await vm.save(); await vm.preview();
    expect(state.saveDraft).not.toHaveBeenCalled();
    expect(state.previewPage).not.toHaveBeenCalled();
    editor.vm.$emit('external-loading', false); await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '保存')!.trigger('click');
    await flushPromises();
    expect(state.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ expectedLock: 1, expectedDefinitionVersion: 2 }));
    wrapper.unmount();
  });
  const rejection = { httpStatusCode: 400, msg: '报表配置无效或无权操作，请检查配置' };
  it.each([null, 'menu-a'])('保存明确被拒后保持画布和版本，授权后可手动重试 %s', async (menuId) => {
    const draft = { ...initial, menuId };
    state.getDraft.mockResolvedValue(draft);
    state.saveDraft.mockRejectedValueOnce({ response: { status: 400, data: rejection } });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      const save = () => wrapper.findAll('button').find((item) => item.text() === '保存')!;
      await wrapper.get('[data-editor]').trigger('click');
      await save().trigger('click'); await flushPromises();
      expect(wrapper.text()).toContain('本次保存被拒绝');
      expect(wrapper.text().includes('菜单展示权限')).toBe(!!menuId);
      expect(save().attributes('disabled')).toBeUndefined();
      expect(state.saveDraft).toHaveBeenCalledTimes(1);
      state.getDraft.mockResolvedValue({ ...draft, optimisticLock: 2, definitionVersion: 3, draft: { title: '修改', components: [] } });
      await save().trigger('click'); await flushPromises();
      expect(state.saveDraft).toHaveBeenCalledTimes(2);
      expect(state.saveDraft.mock.calls[1]).toEqual(state.saveDraft.mock.calls[0]);
      expect(wrapper.text()).not.toContain('本次保存被拒绝');
    } finally { wrapper.unmount(); }
  });

  it.each(['read', 'conflict', 'timeout', 'mismatch'])('保存结果无法确认时阻止重试 %s', async (mode) => {
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      await wrapper.get('[data-editor]').trigger('click');
      if (mode === 'read') state.getDraft.mockRejectedValueOnce(rejection);
      else state.saveDraft.mockRejectedValueOnce(mode === 'timeout' ? new Error('timeout')
        : { response: { status: mode === 'conflict' ? 409 : 503, data: rejection } });
      const save = wrapper.findAll('button').find((item) => item.text() === '保存')!;
      await save.trigger('click'); await flushPromises();
      expect(save.attributes('disabled')).toBeDefined();
      expect(wrapper.text()).toContain('请保留内容并重新打开');
      expect(wrapper.text()).not.toContain('本次保存被拒绝');
    } finally { wrapper.unmount(); }
  });

  it('打开时获取租约，保存草稿时提交原版本并在离开时释放', async () => {
    state.getDraft.mockResolvedValueOnce(initial).mockResolvedValue({ ...initial, optimisticLock: 2, definitionVersion: 3 });
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(state.acquireEditLease).toHaveBeenCalledWith('report-1');
    await wrapper.get('[data-editor]').trigger('click');
    await wrapper.findAll('button').find((item) => item.text() === '保存')!.trigger('click');
    await flushPromises();
    expect(state.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ reportId: 'report-1', leaseId: 'lease-1',
      expectedLock: 1, expectedDefinitionVersion: 2, design: { title: '修改', components: [] } }));
    wrapper.unmount();
    expect(state.releaseEditLease).toHaveBeenCalledWith('report-1', 'lease-1');
  });

  it('服务端补齐旧数据集范围后，连续保存沿用已确认条件', async () => {
    const dataset = { id: 'data', root: 'users', relations: [], fields: [], filters: [] };
    const old = { ...initial, draft: { ...initial.draft, datasets: [dataset] } };
    const conditions = [{ source: 'users', kind: 'TENANT', enabled: true },
      { source: 'users', kind: 'ORGANIZATION', enabled: true }];
    const normalized = { ...old.draft, datasets: [{ ...dataset, scopeConditions: conditions }] };
    state.getDraft.mockResolvedValueOnce(old)
      .mockResolvedValueOnce({ ...old, optimisticLock: 2, definitionVersion: 3, draft: normalized })
      .mockResolvedValueOnce({ ...old, optimisticLock: 3, definitionVersion: 4, draft: normalized });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      await (wrapper.vm as unknown as { save: () => Promise<void> }).save();
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue').datasets[0].scopeConditions).toEqual(conditions);
      await (wrapper.vm as unknown as { save: () => Promise<void> }).save();
      expect(state.saveDraft).toHaveBeenLastCalledWith(expect.objectContaining({
        expectedLock: 2, expectedDefinitionVersion: 3,
        design: expect.objectContaining({ datasets: [expect.objectContaining({ scopeConditions: conditions })] }),
      }));
    } finally { wrapper.unmount(); }
  });

  it('同步服务端条件时保留保存期间发生的其他设计修改', async () => {
    const dataset = { id: 'data', root: 'users', relations: [], fields: [], filters: [] };
    const old = { ...initial, draft: { ...initial.draft, datasets: [dataset] } };
    const conditions = [{ source: 'users', kind: 'TENANT', enabled: true }];
    state.getDraft.mockResolvedValueOnce(old).mockResolvedValueOnce({ ...old, optimisticLock: 2, definitionVersion: 3,
      draft: { ...old.draft, datasets: [{ ...dataset, scopeConditions: conditions }] } });
    let finish!: () => void;
    state.saveDraft.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      const pending = (wrapper.vm as unknown as { save: () => Promise<void> }).save();
      await flushPromises();
      wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('update:modelValue', { ...old.draft, title: '保存期间的新标题' });
      await nextTick(); finish(); await pending; await flushPromises();
      const design = wrapper.getComponent(stubs.ReportDesignEditor).props('modelValue');
      expect(design.title).toBe('保存期间的新标题');
      expect(design.datasets[0].scopeConditions).toEqual(conditions);
    } finally { wrapper.unmount(); }
  });

  it('被占用时仍可查看已保存草稿但不能修改或保存', async () => {
    state.acquireEditLease.mockRejectedValueOnce(new Error('占用'));
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain('当前仅供查看');
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    expect(wrapper.findAll('button').some(item => item.text() === '保存')).toBe(false);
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
    expect(wrapper.findAll('button').some(item => item.text() === '保存')).toBe(false);
    wrapper.unmount();
  });

  it('没有目录权限时仍可查看设计且不会占用租约', async () => {
    state.canCatalog = false;
    state.canDesignCatalog = false;
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(state.catalog).not.toHaveBeenCalled();
    expect(state.acquireEditLease).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('无数据源目录权限');
    expect(wrapper.text()).toContain('测试报表');
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('仅有设计动作时使用设计目录，不要求报表列表权限', async () => {
    state.canCatalog = false;
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(state.designCatalog).toHaveBeenCalled();
    expect(state.designCapabilities).toHaveBeenCalledWith(undefined);
    expect(state.capabilities).not.toHaveBeenCalled();
    expect(wrapper.getComponent(stubs.ReportDesignEditor).props('allowSavedDataPreview')).toBe(true);
    expect(state.catalog).not.toHaveBeenCalled();
    expect(state.acquireEditLease).toHaveBeenCalled();
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });

  it('目录响应为空时显示加载失败并不申请租约，不渲染设计器', async () => {
    state.catalog.mockResolvedValueOnce(null);
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain('报表设计加载失败');
    expect(wrapper.find('[data-editor]').exists()).toBe(false);
    expect(state.acquireEditLease).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('设计能力读取被拒时保持只读且不占用租约', async () => {
    state.canCatalog = false;
    state.designCapabilities.mockRejectedValueOnce(new Error('权限已撤销'));
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      expect(state.designCapabilities).toHaveBeenCalled();
      expect(state.acquireEditLease).not.toHaveBeenCalled();
      expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
      expect(wrapper.getComponent(stubs.ReportDesignEditor).props('allowSavedDataPreview')).toBe(false);
    } finally { wrapper.unmount(); }
  });

  it('已有列表权限时沿用原目录接口', async () => {
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    expect(state.catalog).toHaveBeenCalled();
    expect(state.designCatalog).not.toHaveBeenCalled();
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

  it('续期失效时保留未保存草稿并阻止再次保存', async () => {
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
      expect(wrapper.findAll('button').some(item => item.text() === '保存')).toBe(false);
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
    await wrapper.get('[data-editor]').trigger('click');
    await wrapper.findAll('button').find((item) => item.text() === '保存')!.trigger('click');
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

  it.each([undefined, 'standalone'])('换租户后迟到的草稿不会继续请求预览 %s', async (dataset) => {
    route.query.tenantId = 'tenant-a';
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    const wrapper = mount(Designer, { global: { stubs } });
    try {
      await flushPromises();
      let finish!: (draft: typeof initial) => void;
      state.getDraft.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
      if (dataset) wrapper.getComponent(stubs.ReportDesignEditor).vm.$emit('preview-saved-dataset', dataset);
      else await wrapper.findAll('button').find((item) => item.text() === '保存+预览')!.trigger('click');
      await flushPromises();
      expect(state.getDraft).toHaveBeenCalledTimes(2);
      route.query.tenantId = 'tenant-b';
      await flushPromises();
      finish(initial);
      await flushPromises();
      expect(state.previewPage).not.toHaveBeenCalled();
      expect(state.datasetPage).not.toHaveBeenCalled();
      expect(wrapper.find('[data-preview]').exists()).toBe(false);
    } finally { wrapper.unmount(); }
  });

  it('切换报表时关闭预览并丢弃迟到的旧预览', async () => {
    userInfo.isSuperAdmin = true;
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.getDraft.mockImplementation(async (id: string) => ({ ...initial, reportId: id, name: id }));
    let finishPreview!: (value: object) => void;
    state.previewPage.mockReturnValue(new Promise((resolve) => { finishPreview = resolve; }));
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '保存+预览')!.trigger('click');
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
    await expect(query('chart', {})).rejects.toThrow('草稿预览不可用');
    expect(state.datasetQuery).not.toHaveBeenCalled();
    await datasetQuery('ignored', { period: '2026' });
    expect(state.datasetQuery).toHaveBeenCalledWith(expect.objectContaining({ reportId: 'report-1' }), 'other', { period: '2026' }, 5);
    wrapper.unmount();
  });

  it('组织范围变化时关闭已显示预览并重新获取租约', async () => {
    userInfo.isSuperAdmin = true;
    state.capabilities.mockResolvedValue({ writeEnabled: true, savedPreviewEnabled: true });
    state.previewPage.mockResolvedValue({ title: '旧组织预览', parameters: [], components: [] });
    const wrapper = mount(Designer, { global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((item) => item.text() === '保存+预览')!.trigger('click');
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
    await wrapper.findAll('button').find((item) => item.text() === '保存+预览')!.trigger('click');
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
    await wrapper.findAll('button').find((item) => item.text() === '保存')!.trigger('click');
    accessState.accessToken = 'session-two';
    await flushPromises();
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeUndefined();
    await wrapper.get('[data-editor]').trigger('click');
    await wrapper.findAll('button').find((item) => item.text() === '保存')!.trigger('click');
    expect(state.saveDraft).toHaveBeenCalledTimes(2);
    finishOld();
    await flushPromises();
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeDefined();
    state.getDraft.mockResolvedValue({ ...initial, optimisticLock: 2, definitionVersion: 3, draft: { title: '修改', components: [] } });
    finishNew();
    await flushPromises();
    expect(wrapper.get('[data-editor]').attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
});
