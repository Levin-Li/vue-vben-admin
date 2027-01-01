<script setup lang="ts">
import { isReportDatabaseType } from '../report-center/report-source-kind';
import {checkBeforeSave} from '../report-center/report-save-simulation';
import SharedDatasetOptions from './shared-dataset-options.vue';
import {IconifyIcon} from '@vben/runtime/icons';
import type { ReportDataset, ReportManagementInfo, ReportPageDesign, ReportSourceCatalog, ReportVersion } from '../../api/report-definition-management-service';
import type { ReportReader, ReportRuntimePage, ReportRuntimeQuery, SliceInput } from '../report-view/report-runtime';
import { hasInvalidLocalExternalRelations, isExternalReportDataSource } from '../report-center/report-source-kind';

import { releaseDesign, waitForRelease } from './release';
import { computed, provide, onActivated, onBeforeUnmount, onMounted, onDeactivated, ref, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';
import { Page } from '@vben/common-ui';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';
import { getApiErrorMessage, notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { globalOrgContextRevision } from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { Alert, Button, Input, message, Modal, Popover, Spin, Tooltip } from 'ant-design-vue';

import { ReportDefinitionManagementService } from '../../api/report-definition-management-service';
import { registerReportTenantViewBlocker, reportTenantView, reportTenantViewRevision, resetReportTenantView } from '../../api/report-request-service';
import { ReportRuntimeService } from '../../api/report-runtime-service';
import { ReportPreviewService } from '../../api/report-preview-service';
import { reportSharedDatasetService as sharedDatasets } from '../../api/report-shared-dataset-service';
import { reportDataSourceService } from '../../api/report-data-source-service';
import type { ReportDatabaseType } from '../../api/report-data-source-service';
import type { SharedDatasetSummary } from '../../api/report-shared-dataset-service';
import { bindReportEditor } from '../../agent-report-session';
import { canvasKey, useSavedCanvas, type CanvasSource } from './saved-canvas';
import QuickChartPanel from './quick-chart-panel.vue';
import {captureWriteEvidence,withinAgentOperation} from '@levin/admin-framework/framework-commons/agent-operation-policy';
import ReportDesignEditor from '../report-center/report-design-editor.vue';
import { newReportDesign, validateReportDesign } from '../report-center/report-design';
import { reconcileSavedScopeConditions, syncScopeConditions } from '../report-center/report-scope-conditions';
import { canCopyScopeConditions, copySharedDataset, referenceSharedDataset, sharedDatasetParameters } from './shared-dataset-copy';
import { datasetPreviewPage } from '../report-view/report-runtime';
import { isReportWriteRejected } from '../report-center/report-write-rejection';
import ReportRuntimeView from '../report-view/report-runtime-view.vue';

const route = useRoute();
const router = useRouter();
const user = useUserStore();
const access = useAccessStore();
const { hasPermission } = useRbacAccess();
const service = new ReportDefinitionManagementService(true);
const previewService = new ReportPreviewService(true);
const reportId = computed(() => typeof route.query.reportId === 'string' ? route.query.reportId : '');
const tenantId = computed(() => typeof route.query.tenantId === 'string' ? route.query.tenantId : '');
const sessionEpoch = ref(0);
const userEpoch = ref(0);
watch(() => access.accessToken, () => { resetReportTenantView(); sessionEpoch.value += 1; }, { flush: 'sync' });
watch(() => user.userInfo, () => { resetReportTenantView(); userEpoch.value += 1; }, { deep: true, flush: 'sync' });
const context = computed(() => JSON.stringify({ userEpoch: userEpoch.value, permissions: access.accessCodes,
  orgRevision: globalOrgContextRevision.value, sessionEpoch: sessionEpoch.value, reportTenantViewRevision: reportTenantViewRevision.value, tenantId: tenantId.value }));
const current = ref<ReportManagementInfo>();
const unregisterViewBlocker = registerReportTenantViewBlocker(() => !!current.value);
const catalog = ref<ReportSourceCatalog>({ sources: [], conditionSources: [], relations: [] });
const design = ref<ReportPageDesign>(newReportDesign('新报表'));
const designEditor = ref<{ selectedComponentId?:()=>string|undefined; isEditing?:()=>boolean; prepareSharedSource: (dataset: ReportDataset) => Promise<boolean>; openSimulator: (owner?: unknown) => void; openDesignPreview: () => void; catalogFor: (dataset?: ReportDataset) => ReportSourceCatalog }>();
const loading = ref(false);
const saving = ref(false);
const readonly = ref(true);
const readonlyNotice = ref('无法取得或续期设计占用，当前仅供查看；请稍后重新打开。');
const blocked = ref(false);
const imagePending = ref(false);
const error = ref('');
const savedSnapshot = ref('');
const saveRejected = ref(false);
const previewOpen = ref(false);
const previewLoading = ref(false);
const previewPage = ref<ReportRuntimePage>();
const previewVersion = ref<ReportVersion>();

const history = ref<string[]>([]);
const cursor = ref(-1);
const canChangeHistory = computed(()=>!!current.value && !readonly.value && !blocked.value && !loading.value &&
  !saving.value && !previewOpen.value && !imagePending.value && !externalMetadataLoading.value && !designEditor.value?.isEditing?.());
function remember(snapshot:string) {
  if (history.value[cursor.value]===snapshot) return;
  const next = history.value.slice(0,cursor.value+1);
  next.push(snapshot);
  let size=0;
  for(let i=next.length-1;i>=0;i--) {
    size+=next[i]!.length;
    if(i<next.length-1 && (size>4_000_000 || next.length-i>40)) {next.splice(0,i+1);break;}
  }
  history.value=next;
  cursor.value=next.length-1;
}
function travel(offset:number) {
  if(!canChangeHistory.value) return;
  const snapshot=history.value[cursor.value+offset];
  if(!snapshot) return;
  cursor.value+=offset;
  design.value=JSON.parse(snapshot);
}
function shortcuts(event:KeyboardEvent) {
  if(inactive || !canChangeHistory.value || event.defaultPrevented || event.altKey || !(event.ctrlKey||event.metaKey)
    || (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable=true],.ant-modal'))) return;
  if(!['z','y'].includes(event.key.toLowerCase())) return;
  event.preventDefault();
  travel(event.shiftKey || event.key.toLowerCase()==='y'?1:-1);
}
onMounted(()=>window.addEventListener('keydown',shortcuts));
onBeforeUnmount(()=>window.removeEventListener('keydown',shortcuts));
const previewDataset = ref<string>();
const previewAvailable = ref(false);
const siteLocalSharedEnabled = ref(false);
const selectedTenantSharedEnabled = ref(false);
const sharedAvailable = computed(() => reportTenantView.value
  ? !tenantId.value && siteLocalSharedEnabled.value
  : !tenantId.value || selectedTenantSharedEnabled.value);
const externalDatasetAvailable = ref(false);
const selectedTenantExternalAvailable = ref(false);
const externalMetadataLoading = ref(false);
const externalDatasetTypes = ref<ReportDatabaseType[]>([]);

const catalogUnavailable = ref(false);
const sharedOpen = ref(false);
let sharedRequest = 0;

const sharedLoading = ref(false);
const sharedSelecting = ref(false);
const sharedFailed = ref(false);

// 不在菜单关闭或切换范围后保留上一个用户可见的候选。
function closeShared() {
  sharedRequest++;
  sharedOpen.value = false;
  sharedList.value = [];
  sharedTotal.value = 0;
  sharedPage.value = 1;
  sharedLoading.value = sharedSelecting.value = sharedFailed.value = false;
}
const sharedList = ref<SharedDatasetSummary[]>([]);
const sharedPage = ref(1);
const sharedTotal = ref(0);
const shareTarget = ref<string>();
const shareName = ref('');
const shareBusy = ref(false);
let shareGeneration = 0;
function closeShare() { shareGeneration += 1; shareTarget.value = undefined; shareName.value = ''; shareBusy.value = false; }
function shareAllowed() {
  return !inactive && !readonly.value && !blocked.value
    && hasPermission(buildApiMethodPermissions(service, 'acquireEditLease'))
    && hasPermission(buildApiMethodPermissions(sharedDatasets, 'copyFromReport'));
}
function useSharedAllowed() {
  return !inactive && !readonly.value && !blocked.value && sharedAvailable.value
    && hasPermission(buildApiMethodPermissions(service, 'acquireEditLease'))
    && hasPermission(buildApiMethodPermissions(sharedDatasets, 'list'))
    && hasPermission(buildApiMethodPermissions(sharedDatasets, 'published'));
}
function shareDataset(datasetId: string) {
  const draft = current.value;
  if (!shareAllowed() || shareBusy.value || externalMetadataLoading.value) return;
  if (!draft || JSON.stringify(design.value) !== savedSnapshot.value) { message.warning('请先保存报表设计，再另存为数据集'); return; }
  const item = design.value.datasets.find((value) => value.id === datasetId);
  if (!item) return;
  shareGeneration += 1; shareTarget.value = datasetId; shareName.value = item.title?.trim() || '数据集';
}
async function confirmShare() {
  const draft = current.value; const datasetId = shareTarget.value; const name = shareName.value.trim();
  if (!shareAllowed() || shareBusy.value || externalMetadataLoading.value || !draft || !datasetId) return;
  if (!name || name.length > 128) { message.warning('请填写不超过 128 字的数据集名称'); return; }
  if (JSON.stringify(design.value) !== savedSnapshot.value || !design.value.datasets.some((item) => item.id === datasetId)) {
    message.warning('请先保存报表设计，再另存为数据集'); return;
  }
  const serial = generation; const dialog = shareGeneration; shareBusy.value = true;
  try {
    await sharedDatasets.copyFromReport({ reportId: draft.reportId, expectedLock: draft.optimisticLock,
      expectedDefinitionVersion: draft.definitionVersion, datasetId, name,
      ...(tenantId.value ? { tenantId: tenantId.value } : {}) });
    if (serial !== generation || dialog !== shareGeneration || !shareAllowed()) return;
    closeShare(); message.success('已另存为数据集');
  } catch (cause) { if (serial === generation && dialog === shareGeneration && !inactive) notifyApiErrorOnce(cause); }
  finally { if (serial === generation && dialog === shareGeneration) shareBusy.value = false; }
}
async function openShared(page = 1) {
  if (!useSharedAllowed() || sharedSelecting.value || saving.value) return;
  const serial = generation;
  const request = ++sharedRequest;
  sharedOpen.value = true;
  sharedLoading.value = true;
  sharedFailed.value = false;
  sharedList.value = [];
  sharedPage.value = page;
  try {
    // 只取已发布且当前主体可用的定义，保留原租户视角和分页。
    const result = await sharedDatasets.list({
      pageIndex: page, pageSize: 20, publishedOnly: true,
      ...(tenantId.value ? { tenantId: tenantId.value } : {}),
    });
    if (serial !== generation || request !== sharedRequest || !useSharedAllowed()) return;
    sharedTotal.value = result.totals || 0;
    sharedList.value = result.items || [];
  } catch (cause) {
    if (serial === generation && request === sharedRequest && useSharedAllowed()) {
      sharedFailed.value = true;
      notifyApiErrorOnce(cause);
    }
  } finally {
    if (request === sharedRequest) sharedLoading.value = false;
  }
}
async function copyShared(id: string, reference: boolean, finish: (id: string) => void) {
  if (!sharedOpen.value || !useSharedAllowed() || externalMetadataLoading.value || saving.value
      || sharedLoading.value || sharedSelecting.value || !sharedList.value.some(item => item.id === id)) return;
  sharedSelecting.value = true;
  const serial = generation;
  const request = ++sharedRequest;
  const currentSelection = () => serial === generation && request === sharedRequest && sharedOpen.value && !saving.value && useSharedAllowed();
  try {
    const published = tenantId.value ? await sharedDatasets.published(id, tenantId.value) : await sharedDatasets.published(id);
    if (!currentSelection()) return;

    // 用报表目录复核外部定义，避免刚插入的共享数据集没有可选字段。
    if (isExternalReportDataSource(published.definition.dataSourceId)) {
      const ready = canUseExternal.value && await designEditor.value?.prepareSharedSource(published.definition);
      if (!currentSelection()) return;
      if (!ready) {
        message.warning('当前报表无法读取该数据集的来源或字段，请重新选择');
        return;
      }
    }
    if (!reference && !canCopyScopeConditions(published.definition, catalog.value)) {
      message.warning('数据集关闭了部分范围条件，当前账号无权复制为本报表数据集'); return;
    }
    const dataset = reference ? referenceSharedDataset(published.definition, design.value.datasets, published.id, published.publishedVersion)
      : copySharedDataset(published.definition, design.value.datasets);
    if (!dataset.title?.trim()) dataset.title = published.name;
    const importedParameters=sharedDatasetParameters(dataset,design.value.parameters??[]);
    (design.value.parameters??=[]).push(...importedParameters);
    design.value.datasets.push(dataset);
    finish(dataset.id);
    closeShared();
    message.success(reference ? '已引用数据集，请保存设计' : '已复制到本报表，请保存设计');
  } catch (cause) { if (currentSelection()) notifyApiErrorOnce(cause); }
  finally { if (request === sharedRequest) sharedSelecting.value = false; }
}
const canPreview = computed(() => previewAvailable.value
  && hasPermission(buildApiMethodPermissions(service, 'getDraft'))
  && hasPermission(buildApiMethodPermissions(service, 'acquireEditLease'))
  && hasPermission(buildApiMethodPermissions(previewService, 'page')));
const canUseExternal = computed(() => !reportTenantView.value && (!tenantId.value || selectedTenantExternalAvailable.value) && externalDatasetAvailable.value && externalDatasetTypes.value.length > 0
  && hasPermission(buildApiMethodPermissions(service, 'designDataSources'))
  && hasPermission(buildApiMethodPermissions(service, 'designDataSourceMetadata')));
const externalSourceProvider = computed(() => {
  const target = tenantId.value || undefined;
  return { list: () => service.designDataSources(target), metadata: (id: string) => service.designDataSourceMetadata(id, target) };
});
let generation = 0;
let previewGeneration = 0;
let inactive = false;
let lease: { reportId: string; id: string; tenantId?: string } | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
let loadedContext = '';
let loadedReportId = '';
let unresolvedSave = false;

// 同一编辑页面只持有自己的租约；关闭和身份切换均尝试释放。
function releaseOwned(reportId: string, id: string) {
  return releaseDesign(reportId, () => service.releaseEditLease(reportId, id),
    () => message.warning('未确认设计锁已释放。如暂时无法编辑，请稍后重新打开。'));
}
function releaseLease() {
  if (timer) clearInterval(timer);
  timer = undefined;
  const held = lease;
  lease = undefined;
  if (held) void releaseOwned(held.reportId, held.id);
  return waitForRelease(reportId.value);
}

async function acquireLease(id: string, serial: number) {
  await waitForRelease(id);
  if (serial !== generation || inactive) return false;
  const targetTenant = tenantId.value || undefined;
  const leaseId = await (targetTenant ? service.acquireEditLease(id, targetTenant) : service.acquireEditLease(id));
  if (serial !== generation || inactive) {
    void releaseOwned(id, leaseId);
    return false;
  }
  lease = { reportId: id, id: leaseId, tenantId: targetTenant };
  readonly.value = false;
  timer = setInterval(async () => {
    const held = lease;
    if (!held) return;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error('设计占用续期超时')), 10_000);
      });
      const renewal = held.tenantId ? service.renewEditLease(held.reportId, held.id, held.tenantId) : service.renewEditLease(held.reportId, held.id);
      if (!await Promise.race([renewal, timeout])) throw new Error('设计占用已失效');
    } catch {
      if (lease === held) {
        releaseLease(); readonly.value = true; blocked.value = true;
        message.warning('设计占用已失效，请保留内容并重新打开设计页面');
      }
    } finally { if (deadline) clearTimeout(deadline); }
  }, 30_000);
  return true;
}

