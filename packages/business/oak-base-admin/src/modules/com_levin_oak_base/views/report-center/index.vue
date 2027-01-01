<script setup lang="ts">
import { formatVersionLabel } from '../design-versions';
import type { CrudListViewState } from '@levin/admin-framework/framework-commons/shared/types';
import { enterReportDesigner, takeReportListView } from './report-list-return';
import ReportVersionDialogs from './report-version-dialogs.vue';
import TemplateCreate from './template-create.vue';
import { checkSavedReport } from './report-check';
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { globalOrgContextRevision } from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { Alert, Button, Input, Modal, Radio, Timeline, message } from 'ant-design-vue';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';

import { ReportDefinitionManagementService } from '../../api/report-definition-management-service';
import { registerReportTenantViewBlocker, reportTenantView, reportTenantViewRevision, resetReportTenantView } from '../../api/report-request-service';

import type { ReportVersion, SelectedTenantOperations } from '../../api/report-definition-management-service';
import type { ReportRuntimePage, ReportRuntimeQuery } from '../report-view/report-runtime';
import { ReportPreviewService } from '../../api/report-preview-service';
import { ReportCopyService } from '../../api/report-copy-service';
import { ReportMenuService } from '../../api/report-menu-service';
import { isReportWriteRejected } from './report-write-rejection';
import ReportRuntimeView from '../report-view/report-runtime-view.vue';
import { providePageUserOrgSummaryCache } from '@levin/admin-framework/framework-commons/shared/page-user-org-summary';
import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { createReportCrudConfig } from './report-crud-config';

// 管理列表和草稿详情均由服务端核对记录所属租户，平台账号仍显式传递目标租户。
providePageUserOrgSummaryCache({ tenantBoundOrganizations: true });
const router = useRouter();
const copies = new ReportCopyService(true);
const copyTarget = ref<ReportVersion>();
const copyName = ref('');
const copyPublished = ref(false);
const hasPublished = ref(false);
const copyUncertain = ref(false);
const user = useUserStore();
const access = useAccessStore();
const service = new ReportDefinitionManagementService(true);
const menuService = new ReportMenuService(true);
const previewService = new ReportPreviewService(true);
const { hasPermission } = useRbacAccess();
const sessionEpoch = ref(0);
const userEpoch = ref(0);
const tenantNames = new Map<string, string>();
watch(() => access.accessToken, () => { tenantNames.clear(); resetReportTenantView(); sessionEpoch.value += 1; }, { flush: 'sync' });
watch(() => user.userInfo, () => { tenantNames.clear(); resetReportTenantView(); userEpoch.value += 1; }, { deep: true, flush: 'sync' });
const permissions = () => access.accessCodes;
const context = computed(() => JSON.stringify({ userEpoch: userEpoch.value, permissions: permissions(),
  orgRevision: globalOrgContextRevision.value, sessionEpoch: sessionEpoch.value, reportTenantViewRevision: reportTenantViewRevision.value }));
const writeEnabled = ref(false);
const capabilityKnown = ref(false);
const siteTenantViewAvailable = ref(false);
const siteLocalReviewEnabled = ref(false);
const siteLocalLifecycleEnabled = ref(false);
const siteLocalRestoreEnabled = ref(false);
const capabilityError = ref(false);
const menuEnabled = ref(false);
const selectedOperations = ref<SelectedTenantOperations>({});
// 站点请求不能再叠加目标租户。无目标租户的普通请求沿用原功能状态和操作权限。
function targetAllows(tenant: unknown, operation: 'review' | 'restore' | 'lifecycle' | 'menu') {
  if (tenant) return !reportTenantView.value && selectedOperations.value[operation] === true;
  if (!reportTenantView.value) return true;
  return { review: siteLocalReviewEnabled.value, lifecycle: siteLocalLifecycleEnabled.value,
    restore: siteLocalRestoreEnabled.value, menu: menuEnabled.value }[operation];
}
const reviewPreviewEnabled = ref(false);
const reviewTarget = ref<ReportVersion>();
const reviewPage = ref<ReportRuntimePage>();
const reviewRemark = ref('');
const checkMessage=ref('');

