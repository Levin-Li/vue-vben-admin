import { flushPromises, mount } from '@vue/test-utils';
import { reactive, ref } from 'vue';

import { message, Modal } from 'ant-design-vue';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  submitReview: vi.fn(),
  capabilities: vi.fn(),
  duplicate: vi.fn(),
  push: vi.fn(),
  history: vi.fn(),
  rollbackPublished: vi.fn(),
  approveReview: vi.fn(),
  offline: vi.fn(),
  online: vi.fn(),
  getDraft: vi.fn(),
  generateMenu: vi.fn(),
}));
const provideSummary = vi.hoisted(() => vi.fn());
vi.mock('@levin/admin-framework/framework-commons/shared/page-user-org-summary', async (original) => ({
  ...(await original<typeof import('@levin/admin-framework/framework-commons/shared/page-user-org-summary')>()),
  providePageUserOrgSummaryCache: provideSummary,
}));
const orgRevision = ref(0);
const accessState = reactive({ accessCodes: [] as string[], accessToken: 'session-one' });
vi.mock('vue-router', () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => ({ userInfo: { id: 'actor' } }),
  useAccessStore: () => accessState }));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({ useRbacAccess: () => ({ hasPermission: () => true }) }));
vi.mock('@levin/admin-framework/framework-commons/app/global-org-context-state', async (original) => ({
  ...(await original<typeof import('@levin/admin-framework/framework-commons/app/global-org-context-state')>()),
  get globalOrgContextRevision() { return orgRevision; },
}));
vi.mock('../../../api/report-definition-management-service', () => ({
  ReportDefinitionManagementService: class { constructor() { return state; } },
}));
vi.mock('../../../api/report-copy-service', () => ({ ReportCopyService: class { constructor() { return state; } } }));
vi.mock('../../../api/report-menu-service', () => ({ ReportMenuService: class { constructor() { return state; } } }));
vi.mock('../report-crud-config', () => ({ createReportCrudConfig: (_service: unknown, options: unknown) => options }));
import Management from '../index.vue';
import { reportTenantView, resetReportTenantView, setReportTenantView } from '../../../api/report-request-service';

const crud = { props: ['config'], template: '<div data-crud />' };
const stubs = { DynamicCrudPage: crud, AAlert: { props: ['message'], template: '<div>{{ message }}</div>' } };