// 参数只定位目标，实际身份、权限和数据范围由后端重新校验。
async function load() {
  const serial = ++generation;
  // 旧报表或旧身份下的预览及在途响应不能留在新上下文中。
  closePreview();
  closeShare();
  closeShared();
  const releasing = releaseLease();
  history.value=[]; cursor.value=-1;
  current.value = undefined;
  unresolvedSave = false;
  saving.value = false;
  loading.value = false;
  readonly.value = true;
  readonlyNotice.value = '无法取得或续期设计占用，当前仅供查看；请稍后重新打开。';
  blocked.value = false;
  saveRejected.value = false;
  error.value = '';
  previewAvailable.value = false;
  siteLocalSharedEnabled.value = false;
  selectedTenantSharedEnabled.value = false;
  externalDatasetAvailable.value = false;
  selectedTenantExternalAvailable.value = false;
  externalDatasetTypes.value = [];
  catalogUnavailable.value = false;
  if (!reportId.value || reportId.value.length > 64 || tenantId.value.length > 64) { error.value = '请从报表管理进入设计页面'; return; }
  loading.value = true;
  try {
    // 等待旧持有者释放，避免新请求与仍在途的释放互相竞争；等待有界。
    await releasing;
    if (serial !== generation || inactive) return;
    const canEdit = hasPermission(buildApiMethodPermissions(service, 'acquireEditLease'));
    const canReadDesignCatalog = canEdit && hasPermission(buildApiMethodPermissions(service, 'getDraft'))
      && hasPermission(buildApiMethodPermissions(service, 'designCatalog'));
    const canReadListCatalog = hasPermission(buildApiMethodPermissions(service, 'catalog'));
    const capabilityRequest = canReadListCatalog ? service.capabilities()
      : canReadDesignCatalog ? service.designCapabilities(tenantId.value || undefined) : Promise.reject(new Error('无设计权限'));
    const capabilities = await capabilityRequest.catch(() => ({ writeEnabled: false, savedPreviewEnabled: false, selectedTenantOperations: undefined, siteLocalSharedEnabled: false, externalDatasetAvailable: false, externalDatasetTypes: [], selectedTenantExternalAvailable: false }));
    if (serial !== generation || inactive) return;
    previewAvailable.value = capabilities.savedPreviewEnabled === true;
    siteLocalSharedEnabled.value = capabilities.siteLocalSharedEnabled === true;
    selectedTenantSharedEnabled.value = capabilities.selectedTenantOperations?.shared === true;
    // 以服务端能力为入口；来源目录、保存与查询仍由后端逐次授权。
    externalDatasetAvailable.value = capabilities.externalDatasetAvailable === true;
    selectedTenantExternalAvailable.value = capabilities.selectedTenantExternalAvailable === true;
    const rawExternalTypes: unknown = capabilities.externalDatasetTypes;
    externalDatasetTypes.value = Array.isArray(rawExternalTypes)
      ? [...new Set<ReportDatabaseType>(rawExternalTypes.filter((item: unknown): item is ReportDatabaseType => isReportDatabaseType(item)))] : [];
    const canReadCatalog = canReadDesignCatalog || (!tenantId.value && canReadListCatalog);
    catalogUnavailable.value = !canReadCatalog;
    if (!capabilities.writeEnabled) readonlyNotice.value = '当前报表写入暂不可用，设计仅供查看。';
    else if (!canEdit) readonlyNotice.value = '当前账号无权修改报表设计，设计仅供查看。';
    else if (!canReadCatalog) readonlyNotice.value = '当前账号无法查看数据源目录，设计仅供查看。';
    if (capabilities.writeEnabled && canEdit && canReadCatalog) {
      try { if (!await acquireLease(reportId.value, serial)) return; }
      catch (cause) {
        if (serial !== generation) return;
        readonly.value = true;
        if (getApiErrorMessage(cause) === '报表设计正在被其他人占用，请稍后重试') {
          readonlyNotice.value = '报表设计正在被其他人占用，当前仅供查看；请稍后重新打开。';
        }
      }
    }
    const targetTenant = tenantId.value || undefined;
    const [draft, available] = await Promise.all([targetTenant ? service.getDraft(reportId.value, targetTenant) : service.getDraft(reportId.value),
      targetTenant ? (canReadDesignCatalog ? service.designCatalog(targetTenant) : Promise.resolve({ sources: [], conditionSources: [], relations: [] }))
        : canReadListCatalog ? service.catalog() : canReadDesignCatalog ? service.designCatalog() : Promise.resolve({ sources: [], conditionSources: [], relations: [] })]);
    if (serial !== generation || inactive) return;
    // 目录缺失或格式无效时不能渲染设计器，更不能把空响应视为授权目录。
    if (!available || !Array.isArray(available.sources) || !Array.isArray(available.conditionSources)
      || !Array.isArray(available.relations)) throw new Error('报表数据源目录不可用');
    current.value = draft;
    loadedContext = context.value;
    loadedReportId = reportId.value;
    catalog.value = available;
    design.value = draft.draft ? structuredClone(draft.draft) : newReportDesign(draft.name);
    // 旧定义打开编辑器时会补齐默认范围。先在本地副本补齐，避免仅浏览就被判定为未保存。
    for (const dataset of design.value.datasets ?? []) {
      if (!dataset.sharedDatasetId && dataset.scopeConditions == null) syncScopeConditions(dataset, available);
    }
    savedSnapshot.value = JSON.stringify(design.value);
  } catch (cause) {
    if (serial === generation) { releaseLease(); error.value = '报表设计加载失败'; notifyApiErrorOnce(cause); }
  } finally { if (serial === generation) loading.value = false; }
}