const versions = ref<InstanceType<typeof ReportVersionDialogs>>();
const reviewDescription = ref('');
const reviewBase = ref<string>();
const reviewOnline = ref<string>();
const copyHasDraft = ref(true);
const canReviewPreview = computed(() => reviewPreviewEnabled.value &&
  hasPermission(buildApiMethodPermissions(previewService, 'reviewPage')));
type Decision = 'approveReview' | 'approveAndOnline' | 'rejectReview';
function canDecide(action: Decision, tenant: unknown) {
  return writeEnabled.value && targetAllows(tenant, 'review') &&
    hasPermission(buildApiMethodPermissions(service, action)) &&
    (action !== 'approveAndOnline' || (targetAllows(tenant, 'lifecycle') &&
      hasPermission(buildApiMethodPermissions(service, 'approveReview')) &&
      hasPermission(buildApiMethodPermissions(service, 'online'))));
}
const reloadKey = ref(0);
const initialListView = shallowRef(takeReportListView(router));
const crudPage = ref<{ reload: () => Promise<void>; isFormOpen?: () => boolean; captureListView?: () => CrudListViewState | undefined }>();
const logsOpen = ref(false);
const logs = ref<NonNullable<import('../../api/report-definition-management-service').ReportManagementInfo['flowLogs']>>([]);
const busy = ref(false);
const unregisterViewBlocker = registerReportTenantViewBlocker(() => !!crudPage.value?.isFormOpen?.() || !!copyTarget.value || !!reviewTarget.value || !!versions.value?.isOpen() || busy.value);
let generation = 0;
let dialogGeneration = 0;
let busyGeneration = 0;
let inactive = false;
let rebuildOnActivate = false;

// 旧会话中的完成回调不能解除新会话正在执行的操作。
function beginBusy() {
  if (busy.value) return 0;
  busy.value = true;
  return ++busyGeneration;
}
function endBusy(token: number) { if (token === busyGeneration) busy.value = false; }
function resetBusy() { busyGeneration += 1; busy.value = false; }
async function submitReportReview(record: Record<string, any>) {
  if (!targetAllows(record.__selectedTenant, 'review')) return;
  if (record.menuBound === false) {
    message.warning('请先为报表生成菜单，再提交审核。如无权限，请联系管理员。');
    return;
  }
  if (busy.value || !writeEnabled.value || versions.value?.isOpen()) return;
  closeDialogs();
  const serial = generation;
  const request = dialogGeneration;
  const target = versionOf(record);
  await versions.value?.changeNote(record.changeDescription || '', '提交审核', async note => {
    if (serial !== generation || request !== dialogGeneration || inactive || !targetAllows(target.tenantId, 'review')
      || !hasPermission(buildApiMethodPermissions(service, 'submitReview')) || !note.trim()) return;
    try {
      await runSimpleWrite(() => service.submitReview(target, note.trim()), '已提交审核');
    } catch (error) {
      if (isReportWriteRejected(error)) throw error;
      if (serial === generation && request === dialogGeneration && !inactive) {
        message.error('提审结果未确认，请刷新列表核对状态后再操作');
        closeDialogs();
      }
    }
  });
}

async function runSimpleWrite(operation: () => Promise<void>, success: string) {
  if (!writeEnabled.value) return;
  const token = beginBusy();
  if (!token) return;
  const serial = generation;
  try {
    await operation();
    if (serial === generation && !inactive) message.success(success);
  } finally { endBusy(token); }
}