describe('报表标准管理页能力控制', () => {
  it('从原报表生成新草稿后进入副本设计，保留目标租户和版本', async () => {
    state.capabilities.mockResolvedValue({ writeEnabled: true });
    state.duplicate.mockResolvedValue('new-id');
    const wrapper = mount(Management, { global: { stubs } });
    try {
      await flushPromises();
      const actions = wrapper.getComponent(crud).props('config').rowActions;
      const action = actions.find((item: { displayKey: string }) => item.displayKey === 'report:duplicate');
      await action.handler({ reportId: 'original', name: '月报', __selectedTenant: 'tenant1', optimisticLock: 2, definitionVersion: 5, publishedVersion: 3 });
      await (wrapper.vm as unknown as { duplicateReport: () => Promise<void> }).duplicateReport();
      expect(state.duplicate).toHaveBeenCalledWith({ reportId: 'original', name: '月报 - 副本', tenantId: 'tenant1', expectedLock: 2, expectedDefinitionVersion: 5, published: false });
      expect(state.push).toHaveBeenCalledWith({ path: '/clob/V1/ReportDesigner', query: { reportId: 'new-id', tenantId: 'tenant1' } });
    } finally { wrapper.unmount(); }
  });

  it('管理页为本租户组织回显提供独立的摘要缓存', async () => {
    state.capabilities.mockResolvedValue({});
    provideSummary.mockClear();
    const wrapper = mount(Management, { global: { stubs } });
    try {
      await flushPromises();
      expect(provideSummary).toHaveBeenCalledWith({ tenantBoundOrganizations: true });
    } finally { wrapper.unmount(); }
  });
  it.each([true, false])('所选租户管理操作只使用对应能力，选定能力 %s', async (enabled) => {
    resetReportTenantView();
    state.getDraft.mockReset().mockResolvedValue({ reportId: 'r', tenantId: 'tenant', flowLogs: [] });
    state.capabilities.mockReset().mockResolvedValue({
      writeEnabled: true, savedPreviewEnabled: true, menuGenerationEnabled: true,
      siteMenuGenerationEnabled: !enabled, siteLocalReviewEnabled: !enabled, siteLocalLifecycleEnabled: !enabled,
      selectedTenantOperations: enabled ? { menu: true, review: true, lifecycle: true } : undefined,
    });
    const wrapper = mount(Management, { global: { stubs } });
    try {
      await flushPromises();
      const actions = wrapper.getComponent(crud).props('config').rowActions;
      const action = (key: string) => actions.find((item: { displayKey: string }) => item.displayKey === 'report:' + key);
      const target = { reportId: 'r', __selectedTenant: 'tenant', draftReviewStatus: 'Draft' };
      expect(action('menu').visible(target)).toBe(enabled);
      expect(action('submit-review').visible(target)).toBe(enabled);
      expect(action('review').visible({ ...target, draftReviewStatus: 'AuditPending' })).toBe(enabled);
      expect(action('offline').visible({ ...target, publishedOnline: true })).toBe(enabled);
      expect(action('online').visible({ ...target, publishedOnline: false, publishedVersion: 1 })).toBe(enabled);
      await action('logs').handler(target);
      expect(state.getDraft).toHaveBeenCalledWith('r', 'tenant');
    } finally { wrapper.unmount(); }
  });

  it('恢复所选租户历史版本时传递租户及版本', async () => {
    resetReportTenantView(); state.rollbackPublished.mockReset().mockResolvedValue(undefined);
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true, siteLocalRestoreEnabled: false, selectedTenantOperations: { restore: true } });
    state.history.mockResolvedValue([{ revision: 1, recordedAt: '2026-11-30T08:23:45' }]);
    const wrapper = mount(Management, { global: { stubs: { ...stubs,
      AModal: { props: ['open', 'okText'], emits: ['ok'], template: `<div v-if="open"><slot/><button v-if="okText" data-ok @click="$emit('ok')">{{okText}}</button></div>` },
    } } });
    try {
      await flushPromises();
      const actions = wrapper.getComponent(crud).props('config').rowActions;
      await actions.find((item: any) => item.displayKey === 'report:history').handler({
        reportId: 'report', optimisticLock: 3, definitionVersion: 2, __selectedTenant: 'tenant' });
      await flushPromises();
      await wrapper.get('[aria-label^="回滚到此版本 "]').trigger('click');
      await wrapper.get('[data-ok]').trigger('click');
      expect(state.rollbackPublished).toHaveBeenCalledWith({ reportId: 'report', expectedLock: 3, expectedDefinitionVersion: 2, tenantId: 'tenant' }, 1);
    } finally { wrapper.unmount(); }
  });
  it('所选租户的历史和上下线动作保留目标租户', async () => {
    resetReportTenantView(); state.history.mockReset().mockResolvedValue([]); state.offline.mockReset().mockResolvedValue(undefined);
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true, siteLocalLifecycleEnabled: false, selectedTenantOperations: { lifecycle: true } });
    const wrapper = mount(Management, { global: { stubs } });
    try {
      await flushPromises();
      const actions = (wrapper.getComponent(crud).props('config') as { rowActions: Array<{ displayKey: string; visible: (record: any) => boolean; handler: (record: any) => Promise<void> }> }).rowActions;
      const row = { reportId: 'report', __selectedTenant: 'tenant', optimisticLock: 3, definitionVersion: 2, publishedVersion: 1, publishedOnline: true };
      const history = actions.find((action) => action.displayKey === 'report:history')!;
      await history.handler(row);
      expect(state.history).toHaveBeenCalledWith('report', 'tenant');
      const offline = actions.find((action) => action.displayKey === 'report:offline')!;
      expect(offline.visible(row)).toBe(true);
      await offline.handler(row);
      expect(state.offline).toHaveBeenCalledWith({ reportId: 'report', expectedLock: 3, expectedDefinitionVersion: 2, tenantId: 'tenant' });
    } finally { wrapper.unmount(); }
  });
  it('目标租户菜单使用相同租户读取与创建，并遵守独立能力', async () => {
    resetReportTenantView(); state.generateMenu.mockReset(); state.getDraft.mockReset();
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true, menuGenerationEnabled: true, siteMenuGenerationEnabled: false, selectedTenantOperations: { menu: true } });
    state.getDraft.mockResolvedValue({ reportId: 'report', optimisticLock: 3, definitionVersion: 2 });
    state.generateMenu.mockResolvedValue('menu');
    const wrapper = mount(Management, { global: { stubs } });
    try {
      await flushPromises();
      const config = wrapper.getComponent(crud).props('config') as { rowActions: Array<{ displayKey: string; visible: (record: any) => boolean; handler: (record: any) => Promise<void> }> };
      const menu = config.rowActions.find((action) => action.displayKey === 'report:menu')!;
      const row = { reportId: 'report', __selectedTenant: 'tenant', menuBound: false, publishedVersion: null };
      expect(menu.visible(row)).toBe(true);
      await menu.handler(row);
      expect(state.getDraft).toHaveBeenCalledWith('report', 'tenant');
      expect(state.generateMenu).toHaveBeenCalledWith({ reportId: 'report', expectedLock: 3, expectedDefinitionVersion: 2, tenantId: 'tenant' });
    } finally { wrapper.unmount(); }
  });
  it('未绑定菜单时提示前置操作并阻止无效的审核提交', async () => {
    resetReportTenantView();
    state.capabilities.mockResolvedValue({
      writeEnabled: true,
      menuGenerationEnabled: true,
    });
    const warn = vi
      .spyOn(message, 'warning')
      .mockImplementation(() => undefined as never);
    const wrapper = mount(Management, { global: { stubs } });
    try {
      await flushPromises();
      const actions = wrapper.getComponent(crud).props('config').rowActions;
      const submit = actions.find(
        (item: { displayKey: string }) =>
          item.displayKey === 'report:submit-review',
      );
      await submit.handler({
        reportId: 'r',
        menuBound: false,
        optimisticLock: 1,
        definitionVersion: 2,
      });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('生成菜单'));
      expect(state.submitReview).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      wrapper.unmount();
    }
  });
  it('仅未绑定菜单的未发布草稿显示生成菜单', async () => {
    resetReportTenantView();
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true, menuGenerationEnabled: true });
    const wrapper = mount(Management, { global: { stubs } });
    try {
      await flushPromises();
      const config = wrapper.getComponent(crud).props('config') as { rowActions: Array<{ displayKey: string; visible: (record: unknown) => boolean }> };
      const menu = config.rowActions.find((action) => action.displayKey === 'report:menu')!;
      expect(menu.visible({ publishedVersion: null, menuBound: false })).toBe(true);
      expect(menu.visible({ publishedVersion: null, menuBound: true })).toBe(false);
      expect(menu.visible({ publishedVersion: 1, menuBound: true })).toBe(false);
    } finally { wrapper.unmount(); }
  });
  it('站点菜单生成需要独立能力，能力失效后迟到详情不得生成菜单', async () => {
    resetReportTenantView(); state.generateMenu.mockReset();
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true, menuGenerationEnabled: true, siteTenantViewAvailable: true, siteMenuGenerationEnabled: true });
    let finish!: (value: unknown) => void;
    state.getDraft.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const wrapper = mount(Management, { global: { stubs } });
    try {
      await flushPromises(); setReportTenantView(true, true); await flushPromises();
      const config = wrapper.getComponent(crud).props('config') as { rowActions: Array<{ displayKey: string; handler: (record: unknown) => Promise<void> }> };
      const menu = config.rowActions.find((action) => action.displayKey === 'report:menu'); expect(menu).toBeDefined();
      const pending = menu!.handler({ reportId: 'report' });
      state.capabilities.mockResolvedValue({ writeEnabled: true, menuGenerationEnabled: true, siteTenantViewAvailable: true });
      orgRevision.value += 1; await flushPromises();
      finish({ reportId: 'report', optimisticLock: 1, definitionVersion: 1 }); await pending;
      expect(state.generateMenu).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); resetReportTenantView(); }
  });
  it('站点历史恢复需要独立能力，失效后的旧确认不发请求', async () => {
    resetReportTenantView(); state.rollbackPublished.mockReset();
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true, siteTenantViewAvailable: true, siteLocalRestoreEnabled: true });
    state.history.mockResolvedValue([{ revision: 1, recordedAt: '2026-11-30T08:23:45' }]);
    const wrapper = mount(Management, { global: { stubs: { ...stubs,
      AModal: { props: ['open', 'okText'], emits: ['ok'], template: `<div v-if="open"><slot/><button v-if="okText" data-ok @click="$emit('ok')">{{okText}}</button></div>` },
    } } });
    try {
      await flushPromises();
      setReportTenantView(true, true);
      await flushPromises();
      const actions = wrapper.getComponent(crud).props('config').rowActions;
      await actions.find((item: any) => item.displayKey === 'report:history').handler({
        reportId: 'report', optimisticLock: 1, definitionVersion: 1 });
      await flushPromises();
      await wrapper.get('[aria-label^="回滚到此版本 "]').trigger('click');
      const confirmation = wrapper.get('[data-ok]');
      state.capabilities.mockResolvedValue({ writeEnabled: true, siteTenantViewAvailable: true });
      orgRevision.value += 1; await flushPromises();
      expect(wrapper.find('[data-ok]').exists()).toBe(false);
      await confirmation.trigger('click');
      expect(state.rollbackPublished).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); resetReportTenantView(); }
  });
  it('站点上下线仅在独立能力生效时显示，失效后的旧动作不发请求', async () => {
    resetReportTenantView(); state.offline.mockReset(); state.online.mockReset();
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true, siteTenantViewAvailable: true, siteLocalLifecycleEnabled: true });
    const wrapper = mount(Management, { global: { stubs } });
    try {
      await flushPromises();
      setReportTenantView(true, true);
      await flushPromises();
      const config = wrapper.getComponent(crud).props('config') as { rowActions: Array<{ displayKey: string; handler: (record: unknown) => Promise<void> }> };
      const offline = config.rowActions.find((action) => action.displayKey === 'report:offline');
      expect(offline).toBeDefined();
      expect(config.rowActions.some((action) => action.displayKey === 'report:online')).toBe(true);
      state.capabilities.mockResolvedValue({ writeEnabled: true, siteTenantViewAvailable: true });
      orgRevision.value += 1;
      await flushPromises();
      await offline!.handler({ reportId: 'report', optimisticLock: 1, definitionVersion: 1 });
      expect(state.offline).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); resetReportTenantView(); }
  });
  it('只有明确返回本地审核能力时开放站点审核，能力失效后旧确认不得提交', async () => {
    resetReportTenantView(); state.approveReview.mockReset();
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true, siteTenantViewAvailable: true, siteLocalReviewEnabled: true });
    let confirmation: any;
    const confirm = vi.spyOn(Modal, 'confirm').mockImplementation((options: any) => {
      confirmation = options; return { destroy: vi.fn(), update: vi.fn() } as any;
    });
    const wrapper = mount(Management, { global: { stubs } });
    try {
      await flushPromises();
      setReportTenantView(true, true);
      await flushPromises();
      const config = wrapper.getComponent(crud).props('config') as { rowActions: Array<{ displayKey: string }> };
      expect(config.rowActions.some((action) => action.displayKey === 'report:submit-review')).toBe(true);
      const vm = wrapper.vm as unknown as { reviewTarget: unknown; decideReview: (action: 'approveReview') => void };
      vm.reviewTarget = { reportId: 'report', expectedLock: 1, expectedDefinitionVersion: 1 };
      vm.decideReview('approveReview');
      expect(confirmation).toBeDefined();
      state.capabilities.mockResolvedValue({ writeEnabled: true, siteTenantViewAvailable: true });
      orgRevision.value += 1;
      await flushPromises();
      await confirmation.onOk();
      expect(state.approveReview).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); resetReportTenantView(); confirm.mockRestore(); }
  });
  it('页面不展示独立视角切换，兼容协议仍限制未验收动作', async () => {
    resetReportTenantView(); state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true, siteTenantViewAvailable: true });
    const wrapper = mount(Management, { global: { stubs } }); await flushPromises();
    const button = wrapper.findAll('button').find((item) => item.text() === '当前站点租户');
    expect(button).toBeUndefined(); setReportTenantView(true, true); await flushPromises();
    expect(reportTenantView.value).toBe(true);
    expect(wrapper.text()).not.toContain('报表视角');
    const config = wrapper.getComponent(crud).props('config') as { rowActions: Array<{ displayKey: string }> };
    expect(config.rowActions.every((action) => ['report:design', 'report:history', 'report:review'].includes(action.displayKey))).toBe(true);
    const history = config.rowActions.find((action) => action.displayKey === 'report:history') as unknown as { handler: (record: unknown) => Promise<void> };
    expect(history).toBeDefined(); state.history.mockResolvedValue([{ revision: 1, draftVersion: 1 }]);
    await history.handler({ reportId: 'report', optimisticLock: 1, definitionVersion: 1, publishedVersion: 1 });
    const confirm = vi.spyOn(Modal, 'confirm');
    await flushPromises();
    expect(document.querySelector('[aria-label^="回滚到此版本 "]')).toBeNull();
    const vm = wrapper.vm as unknown as { reviewTarget: unknown; decideReview: (action: 'approveReview') => void };
    vm.reviewTarget = { reportId: 'report', expectedLock: 1, expectedDefinitionVersion: 1 };
    vm.decideReview('approveReview');
    expect(confirm).not.toHaveBeenCalled(); expect(state.rollbackPublished).not.toHaveBeenCalled();
    confirm.mockRestore(); wrapper.unmount(); resetReportTenantView();
  });
  it('能力缺失时不展示站点视角入口', async () => {
    resetReportTenantView(); state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true });
    const wrapper = mount(Management, { global: { stubs } }); await flushPromises();
    expect(wrapper.text()).not.toContain('当前站点租户');
    wrapper.unmount();
  });
  it('确认写入可用后开放设计入口', async () => {
    state.capabilities.mockResolvedValueOnce({ writeEnabled: true });
    const wrapper = mount(Management, { global: { stubs } });
    await flushPromises();
    const config = wrapper.getComponent(crud).props('config') as { writeEnabled: boolean; openDesign: (id: string) => Promise<void> };
    expect(config.writeEnabled).toBe(true);
    await config.openDesign('report-1');
    expect(state.push).toHaveBeenCalledWith({ path: '/clob/V1/ReportDesigner', query: { reportId: 'report-1' } });
    wrapper.unmount();
  });

  it('能力获取失败时保持只读', async () => {
    state.capabilities.mockRejectedValueOnce(new Error('不可用'));
    const wrapper = mount(Management, { global: { stubs } });
    await flushPromises();
    const config = wrapper.getComponent(crud).props('config') as { writeEnabled: boolean };
    expect(config.writeEnabled).toBe(false);
    expect(wrapper.text()).toContain('无法确认报表写入能力');
    wrapper.unmount();
  });

  it('写入关闭时有查看能力的普通管理员仍可进入设计页', async () => {
    vi.clearAllMocks();
    state.capabilities.mockResolvedValueOnce({ writeEnabled: false, savedPreviewEnabled: false });
    const wrapper = mount(Management, { global: { stubs } });
    await flushPromises();
    const config = wrapper.getComponent(crud).props('config') as { openDesign: (id: string) => Promise<void> };
    await config.openDesign('report-1');
    expect(state.push).toHaveBeenCalledWith({ path: '/clob/V1/ReportDesigner', query: { reportId: 'report-1' } });
    wrapper.unmount();
  });

  it('组织范围变化时清除旧列表并重新确认能力', async () => {
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true });
    const wrapper = mount(Management, { global: { stubs } });
    await flushPromises();
    const previous = wrapper.get('[data-crud]').element;
    orgRevision.value += 1;
    await flushPromises();
    expect(wrapper.get('[data-crud]').element).not.toBe(previous);
    expect(state.capabilities).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it('相同账号的新会话不会沿用旧列表', async () => {
    state.capabilities.mockReset().mockResolvedValue({ writeEnabled: true });
    accessState.accessToken = 'session-one';
    const wrapper = mount(Management, { global: { stubs } });
    await flushPromises();
    const previous = wrapper.get('[data-crud]').element;
    accessState.accessToken = 'session-two';
    await flushPromises();
    expect(wrapper.get('[data-crud]').element).not.toBe(previous);
    expect(state.capabilities).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
});

it('开放写入时仍使用标准工具栏，不再插入指标模板创建入口',async()=>{
  state.capabilities.mockResolvedValue({writeEnabled:true});
  const wrapper = mount(Management,{global:{stubs}});
  try{
    await flushPromises();
    const page=wrapper.getComponent(crud);
    expect(page.props('config').writeEnabled).toBe(true);
    expect(page.vm.$slots['toolbar-before-create']).toBeUndefined();
  } finally {wrapper.unmount()}
});