// 保存只提交设计与当前版本；成功后重新获取版本并保留请求期间的新修改。
async function save() {
  const confirm=captureWriteEvidence();
  const draft = current.value;
  const held = lease;
  if (!draft || !held || held.reportId !== draft.reportId || (held.tenantId || '') !== tenantId.value || readonly.value || blocked.value || saving.value) return;
  if (externalMetadataLoading.value) return;
  if (imagePending.value) { message.warning('图片仍在处理中，请稍候'); return; }
  const issues = validateReportDesign(design.value, catalog.value, (dataset) => designEditor.value?.catalogFor?.(dataset)
    || (isExternalReportDataSource(dataset.dataSourceId) || hasInvalidLocalExternalRelations(dataset)
      ? { sources: [], relations: [] } : catalog.value));
  if (issues.length) { message.warning(issues[0]); return; }
  const serial = generation;
  const snapshot = JSON.stringify(design.value);
  saving.value = true;
  saveRejected.value = false;
  let written = false;
  try {
    // 等待本地试算和用户选择时，草稿或租约发生变化就放弃旧请求。
    const valid=()=>serial===generation&&!inactive&&held===lease&&!readonly.value&&!blocked.value
      && JSON.stringify(design.value)===snapshot;
    const proposed:ReportPageDesign=JSON.parse(snapshot);
    if (proposed.datasets?.length && snapshot!==savedSnapshot.value) {
      const accepted=await checkBeforeSave(proposed,savedSnapshot.value?JSON.parse(savedSnapshot.value):undefined,
        item=>designEditor.value?.catalogFor?.(item)??catalog.value,valid);
      if(!accepted||!valid())return;
    }
    await service.saveDraft({ reportId: draft.reportId, leaseId: held.id, expectedLock: draft.optimisticLock,
      expectedDefinitionVersion: draft.definitionVersion, name: draft.name, menuId: draft.menuId || null,
      design: JSON.parse(snapshot) as ReportPageDesign, ...(held.tenantId ? { tenantId: held.tenantId } : {}) });
    if (serial !== generation || inactive) return;
    written = true;
    const latest = await (held.tenantId ? service.getDraft(draft.reportId, held.tenantId) : service.getDraft(draft.reportId));
    if (serial !== generation || inactive) return;
    if (latest.reportId !== draft.reportId || (held.tenantId && latest.tenantId !== held.tenantId)) throw Error('回读对象不符');
    if (latest.optimisticLock !== draft.optimisticLock + 1 || latest.definitionVersion !== draft.definitionVersion + 1)
      throw new Error('报表版本已变化');
    const submitted = JSON.parse(snapshot) as ReportPageDesign;
    const confirmed = JSON.parse(snapshot) as ReportPageDesign;
    reconcileSavedScopeConditions(confirmed, submitted, latest.draft);
    reconcileSavedScopeConditions(design.value, submitted, latest.draft);
    savedSnapshot.value = JSON.stringify(confirmed);
    current.value = latest;
    confirm?.(latest.reportId,latest.definitionVersion);
    message.success('报表设计已保存');
    return true;
  } catch (cause) {
    if (serial !== generation) return;
    // 回读也可能返回相同的拒绝。写入成功后不能再用旧版本重试。
    if (!written && lease === held && !blocked.value && isReportWriteRejected(cause)) {
      saveRejected.value = true;
    } else {
      blocked.value = true;
      notifyApiErrorOnce(cause);
    }
  } finally { if (serial === generation) saving.value = false; }
}