// 能力未知时只开放查询与详情，不允许新增、修改或进入设计。
async function refreshCapabilities() {
  const serial = ++generation;
  writeEnabled.value = false;
  menuEnabled.value = false;
  selectedOperations.value = {};
  reviewPreviewEnabled.value = false;
  capabilityKnown.value = false;
  siteTenantViewAvailable.value = false;
  siteLocalReviewEnabled.value = false;
  siteLocalLifecycleEnabled.value = false;
  siteLocalRestoreEnabled.value = false;
  capabilityError.value = false;
  try {
    const capabilities = await service.capabilities();
    if (serial === generation && !inactive) {
      writeEnabled.value = capabilities.writeEnabled === true;
      menuEnabled.value = capabilities.menuGenerationEnabled === true && (!reportTenantView.value || capabilities.siteMenuGenerationEnabled === true);
      selectedOperations.value = capabilities.selectedTenantOperations ?? {};
      reviewPreviewEnabled.value = capabilities.savedPreviewEnabled === true;
      siteTenantViewAvailable.value = capabilities.siteTenantViewAvailable === true;
      siteLocalReviewEnabled.value = capabilities.siteLocalReviewEnabled === true;
      siteLocalLifecycleEnabled.value = capabilities.siteLocalLifecycleEnabled === true;
      siteLocalRestoreEnabled.value = capabilities.siteLocalRestoreEnabled === true;
      if (!siteTenantViewAvailable.value && reportTenantView.value) { resetReportTenantView(); return; }
      capabilityKnown.value = true;
    }
  } catch { if (serial === generation && !inactive) { capabilityError.value = true; if (reportTenantView.value) resetReportTenantView(); } }
}

async function openDesigner(reportId: string, tenantId?: string) {
  if (!reportId || inactive) return;
  await enterReportDesigner(router,
    { path: '/clob/V1/ReportDesigner', query: { reportId, ...(tenantId ? { tenantId } : {}) } },
    crudPage.value?.captureListView?.(),
    () => [access.accessToken, user.userInfo, permissions(), globalOrgContextRevision.value, reportTenantViewRevision.value],
  );
}

async function duplicateReport() {
  const source = copyTarget.value;
  const name = copyName.value.trim();
  if (!source || !writeEnabled.value || inactive || copyUncertain.value) return;
  if (!name || name.length > 128) return message.warning('请填写新报表名称，最多 128 个字符');
  const serial = generation;
  const token = beginBusy();
  if (!token) return;
  try {
    const id = await copies.duplicate({ ...source, name, published: copyPublished.value });
    if (serial !== generation || inactive || source !== copyTarget.value) return;
    if (!id || id === source.reportId) throw new Error('副本标识无效');
    closeDialogs();
    message.success('已创建独立草稿');
    try {
      await openDesigner(id, source.tenantId);
    } catch {
      message.warning('副本已创建，请从报表管理打开');
      await crudPage.value?.reload();
    }
  } catch (error) {
    if (serial !== generation || inactive || source !== copyTarget.value) return;
    if (isReportWriteRejected(error)) message.warning('复制未完成，请核对名称、版本和数据访问权限');
    else copyUncertain.value = true;
  } finally { endBusy(token); }
}