// 工具栏和画布共用同一份已保存状态；只在保存回读与当前工作副本一致后开启预览。
const previewMenu = ref(false);
const dirty = computed(() => !current.value?.draft || JSON.stringify(design.value) !== savedSnapshot.value);
const previewReady = computed(() => canPreview.value && !dirty.value && !saving.value && !loading.value
  && !saveRejected.value && current.value?.reportId === reportId.value && loadedContext === context.value
  && !blocked.value && !externalMetadataLoading.value && !imagePending.value && !designEditor.value?.isEditing?.());
watch(previewReady, ready => { if (!ready) previewMenu.value = false; });

function choosePreview(simulate: boolean) {
  previewMenu.value = false;
  if (!previewReady.value) return;
  if (simulate) designEditor.value?.openSimulator(user.userInfo?.id);
  else void preview();
}

// 整页预览和画布使用相同的只读接口。查询只提交已保存版本，不携带编辑内容。
function savedPage(version: ReportVersion) {
  return previewService.page(version);
}
function savedQuery(version: ReportVersion, ...[id, parameters, selection]: Parameters<ReportRuntimeQuery>) {
  return selection ? previewService.query(version, id, parameters, selection)
    : previewService.query(version, id, parameters);
}
function savedSlice(version: ReportVersion, input: SliceInput, signal: AbortSignal) {
  if (!canPreview.value || input.exporting) throw new Error('预览已关闭');
  return previewService.previewSlice(version, undefined, input, signal);
}

// 画布不调用保存接口，亦不提交未保存定义。切换身份或版本会废弃前一轮读取。
const canvasSource = computed<CanvasSource>(() => {
  const draft = current.value;
  if (!draft || blocked.value || loading.value || saving.value || context.value !== loadedContext
      || draft.reportId !== reportId.value) return 'unavailable';
  if (dirty.value) return 'sample';
  if (!canPreview.value) return 'denied';
  if (!design.value.components.some(item => !item.queryOnly && item.type !== 'DECORATION')) return 'unavailable';
  const version: ReportVersion = {
    reportId: draft.reportId, expectedLock: draft.optimisticLock,
    expectedDefinitionVersion: draft.definitionVersion,
    ...(tenantId.value ? {tenantId:tenantId.value} : {}),
  };
  return {
    version: String(draft.definitionVersion),
    page: () => savedPage(version),
    query: (id, parameters, selection) => savedQuery(version, id, parameters, selection),
    reader: {
      read: (input, signal) => {
        if (current.value !== draft || dirty.value || blocked.value) throw new Error('预览已关闭');
        return savedSlice(version, input, signal);
      },
      cancel: id => new ReportRuntimeService(true).cancel(version.reportId, id),
    },
  };
});
provide(canvasKey, useSavedCanvas(() => canvasSource.value));