const config = computed(() => {
  const base = createReportCrudConfig(service, {
    writeEnabled: writeEnabled.value,
    tenantNames,
    siteTenantView: reportTenantView.value,
    canEdit: hasPermission(buildApiMethodPermissions(service, 'acquireEditLease'))
      && hasPermission(buildApiMethodPermissions(service, 'getDraft'))
      && hasPermission(buildApiMethodPermissions(service, 'designCatalog')),
    openDesign: openDesigner,
  });
  const rowActions = [...(base.rowActions || []), {
    displayKey:'report:check-data',label:'核对数据',readOnly:true,reloadAfterAction:false,successMessage:false as const,
    permission:buildApiMethodPermissions(service,'getDraft'),
    visible: (row:Record<string,any>)=>!row.__selectedTenant && !reportTenantView.value && canCheckData(),
    handler: async (row:Record<string,any>)=>{
      const target=versionOf(row),epoch=context.value,serial=generation;
      const guard=()=>{
        if (inactive || serial!==generation || epoch!==context.value || !canCheckData()) throw Error('范围或权限已变化');
      };
      checkMessage.value='';
      try{
        guard();
        const info=await service.getDraft(target.reportId);
        guard();
        const text=await checkSavedReport(info,target,previewService,guard);
        checkMessage.value=info.name+' · '+text;
        return true;
      }catch{
        if(epoch===context.value && !inactive)checkMessage.value='数据核对未通过，请检查报表版本、日期范围、基准汇总和统计值。目前仅支持按天与 IP 的访问统计表，空结果、截断或权限不足不能确认。';
        return false;
      }
    },
  }, {
    displayKey: 'report:duplicate', label: '复制', permission: buildApiMethodPermissions(copies, 'duplicate'),
    visible: (record: Record<string, any>) => writeEnabled.value && record.draftReviewStatus !== 'Deleted' && (record.hasDraft !== false || !!record.publishedVersion)
      && hasPermission(buildApiMethodPermissions(service, 'getDraft')),
    reloadAfterAction: false, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      if (busy.value || !writeEnabled.value) return;
      closeDialogs();
      copyTarget.value = versionOf(record);
      copyName.value = String(record.name ?? '').slice(0, 123) + ' - 副本';
      hasPublished.value = Boolean(record.publishedVersion);
      copyHasDraft.value = record.hasDraft !== false;
      copyPublished.value = !copyHasDraft.value && hasPublished.value;
    },
  }, {
    displayKey: 'report:submit-review', label: '提交审核', permission: buildApiMethodPermissions(service, 'submitReview'),
    visible: (record: Record<string, any>) => writeEnabled.value && targetAllows(record.__selectedTenant, 'review') && record.hasDraft !== false && ['Draft', 'AuditRejected'].includes(record.draftReviewStatus),
    flowFormFields: ['changeDescription'], reloadAfterAction: true, successMessage: false as const,
    handler: submitReportReview,
  }, {
    displayKey: 'report:delete', label: '删除', danger: true, permission: buildApiMethodPermissions(service, 'deleteDraft'),
    visible: (record: Record<string, any>) => writeEnabled.value && !record.latestApprovedVersion && !record.publishedVersion
      && ['Draft', 'AuditRejected'].includes(record.draftReviewStatus),
    flowFormFields: [], reloadAfterAction: true, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      await runSimpleWrite(() => service.deleteDraft(versionOf(record)), '报表已删除');
    },
  }, {
    displayKey: 'report:review', readOnly: true, label: '审核',
    permission: [...buildApiMethodPermissions(previewService, 'reviewPage'), ...buildApiMethodPermissions(service, 'approveReview'),
      ...buildApiMethodPermissions(service, 'rejectReview')],
    visible: (record: Record<string, any>) => record.draftReviewStatus === 'AuditPending'
      && (!record.__selectedTenant || targetAllows(record.__selectedTenant, 'review'))
      && (canReviewPreview.value || canDecide('approveReview', record.__selectedTenant) || canDecide('rejectReview', record.__selectedTenant)),
    reloadAfterAction: false, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      const serial = generation;
      const target = versionOf(record);
      if (target.tenantId && !targetAllows(target.tenantId, 'review')) return;
      closeDialogs();
      const request = dialogGeneration;
      try {
        const page = canReviewPreview.value ? await previewService.reviewPage(target) : undefined;
        if (serial !== generation || request !== dialogGeneration || inactive) return;
        reviewTarget.value = target; reviewPage.value = page; reviewRemark.value = '';
        reviewDescription.value = record.changeDescription || '';
        reviewBase.value = record.baseVersion ? formatVersionLabel(record.baseVersion, record.baseApprovedAt) : undefined;
        reviewOnline.value = record.onlineVersion ? formatVersionLabel(record.onlineVersion, record.onlineApprovedAt) : undefined;
      } catch (failure) {
        if (serial !== generation || request !== dialogGeneration || inactive) return;
        throw failure;
      }
    },
  }, {
    displayKey: 'report:history', label: '历史版本', readOnly: true, permission: buildApiMethodPermissions(service, 'history'),
    visible: (record: Record<string, any>) => !!record.latestApprovedVersion || !!record.publishedVersion,
    reloadAfterAction: false, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      closeDialogs();
      const target = versionOf(record);
      const request = dialogGeneration;
      const canRollback = () => targetAllows(target.tenantId, 'restore') && writeEnabled.value
        && hasPermission(buildApiMethodPermissions(service, 'rollbackPublished'));
      await versions.value?.history(target, canRollback() ? async ({ revision, recordedAt }) => {
        if (request !== dialogGeneration || inactive || !canRollback()) return;
        await rollback(target, revision, recordedAt);
      } : undefined);
    },
  }, {
    displayKey: 'report:offline', label: '下线', permission: buildApiMethodPermissions(service, 'offline'),
    visible: (record: Record<string, any>) => writeEnabled.value && targetAllows(record.__selectedTenant, 'lifecycle') && record.publishedOnline === true,
    flowFormFields: [], reloadAfterAction: true, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      if (!targetAllows(record.__selectedTenant, 'lifecycle')) return;
      await runSimpleWrite(() => service.offline(versionOf(record)), '报表已下线');
    },
  }, {
    displayKey: 'report:online', label: '发布上线', permission: buildApiMethodPermissions(service, 'online'),
    visible: (record: Record<string, any>) => writeEnabled.value && targetAllows(record.__selectedTenant, 'lifecycle')
      && (record.latestApprovedVersion > 1 || (record.publishedOnline !== true && !!(record.latestApprovedVersion || record.publishedVersion))),
    flowFormFields: ['historyRevision'], reloadAfterAction: true, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      if (busy.value || !targetAllows(record.__selectedTenant, 'lifecycle') || !writeEnabled.value) return;
      closeDialogs();
      const target = versionOf(record);
      const request = dialogGeneration;
      const picked = await versions.value?.pick(target, 'online');
      if (!picked || request !== dialogGeneration || inactive || !targetAllows(target.tenantId, 'lifecycle')
          || !hasPermission(buildApiMethodPermissions(service, 'online'))) return;
      await runSimpleWrite(() => service.online(target, picked.revision), `报表已上线　${formatVersionLabel(picked.revision, picked.recordedAt)}`);
    },
  }, {
    displayKey: 'report:logs', label: '操作日志', permission: buildApiMethodPermissions(service, 'getDraft'),
    reloadAfterAction: false, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      const serial = generation;
      closeDialogs();
      const request = dialogGeneration;
      try {
        const detail = record.__selectedTenant
          ? await service.getDraft(String(record.reportId), String(record.__selectedTenant))
          : await service.getDraft(String(record.reportId));
        if (serial !== generation || request !== dialogGeneration || inactive) return;
        logs.value = detail.flowLogs || [];
        logsOpen.value = true;
      } catch (failure) {
        if (serial !== generation || request !== dialogGeneration || inactive) return;
        throw failure;
      }
    },
  }, {
    displayKey: 'report:menu', label: '生成菜单', permission: buildApiMethodPermissions(menuService, 'generateMenu'),
    visible: (record: Record<string, any>) => writeEnabled.value && menuEnabled.value && targetAllows(record.__selectedTenant, 'menu') && !record.publishedVersion && !record.menuBound,
    confirmText: '确认生成访问菜单吗？', reloadAfterAction: true, successMessage: false as const,
    handler: async (record: Record<string, any>) => {
      if (!writeEnabled.value || !menuEnabled.value || !targetAllows(record.__selectedTenant, 'menu')) return;
      const token = beginBusy();
      if (!token) return;
      const serial = generation;
      try {
        const detail = record.__selectedTenant ? await service.getDraft(String(record.reportId), String(record.__selectedTenant))
          : await service.getDraft(String(record.reportId));
        if (serial !== generation || inactive || !menuEnabled.value || !writeEnabled.value || !targetAllows(record.__selectedTenant, 'menu')) return;
        if (detail.menuId || detail.publishedVersion) throw new Error('报表状态已变化，请刷新后重试');
        await menuService.generateMenu({ reportId: detail.reportId, expectedLock: detail.optimisticLock,
          expectedDefinitionVersion: detail.definitionVersion, ...(record.__selectedTenant ? { tenantId: String(record.__selectedTenant) } : {}) });
        if (serial === generation && !inactive) message.success('报表菜单已创建。请在角色权限中为设计、审核和查看人员分配该报表及上级菜单的展示权限。', 8);
      } finally { endBusy(token); }
    },
  }];
  const scopedActions = rowActions.map((action) => ['report:design', 'report:duplicate', 'report:menu', 'report:submit-review', 'report:delete', 'report:review', 'report:history', 'report:offline', 'report:online', 'report:logs'].includes(action.displayKey || '') ? action : {
    ...action, visible: (record: Record<string, any>) => !record.__selectedTenant
      && (!('visible' in action) || !action.visible || action.visible(record)),
  });
  return { ...base, rowActions: reportTenantView.value
    ? scopedActions.filter((action) => action.displayKey === 'report:design' || action.displayKey === 'report:history' || action.displayKey === 'report:review'
      || (siteLocalReviewEnabled.value && action.displayKey === 'report:submit-review')
      || (menuEnabled.value && action.displayKey === 'report:menu')
      || (siteLocalLifecycleEnabled.value && (action.displayKey === 'report:offline' || action.displayKey === 'report:online'))) : scopedActions };
});