const datasetPreviewSize = ref<5 | 10>(5);
async function savePreviewDataset(id:string,size:5|10) {
  datasetPreviewSize.value = size;
  if (await save()) await preview(id, true, current.value);
}
// 已保存草稿入口仍只读持久化版本。
function closePreview() { previewGeneration += 1; previewOpen.value = false; previewLoading.value = false; previewPage.value = undefined; previewDataset.value = undefined; previewVersion.value = undefined; }
async function preview(datasetId?: string, tableOnly = false, committed?:typeof current.value) {
  if (!current.value || !canPreview.value || externalMetadataLoading.value) return;
  const serial = ++previewGeneration;
  previewOpen.value = true; previewLoading.value = true; previewPage.value = undefined; previewVersion.value = undefined; previewDataset.value = undefined;
  try {
    const targetTenant = tenantId.value || undefined;
    const draft = committed ?? (targetTenant ? await service.getDraft(current.value.reportId, targetTenant) : await service.getDraft(current.value.reportId));
    if (serial !== previewGeneration) return;
    if (draft.reportId !== reportId.value || (targetTenant && draft.tenantId != null && draft.tenantId !== targetTenant))
      throw new Error('报表归属已变化，请重新打开');
    // 整张报表只能打开当前设计对应的已保存版本，不能切换到其他会话刚写入的草稿。
    if (!datasetId) {
      if (!previewReady.value) { closePreview(); return; }
      if (draft.optimisticLock !== current.value.optimisticLock
          || draft.definitionVersion !== current.value.definitionVersion) {
        blocked.value = true;
        throw new Error('报表版本已变化，请重新打开');
      }
    }
    const version: ReportVersion = { reportId: draft.reportId, expectedLock: draft.optimisticLock, expectedDefinitionVersion: draft.definitionVersion,
      ...(targetTenant ? { tenantId: targetTenant } : {}) };
    const components = datasetId && !tableOnly ? (draft.draft?.components || []).filter((item) => !item.queryOnly && item.dataset === datasetId) : undefined;
    const page = datasetId && !components?.length ? await previewService.datasetPage(version, datasetId) : await savedPage(version);
    if (serial !== previewGeneration) return;
    if (datasetId && !components?.length) previewDataset.value = datasetId;
    if (components?.length) {
      const preview = datasetPreviewPage(page, components);
      if (!preview.components.length) {
        closePreview();
        message.warning('已保存草稿中该数据集没有可预览的组件，请先添加组件并保存');
        return;
      }
      previewPage.value = preview;
    } else previewPage.value = page;
    previewVersion.value = version;
  } catch (cause) { if (serial === previewGeneration) { closePreview(); notifyApiErrorOnce(cause); } }
  finally { if (serial === previewGeneration) previewLoading.value = false; }
}
// 组件持有打开时的查询，后续预览不能替换旧回调的目标。
const previewReader = computed<ReportReader | undefined>(()=>{
  const version=previewVersion.value;
  if(!version || previewDataset.value || !canPreview.value || typeof previewService.previewSlice!=='function')return;
  return {
    read: (input, signal) => {
      if (version !== previewVersion.value) throw new Error('预览已关闭');
      return savedSlice(version, input, signal);
    },
    cancel: id => new ReportRuntimeService(true).cancel(version.reportId, id),
    diagnostics: !!user.userInfo?.isSuperAdmin,
  };
});
const queryPreview = computed<ReportRuntimeQuery>(() => {
  const version = previewVersion.value;
  const dataset = previewDataset.value;

  return async (component, parameters, selection) => {
    if (!version || version !== previewVersion.value || !canPreview.value) throw new Error('草稿预览不可用');

    if (dataset) return previewService.datasetQuery(version, dataset, parameters, datasetPreviewSize.value);
    return savedQuery(version, component, parameters, selection);
  };
});

// 离开或切换报表时确认未保存内容，避免无意丢失设计。
let leaving=false;
function confirmLeave() {
  if (saving.value) return false;
  if (!current.value || JSON.stringify(design.value) === savedSnapshot.value) return true;
  if(leaving || withinAgentOperation()) {
    if(!leaving) message.warning('有未保存的修改，请留在当前页面核对，不要重复导航');
    return false;
  }
  leaving=true;
  return new Promise<boolean>((resolve) => Modal.confirm({ width: '26rem', title: '放弃未保存的修改？',
    content: '离开后，本次尚未保存的报表设计将丢失。', okText: '放弃修改', cancelText: '继续编辑',
    onOk: () => resolve(true), onCancel: () => resolve(false) })).finally(()=>{leaving=false});
}
// 助手仅能替换当前可编辑的画布副本。沿用设计器撤销历史和人工保存入口。
const unbindEditor=bindReportEditor({
  current:()=>{
    const draft=current.value;
    if(inactive||!draft||draft.reportId!==reportId.value)return;
    return {id:draft.reportId,version:draft.definitionVersion,lock:draft.optimisticLock,
      selectedComponentId:designEditor.value?.selectedComponentId?.(),
      revision:JSON.stringify([context.value,generation,lease?.id]),design:design.value,
      editable:canChangeHistory.value&&lease?.reportId===draft.reportId&&
        (lease.tenantId||'')===tenantId.value&&loadedContext===context.value};
  },
  replace(next){
    remember(JSON.stringify(design.value));
    design.value=next;
    remember(JSON.stringify(next));
  },
});
onBeforeUnmount(unbindEditor);
onBeforeRouteLeave(confirmLeave);
onBeforeRouteUpdate((to, from) => to.query.reportId === from.query.reportId && to.query.tenantId === from.query.tenantId ? true : confirmLeave());
watch(()=>canChangeHistory.value ? JSON.stringify(design.value) : undefined,snapshot=>{if(snapshot) remember(snapshot);},{flush:'post'});
watch([reportId, context], () => { if (!inactive) void load(); }, { immediate: true, flush: 'sync' });
function suspendDesigner() {
  if (inactive) return;
  inactive = true; generation += 1;
  previewMenu.value = false;
  closeShared();
  closeShare();
  if (saving.value) unresolvedSave = true;
  saving.value = false; releaseLease(); closePreview();
  if (current.value) { readonly.value = true; blocked.value = true; }
}
function resumeDesigner() {
  if (!inactive) return;
  inactive = false;
  // 有未保存内容时保留画布；身份或范围变化时先清除旧上下文并重新授权。
  if (!current.value || loadedContext !== context.value || loadedReportId !== reportId.value
      || (!unresolvedSave && JSON.stringify(design.value) === savedSnapshot.value)) void load();
}
onDeactivated(suspendDesigner);
onActivated(resumeDesigner);
// pagehide 发生在确认离开之后。仅恢复被该事件停用的页面，不唤醒缓存中的其他标签。
let suspendedByBrowser = false;
// 刷新和关闭标签不经过路由守卫。不要把设计或业务数据写进浏览器存储。
function protectChanges(event: BeforeUnloadEvent) {
  if (inactive || !current.value || (!saving.value && JSON.stringify(design.value) === savedSnapshot.value)) return;
  event.preventDefault();
  event.returnValue = true;
}
function hideDesigner() {
  if (inactive) return;
  suspendedByBrowser = true;
  suspendDesigner();
}
function restoreDesigner() {
  if (!suspendedByBrowser) return;
  suspendedByBrowser = false;
  resumeDesigner();
}
onMounted(() => {
  window.addEventListener('beforeunload', protectChanges);
  window.addEventListener('pagehide', hideDesigner);
  window.addEventListener('pageshow', restoreDesigner);
});
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', protectChanges);
  window.removeEventListener('pagehide', hideDesigner);
  window.removeEventListener('pageshow', restoreDesigner);
});
onBeforeUnmount(() => { unregisterViewBlocker(); inactive = true; generation += 1; closeShare(); releaseLease(); closePreview(); });
</script>