function versionOf(record: Record<string, any>): ReportVersion {
  const { reportId, optimisticLock, definitionVersion } = record;
  if (!reportId || !Number.isInteger(optimisticLock) || optimisticLock < 0 || !Number.isInteger(definitionVersion) || definitionVersion < 1) {
    throw new Error('报表版本不可用，请刷新列表后重试');
  }
  return { reportId: String(reportId), expectedLock: optimisticLock, expectedDefinitionVersion: definitionVersion,
    ...(record.__selectedTenant ? { tenantId: String(record.__selectedTenant) } : {}) };
}

function closeDialogs() {
  dialogGeneration += 1;
  copyTarget.value = undefined; copyName.value = ''; copyPublished.value = false; copyUncertain.value = false;
  reviewPage.value = undefined; reviewTarget.value = undefined; reviewRemark.value = '';
  versions.value?.close();
  reviewDescription.value = ''; reviewBase.value = reviewOnline.value = undefined;
  logsOpen.value = false; logs.value = [];
}
function closeReview() { closeDialogs(); }
function statusLabel(status?: null | string) {
  return ({ Draft: '草稿', AuditPending: '待审核', AuditRejected: '审核拒绝', Approved: '审核通过',
    Published: '已发布', Offline: '已下线', Archived: '已归档', Deleted: '已删除' } as Record<string, string>)[status || ''] || '未知';
}
function restoreFailureMessage(error: unknown) {
  return isReportWriteRejected(error)
    ? '恢复被拒绝：报表配置无效或无权操作，请刷新后检查'
    : '恢复结果未确认，请刷新列表核对状态后重试';
}
async function rollback(target: ReportVersion, revision: number, recordedAt?: null | string) {
  if (!targetAllows(target.tenantId, 'restore') || !writeEnabled.value || !Number.isSafeInteger(revision) || revision < 1) return;
  const serial = generation;
  const token = beginBusy();
  if (!token) return;
  try {
    await service.rollbackPublished(target, revision);
    if (serial === generation && !inactive) message.success(`已切换线上版本至 ${formatVersionLabel(revision, recordedAt)}`);
  } catch (error) {
    if (serial === generation && !inactive) message.error(restoreFailureMessage(error));
  } finally {
    endBusy(token);
    if (serial === generation && !inactive) {
      try { await crudPage.value?.reload(); } catch { message.warning('列表刷新失败，请手动刷新'); }
    }
  }
}
const queryReview = computed<ReportRuntimeQuery>(() => {
  const target = reviewTarget.value;
  return async (component, parameters, selection) => {
    if (!target || target !== reviewTarget.value) throw new Error('审核预览已关闭');
    return selection ? previewService.reviewQuery(target, component, parameters, selection) : previewService.reviewQuery(target, component, parameters);
  };
});
function canCheckData(){
  return reviewPreviewEnabled.value && hasPermission(buildApiMethodPermissions(service,'getDraft'))
    && hasPermission(buildApiMethodPermissions(previewService,'workingQuery'))
    && hasPermission(buildApiMethodPermissions(previewService,'query'));
}
function decideReview(action: Decision) {
  const target = reviewTarget.value;
  if (!target || !canDecide(action, target.tenantId) || busy.value) return;
  const remark = reviewRemark.value.trim();
  if (action === 'rejectReview' && !remark) { message.warning('请填写打回意见'); return; }
  const label = { approveReview: '审核通过', approveAndOnline: '审核并上线', rejectReview: '打回' }[action];
  const serial = generation;
  const request = dialogGeneration;
  Modal.confirm({ width: '26rem', title: `确认${label}吗？`,
    content: action === 'approveAndOnline' ? '通过后立即上线新版本。' : '当前线上版本保持不变。',
    onOk: async () => {
      if (!canDecide(action, target.tenantId) || serial !== generation || request !== dialogGeneration || reviewTarget.value !== target) return;
      const token = beginBusy();
      if (!token) return;
      try {
        await service[action](target, remark);
        if (serial !== generation || inactive) return;
        if (request === dialogGeneration && reviewTarget.value === target) closeReview();
        message.success(action === 'rejectReview' ? '已打回' : action === 'approveAndOnline' ? '审核通过，报表已上线' : '审核通过，已生成正式版本');
        try { await crudPage.value?.reload(); } catch { message.warning('操作已完成，列表刷新失败，请手动刷新'); }
      } catch (failure) {
        if (serial !== generation || inactive || request !== dialogGeneration || reviewTarget.value !== target) return;
        if (isReportWriteRejected(failure)) {
          message.error('审核被拒绝，请检查报表配置、审核权限以及该报表和上级菜单的展示权限');
          return;
        }
        closeReview();
        message.error('审核结果未确认，请刷新列表核对状态后再操作');
        try { await crudPage.value?.reload(); } catch { message.warning('列表刷新失败，请手动刷新'); }
      } finally { endBusy(token); }
    },
  });
}