<template>
  <Page>
    <div class="report-designer-shell">
      <div class="report-designer-toolbar">
        <Button @click="router.push('/clob/V1/ReportDefinition')"><template #icon><IconifyIcon icon="lucide:arrow-left" aria-hidden="true"/></template>返回报表管理</Button>
        <strong v-if="current">{{ current.name }}</strong>
        <Alert v-if="error" class="report-designer-notice" type="error" show-icon :message="error" />
        <Alert v-if="current && readonly && !blocked" class="report-designer-notice" type="warning" show-icon :message="readonlyNotice" />
        <Alert v-if="current && catalogUnavailable" class="report-designer-notice" type="info" show-icon message="无数据源目录权限，部分名称将显示为标识。" />
        <Alert v-if="reportTenantView" class="report-designer-notice" type="info" show-icon :message="siteLocalSharedEnabled ? '当前站点租户视角可引用目标租户已发布的本项目实体数据集。' : '当前站点租户视角可预览已保存的本项目实体草稿和数据集；数据集引用暂不可用。'" />
        <Alert v-if="blocked" class="report-designer-notice" type="warning" show-icon message="保存结果或租约需要重新核对，请保留内容并重新打开。" />
        <Alert v-else-if="saveRejected" class="report-designer-notice" type="warning" show-icon
          :message="current?.menuId
            ? '本次保存被拒绝，修改已保留。请检查配置和设计权限，并确认已获得该报表及上级菜单展示权限，再点保存设计。'
            : '本次保存被拒绝，修改已保留。请检查报表配置和设计权限，再点保存设计。'" />
        <div v-if="current" class="report-designer-actions">
          <Button :disabled="!canChangeHistory || cursor<1" @click="travel(-1)">撤销</Button>
          <Button :disabled="!canChangeHistory || cursor+1>=history.length" @click="travel(1)">重做</Button>
          <Popover v-if="canPreview" :open="previewMenu && previewReady" trigger="click"
            placement="bottomRight" @open-change="value => previewMenu = previewReady && value">
            <template #content>
              <div class="grid gap-1" aria-label="报表预览方式">
                <Button type="text" :disabled="!previewReady" @click="choosePreview(false)">预览已保存草稿</Button>
                <Button type="text" :disabled="!previewReady" @click="choosePreview(true)">分辨率模拟</Button>
              </div>
            </template>
            <Tooltip :title="dirty ? '请先保存当前设计再预览' : ''" :trigger="['hover','focus']">
              <span class="inline-flex">
                <Button aria-label="预览" :disabled="!previewReady" :aria-expanded="previewMenu">
                  预览 <IconifyIcon icon="lucide:chevron-down" aria-hidden="true" />
                </Button>
              </span>
            </Tooltip>
          </Popover>
          <Button type="primary" :loading="saving" :disabled="readonly || blocked || imagePending || externalMetadataLoading" @click="save">{{ externalMetadataLoading ? '正在读取外部目录' : '保存设计' }}</Button>
        </div>
      </div>
      <details v-if="current?.activationExpressions?.length"><summary>已保存的生效规则 · JS 只读预览</summary>
        <pre v-for="(expression,i) in current.activationExpressions" :key="i" class="whitespace-pre-wrap break-all">{{ expression }}</pre>
      </details>
      <Spin :spinning="loading || saving">
        <template v-if="current">
          <QuickChartPanel v-if="!readonly && !catalogUnavailable" :draft="current" :design="design" :catalog="catalog"
            :context="context" :tenant="tenantId" :viewer="previewService" :dirty="JSON.stringify(design)!==savedSnapshot"
            :enabled="canChangeHistory && !sharedOpen && !shareTarget && loadedContext===context"
            :can-read="canPreview" @replace="design=$event" />
          <ReportDesignEditor ref="designEditor" v-model="design" :catalog="catalog" :disabled="readonly || blocked || saving"
            :allow-external-data-sources="canUseExternal"
            :external-database-types="externalDatasetTypes"
            :external-source-provider="externalSourceProvider"
            :external-context-key="context" :allow-create-data-source="hasPermission(buildApiMethodPermissions(reportDataSourceService, 'create'))"
            :allow-saved-data-preview="canPreview" @image-pending="imagePending = $event" @external-loading="externalMetadataLoading = $event"
            :allow-shared-datasets="sharedAvailable && hasPermission(buildApiMethodPermissions(sharedDatasets, 'list')) && hasPermission(buildApiMethodPermissions(sharedDatasets, 'published'))"
            :allow-share-dataset="hasPermission(buildApiMethodPermissions(sharedDatasets, 'copyFromReport'))"
            @share-dataset="shareDataset" @copy-shared-dataset="openShared" @close-shared-dataset="closeShared"
            @preview-saved-dataset="preview" @save-preview-dataset="savePreviewDataset">
            <template #shared-datasets="{ finish }">
              <SharedDatasetOptions v-if="sharedOpen && useSharedAllowed()"
                :items="sharedList" :page="sharedPage" :total="sharedTotal"
                :loading="sharedLoading" :failed="sharedFailed"
                :disabled="sharedSelecting || externalMetadataLoading || saving"
                @page="openShared" @select="(id, reference) => copyShared(id, reference, finish)" />
            </template>
          </ReportDesignEditor>
        </template>
      </Spin>
    </div>
    <Modal :open="previewOpen" title="已保存草稿预览"  :footer="null" width="75rem" destroy-on-close @cancel="closePreview">
      <Spin :spinning="previewLoading"><ReportRuntimeView v-if="previewPage" allow-simulation :simulation-owner="String(user.userInfo?.id||'')" simulation-source="已保存草稿 · 真实数据" :target-tenant-id="previewVersion?.tenantId" :page="previewPage" :query="queryPreview" :reader="previewReader" :context-key="context" /></Spin>
    </Modal>
    <Modal width="32.5rem" :open="!!shareTarget" title="另存为数据集" :confirm-loading="shareBusy" ok-text="保存" cancel-text="取消" @ok="confirmShare" @cancel="closeShare">
      <label>数据集名称<Input v-model:value="shareName" :maxlength="128" :disabled="shareBusy" aria-label="数据集名称" placeholder="请输入数据集名称" /></label>
    </Modal>
  </Page>
</template>

<style scoped>
.report-designer-shell { padding: 0.75rem; }
.report-designer-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.625rem; padding: 0.5rem; border: 1px solid hsl(var(--border)); border-radius: 0.5rem; background: hsl(var(--card)); }
.report-designer-notice { flex: 1 1 13.75rem; padding: 0.25rem 0.625rem; }
.report-designer-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-left: auto; }
@media (max-width: 640px) { .report-designer-actions { margin-left: 0; } }
</style>