watch(context, (_value, previous) => {
  if (previous !== undefined) initialListView.value = undefined;
  checkMessage.value='';
  closeDialogs();
  resetBusy();
  // 销毁旧列表以清除上一身份或组织范围的数据和未完成请求。
  if (inactive) { rebuildOnActivate = true; return; }
  reloadKey.value += 1;
  void refreshCapabilities();
}, { immediate: true, flush: 'sync' });
onDeactivated(() => { inactive = true; generation += 1; closeDialogs(); resetBusy(); writeEnabled.value = false; capabilityKnown.value = false; });
onBeforeUnmount(() => { unregisterViewBlocker(); inactive = true; generation += 1; closeDialogs(); resetBusy(); });
onActivated(() => {
  if (!inactive) return;
  inactive = false;
  takeReportListView(router); // 缓存实例沿用原控件，消费本次交接后仅刷新数据。
  if (rebuildOnActivate) {
    rebuildOnActivate = false;
    reloadKey.value += 1;
    void refreshCapabilities();
    return;
  }
  void refreshCapabilities();
  // 保留现有表单和筛选状态，仅重新读取当前列表；身份切换已通过 key 清除旧组件。
  const page = crudPage.value;
  void nextTick(() => { if (!inactive && page === crudPage.value) void page?.reload(); });
});
</script>

<template>
  <div>
  <Modal width="32.5rem" :open="!!copyTarget" title="复制报表" ok-text="复制并打开" cancel-text="取消"
    :confirm-loading="busy" :ok-button-props="{ disabled: copyUncertain }" :mask-closable="false"
    @ok="duplicateReport" @cancel="!busy && closeDialogs()">
    <div class="space-y-3">
      <label class="grid gap-1">新报表名称<Input v-model:value="copyName" :maxlength="128" :disabled="busy || copyUncertain" /></label>
      <Radio.Group v-if="hasPublished" v-model:value="copyPublished" :disabled="busy || copyUncertain">
        <Radio v-if="copyHasDraft" :value="false">最近保存的草稿</Radio><Radio :value="true">已发布版本</Radio>
      </Radio.Group>
      <p>副本保留原归属和共享数据集引用。修改副本不会改变原报表。菜单和发布记录不复制。</p>
      <Alert v-if="copyUncertain" type="warning" message="复制结果待确认，请先刷新列表核对副本，避免重复创建。" />
    </div>
  </Modal>
  <Alert v-if="!writeEnabled" type="info" show-icon
    :message="capabilityError ? '无法确认报表写入能力，当前只允许查看。' : capabilityKnown ? '当前报表写入暂不可用，可查看基本信息。' : '正在确认报表写入能力，确认前只允许查看。'" />
  <Alert v-if="checkMessage" closable :message="checkMessage" @close="checkMessage=''" />
  <DynamicCrudPage :key="reloadKey" ref="crudPage" :config="config" :initial-list-view="initialListView">
    <template #toolbar-before-create="{ isListOperationVisible }">
      <TemplateCreate v-if="!reportTenantView && writeEnabled && isListOperationVisible('builtin:create')" :key="context" :service="service" @created="crudPage?.reload()"/>
    </template>
  </DynamicCrudPage>
  <ReportVersionDialogs ref="versions" :service="service" :preview-service="previewService" :preview-enabled="reviewPreviewEnabled" />
  <Modal :open="!!reviewTarget" title="审核报表" width="90%" :footer="null" @cancel="!busy && closeReview()">
    <p>当前线上 {{ reviewOnline || '未上线' }} · {{ reviewBase ? '基于 ' + reviewBase : '首次设计' }}</p>
    <p class="whitespace-pre-wrap break-all">变更说明　{{ reviewDescription || '暂无说明' }}</p>
    <Alert v-if="reportTenantView && !siteLocalReviewEnabled" type="info" show-icon message="当前站点租户视角仅可预览，审核操作暂不可用。" />
    <ReportRuntimeView v-if="reviewPage && reviewTarget" :target-tenant-id="reviewTarget.tenantId" :page="reviewPage" :context-key="JSON.stringify(reviewTarget)" :query="queryReview" />
    <Alert v-else type="info" show-icon message="当前无真实数据预览权限或预览不可用。" />
    <template v-if="reviewTarget && (canDecide('rejectReview', reviewTarget.tenantId) || canDecide('approveReview', reviewTarget.tenantId))">
      <label>审核意见（打回时必填）<Input.TextArea v-model:value="reviewRemark" :maxlength="512" :disabled="busy" placeholder="请填写审核意见" /></label>
      <div class="review-actions">
        <Button v-if="canDecide('rejectReview', reviewTarget.tenantId)" :loading="busy" @click="decideReview('rejectReview')">打回</Button>
        <Button v-if="canDecide('approveReview', reviewTarget.tenantId)" type="primary" :loading="busy" @click="decideReview('approveReview')">审核通过</Button>
        <Button v-if="canDecide('approveAndOnline', reviewTarget.tenantId)" :loading="busy" @click="decideReview('approveAndOnline')">审核并上线</Button>
      </div>
    </template>
  </Modal>
  <Modal width="32.5rem" :open="logsOpen" title="操作日志" :footer="null" @cancel="closeDialogs">
    <Timeline v-if="logs.length">
      <Timeline.Item v-for="(log, index) in logs" :key="index">
        <div>{{ log.occurTime || '时间未知' }}</div>
        <div>{{ log.operator || '操作人未知' }}</div>
        <div>{{ statusLabel(log.beforeStatus) }} → [{{ log.action || '操作' }}] → {{ statusLabel(log.afterStatus) }}</div>
        <div v-if="log.remark?.trim()">{{ log.remark }}</div>
      </Timeline.Item>
    </Timeline>
    <div v-else>暂无操作日志</div>
  </Modal>
  </div>
</template>

<style scoped>
.review-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.5rem; margin-top: 0.75rem; }

</style>
